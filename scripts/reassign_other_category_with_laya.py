"""Move businesses out of the «سایر» category using Laya subcategory suggestions.

Usage (inside the API container, working directory ``/app``):

    # Dry run: classify every non-deleted business in «سایر», change nothing.
    python /tmp/reassign_other_category_with_laya.py

    # Try a small batch first.
    python /tmp/reassign_other_category_with_laya.py --limit 20

    # Apply the accepted predictions.
    python /tmp/reassign_other_category_with_laya.py --yes

    # Keep an audit trail while applying.
    python /tmp/reassign_other_category_with_laya.py --yes \
        --report /tmp/other-reassign.jsonl

Laya must be enabled (``LAYA_ENABLED=true``) or forced for the run with
``--force-laya``. If the sidecar lives at a different address, pass
``--laya-base-url``.

Before the first row the script probes ``/health`` (with the API key, if set) and
checks that the configured checkpoint is actually resident. ``/health`` status
alone is only liveness; the ``loaded`` list is what proves the model is in
memory. A missing checkpoint aborts the run instead of silently producing
``unavailable`` for hundreds of rows.

Laya serves inference with a single worker and admits at most
``LAYA_MAX_CONCURRENT`` requests (503 when full). This script is sequential, but
``--delay-seconds`` puts a gap between businesses and ``--retry-unavailable``
retries a transient failure with backoff. Use ``--laya-timeout`` if CPU
inference occasionally exceeds the API's 8 second default.

Why title only
--------------
The imported businesses usually have no description. This script passes
``description=None`` to the same two-stage category/subcategory pipeline used by
the add-business form, so Laya sees only the business name.

Decision rule
-------------
A business is moved only when Laya returns a real subcategory (not «سایر») whose
``subcategory_confidence`` passes ``--min-subcategory-confidence``. When the
service returns a runner-up, the top subcategory must also beat it by
``--min-margin``. Otherwise the row stays in «سایر» and is recorded as skipped.

The parent category is always changed together with the subcategory, because a
subcategory belongs to exactly one category in the taxonomy. The join table
(``business_subcategories``) is replaced with the single chosen subcategory so
the public business payload and the map stay consistent. Tags are left
untouched; this script only changes the category/subcategory columns and the
join table.

Nothing is written without ``--yes``. By default the script skips rows that have
pending owner changes, so it never races a moderation decision; pass
``--include-pending`` to process those too.

By default the Persian alias layer follows ``LAYA_RULES_ENABLED``, matching the
add-business form. Pass ``--no-rules`` to benchmark raw Laya decisions instead.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from pathlib import Path

import sqlalchemy as sa

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models.business import Business, BusinessStatus
from app.models.category import Category, Subcategory
from app.services import category_suggestions, map_cache

DEFAULT_MIN_SUBCATEGORY_CONFIDENCE = 0.55
DEFAULT_MIN_MARGIN = 0.10
DEFAULT_DELAY_SECONDS = 0.25
DEFAULT_RETRY_DELAY_SECONDS = 1.0
DEFAULT_RETRY_UNAVAILABLE = 2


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


def _validate_unit_interval(name: str, value: float) -> float:
    if not 0.0 <= value <= 1.0:
        raise SystemExit(f"{name} must be between 0 and 1")
    return value


async def _laya_readiness() -> tuple[bool, bool, str]:
    """Return (usable, verified_loaded, message).

    ``/health`` status is only liveness. The ``loaded`` list is the proof that
    the checkpoint is resident, so a server that answers but has not loaded the
    configured model is treated as not ready for a batch.
    """
    try:
        health = await category_suggestions._laya_health()
    except Exception as exc:  # noqa: BLE001 - report instead of crashing
        return False, False, f"health probe failed: {exc}"
    status = health.get("status")
    message = (
        f"health={status} http={health.get('http_status')} "
        f"latency_ms={health.get('latency_ms')}"
    )
    if status != "ok":
        return False, False, f"{message}; error={health.get('error')}"
    detail = health.get("detail")
    if not isinstance(detail, dict) or "loaded" not in detail:
        # Laya hides this detail from unauthenticated callers. We send the
        # bearer when one is configured, so this means the loaded list is not
        # visible (wrong key, or an older sidecar); do not claim it is verified.
        return True, False, f"{message}; loaded checkpoints not exposed"
    loaded = detail.get("loaded") or []
    model = settings.LAYA_MODEL
    if model in loaded:
        return True, True, (
            f"{message}; loaded={loaded}, device={detail.get('device')}"
        )
    return False, False, (
        f"{message}; configured model {model!r} is not resident "
        f"(loaded={loaded})"
    )


async def _laya_health_detail() -> str:
    """Short health snapshot for an audit record when a call is unavailable."""
    try:
        health = await category_suggestions._laya_health()
    except Exception as exc:  # noqa: BLE001 - report instead of crashing
        return f"health probe failed: {exc}"
    detail = health.get("detail")
    if isinstance(detail, dict):
        detail = json.dumps(detail, ensure_ascii=False)
    parts = [
        f"health={health.get('status')}",
        f"http={health.get('http_status')}",
        f"error={health.get('error')}",
    ]
    if detail:
        parts.append(f"detail={detail}")
    return " ".join(parts)[:1000]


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
    if not include_pending:
        stmt = stmt.where(Business.pending_changes.is_(None))
    if offset:
        stmt = stmt.offset(offset)
    if limit:
        stmt = stmt.limit(limit)
    return (await session.execute(stmt)).all()


def _select_suggestion(
    result: dict,
    *,
    min_confidence: float,
    min_margin: float,
) -> tuple[dict | None, str | None, float | None, bool]:
    """Return (top suggestion, skip reason, margin, accepted).

    The top suggestion is returned even when it is rejected, so the audit
    report records what Laya predicted and why the row was left in «سایر».
    """
    suggestions = result.get("suggestions") or []
    if not suggestions:
        return None, result.get("status") or "no_suggestion", None, False

    top = suggestions[0]
    subcategory = top.get("subcategory")
    if not subcategory:
        return top, "category_only", None, False
    if subcategory.get("slug") == "other":
        return top, "other_subcategory", None, False

    confidence = float(top.get("subcategory_confidence") or 0.0)
    if confidence < min_confidence:
        return top, "low_subcategory_confidence", None, False

    margin: float | None = None
    if len(suggestions) > 1:
        runner_up = float(suggestions[1].get("subcategory_confidence") or 0.0)
        margin = confidence - runner_up
        if margin < min_margin:
            return top, "low_subcategory_margin", margin, False
    return top, None, margin, True


async def _apply(
    session,
    *,
    business_id,
    other_id: int,
    suggestion: dict,
) -> str | None:
    """Apply one accepted suggestion. Returns a skip reason, or None on success."""
    business = await session.get(Business, business_id, populate_existing=True)
    if business is None or business.deleted_at is not None:
        return "business_missing"
    if business.category_id != other_id:
        return "already_moved"

    payload = suggestion["subcategory"]
    subcategory = await session.get(
        Subcategory, int(payload["id"]), populate_existing=True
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
    suggestion: dict | None,
    margin: float | None,
    result: dict,
) -> dict:
    predicted_category = suggestion.get("category") if suggestion else None
    predicted_subcategory = suggestion.get("subcategory") if suggestion else None
    return {
        "business_id": str(row.id),
        "name": row.name,
        "status": row.status.value if hasattr(row.status, "value") else str(row.status),
        "previous_category_id": row.category_id,
        "previous_subcategory_id": row.subcategory_id,
        "decision": decision,
        "reason": reason,
        "result_status": result.get("status"),
        "predicted_category": predicted_category,
        "predicted_subcategory": predicted_subcategory,
        "category_source": suggestion.get("category_source") if suggestion else None,
        "subcategory_source": (
            suggestion.get("subcategory_source") if suggestion else None
        ),
        "quality": suggestion.get("quality") if suggestion else None,
        "category_confidence": (
            float(suggestion.get("category_confidence"))
            if suggestion and suggestion.get("category_confidence") is not None
            else None
        ),
        "subcategory_confidence": (
            float(suggestion.get("subcategory_confidence"))
            if suggestion and suggestion.get("subcategory_confidence") is not None
            else None
        ),
        "margin": round(margin, 4) if margin is not None else None,
        "combined_confidence": (
            float(suggestion.get("confidence"))
            if suggestion and suggestion.get("confidence") is not None
            else None
        ),
    }


async def run(args: argparse.Namespace) -> int:
    if not settings.LAYA_ENABLED and not args.force_laya:
        print(
            "error: LAYA_ENABLED is false. Start the laya profile and set "
            "LAYA_ENABLED=true, or pass --force-laya for this run.",
            file=sys.stderr,
        )
        return 1
    if args.force_laya:
        settings.LAYA_ENABLED = True
    if args.laya_base_url:
        laya_url = args.laya_base_url.strip().rstrip("/")
        if laya_url and not laya_url.startswith(("http://", "https://")):
            laya_url = f"http://{laya_url}"
        settings.LAYA_BASE_URL = laya_url
    if args.laya_api_key is not None:
        settings.LAYA_API_KEY = args.laya_api_key
    if args.laya_model:
        settings.LAYA_MODEL = args.laya_model
    if args.laya_timeout is not None:
        settings.LAYA_TIMEOUT_SECONDS = args.laya_timeout

    statuses = _parse_statuses(args.status)
    min_confidence = _validate_unit_interval(
        "--min-subcategory-confidence", args.min_subcategory_confidence
    )
    min_margin = _validate_unit_interval("--min-margin", args.min_margin)
    effective_rules = (
        settings.LAYA_RULES_ENABLED
        if args.rules_enabled is None
        else args.rules_enabled
    )

    if not args.skip_health_check:
        usable, verified, message = await _laya_readiness()
        print(f"Laya readiness: {message}")
        if not usable:
            print(
                "error: Laya is not ready. Start the laya profile, wait for "
                "the checkpoint to load, and check `docker compose logs laya`. "
                "Pass --skip-health-check only if you intentionally want to "
                "run against a cold sidecar.",
                file=sys.stderr,
            )
            return 1
        if not verified:
            print(
                "warning: could not verify the resident checkpoint from "
                "/health (wrong API key, or an older sidecar). The batch will "
                "continue, but 'unavailable' rows will include a health "
                "snapshot in the report.",
                file=sys.stderr,
            )

    report_file = None
    if args.report:
        report_path = Path(args.report).expanduser()
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_file = report_path.open("w", encoding="utf-8")

    processed = applied = would_apply = skipped = errors = 0
    applied_approved = False
    map_flushed = False
    aborted = False
    unavailable_count = 0
    consecutive_unavailable = 0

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
            )
            # End the read transaction before the long classification loop.
            await session.rollback()

            total = len(rows)
            if total == 0:
                print("no businesses found in «سایر» with the current filters")
                return 0
            print(
                f"Laya: base_url={settings.LAYA_BASE_URL} "
                f"model={settings.LAYA_MODEL}"
            )
            print(
                f"found {total} businesses in «سایر» "
                f"(rules={'on' if effective_rules else 'off'}, "
                f"min_subcategory_confidence={min_confidence:.2f}, "
                f"min_margin={min_margin:.2f})"
            )

            for index, row in enumerate(rows, start=1):
                # Laya runs one forward pass at a time on a single worker. Space
                # out businesses so a long batch does not compete with admin UI
                # suggestions or heat up the CPU between calls.
                if index > 1 and args.delay_seconds > 0:
                    await asyncio.sleep(args.delay_seconds)

                started = time.perf_counter()
                result: dict = {"status": "error", "suggestions": []}
                fatal_error: Exception | None = None
                attempts = args.retry_unavailable + 1
                for attempt in range(1, attempts + 1):
                    try:
                        result = await category_suggestions.suggest_category(
                            session,
                            title=row.name,
                            description=None,
                            rules_enabled=effective_rules,
                        )
                    except Exception as exc:  # noqa: BLE001 - keep the batch alive
                        fatal_error = exc
                        break
                    if (
                        result.get("status") == "unavailable"
                        and attempt < attempts
                    ):
                        if not args.quiet:
                            print(
                                f"[{index}/{total}] Laya unavailable on "
                                f"attempt {attempt}/{attempts}; retrying in "
                                f"{args.retry_delay_seconds:g}s"
                            )
                        await asyncio.sleep(args.retry_delay_seconds)
                        continue
                    break

                if fatal_error is not None:
                    errors += 1
                    processed += 1
                    await session.rollback()
                    print(
                        f"[{index}/{total}] ERROR  {row.name}: {fatal_error}",
                        file=sys.stderr,
                    )
                    if report_file is not None:
                        record = _record(
                            row=row,
                            decision="error",
                            reason=str(fatal_error),
                            suggestion=None,
                            margin=None,
                            result=result,
                        )
                        record["accepted"] = False
                        record["elapsed_ms"] = round(
                            (time.perf_counter() - started) * 1000
                        )
                        report_file.write(
                            json.dumps(record, ensure_ascii=False) + "\n"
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

                health_detail: str | None = None
                if result.get("status") == "unavailable":
                    health_detail = await _laya_health_detail()
                    unavailable_count += 1
                    consecutive_unavailable += 1
                    if consecutive_unavailable >= args.max_unavailable:
                        print(
                            "Laya returned 'unavailable' repeatedly; aborting. "
                            f"Last health: {health_detail}\n"
                            "Check LAYA_BASE_URL and the laya sidecar logs.",
                            file=sys.stderr,
                        )
                        aborted = True
                        break
                    if not args.quiet:
                        print(
                            f"[{index}/{total}] Laya unavailable. "
                            f"Health: {health_detail}"
                        )
                else:
                    consecutive_unavailable = 0

                suggestion, reason, margin, accepted = _select_suggestion(
                    result,
                    min_confidence=min_confidence,
                    min_margin=min_margin,
                )

                apply_failed = False
                if accepted and suggestion is not None and args.yes:
                    apply_error = None
                    try:
                        apply_error = await _apply(
                            session,
                            business_id=row.id,
                            other_id=other_id,
                            suggestion=suggestion,
                        )
                    except Exception as exc:  # noqa: BLE001 - keep the batch alive
                        await session.rollback()
                        apply_error = f"update_failed: {exc}"
                    if apply_error is not None:
                        reason = apply_error
                        accepted = False
                        # Benign races (row already moved/deleted) are skips;
                        # only an actual write failure is an error.
                        if apply_error.startswith("update_failed:"):
                            errors += 1
                            apply_failed = True
                    else:
                        applied += 1
                        if row.status == BusinessStatus.APPROVED:
                            applied_approved = True

                if accepted:
                    if args.yes:
                        decision = "applied"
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
                record = _record(
                    row=row,
                    decision=decision,
                    reason=reason,
                    suggestion=suggestion,
                    margin=margin,
                    result=result,
                )
                record["accepted"] = accepted
                record["elapsed_ms"] = elapsed_ms
                if health_detail is not None:
                    record["laya_health"] = health_detail
                if report_file is not None:
                    report_file.write(json.dumps(record, ensure_ascii=False) + "\n")
                    report_file.flush()

                if not args.quiet:
                    if suggestion is not None and suggestion.get("subcategory"):
                        category_name = suggestion["category"]["name"]
                        subcategory_name = suggestion["subcategory"]["name"]
                        confidence = float(
                            suggestion.get("subcategory_confidence") or 0.0
                        )
                        suffix = f" ({reason})" if not accepted else ""
                        print(
                            f"[{index}/{total}] {decision.upper():11} "
                            f"{row.name} -> {category_name} / {subcategory_name} "
                            f"(sub_conf={confidence:.3f}, "
                            f"margin={'-' if margin is None else f'{margin:.3f}'})"
                            f"{suffix}"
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
        f"skipped={skipped} errors={errors} unavailable={unavailable_count}"
    )
    if processed and unavailable_count == processed:
        print(
            "warning: every processed row got 'unavailable' from Laya; "
            "the model is not answering",
            file=sys.stderr,
        )
    if args.report:
        print(f"report: {args.report}")
    if not args.yes:
        print("dry run: nothing changed (pass --yes to apply)")
    elif map_flushed:
        print(
            "map cache flush requested; the next map request rebuilds the snapshot"
        )
    return 1 if errors or aborted or (processed and unavailable_count == processed) else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="reassign-other-category-with-laya",
        description=(
            "Use Laya to move businesses out of «سایر» into a confident "
            "subcategory; skip everything else."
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
        "--min-subcategory-confidence",
        type=float,
        default=DEFAULT_MIN_SUBCATEGORY_CONFIDENCE,
        help=(
            "minimum Laya subcategory probability to move a row "
            f"(default {DEFAULT_MIN_SUBCATEGORY_CONFIDENCE})"
        ),
    )
    parser.add_argument(
        "--min-margin",
        type=float,
        default=DEFAULT_MIN_MARGIN,
        help=(
            "minimum top-vs-runner-up subcategory probability gap when a "
            f"runner-up exists (default {DEFAULT_MIN_MARGIN})"
        ),
    )
    parser.add_argument(
        "--no-rules",
        action="store_false",
        dest="rules_enabled",
        help=(
            "disable the Persian alias layer and use raw Laya decisions "
            "(default follows LAYA_RULES_ENABLED)"
        ),
    )
    parser.add_argument(
        "--force-laya",
        action="store_true",
        help="treat Laya as enabled for this run even if LAYA_ENABLED is false",
    )
    parser.add_argument(
        "--laya-base-url",
        default=None,
        help="override LAYA_BASE_URL for this run (e.g. http://laya:8000)",
    )
    parser.add_argument(
        "--laya-api-key",
        default=None,
        help="override LAYA_API_KEY for this run",
    )
    parser.add_argument(
        "--laya-model",
        default=None,
        help="override LAYA_MODEL for this run (default: multilingual)",
    )
    parser.add_argument(
        "--laya-timeout",
        type=float,
        default=None,
        help=(
            "override LAYA_TIMEOUT_SECONDS for this run; raise it if slow CPU "
            "inference makes calls time out"
        ),
    )
    parser.add_argument(
        "--skip-health-check",
        action="store_true",
        help=(
            "skip the startup check that the configured checkpoint is resident "
            "(not recommended for a long batch)"
        ),
    )
    parser.add_argument(
        "--delay-seconds",
        type=float,
        default=DEFAULT_DELAY_SECONDS,
        help=(
            "wait this long between businesses "
            f"(default {DEFAULT_DELAY_SECONDS}); 0 disables it"
        ),
    )
    parser.add_argument(
        "--retry-unavailable",
        type=int,
        default=DEFAULT_RETRY_UNAVAILABLE,
        help=(
            "retry a transient 'unavailable' answer this many times before "
            f"counting it (default {DEFAULT_RETRY_UNAVAILABLE})"
        ),
    )
    parser.add_argument(
        "--retry-delay-seconds",
        type=float,
        default=DEFAULT_RETRY_DELAY_SECONDS,
        help=(
            "wait this long before each retry "
            f"(default {DEFAULT_RETRY_DELAY_SECONDS})"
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
        help="suppress per-row output; the summary and warnings still print",
    )
    parser.add_argument(
        "--max-unavailable",
        type=int,
        default=5,
        help="abort after this many consecutive 'unavailable' answers (default 5)",
    )
    parser.add_argument(
        "--max-errors",
        type=int,
        default=20,
        help="abort after this many unexpected errors (default 20)",
    )
    parser.set_defaults(rules_enabled=None)
    args = parser.parse_args(argv)
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be at least 1")
    if args.offset < 0:
        parser.error("--offset must be non-negative")
    if args.max_unavailable < 1:
        parser.error("--max-unavailable must be at least 1")
    if args.max_errors < 1:
        parser.error("--max-errors must be at least 1")
    if args.retry_unavailable < 0:
        parser.error("--retry-unavailable must be 0 or more")
    if args.delay_seconds < 0 or args.retry_delay_seconds < 0:
        parser.error("delay values must be 0 or more")
    if args.laya_timeout is not None and args.laya_timeout <= 0:
        parser.error("--laya-timeout must be greater than 0")
    return asyncio.run(run(args))


if __name__ == "__main__":
    raise SystemExit(main())
