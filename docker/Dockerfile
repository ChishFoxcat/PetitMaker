#
# A self-hosted PetitMaker deployment: the site is built once per identity and served as static
# files. Stages:
#   deps   the locked dependency tree
#   audit  production dependency advisories, which fail the build
#   build  tsc, Vite, then the generated legal pages in release mode
#   prod   nginx serving the build, non-root
#   dev    the Vite development server over a source mount
#
# Build a site (every PETIT_SITE_* default is what the project's own sites use, so a build must at
# least name its origin; a mainland build must also name its filing):
#   docker build --network host -f docker/Dockerfile --target prod \
#     --build-arg PETIT_TARGET=global \
#     --build-arg PETIT_SITE_ORIGIN=https://maps.example.org .
#
# `--network host` is what the audit stage needs: BuildKit's own network cannot post to the advisory
# endpoint behind a proxying resolver, and a gate that silently skipped itself would be no gate.
#
# There is no `# syntax=` pin: the file uses only cache mounts and the automatic platform arguments,
# and a frontend image fetched at every build is one more request that can fail before the build.
#
# The base images are pinned by the digest of their multi-architecture index. Moving a pin is a
# deliberate change: pull the new tag, then replace the digest here.

ARG NODE_IMAGE=node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.29-alpine@sha256:0c79d56aee561a1d81c63f00eee5fb5fe29279560cdc55e91425133104c7fbe6

# Node runs on the build machine's own architecture, never under emulation: the build output is
# platform-independent, and a cross-architecture V8 or a native binding can fault (SIGILL) inside
# QEMU. The prod stage below still resolves to the target platform, so an arm64 image is an arm64
# nginx holding the same files.
FROM --platform=${BUILDPLATFORM} ${NODE_IMAGE} AS deps
WORKDIR /app
ENV npm_config_update_notifier=false npm_config_fund=false
# `--ignore-scripts` is what npm 12 already does by default here: the four packages that carry an
# install script (core-js, fsevents, protobufjs, tesseract.js) need none of them to build or run.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts --no-audit --no-fund

FROM deps AS audit
# What the browser receives is the production tree, so those are the advisories that gate a build.
# A reported advisory fails it; a registry that cannot answer is retried, because a network failure
# is neither evidence of a clean tree nor a reason to ship one unexamined.
RUN set -eu; \
    export npm_config_fetch_retries=5 npm_config_fetch_retry_mintimeout=1000 npm_config_fetch_retry_maxtimeout=20000; \
    attempt=1; delay=2; \
    while [ "$attempt" -le 6 ]; do \
        if out=$(npm audit --omit=dev --audit-level=high 2>&1); then printf '%s\n' "$out"; exit 0; fi; \
        printf '%s\n' "$out"; \
        printf '%s' "$out" | grep -qE 'audit endpoint returned an error|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket disconnected|network socket' || exit 1; \
        echo "audit registry unreachable (attempt $attempt); retrying in ${delay}s" >&2; \
        sleep "$delay"; attempt=$((attempt + 1)); delay=$((delay * 2)); \
    done; \
    echo "the advisory endpoint is unreachable, so this build cannot vouch for the tree: rerun with --network host" >&2; \
    exit 1

FROM audit AS build
ARG PETIT_TARGET=global
ARG PETIT_SITE_ORIGIN=""
ARG PETIT_SITE_LEGACY_ORIGINS=""
ARG PETIT_SITE_OPERATOR_EN=""
ARG PETIT_SITE_OPERATOR_ZH=""
ARG PETIT_SITE_PRIVACY_EMAIL=""
ARG PETIT_SITE_SECURITY_EMAIL=""
ARG PETIT_SITE_QQ=""
ARG PETIT_SITE_HOST_NETWORK_EN=""
ARG PETIT_SITE_HOST_NETWORK_ZH=""
ARG PETIT_SITE_EDGE_DELIVERY_EN=""
ARG PETIT_SITE_EDGE_DELIVERY_ZH=""
ARG PETIT_SITE_ICP_NUMBER=""
ARG PETIT_SITE_ICP_URL=""
ARG PETIT_SITE_PSB_NUMBER=""
ARG PETIT_SITE_PSB_URL=""
# Vite reads these through both its define and the Node generators that run after it, so they are
# environment variables for the whole stage, not arguments to one command.
ENV PETIT_TARGET=${PETIT_TARGET} \
    PETIT_SITE_ORIGIN=${PETIT_SITE_ORIGIN} \
    PETIT_SITE_LEGACY_ORIGINS=${PETIT_SITE_LEGACY_ORIGINS} \
    PETIT_SITE_OPERATOR_EN=${PETIT_SITE_OPERATOR_EN} \
    PETIT_SITE_OPERATOR_ZH=${PETIT_SITE_OPERATOR_ZH} \
    PETIT_SITE_PRIVACY_EMAIL=${PETIT_SITE_PRIVACY_EMAIL} \
    PETIT_SITE_SECURITY_EMAIL=${PETIT_SITE_SECURITY_EMAIL} \
    PETIT_SITE_QQ=${PETIT_SITE_QQ} \
    PETIT_SITE_HOST_NETWORK_EN=${PETIT_SITE_HOST_NETWORK_EN} \
    PETIT_SITE_HOST_NETWORK_ZH=${PETIT_SITE_HOST_NETWORK_ZH} \
    PETIT_SITE_EDGE_DELIVERY_EN=${PETIT_SITE_EDGE_DELIVERY_EN} \
    PETIT_SITE_EDGE_DELIVERY_ZH=${PETIT_SITE_EDGE_DELIVERY_ZH} \
    PETIT_SITE_ICP_NUMBER=${PETIT_SITE_ICP_NUMBER} \
    PETIT_SITE_ICP_URL=${PETIT_SITE_ICP_URL} \
    PETIT_SITE_PSB_NUMBER=${PETIT_SITE_PSB_NUMBER} \
    PETIT_SITE_PSB_URL=${PETIT_SITE_PSB_URL}
COPY . .
# An image that names no origin would ship a site whose canonical URL, sitemap and legal pages
# describe the project's own deployment.
RUN test -n "${PETIT_SITE_ORIGIN}" || \
    { echo "PETIT_SITE_ORIGIN is required: name the https origin this image is served from." >&2; exit 1; }
RUN ./node_modules/.bin/tsc -p tsconfig.json \
 && ./node_modules/.bin/vite build \
 && PETIT_RELEASE=1 ./node_modules/.bin/vite-node scripts/build-legal-pages.mts

FROM ${NGINX_IMAGE} AS prod
# `COPY --from` crosses architectures: the files were built once, on the build platform.
# The image's own main configuration is replaced: it logs to files this user cannot write, and this
# deployment decides its own log, pid and temporary paths.
COPY docker/nginx/nginx.conf /etc/nginx/nginx.conf
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY docker/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 15

FROM deps AS dev
# Inherits the build platform, so a developer's container runs native code too.
USER root
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules /app/node_modules
COPY --chown=node:node . .
# The copies carry their own ownership, but the directories they land in were made by root.
RUN chown node:node /app /app/node_modules
USER node
EXPOSE 5173
CMD ["npx", "vite", "--host", "0.0.0.0", "--port", "5173", "--strictPort"]
