# Plain Sight API. Build from the repo root:
#   docker compose build api
# Base image pinned by digest (S9.4): node:24-slim on 2 Dec 2026.
FROM node:24-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f

# The API measures each recording with ffprobe (S3.3).
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/observer/package.json apps/observer/package.json
COPY apps/dashboard/package.json apps/dashboard/package.json
COPY packages/shared/package.json packages/shared/package.json
# From the lockfile, for the API and the shared package only (S9.1).
RUN npm ci --workspace @plainsight/api --workspace @plainsight/shared \
    && npm cache clean --force

COPY packages/shared packages/shared
COPY apps/api/src apps/api/src
COPY apps/api/tsconfig.json apps/api/tsconfig.json
COPY db/migrations db/migrations
# The organisers' fictional polling units and incident reports (CC BY 4.0).
COPY data/starter/polling_units_synthetic.csv data/starter/incident_reports_synthetic.csv data/starter/

# Recordings and the server signing key live on a volume, outside the code
# and outside any web root (S3.4, S4.7). The process runs as `node` (S9.4).
RUN mkdir -p /data/audio /data/keys \
    && chown -R node:node /data \
    && chmod 700 /data/keys
ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=4000 \
    AUDIO_DIR=/data/audio \
    SERVER_SIGNING_KEY_PATH=/data/keys/server-p256.pem

USER node
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "--import", "tsx", "src/server.ts"]
