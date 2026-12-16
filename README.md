# NOMAX

Iranian local business & services marketplace (B2B2C), starting with Behbahan.

NOMAX is implemented through the v1 scope: OTP auth + RBAC, catalog and
PostGIS search, business onboarding, reviews, the anonymous quote flow with
multi-wave owner dispatch and retries, notifications, permission-scoped admin,
and Docker/production deploy.

- **User dashboard:** <http://localhost:8080/me> (Docker) or <http://localhost:5175/me> (Vite dev)
- **Quote flow:** <http://localhost:8080/quote/new> for the 3-step request form and <http://localhost:8080/quote/mine> for countdowns, offer comparison, acceptance and history.
- **Account tabs:** home, my business, customers (new requests / accepted customers / archive), quotes, and saved bookmarks.
- **Admin dashboard:** <http://localhost:8080/admin> (Docker) or <http://localhost:5175/admin> (Vite dev)
- **Analytics dashboard:** <http://localhost:8080/admin/analytics> (General / Quotes / Market / Businesses / Map / Logs tabs; requires `stats.read`)
- **S3 file manager:** <http://localhost:8080/admin/files> (requires `storage.manage` and Arvan S3 credentials; disabled in the default local stack; files can be copied as public or temporary private links)
- **Database backups:** <http://localhost:8080/admin/backups> (superadmin only; gzip-compressed SQL backups, automatic 03:00 Tehran dump, local volume archive in development / private Arvan S3 archive in production with 30-version retention, restore with automatic safety backup)
- **Theme:** light/dark switch in the app drawer (and admin header); the choice is saved locally.
- Current status and next phase: [`docs/roadmap-status.md`](docs/roadmap-status.md)
- Periodic update checklist: [`docs/update-checklist.md`](docs/update-checklist.md)
- Provider decisions: [`docs/adr/0001-provider-boundaries.md`](docs/adr/0001-provider-boundaries.md)
- Auth/RBAC decisions: [`docs/adr/0002-auth-rbac-dev-otp.md`](docs/adr/0002-auth-rbac-dev-otp.md)

## Stack

- **Backend:** FastAPI, async SQLAlchemy 2.1, PostgreSQL + PostGIS, Redis, Alembic
- **Frontend:** React 19, TypeScript, Vite, Tailwind, local Vazirmatn
- **SMS/OTP:** Mellipayamak shared-service pattern in production; console + admin
  dashboard in development
- **Storage:** local uploads/backups volumes in development; optional ArvanCloud S3 (S3-compatible) in production; dashboard file manager when S3 is configured
- **Push:** native Android via an Iranian provider; **no web push / VAPID**
- **Maps:** Iranian provider (Phase 2)
- **Jobs:** Redis Streams message broker + Postgres durable schedule/outbox; `app.worker` handles quote retries and the daily database backup

## Local setup

Requirements: Python 3.11+, Node 22.22.2+ (Node 24 LTS recommended), Docker + Docker Compose.

```bash
# 1. Postgres (PostGIS) + Redis on 5433 / 6380
docker compose up -d

# No object-storage credentials are needed for local Docker. Uploads and
# backups stay in the nomax_uploads / nomax_backups volumes, and S3_* values
# in .env are deliberately ignored by docker-compose.yml.

# 2. Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env

# 3. Schema + catalog (idempotent)
alembic upgrade head
python3 -m app.cli seed-categories

# 4. Bootstrap the first superadmin
python3 -m app.cli create-superadmin --phone 09123456789 --name "Super Admin"

# 5. Run the API
python3 -m uvicorn app.main:app --reload --port 8001
```

In a second terminal:

```bash
cd frontend
npm install
cp .env.example .env   # optional; the Vite proxy works with empty values
npm run dev            # http://localhost:5175
```

API docs: <http://localhost:8001/docs>
Readiness: <http://localhost:8001/ready> (checks Postgres + Redis)

### Full Docker stack

```bash
docker compose up -d --build        # db, redis, api (:8002), worker, web (:8080)
docker compose ps                   # wait for api/db/redis to show (healthy)

# Bootstrap the first superadmin inside the API container
docker compose exec api python -m app.cli create-superadmin \
  --phone 09123456789 --name "Super Admin"
```

`VITE_NESHAN_MAP_KEY` is compiled into the web bundle. After changing it in
`.env`, rebuild that image (`docker compose up -d --build web`); restarting the
container alone keeps the old bundle. Maps use OpenStreetMap + Leaflet by
default; set `VITE_MAP_PROVIDER=neshan` (with a key) to switch back.

Then sign in at <http://localhost:8080/login> with that phone number. In local
development the OTP is shown on the login screen; a superadmin can also inspect
live codes at <http://localhost:8080/admin/dev-otps>.

### Dashboards

| Area | URL | Access |
| --- | --- | --- |
| App home | `/` | sticky header, hero search, 3-column categories, new/most-visited carousels, ad slots, mobile bottom nav |
| Dedicated search | `/search` | 450ms debounced results, autofocus, clear action, filters, map with business-bottom-card, trending searches |
| User dashboard | `/me` | any signed-in user; one grouped account surface with live counts, role-aware shortcuts, owner/business details, notifications with unread badges and analytics; owners also get `/me/reviews` for pending/private/approved reviews, owner moderation and replies |
| Quote request | `/quote/new` | 3-step form with close action, category sheet inline search and Neshan map picker; urgent requests expire after 2 hours |
| My quotes | `/quote/mine` | active request countdown, offer count/comparison, acceptance with phone reveal, cancel and history |
| Owner customers | `/me/customers` | new received requests, offer sheet (price/unit/brand/message), accepted customers with contact, archive |
| Admin dashboard | `/admin` | `admin` with assigned permissions, or `superadmin` |
| Analytics dashboard | `/admin/analytics` | `stats.read`; general growth, quote funnel/timings, market supply-demand, sortable business performance, colored market map and paginated event logs |
| Admin users & permissions | `/admin/users` | superadmin only |
| Business management | `/admin/businesses` | `business.read` + create/update/delete/approve; filterable paginated table, details, add/edit/delete |
| Review moderation | `/admin/reviews` | `review.read` / `review.moderate`; all non-private reviews with business/status filters, search, pagination and approve/decline |
| Quote dashboard | `/admin/quotes` | `quote.read` / `quote.manage`; stats, filters, search, dispatch waves, manual owner assignment, force-next-wave, detail and cancellation |
| Messages & announcements | `/admin/notifications` | `notification.manage`; in-app messages to all users, owners, customers or one receiver |
| Categories & subcategories | `/admin/categories` | `category.read` / `category.manage`; paginated categories, a per-category subcategory list, an SVG icon picker (Tabler library + custom pasted icons), and a tag sheet with bulk add, visibility toggle (max 6 shown in the wizard), inline delete and business sync |
| Tags | `/admin/tags` | `category.read` / `category.manage`; paginated CRUD over the tags assigned to businesses |
| Banners & ads | `/admin/ads` | `ad.manage`; shared modular data table + CRUD |
| Settings | `/admin/settings` | `admin.settings.manage`; trending search terms and the quote dispatch strategy (`?tab=dispatch`) |
| All remaining models | `/admin/data` | superadmin only; generic paginated CRUD over remaining tables |
| Database backup & restore | `/admin/backups` | superadmin only; create/list/download/delete gzip-compressed SQL backups, automatic daily dump, local volume archive in development / private Arvan S3 archive in production (last 30), upload `.sql`/`.sql.gz` or select a backup and restore it with a safety snapshot |
| Dev OTP viewer | `/admin/dev-otps` | superadmin, non-production only |

The analytics dashboard reads from two purpose-built event tables:
`search_logs` captures first-page searches (query, inferred category, result
count) and `quote_deliveries` captures each quote/business dispatch with an
optional `seen_at`; quote acceptance time is stored on the request. The
dashboard reports by Tehran day/hour and never logs pagination requests as new
demand.

### Quote dispatch reliability

`quote_requests` is the durable dispatch schedule (`dispatch_round`,
`dispatch_status`, `next_dispatch_at`), `quote_deliveries` records every wave and
`quote_dispatch_runs` audits candidate counts and fallback reasons. A request
first targets a small batch of unique owners. If the wave produces no seen/offer
signal it expands to new owners; seen-without-offer expansion is configurable.
Candidates walk a ladder: exact subcategory within radius, category within
radius, expanded radius, then category-wide fallback. Quiet hours are evaluated
in `Asia/Tehran`.

The API writes the next retry to Postgres and wakes the worker through a Redis
Stream/sorted-set broker. The worker also scans due rows every few seconds, so a
lost Redis message cannot strand a quote. Strategy values are editable under
`/admin/settings?tab=dispatch`; the «راهنمای ارسال استعلام» button opens a
one-time guide with the full flow, decision rules, variable glossary and a
worked example. Admins can add owners manually or force the next wave from the
quote detail modal.

Every admin list is rendered through the shared
`frontend/src/features/admin/data-table.tsx` component, so density, pagination,
empty states and table layout changes apply to all lists at once. The dashboard
uses a compact scale (240px sidebar, 13px base type and 40px controls) so more
rows fit on laptop screens without affecting the customer-facing pages.

Auth-required actions and routes preserve where the user came from. Clicking
«ثبت نظر» while signed out opens a login prompt; `/login?next=…` returns to the
same business and reopens the review form automatically. The same mechanism
protects `/me/*`, `/admin/*`, quote pages, business creation/editing and saving
a business. Redirect targets are validated as same-origin paths.

A superadmin has unrestricted access to every module. To create a limited
admin, open `/admin/users`, click **«مدیر جدید»**, enter their phone number, then
select the permission codes for the modules they may access. Permissions are
enforced per endpoint with `require_permissions(...)`, and every role or
permission change is written to `admin_audit_logs`.

### Dev OTP flow

With `SMS_PROVIDER=console` (the default locally) OTPs are stored in Redis under
`dev:otp:{phone}` and the request response includes `dev_otp`. The login screen
auto-fills it, and a superadmin can inspect live codes at
`/admin/dev-otps` (API: `GET /api/v1/admin/dev/otps`).

Three guards keep this out of production:

1. the dev router is not mounted when `APP_ENV=production`;
2. `DEV_OTP_ENABLED` must be true;
3. the endpoint requires a superadmin token.

OTP request throttling is disabled in development by default
(`OTP_RATE_LIMIT_PER_HOUR=0` in `backend/.env.example` and
`docker-compose.yml`). Production keeps the built-in limit of 3 requests/hour;
set a positive value in `.env` to re-enable it locally.

### Forgot the seeded categories?

```bash
python3 -m app.cli seed-categories
```

The tree lives in `backend/app/db/seed_data/categories.json` — 18 categories and
188 subcategories extracted from the official NOMAX design, including the
standard service tags used later by search. Every row carries its icon as
self-contained SVG markup (Tabler); `scripts/apply_category_icons.py` rebuilds
those defaults, and the seed only replaces legacy emoji so dashboard picks win.

## Phase 0/1 API

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | public | liveness |
| GET | `/ready` | public | readiness (DB + Redis, 503 when degraded) |
| GET | `/api/v1/categories` | public | 18 categories with subcategory counts |
| POST | `/api/v1/categories/suggest` | authenticated | two-stage Laya category/subcategory suggestion; always degrades to an empty result |
| POST | `/api/v1/admin/categories/suggest/diagnose` | `category.read` | admin Laya diagnostics: health, rule/model scores, timings, probe and tuning hints |
| GET | `/api/v1/admin/icons` | `category.read` | custom SVG icons uploaded from the dashboard |
| POST | `/api/v1/admin/icons` | `category.manage` | store a pasted SVG icon (validated, script-free) |
| DELETE | `/api/v1/admin/icons/{id}` | `category.manage` | remove a custom icon; assigned categories keep their copy |
| GET | `/api/v1/categories/{id}/subcategories` | public | subcategories + standard tags |
| POST | `/api/v1/auth/otp/request` | public | send (or, in dev, return) an OTP |
| POST | `/api/v1/auth/otp/verify` | public | exchange OTP for access + refresh tokens |
| POST | `/api/v1/auth/refresh` | public | rotate refresh token (reuse revokes the family) |
| POST | `/api/v1/auth/logout` | public | revoke the refresh family |
| GET | `/api/v1/auth/me` | user | current profile |
| GET | `/api/v1/admin/me` | user | admin shell identity + `is_superadmin` |
| GET | `/api/v1/admin/permissions` | superadmin | permission catalog |
| GET | `/api/v1/admin/users` | superadmin | active users |
| POST | `/api/v1/admin/users` | superadmin | create a new admin by phone (audited) |
| PATCH | `/api/v1/admin/users/{id}/role` | superadmin | change role (audited) |
| PATCH | `/api/v1/admin/users/{id}/permissions` | superadmin | set per-admin permissions (audited) |
| GET | `/api/v1/admin/dev/otps` | superadmin (non-production) | live dev OTPs |
| GET | `/api/v1/admin/dev/otps/{phone}` | superadmin (non-production) | one live dev OTP |

## Roles & permissions

- `customer` — default; can search, quote and review.
- `owner` — customer with at least one business.
- `admin` — accesses only the codes in `users.permissions`.
- `superadmin` — everything; can create admins and change roles/permissions.

Granular permissions only apply to the `admin` role; a demoted admin loses
access even if the permission list is still stored. Permission codes live in
`backend/app/core/permissions.py`. Unknown codes are rejected with 422, and
every admin creation, role change, and permission change writes an
`admin_audit_logs` row. A superadmin cannot demote themselves.

## Health and operations

- `/health` — process liveness.
- `/ready` — `SELECT 1` + `redis.ping()`; returns `503` with per-dependency
  `checks` when something is down.
- `sms_logs` records every provider attempt (`sent` / `failed`).
- `admin_audit_logs` records role/permission changes.

## Tests

```bash
cd backend
python3 -m pytest -q --timeout=30     # 147 tests, SQLite + in-memory Redis
```

The frontend gate is:

```bash
cd frontend
npm run build                          # tsc --noEmit + vite build
npm test -- --run                      # 28 Vitest tests
```

Tests use a temporary SQLite database and an in-memory Redis fake, so no
services are needed. CI runs the backend suite plus a PostGIS migration check
(`.github/workflows/backend.yml`).

## Layout

```
backend/
  app/
    api/v1/      auth, categories, admin, health routers
    core/        config, security, deps, permissions, redis
    db/          Base, session, seed + seed_data/categories.json
    models/      User, AuditLog, Category, Subcategory, SmsLog
    schemas/     request/response models
    services/    auth, OTP, SMS provider
    cli.py       create-superadmin, seed-categories
  alembic/       single squashed baseline (0001) + env.py/script.py.mako
  tests/
frontend/
  src/
    app/         App, router, error boundary
    components/  ui primitives (button, input, badge, bottom sheet, toast)
    features/    auth, home, admin
    lib/         api client, tokens, digits, Jalali, format
    stores/      auth store
  public/fonts/  Vazirmatn woff2 + OFL license
docs/
  adr/           provider and auth decisions
  roadmap-status.md
docker-compose.yml
.github/workflows/backend.yml
```

## Migrations

`alembic/versions` holds a single squashed baseline (`0001_initial_schema.py`)
generated from `app/models`; the 23 development revisions it replaced remain in
git history. The ORM metadata is the source of truth:

```bash
cd backend
alembic upgrade head   # create or upgrade the schema
alembic check          # fail if models and database diverge (needs PostGIS)
```

Create new revisions with `alembic revision --autogenerate -m "..."`. The
PostGIS-only objects (extension, generated `businesses.geo` column, GIST index)
are added with raw SQL in the baseline and filtered in `alembic/env.py`, so
autogenerate leaves them alone. Databases created before the squash cannot be
upgraded and must be rebuilt; see `deploy/README.md`.

## Environment

Backend variables are documented in `backend/.env.example`; frontend variables
in `frontend/.env.example`. `MAX_BUSINESS_IMAGES` (default `6`) controls the
business gallery limit. SMS uses the console provider in development and the
Mellipayamak shared-service pattern in production: production **must** set
`SMS_PROVIDER=mellipayamak` plus `SMS_USERNAME`/`SMS_PASSWORD`/`SMS_OTP_BODY_ID`,
because the API never returns OTP codes when `APP_ENV=production` (a missing
provider means nobody can log in, not an open door). The default local Docker
stack ignores `S3_*` and `BACKUP_S3_*` values from `.env`: uploads and backups
stay in the mounted volumes, and `/ready` reports storage as `not_configured`.
Production (and running the backend outside Compose with S3 enabled) uses
ArvanCloud S3: fill `S3_ACCESS_KEY` and `S3_SECRET_KEY` in the production env
or backend `.env`; `/ready` reports S3 connectivity and the dashboard file
manager (`/admin/files`) needs the `storage.manage` permission.

Production deploy on an Ubuntu VPS behind ArvanCloud CDN, including DNS/TLS
ordering and CDN cache rules: [`docs/deploy-biznestly.md`](docs/deploy-biznestly.md).

Laya itself is **temporarily disabled** for the beta (local and production):
`LAYA_ENABLED=false` and the sidecar is stopped. Category suggestions still
run: the Persian rules and the local int8 embedding model answer on their own,
and the owner only sees the manual picker when both miss. `SUGGESTIONS_ENABLED`
is the master switch that turns suggestions off entirely. The Laya
implementation is kept for future development:

- The API does not install PyTorch; it talks HTTP to a separate `laya-serve`
  sidecar on `http://laya:8000`. The sidecar image is built from the upstream
  self-hosted source (`github.com/NandhaKishorM/laya`, pinned to `v0.5.7` via
  `LAYA_VERSION` in `deploy/laya/Dockerfile`), not from a hosted API.
- To re-enable: `docker compose --profile laya up -d` (first start downloads
  the multilingual checkpoint), set `LAYA_ENABLED=true`, then recreate the API.
- A small high-precision Persian alias layer resolves obvious
  categories/subcategories first; Laya decides the ambiguous remainder in two
  stages (one of the 17 real categories, then a subcategory inside it). Only
  high-confidence results are auto-selected. Disabled, down or uncertain → the
  owner sees the normal manual picker.
- Thresholds and the timeout live in the `LAYA_*` variables. Set
  `LAYA_RULES_ENABLED=false` to benchmark raw Laya without the Persian alias
  layer. Admins can open **دسته‌بندی‌ها → تست پیشنهاد دسته** to run one diagnostic
  request and see sidecar health, rule hits, raw Laya probabilities, threshold
  decisions, a direct model probe and tuning hints.

Database backups stay in the local `nomax_backups` volume by default. When S3
is configured (production), manual and automatic dumps are gzipped into
`S3_BUCKET_PRIVATE` (or `BACKUP_S3_BUCKET`) under `BACKUP_S3_PREFIX` and only
the newest `BACKUP_KEEP_REMOTE` (default 30) are kept. The worker creates the
automatic dump every day at `BACKUP_DAILY_HOUR:BACKUP_DAILY_MINUTE` in
`BACKUP_TIMEZONE` (03:00 Tehran by default) and catches up after a restart.
New local backups are created as `.sql.gz`; the same archive is copied to S3
when configured. Restore decompresses it to a temporary plain-SQL file, and
legacy `.sql` backups remain supported. Backups
are never exposed publicly.

User business images are processed before storage: the browser optionally
downscales large photos, then the API applies EXIF orientation, an optional
filter, the requested crop/anchor, JPEG compression and named variants
(`square`, `card`, `wide`, `thumb`). Files are stored under
`uploads/businesses/{user_id}/{YYYY}/{MM}/` rather than the upload root. Admin
file-manager uploads are stored raw and are not processed.

Business galleries support up to `MAX_BUSINESS_IMAGES` photos (default **6**,
set in `.env`/`backend/.env`). The owner wizard shows them in a 3×2 grid, can
upload multiple files, remove photos and pick the main image; the selected main
photo is copied to `businesses.profile_image_url` for cards/search, and the full
ordered gallery is available on the public business page as a swipeable
carousel; slides open a full-screen lightbox. The detail API also exposes the
owner name and phone for the owner card, and the call action falls back to that
number when the business phone is missing. The API exposes the configured
limit through `/me/businesses` so the form stays in sync.

> Never enable `DEV_OTP_ENABLED` in production. The router is still excluded by
> `APP_ENV`, but the flag is a second safety belt, not a feature toggle for prod.
