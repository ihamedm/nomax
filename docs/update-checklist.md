# Periodic update checklist

Use this before a release or once a month. Work through one section at a time
and verify after each; do not upgrade everything in one go. Production paths
below use `docker-compose.prod.yml` — use `docker-compose.yml` locally.

## 0. Safety before touching anything

- [ ] Working tree is clean: `git status --short`
- [ ] Fresh database backup exists (admin **Backups** page or `pg_dump`)
- [ ] Current versions are noted somewhere (see the stamp at the bottom)
- [ ] You can roll back: previous image tags / previous commit are still available

## 1. VPS / host packages

- [ ] See what would change: `apt-get update && apt-get -s upgrade`
- [ ] Apply security updates, then reboot only if kernel/libc changed
- [ ] ArvanCloud APT mirror is still in use on the host and in both Dockerfiles:
      `grep -R "mirror.arvancloud.ir" /etc/apt/sources.list* backend/Dockerfile deploy/laya/Dockerfile`

## 2. Docker base images and installed image packages

- [ ] Check for newer base tags: `python:3.12-slim`, `node:24-alpine`,
      `nginx:1.30.7-alpine`, `postgres/*`, `redis:*`
- [ ] Update tags/args in `backend/Dockerfile`, `frontend/Dockerfile`,
      `deploy/laya/Dockerfile`, and the compose files
- [ ] Keep `APT_MIRROR=http://mirror.arvancloud.ir` in the Debian-based images
- [ ] Validate and rebuild:
      ```bash
      docker build --check ./backend
      docker build --check ./deploy/laya
      docker compose -f docker-compose.prod.yml pull
      docker compose -f docker-compose.prod.yml up -d --build
      ```
- [ ] Remove dangling images only after the new stack is healthy: `docker image prune`

## 3. Backend Python libraries

- [ ] List outdated packages inside the running API container:
      `docker compose -f docker-compose.prod.yml exec api pip list --outdated`
- [ ] Bump intentional changes in `backend/pyproject.toml` (not everything blindly)
- [ ] Rebuild the backend image and run migrations:
      `docker compose -f docker-compose.prod.yml exec api alembic upgrade head`
- [ ] Smoke test: login, save one business, open the admin analytics page

## 4. Frontend npm libraries

- [ ] Check updates: `cd frontend && npm outdated`
- [ ] Bump `package.json` and refresh `package-lock.json` with `npm install`
- [ ] Verify: `npm ci && npm run build`
- [ ] Rebuild/restart the `web` service and check the site in a browser

## 5. Laya service and model

- [ ] Check the latest release: <https://github.com/NandhaKishorM/laya/releases/latest>
- [ ] Update `ARG LAYA_VERSION` in `deploy/laya/Dockerfile`
      (change `TORCH_VERSION` only if the new release requires it)
- [ ] Read the release notes for new environment variables; add them to both
      compose files if needed
- [ ] Rebuild the `laya` service and recreate the container
- [ ] Confirm the checkpoint is resident (not just liveness):
      ```bash
      docker compose -f docker-compose.prod.yml exec api python -c \
        "import httpx,os; h={'Authorization':'Bearer '+os.environ.get('LAYA_API_KEY','')}; \
         print(httpx.get('http://laya:8000/health',headers=h).json())"
      ```
      `loaded` must include `multilingual`.
- [ ] Run a small dry run of the re-categorisation script and inspect its report:
      ```bash
      python /tmp/reassign_other_category_with_laya.py \
        --limit 20 --report /tmp/other-reassign-check.jsonl
      ```
- [ ] Model weights (only when the checkpoint itself changed or you want a fresh
      revision): stop `laya`, remove **only** the `laya_models` volume, start it
      again and wait for preload. This forces a fresh Hugging Face download.
      ```bash
      docker compose -f docker-compose.prod.yml stop laya
      docker volume ls | grep laya_models          # e.g. nomax_laya_models
      docker volume rm nomax_laya_models           # use the exact name shown
      docker compose -f docker-compose.prod.yml start laya
      ```
      Do **not** use `down --volumes` in production — it would delete the
      database and backup volumes too.

## 6. Config, migrations and caches

- [ ] `docker compose -f docker-compose.prod.yml config` still parses
- [ ] New env vars documented in `.env.prod` / deployment docs (never committed)
- [ ] `alembic upgrade head` succeeded
- [ ] Flush the map cache if categories/subcategories changed (or restart `api`)

## 7. Final verification

- [ ] `docker compose -f docker-compose.prod.yml ps` — all services healthy
- [ ] `docker compose -f docker-compose.prod.yml logs --tail=200 <service>` — no new errors
- [ ] One public page, one admin page, one Laya suggestion work
- [ ] Note the date and versions below

## Version stamp (fill in after an update)

| Item | Before | After | Date |
|---|---|---|---|
| Laya (`ARG LAYA_VERSION`) | | | |
| Torch (`ARG TORCH_VERSION`) | | | |
| Python base image | | | |
| Node / Nginx base images | | | |
| Backend key libraries | | | |
| Frontend key libraries | | | |
| Laya model revision (`/health` → `revisions`) | | | |
