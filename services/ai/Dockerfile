# Plain Sight model service. Build from the repo root:
#   docker compose build ai
# CPU build by default. docker-compose.gpu.yml switches the PyTorch index and the mode.
# Base image pinned by digest (S9.4): python:3.12-slim on 2 Dec 2026.
FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

# S6.4: media decoding and the models run as a user with no privileges.
RUN useradd --create-home --uid 10001 ai \
    && mkdir -p /models /app \
    && chown ai:ai /models

WORKDIR /app
ARG TORCH_INDEX=https://download.pytorch.org/whl/cpu
COPY services/ai/requirements.txt /app/requirements.txt
# The wheels are large (the GPU build pulls several gigabytes). A cache mount
# keeps finished downloads between build attempts and stays out of the image;
# the longer timeout and extra retries ride out a slow or broken connection.
# pip checks each download against the hash its index publishes and stops on a
# mismatch: run the build again, and never switch the check off.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --retries 10 --timeout 60 torch==2.14.1 --index-url ${TORCH_INDEX} \
    && pip install --retries 10 --timeout 60 -r /app/requirements.txt

# The lists both languages share, the synthetic training reports, the service.
COPY packages/shared/data /app/packages/shared/data
COPY data/starter/incident_reports_synthetic.csv /app/data/starter/incident_reports_synthetic.csv
COPY services/ai/plainsight_ai /app/services/ai/plainsight_ai

ENV PLAINSIGHT_ROOT=/app \
    PLAINSIGHT_AI_HOST=0.0.0.0 \
    PLAINSIGHT_AI_PORT=8000 \
    HF_HOME=/models \
    HF_HUB_DISABLE_TELEMETRY=1 \
    PYTHONUNBUFFERED=1

USER ai
WORKDIR /app/services/ai
EXPOSE 8000
CMD ["python", "-m", "plainsight_ai"]
