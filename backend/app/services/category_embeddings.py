"""Optional embedding kNN over the category taxonomy.

A third opinion after the deterministic Persian alias layer. A small
multilingual static-embedding model (Model2Vec blink-64M int8, 256 dims, CPU
only, no torch) scores the business title against every subcategory name and
its tags; the closest subcategory carries its category with it.

The model is deliberately a *static* one: the production VPS has one vCPU
without AVX2, where a transformer ONNX encoder needs ~400 ms per title and a
minute to embed the taxonomy. A static model is a token-embedding lookup, so
the taxonomy is embedded once and a title costs well under a millisecond. The
int8 weights keep the API container around 270 MB instead of the ~1.2 GB the
128M-parameter float32 model needs.

Measured on 1225 production businesses, this layer is right about 90% of the
time when it clears the similarity gate, and the rules layer already covers the
easy cases, so it only runs when the rules cannot decide. Because precision is
below the rules layer, results are capped at medium confidence: the wizard
offers them as an opt-in choice and never auto-selects.

The model is optional. Without ``model2vec`` or the model files every call
returns ``None`` and the pipeline behaves exactly as before.
"""

from __future__ import annotations

import asyncio
import glob
import logging
import os
import threading
from typing import TYPE_CHECKING

import numpy as np

from app.core.config import settings

if TYPE_CHECKING:  # avoid a circular import with category_suggestions
    from app.services.category_suggestions import (
        TaxonomyCategory,
        TaxonomySubcategory,
    )

logger = logging.getLogger(__name__)

# Measured precision does not justify auto-selecting a subcategory: the wizard
# treats >= LAYA_HIGH_CONFIDENCE as automatic.
MAX_CONFIDENCE = 0.79
MIN_CONFIDENCE = 0.55

_lock = threading.Lock()
_encode_lock = threading.Lock()
_embedder = None
_load_failed = False
# True while the startup warm-up is dequantizing the int8 weights: advisory
# layer, so a request taking the rules-only path beats waiting for it.
_warming = False
_cache: tuple[tuple, list, np.ndarray] | None = None


def _doc_text(category: TaxonomyCategory, subcategory: TaxonomySubcategory) -> str:
    tags = "، ".join(subcategory.standard_tags[:24])
    return f"{subcategory.name} — {category.name}" + (f" — {tags}" if tags else "")


def _fingerprint(categories: list[TaxonomyCategory]) -> tuple:
    return tuple(
        (
            category.id,
            # The name is part of every document, so a rename must invalidate.
            category.name,
            tuple(
                (sub.id, sub.name, tuple(sub.standard_tags))
                for sub in category.subcategories
            ),
        )
        for category in categories
    )


def _model_path() -> str:
    """Resolve the model to a local snapshot when a cache directory is mounted.

    ``model2vec`` has no ``cache_dir`` argument, and its Hub cache location is
    read at import time, so the snapshot is located here instead. The directory
    layout is the standard Hugging Face cache written by ``snapshot_download``.
    """
    cache = settings.EMBEDDINGS_CACHE_DIR
    model = settings.EMBEDDINGS_MODEL
    if cache and "/" in model:
        repo = "models--" + model.replace("/", "--")
        snapshots = sorted(
            glob.glob(os.path.join(cache, repo, "snapshots", "*"))
        )
        if snapshots:
            return snapshots[-1]
    return model


def _load():
    """Load the static embedder once. Returns ``None`` when it is unavailable."""
    global _embedder, _load_failed
    if _embedder is not None:
        return _embedder
    if _load_failed:
        return None
    with _lock:
        if _embedder is not None or _load_failed:
            return _embedder
        try:
            from model2vec import StaticModel

            _embedder = StaticModel.from_pretrained(_model_path())
        except Exception as exc:  # noqa: BLE001 - any failure must degrade
            # Sticky: the layer stays off until the process restarts, so a
            # half-copied cache at boot is not retried on every request.
            logger.warning(
                "category embeddings unavailable, layer off until restart: %s", exc
            )
            _load_failed = True
            return None
    return _embedder


def _encode(embedder, texts: list[str]) -> np.ndarray:
    # The first call dequantizes the weights; model2vec does that lazily, so
    # keep concurrent callers from doing it twice at the same time.
    with _encode_lock:
        return np.array(list(embedder.encode(texts)), dtype=np.float32)


def _normalize(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return matrix / norms


def _matrix(categories: list[TaxonomyCategory]) -> tuple[list, np.ndarray] | None:
    """Embed every subcategory once; rebuild when the taxonomy changes."""
    global _cache
    fingerprint = _fingerprint(categories)
    cached = _cache
    if cached is not None and cached[0] == fingerprint:
        return cached[1], cached[2]

    embedder = _load()
    if embedder is None:
        return None
    pairs = [
        (category, subcategory)
        for category in categories
        if category.slug != "other"
        for subcategory in category.subcategories
        if subcategory.slug != "other"
    ]
    if not pairs:
        return None
    vectors = _normalize(_encode(embedder, [_doc_text(c, s) for c, s in pairs]))
    with _lock:
        _cache = (fingerprint, pairs, vectors)
    return pairs, vectors


def confidence(similarity: float) -> float:
    """Map a cosine similarity to a confidence the UI treats as opt-in."""
    floor = settings.EMBEDDINGS_MIN_SIMILARITY
    span = 1.0 - floor
    scaled = (similarity - floor) / span if span > 0 else 1.0
    scaled = max(0.0, min(1.0, scaled))
    return round(MIN_CONFIDENCE + (MAX_CONFIDENCE - MIN_CONFIDENCE) * scaled, 3)


def _match_sync(
    text: str,
    categories: list[TaxonomyCategory],
    subcategories: list[TaxonomySubcategory] | None,
) -> tuple[TaxonomyCategory, TaxonomySubcategory, float] | None:
    prepared = _matrix(categories)
    embedder = _load()
    if prepared is None or embedder is None:
        return None
    pairs, vectors = prepared

    allowed = (
        {subcategory.id for subcategory in subcategories}
        if subcategories is not None
        else None
    )
    if allowed is not None:
        keep = [index for index, (_c, sub) in enumerate(pairs) if sub.id in allowed]
        if not keep:
            return None
        pairs = [pairs[index] for index in keep]
        vectors = vectors[keep]

    query = _normalize(_encode(embedder, [text]))[0]
    scores = vectors @ query
    best = int(np.argmax(scores))
    similarity = float(scores[best])
    if similarity < settings.EMBEDDINGS_MIN_SIMILARITY:
        return None
    category, subcategory = pairs[best]
    return category, subcategory, similarity


async def match_text(
    text: str,
    categories: list[TaxonomyCategory],
    subcategories: list[TaxonomySubcategory] | None = None,
) -> tuple[TaxonomyCategory, TaxonomySubcategory, float] | None:
    """Return the closest subcategory above the similarity gate, or ``None``.

    ``subcategories`` narrows the candidates, which is how the layer helps
    after the rules already picked a category.
    """
    if not settings.EMBEDDINGS_ENABLED or _warming or not text.strip():
        return None
    try:
        # Tokenize + dot product are CPU-bound; never block the event loop.
        return await asyncio.to_thread(_match_sync, text, categories, subcategories)
    except Exception as exc:  # noqa: BLE001 - advisory layer, never fail the request
        logger.warning("category embedding match failed: %s", exc)
        return None


def warm() -> bool:
    """Load the model and run one embedding (used at startup and for the cache)."""
    global _warming
    _warming = True
    try:
        embedder = _load()
        if embedder is None:
            return False
        _encode(embedder, ["warm"])
        return True
    finally:
        _warming = False
