#!/usr/bin/env bash
# Publish the category-suggestion embedding model to a server that cannot reach
# the Hugging Face CDN.
#
#   scripts/fetch-embedding-model.sh root@185.226.117.140 /root/embedding-cache
#
# The cache is built locally with the same model2vec version the API uses, then
# rsynced. Re-running is cheap: an existing local cache is reused.
set -euo pipefail

target="${1:?usage: $0 user@host /remote/dir}"
remote_dir="${2:-/root/embedding-cache}"
model="${EMBEDDINGS_MODEL:-minishlab/blink-multilingual-64M-int8}"

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
local_cache="$repo_root/.embedding-cache"

mkdir -p "$local_cache"
# FastEmbed/model2vec wheels are not published for every platform; build in Linux.
docker run --rm -v "$local_cache:/cache" -e HF_HUB_CACHE=/cache \
    -e EMBEDDINGS_CACHE_DIR=/cache -e EMBEDDINGS_MODEL="$model" \
    -v "$repo_root/backend:/app:ro" \
    python:3.12-slim sh -c '
        pip install -q --no-cache-dir model2vec numpy pydantic-settings
        cd /app && PYTHONPATH=/app python -c "
from app.services.category_embeddings import warm
raise SystemExit(0 if warm() else 1)
"
    '

echo "cache ready: $(du -sh "$local_cache" | cut -f1)"
ssh "$target" "mkdir -p '$remote_dir'"
rsync -az "$local_cache/" "$target:$remote_dir/"
echo "published to $target:$remote_dir"
