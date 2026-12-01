# Laya is kept in its own image so the API and worker never install PyTorch.
# Built from the upstream self-hosted source (github.com/NandhaKishorM/laya) at
# a pinned release instead of the published wheel, so this deployment runs its
# own copy of the decision engine. LAYA_PRELOAD=1 builds the checkpoint at
# startup and LAYA_IDLE_UNLOAD_SECONDS=0 keeps it resident between calls; the
# weights are cached in /data/huggingface.
FROM python:3.12-slim

ARG LAYA_VERSION=v0.5.7
ARG TORCH_VERSION=2.14.0
# Keep APT sources on ArvanCloud so any future apt-get install also works from
# an Iranian VPS. Override APT_MIRROR at build time if needed.
ARG APT_MIRROR=http://mirror.arvancloud.ir

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DEFAULT_TIMEOUT=180 \
    PIP_RETRIES=10 \
    HF_HOME=/data/huggingface \
    LAYA_HOST=0.0.0.0 \
    LAYA_PORT=8000 \
    LAYA_DEVICE=cpu \
    LAYA_PRELOAD=1 \
    LAYA_MODELS=multilingual \
    LAYA_DEFAULT_MODEL=multilingual \
    LAYA_MAX_LOADED=1 \
    LAYA_THREADS=2 \
    LAYA_IDLE_UNLOAD_SECONDS=0

RUN set -eux; \
    for sources in /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do \
        [ -f "$sources" ] || continue; \
        sed -i -E \
            -e "s|https?://deb.debian.org/debian|${APT_MIRROR}/debian|g" \
            -e "s|https?://security.debian.org/debian-security|${APT_MIRROR}/debian-security|g" \
            -e "s|https?://archive.ubuntu.com/ubuntu|${APT_MIRROR}/ubuntu|g" \
            -e "s|https?://security.ubuntu.com/ubuntu|${APT_MIRROR}/ubuntu|g" \
            "$sources"; \
    done

# CPU-only torch keeps the image much smaller than the default Linux wheel,
# which bundles CUDA. Laya's own dependencies (transformers 5.x, vegaml 0.20+,
# torch 2.14) are resolved by the source install below.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install "torch==${TORCH_VERSION}" --index-url https://download.pytorch.org/whl/cpu \
    && pip install "laya[serve] @ https://github.com/NandhaKishorM/laya/archive/refs/tags/${LAYA_VERSION}.tar.gz"

# Optional: bake the checkpoint from ModelScope (modelscope.cn) at build time so
# the running container never has to reach huggingface.co, which times out from
# Iran. Build with MODELSCOPE_MODEL=multilingual and run with
# HF_HUB_OFFLINE=1; a fresh laya_models volume then seeds itself from the image
# (Docker only seeds a volume while it is empty).
ARG MODELSCOPE_MODEL=
ARG MODELSCOPE_REVISION=master
RUN set -eux; \
    [ -n "$MODELSCOPE_MODEL" ] || exit 0; \
    python -c "import urllib.request;urllib.request.urlretrieve('https://raw.githubusercontent.com/NandhaKishorM/laya/${LAYA_VERSION}/docker/prefetch_modelscope.py', '/tmp/prefetch_modelscope.py')"; \
    python /tmp/prefetch_modelscope.py --model "$MODELSCOPE_MODEL" --revision "$MODELSCOPE_REVISION" --cache-dir "$HF_HOME/hub"; \
    rm -f /tmp/prefetch_modelscope.py

RUN mkdir -p /data/huggingface
VOLUME ["/data/huggingface"]

EXPOSE 8000

CMD ["laya-serve"]
