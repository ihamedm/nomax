FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DEFAULT_TIMEOUT=60 \
    PIP_RETRIES=5

COPY pyproject.toml ./

# psql/pg_dump power the superadmin database backup dashboard. Keep this
# layer before the source copy so normal code changes don't reinstall it.
RUN set -eux; \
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
