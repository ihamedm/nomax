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

### Re-categorize businesses stuck in «سایر»

Finds every non-deleted business whose category is «سایر» and classifies it by
**only the business title** (imported rows usually have no description). It runs
the same Persian alias layer as the add-business wizard and the admin «تست
پیشنهاد دسته» modal — same taxonomy, same normalization, same thresholds — so
Laya does not need to be running. Rows the alias layer is unsure about stay in
«سایر».

Most imported titles have no rule for the *subcategory* (e.g. «سالن زیبایی
مقدم» matches the beauty category but no subcategory), so a rule miss falls
through to the local embedding model — the same second chance the wizard takes.
Those rows are medium confidence; review the dry-run report first. Pass
`--no-embeddings` for a deterministic, rules-only run.

Always run the dry run first and inspect the JSONL report.

```bash
docker compose -f docker-compose.prod.yml cp \
  scripts/reassign_other_category.py api:/tmp/

# Dry run: classify a small batch, change nothing
docker compose -f docker-compose.prod.yml exec api \
  python /tmp/reassign_other_category.py \
    --limit 20 --report /tmp/other-reassign-dry.jsonl

# Rules only, no model
docker compose -f docker-compose.prod.yml exec api \
  python /tmp/reassign_other_category.py \
    --limit 20 --no-embeddings --report /tmp/other-reassign-rules.jsonl

# Apply, keeping a separate audit report
docker compose -f docker-compose.prod.yml exec api \
  python /tmp/reassign_other_category.py \
    --yes --report /tmp/other-reassign-apply.jsonl

# Copy the report out of the container for review
docker compose -f docker-compose.prod.yml cp \
  api:/tmp/other-reassign-apply.jsonl ./other-reassign-apply.jsonl
```

Useful options: `--status approved` to limit the batch, `--offset` to sample a
later slice in a dry run, `--name` to debug a single business, `--no-embeddings`
to disable the local model, and `--max-errors` to stop a broken batch. For the
full
apply, run without `--limit`: accepted rows leave «سایر», while skipped rows
remain and are re-checked on the next full run. The script skips rows with
pending owner changes unless `--include-pending` is passed. Each report line
names the stage that declined (`no_category_rule`, `no_subcategory_rule`, ...)
and its scores, plus `source` (`rules` / `rules+embeddings` / `embeddings`), so
you can extend the aliases in
`backend/app/services/category_suggestions.py` and re-run. It does not rewrite
tags; use the CMS subcategory tag-sync action afterwards if you want the new
subcategory's standard tags attached.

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
