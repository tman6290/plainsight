# Both front ends as static builds behind nginx. Build from the repo root:
#   docker compose build web
# Base images pinned by digest (S9.4): node:24-slim and
# nginxinc/nginx-unprivileged:stable-alpine on 2 Dec 2026.
FROM node:24-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS build

WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/observer/package.json apps/observer/package.json
COPY apps/dashboard/package.json apps/dashboard/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --workspace @plainsight/observer --workspace @plainsight/dashboard \
    --workspace @plainsight/shared

COPY packages/shared packages/shared
COPY apps/observer apps/observer
COPY apps/dashboard apps/dashboard
# Where the dashboard's invite links point. Empty serves a laptop, where the
# dashboard on port 5174 points at the observer app on 5173. A host that gives
# each app its own name sets the observer app's origin here, for example
# https://observer.example.org (deploy/azure).
ARG OBSERVER_ORIGIN=""
RUN VITE_OBSERVER_ORIGIN="${OBSERVER_ORIGIN}" \
    npm run build --workspace @plainsight/observer --workspace @plainsight/dashboard

# The nginx configuration, with the security headers taken from the same
# function the Vite servers use (packages/shared/src/headers.ts).
# HSTS=true adds Strict-Transport-Security, for a host that serves HTTPS.
# TRUSTED_PROXY names the one address (or range) of a TLS proxy in front, whose
# X-Forwarded-For nginx believes for its limits per client. Empty trusts none.
ARG HSTS=false
ARG TRUSTED_PROXY=""
COPY deploy/web/render-nginx.mjs deploy/web/render-nginx.mjs
RUN PLAINSIGHT_HSTS=${HSTS} PLAINSIGHT_TRUSTED_PROXY="${TRUSTED_PROXY}" \
    node deploy/web/render-nginx.mjs /app/nginx.conf

# Runs as a user with no privileges (uid 101) and listens on 8080 and 8081.
FROM nginxinc/nginx-unprivileged:stable-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
COPY --from=build /app/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/apps/observer/dist /srv/observer
COPY --from=build /app/apps/dashboard/dist /srv/dashboard
EXPOSE 8080 8081
