"""Move businesses out of the «سایر» category using the Persian alias rules.

The dashboard's «تست پیشنهاد دسته» modal (دسته‌بندی‌ها) drives
``app.services.category_suggestions.suggest_category``: a high-precision Persian
alias layer decides the clear rows, the local embedding model fills some rule
misses, and Laya is only the fallback for the rest. This bulk script calls the
same layers directly — same taxonomy, same normalization, same thresholds — so
Laya never needs to be running. A rule miss falls through to the local embedding
model (the same second chance the wizard takes), which moves more rows at medium
confidence; ``--no-embeddings`` keeps it deterministic and rules-only.

Usage (inside the API container, working directory ``/app``):

    # Dry run: classify every non-deleted business in «سایر», change nothing.
    python /tmp/reassign_other_category.py

    # Try a small batch first.
    python /tmp/reassign_other_category.py --limit 20

    # Rules only, no model: deterministic but skips rule-miss subcategories.
    python /tmp/reassign_other_category.py --limit 20 --no-embeddings

    # Apply the accepted predictions, keeping an audit trail.
    python /tmp/reassign_other_category.py --yes \
        --report /tmp/other-reassign.jsonl

Why title only
--------------
The imported businesses usually have no description, so only the name is
classified — the same input the wizard sends while the description is empty.

Decision rule
-------------
The alias layer is already the conservative part of the pipeline, so there is
no probability left to threshold:

* ``resolve_category_rule`` must return a winner: either a clear Persian alias
  lead, or a distinctive subcategory name/tag lead; otherwise the row stays in
  «سایر»;
* ``resolve_subcategory_rule`` must return a subcategory of that category:
  score >= 1.0 and a 0.5 lead over the runner-up; «سایر» is never a candidate.

Unless ``--no-embeddings`` is passed, a rule miss falls through to
``category_embeddings.match_text`` exactly like the wizard: above the
``EMBEDDINGS_MIN_SIMILARITY`` gate the closest subcategory carries its category.
Those rows are capped at medium confidence, so review the dry-run report (the
``source`` field says ``rules``, ``rules+embeddings`` or ``embeddings``) before
applying them unattended.

A row moves only when both stages return a winner. Every skip records the stage
that declined and its scores in the JSONL report.

The parent category always moves with the subcategory, because a subcategory
belongs to exactly one category in the taxonomy. ``business_subcategories`` is
replaced with the single chosen subcategory so the public business payload and
the map stay consistent. Tags are left untouched.

Nothing is written without ``--yes``. By default the script skips rows that
have pending owner changes, so it never races a moderation decision; pass
``--include-pending`` to process those too.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from pathlib import Path

import sqlalchemy as sa

from app.db.session import AsyncSessionLocal
from app.models.business import Business, BusinessStatus
from app.models.category import Category, Subcategory
from app.services import category_embeddings, map_cache
from app.services.category_suggestions import (
    TaxonomyCategory,
    TaxonomySubcategory,
    _normalize_text,
    load_taxonomy,
    resolve_category_rule,
    resolve_subcategory_rule,
)

DEFAULT_MAX_ERRORS = 20


def _parse_statuses(raw: str | None) -> list[BusinessStatus]:
    if not raw:
        return []
    statuses: list[BusinessStatus] = []
    for item in raw.split(","):
        value = item.strip().lower()
        if not value:
            continue
        try:
            statuses.append(BusinessStatus(value))
        except ValueError as exc:
            raise SystemExit(
                f"unknown status {value!r}; choose from "
                f"{', '.join(status.value for status in BusinessStatus)}"
            ) from exc
    return statuses


async def _load_other_category(session) -> Category:
    category = (
        await session.execute(
            sa.select(Category).where(
                Category.slug == "other",
                Category.deleted_at.is_(None),
            )
        )
    ).scalars().first()
    if category is None:
        raise SystemExit("the «سایر» category (slug='other') was not found")
    return category


async def _load_rows(
    session,
    *,
    other_id: int,
    statuses: list[BusinessStatus],
    include_pending: bool,
    offset: int,
    limit: int | None,
    name: str | None = None,
):
    stmt = (
        sa.select(
            Business.id,
            Business.name,
            Business.status,
            Business.category_id,
            Business.subcategory_id,
        )
        .where(
            Business.category_id == other_id,
            Business.deleted_at.is_(None),
        )
        .order_by(Business.created_at, Business.id)
    )
    if statuses:
        stmt = stmt.where(Business.status.in_(statuses))
    if name:
        stmt = stmt.where(Business.name.ilike(f"%{name}%"))
    if not include_pending:
        stmt = stmt.where(Business.pending_changes.is_(None))
    if offset:
        stmt = stmt.offset(offset)
    if limit:
        stmt = stmt.limit(limit)
    return (await session.execute(stmt)).all()


async def _choose(
    name: str,
    choice_categories: list[TaxonomyCategory],
    *,
    use_embeddings: bool,
) -> tuple[
    TaxonomyCategory | None,
    TaxonomySubcategory | None,
    float,
    float,
    str | None,
    str,
]:
    """Run the two rule stages, optionally falling back to embeddings.

    Returns (category, subcategory, scores, reason, source). ``source`` is one
    of ``rules``, ``rules+embeddings`` or ``embeddings`` for the audit report.
    """
    text = _normalize_text(name)
    category, _shortlist, category_score = resolve_category_rule(
        text, choice_categories
    )
    source = "rules"
    embedding_match = None
    if category is None and use_embeddings:
        embedding_match = await category_embeddings.match_text(text, choice_categories)
        if embedding_match is not None:
            category, _embedded_subcategory, category_score = embedding_match
            source = "embeddings"
    if category is None:
        return None, None, category_score, 0.0, "no_category_rule", source

    subcategories = [
        subcategory
        for subcategory in category.subcategories
        if subcategory.slug != "other"
    ]
    if not subcategories:
        return category, None, category_score, 0.0, "category_only", source

    subcategory, subcategory_score = resolve_subcategory_rule(text, subcategories)
    if subcategory is None and use_embeddings:
        # Same second chance as the wizard: reuse the category-stage match when
        # it landed on this category, otherwise ask only about its subcategories.
        if embedding_match is not None and embedding_match[0].id == category.id:
            subcategory, subcategory_score = embedding_match[1], embedding_match[2]
        else:
            match = await category_embeddings.match_text(
                text, choice_categories, subcategories
            )
            if match is not None:
                subcategory, subcategory_score = match[1], match[2]
        if subcategory is not None and source == "rules":
            source = "rules+embeddings"
    if subcategory is None:
        return (
            category,
            None,
            category_score,
            subcategory_score,
            "no_subcategory_rule",
            source,
        )
    return category, subcategory, category_score, subcategory_score, None, source


async def _apply(
    session,
    *,
    business_id,
    other_id: int,
    subcategory_id: int,
) -> str | None:
    """Apply one accepted choice. Returns a skip reason, or None on success."""
    business = await session.get(Business, business_id, populate_existing=True)
    if business is None or business.deleted_at is not None:
        return "business_missing"
    if business.category_id != other_id:
        return "already_moved"

    subcategory = await session.get(
        Subcategory, subcategory_id, populate_existing=True
    )
    if subcategory is None or subcategory.deleted_at is not None:
        return "subcategory_missing"
    if subcategory.category_id == other_id or subcategory.slug == "other":
        return "subcategory_is_other"

    category = await session.get(
        Category, subcategory.category_id, populate_existing=True
    )
    if (
        category is None
        or category.deleted_at is not None
        or not category.is_active
    ):
        return "category_unavailable"

    # A subcategory belongs to one category, so the parent must move too.
    business.category = category
    business.category_id = category.id
    business.subcategory = subcategory
    business.subcategory_id = subcategory.id
    business.subcategories = [subcategory]
    await session.commit()
    return None


def _record(
    *,
    row,
    decision: str,
    reason: str | None,
    category: TaxonomyCategory | None,
    subcategory: TaxonomySubcategory | None,
    category_score: float,
    subcategory_score: float,
    elapsed_ms: int,
    source: str | None = None,
) -> dict:
    return {
        "business_id": str(row.id),
        "name": row.name,
        "status": row.status.value if hasattr(row.status, "value") else str(row.status),
        "previous_category_id": row.category_id,
        "previous_subcategory_id": row.subcategory_id,
        "decision": decision,
        "reason": reason,
        "source": source,
        "predicted_category": (
            {"id": category.id, "slug": category.slug, "name": category.name}
            if category is not None
            else None
        ),
        "predicted_subcategory": (
            {
                "id": subcategory.id,
                "slug": subcategory.slug,
                "name": subcategory.name,
            }
            if subcategory is not None
            else None
        ),
        "category_score": round(category_score, 3) if category_score else None,
        "subcategory_score": (
            round(subcategory_score, 3) if subcategory_score else None
        ),
        "elapsed_ms": elapsed_ms,
    }


async def run(args: argparse.Namespace) -> int:
    statuses = _parse_statuses(args.status)

    report_file = None
    if args.report:
        report_path = Path(args.report).expanduser()
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_file = report_path.open("w", encoding="utf-8")

    processed = applied = would_apply = skipped = errors = 0
    applied_approved = False
    map_flushed = False
    aborted = False

    try:
        async with AsyncSessionLocal() as session:
            other = await _load_other_category(session)
            other_id = other.id
            rows = await _load_rows(
                session,
                other_id=other_id,
                statuses=statuses,
                include_pending=args.include_pending,
                offset=args.offset,
                limit=args.limit,
                name=args.name,
            )
            choice_categories = [
                category
                for category in await load_taxonomy(session)
                if category.slug != "other"
            ]
            # End the read transaction before the loop; _apply commits per row.
            await session.rollback()

            total = len(rows)
            if total == 0:
                print("no businesses found in «سایر» with the current filters")
                return 0
            print(
                f"found {total} businesses in «سایر» "
                f"({'rules only' if args.no_embeddings else 'rules + embeddings'}, "
                f"Laya not used; {len(choice_categories)} categories)"
            )

            for index, row in enumerate(rows, start=1):
                started = time.perf_counter()
                try:
                    (
                        category,
                        subcategory,
                        category_score,
                        subcategory_score,
                        reason,
                        source,
                    ) = await _choose(
                        row.name,
                        choice_categories,
                        use_embeddings=not args.no_embeddings,
                    )
                except Exception as exc:  # noqa: BLE001 - keep the batch alive
                    errors += 1
                    processed += 1
                    await session.rollback()
                    print(
                        f"[{index}/{total}] ERROR  {row.name}: {exc}",
                        file=sys.stderr,
                    )
                    if report_file is not None:
                        report_file.write(
                            json.dumps(
                                _record(
                                    row=row,
                                    decision="error",
                                    reason=str(exc),
                                    category=None,
                                    subcategory=None,
                                    category_score=0.0,
                                    subcategory_score=0.0,
                                    elapsed_ms=round(
                                        (time.perf_counter() - started) * 1000
                                    ),
                                ),
                                ensure_ascii=False,
                            )
                            + "\n"
                        )
                        report_file.flush()
                    if errors >= args.max_errors:
                        print(
                            f"aborting after {errors} errors; "
                            "run with --limit to isolate the bad rows",
                            file=sys.stderr,
                        )
                        aborted = True
                        break
                    continue

                apply_failed = False
                if reason is None and args.yes:
                    try:
                        apply_error = await _apply(
                            session,
                            business_id=row.id,
                            other_id=other_id,
                            subcategory_id=subcategory.id,
                        )
                    except Exception as exc:  # noqa: BLE001 - keep the batch alive
                        await session.rollback()
                        apply_error = f"update_failed: {exc}"
                    if apply_error is not None:
                        reason = apply_error
                        # Benign races (row already moved/deleted) are skips;
                        # only an actual write failure is an error.
                        if apply_error.startswith("update_failed:"):
                            errors += 1
                            apply_failed = True

                accepted = reason is None
                if accepted:
                    if args.yes:
                        decision = "applied"
                        applied += 1
                        if row.status == BusinessStatus.APPROVED:
                            applied_approved = True
                    else:
                        decision = "would_apply"
                        would_apply += 1
                elif apply_failed:
                    decision = "error"
                else:
                    decision = "skipped"
                    skipped += 1

                processed += 1
                elapsed_ms = round((time.perf_counter() - started) * 1000)
                if report_file is not None:
                    report_file.write(
                        json.dumps(
                            _record(
                                row=row,
                                decision=decision,
                                reason=reason,
                                category=category,
                                subcategory=subcategory,
                                category_score=category_score,
                                subcategory_score=subcategory_score,
                                elapsed_ms=elapsed_ms,
                                source=source,
                            ),
                            ensure_ascii=False,
                        )
                        + "\n"
                    )
                    report_file.flush()

                if not args.quiet:
                    if subcategory is not None:
                        suffix = f" ({reason})" if not accepted else ""
                        print(
                            f"[{index}/{total}] {decision.upper():11} "
                            f"{row.name} -> {category.name} / {subcategory.name} "
                            f"(cat_score={category_score:.2f}, "
                            f"sub_score={subcategory_score:.2f}, "
                            f"source={source}){suffix}"
                        )
                    else:
                        print(f"[{index}/{total}] SKIPPED     {row.name} ({reason})")

                # A successful apply commits inside _apply(). Every other path
                # (dry run, skip, apply error) must release the read transaction
                # so a long batch never holds a snapshot open.
                if not args.yes or not accepted:
                    await session.rollback()

                if errors >= args.max_errors:
                    print(
                        f"aborting after {errors} errors; "
                        "run with --limit to isolate the bad rows",
                        file=sys.stderr,
                    )
                    aborted = True
                    break

            if applied_approved:
                # The map snapshot embeds category/subcategory labels.
                try:
                    from app.core.redis import redis_client

                    await map_cache.flush_map_cache(redis_client)
                    map_flushed = True
                except Exception as exc:  # noqa: BLE001 - cache is optional
                    print(f"warning: map cache flush failed: {exc}", file=sys.stderr)
    finally:
        if report_file is not None:
            report_file.close()

    print(
        f"\nprocessed={processed} applied={applied} would_apply={would_apply} "
        f"skipped={skipped} errors={errors}"
    )
    if args.report:
        print(f"report: {args.report}")
    if not args.yes:
        print("dry run: nothing changed (pass --yes to apply)")
    elif map_flushed:
        print(
            "map cache flush requested; the next map request rebuilds the snapshot"
        )
    return 1 if errors or aborted else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="reassign-other-category",
        description=(
            "Use the Persian alias rules (and optionally the local embedding "
            "model) to move businesses out of «سایر» into a confident "
            "subcategory; skip everything else. Laya is not used."
        ),
    )
    parser.add_argument(
        "--yes",
        action="store_true",
        help="actually write changes; without it the script is a dry run",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="process at most this many businesses (useful for a test batch)",
    )
    parser.add_argument(
        "--offset",
        type=int,
        default=0,
        help=(
            "skip this many rows before processing (default 0); mainly useful "
            "for sampling a later slice in a dry run"
        ),
    )
    parser.add_argument(
        "--status",
        default=None,
        help=(
            "comma-separated statuses to include: "
            "pending,approved,rejected,archived (default: all non-deleted)"
        ),
    )
    parser.add_argument(
        "--include-pending",
        action="store_true",
        help="also process rows with pending owner changes (skipped by default)",
    )
    parser.add_argument(
        "--name",
        default=None,
        help="only process businesses whose name contains this text (debugging)",
    )
    parser.add_argument(
        "--no-embeddings",
        action="store_true",
        help=(
            "skip the local embedding fallback and use the rules alone "
            "(deterministic, but skips rows whose subcategory the rules miss)"
        ),
    )
    parser.add_argument(
        "--report",
        default=None,
        help="write a JSONL audit report to this path (overwritten if it exists)",
    )
    parser.add_argument(
        "--quiet",
        action="store_true",
        help="suppress per-row output; the summary still prints",
    )
    parser.add_argument(
        "--max-errors",
        type=int,
        default=DEFAULT_MAX_ERRORS,
        help=f"abort after this many unexpected errors (default {DEFAULT_MAX_ERRORS})",
    )
    args = parser.parse_args(argv)
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be at least 1")
    if args.offset < 0:
        parser.error("--offset must be non-negative")
    if args.max_errors < 1:
        parser.error("--max-errors must be at least 1")
    return asyncio.run(run(args))


if __name__ == "__main__":
    raise SystemExit(main())
