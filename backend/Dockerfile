FROM python:3.12-slim

# Builds on Iranian VPSes often fail when deb.debian.org is unreachable. Rewrite
# APT sources to ArvanCloud's Iranian mirror by default; override APT_MIRROR at
# build time if your network needs a different mirror.
ARG APT_MIRROR=http://mirror.arvancloud.ir

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DEFAULT_TIMEOUT=60 \
    PIP_RETRIES=5

COPY pyproject.toml ./

# psql/pg_dump power the superadmin database backup dashboard. Keep this
# layer before the source copy so normal code changes don't reinstall it.
RUN set -eux; \
    for sources in /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do \
        [ -f "$sources" ] || continue; \
        sed -i -E \
            -e "s|https?://deb.debian.org/debian|${APT_MIRROR}/debian|g" \
            -e "s|https?://security.debian.org/debian-security|${APT_MIRROR}/debian-security|g" \
            -e "s|https?://archive.ubuntu.com/ubuntu|${APT_MIRROR}/ubuntu|g" \
            -e "s|https?://security.ubuntu.com/ubuntu|${APT_MIRROR}/ubuntu|g" \
            "$sources"; \
    done; \
    APT_OPTS="-o Acquire::Retries=3 -o Acquire::http::Timeout=30 -o Acquire::http::Pipeline-Depth=0"; \
    apt-get $APT_OPTS update; \
    apt-get $APT_OPTS install -y --no-install-recommends postgresql-client; \
    rm -rf /var/lib/apt/lists/*

COPY app ./app
COPY alembic ./alembic
COPY alembic.ini ./

RUN --mount=type=cache,target=/root/.cache/pip \
    pip install .

EXPOSE 8001

CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8001"]
