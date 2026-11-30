# Running one-off scripts

These scripts import the `app` package and must run inside the API container
(working directory `/app`), not on the VPS host. Every script is dry-run by
default; pass `--yes` to write.

Run these commands from the repo root on the VPS.

## Production (`docker-compose.prod.yml`)

The compose project is `nomax-prod`, so target the service by name (`api`)
rather than a container name.

### Archive an owner's businesses

Owner phone defaults to `09123456789`; override with `--phone`. Archived
businesses are hidden from public listings and from the admin list unless the
`بایگانی` filter is selected.

```bash
# 1. Copy the script into the running API container
docker compose -f docker-compose.prod.yml cp scripts/set_owner_businesses_pending.py api:/tmp/

# 2. Dry run: shows how many businesses the owner has, changes nothing
docker compose -f docker-compose.prod.yml exec api \
  python /tmp/set_owner_businesses_pending.py

# 3. Apply: archive all of that owner's businesses
docker compose -f docker-compose.prod.yml exec api \
  python /tmp/set_owner_businesses_pending.py --yes

# Optional: another phone number
docker compose -f docker-compose.prod.yml exec api \
  python /tmp/set_owner_businesses_pending.py --phone 09120000000 --yes
```

To bring an archived business back, set its status to pending or approved
from the admin edit form (or use the archived filter in the admin list).

### Clear all business descriptions

```bash
docker compose -f docker-compose.prod.yml cp scripts/clear_business_descriptions.py api:/tmp/

docker compose -f docker-compose.prod.yml exec api \
  python /tmp/clear_business_descriptions.py          # dry run

docker compose -f docker-compose.prod.yml exec api \
  python /tmp/clear_business_descriptions.py --yes    # apply
```

### Re-categorize businesses stuck in «سایر» with Laya

Finds every non-deleted business whose category is «سایر» and asks Laya for a
subcategory using **only the business title** (imported rows usually have no
description). A row is moved only when the predicted subcategory is a real
subcategory and passes the confidence/margin checks; otherwise it stays in
«سایر».

Laya must be enabled for this run: start the `laya` profile and set
`LAYA_ENABLED=true`, or pass `--force-laya` (with `--laya-base-url` if needed).
Always run the dry run first and inspect the JSONL report.

Before processing rows the script checks `/health` and requires the configured
checkpoint to appear in its `loaded` list, so a cold or restarting sidecar
fails fast instead of returning `unavailable` for every row. The compose files
keep the model resident with `LAYA_PRELOAD=1` and
`LAYA_IDLE_UNLOAD_SECONDS=0`; `/health` status by itself is only liveness.

```bash
docker compose -f docker-compose.prod.yml cp \
  scripts/reassign_other_category_with_laya.py api:/tmp/

# If LAYA_ENABLED is false, add --force-laya to the commands below.

# Dry run: classify a small batch, change nothing
docker compose -f docker-compose.prod.yml exec api \
  python /tmp/reassign_other_category_with_laya.py \
    --limit 20 --report /tmp/other-reassign-dry.jsonl

# Apply, keeping a separate audit report
docker compose -f docker-compose.prod.yml exec api \
  python /tmp/reassign_other_category_with_laya.py \
    --yes --report /tmp/other-reassign-apply.jsonl

# Copy the report out of the container for review
docker compose -f docker-compose.prod.yml cp \
  api:/tmp/other-reassign-apply.jsonl ./other-reassign-apply.jsonl
```

Useful options: `--min-subcategory-confidence 0.65` to be stricter (default
0.55), `--min-margin 0.15` for a clearer winner (default 0.10), `--no-rules` for
raw Laya decisions, `--status approved` to limit the batch, and `--offset` to
sample a later slice in a dry run. `--delay-seconds` (default 0.25) spaces out
Laya calls, `--retry-unavailable` (default 2) retries transient failures with a
`--retry-delay-seconds` gap, and `--laya-timeout 20` raises the 8 second API
timeout when CPU inference is slow. Use `--skip-health-check` only when you
intentionally want to run against a cold sidecar. For the full apply, run without
`--limit`: accepted rows leave «سایر», while skipped rows remain and are
re-checked on the next full run. The script skips rows with pending owner
changes unless `--include-pending` is passed. It does not rewrite tags; use the
CMS subcategory tag-sync action afterwards if you want the new subcategory's
standard tags attached.

### Import Behbahan businesses

Needs the CSV/image bundle on the VPS. Copy it into the container first, then
run in batches (`--dry-run` first).

```bash
docker compose -f docker-compose.prod.yml cp scripts/import_behbahan_businesses.py api:/tmp/
docker compose -f docker-compose.prod.yml cp /path/to/import-data api:/tmp/import-data

docker compose -f docker-compose.prod.yml exec api \
  python /tmp/import_behbahan_businesses.py \
    --csv /tmp/import-data/businesses.csv \
    --root /tmp/import-data \
    --limit 10 --dry-run

docker compose -f docker-compose.prod.yml exec api \
  python /tmp/import_behbahan_businesses.py \
    --csv /tmp/import-data/businesses.csv \
    --root /tmp/import-data \
    --count 25
```

## Local (`docker-compose.yml`)

Same commands with the local compose file; the API container is `nomax-api`.

```bash
docker cp scripts/set_owner_businesses_pending.py nomax-api:/tmp/
docker exec nomax-api python /tmp/set_owner_businesses_pending.py
docker exec nomax-api python /tmp/set_owner_businesses_pending.py --yes

docker cp scripts/clear_business_descriptions.py nomax-api:/tmp/
docker exec nomax-api python /tmp/clear_business_descriptions.py
docker exec nomax-api python /tmp/clear_business_descriptions.py --yes
```

## After running

Scripts write straight to the database. To verify from the host:

```bash
docker compose -f docker-compose.prod.yml exec db \
  psql -U nomax -d nomax -c \
  "SELECT b.id, b.name, b.status
     FROM businesses b
     JOIN users u ON u.id = b.owner_id
    WHERE u.phone = '09123456789';"
```

`sync-env.sh` is a host-side helper for syncing `.env` values; it is not a
Python maintenance script. Run it directly on the VPS with `bash`.
