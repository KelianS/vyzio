FROM node:24-alpine@sha256:a34ab6d7f6f4813f4d0c5469d74685604b962fbdbf5793a7bc7b4998ecb867c8 AS build
WORKDIR /app

RUN corepack enable pnpm

COPY src/dashboard/package.json src/dashboard/pnpm-lock.yaml src/dashboard/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY src/dashboard/ .
RUN pnpm build

FROM nginxinc/nginx-unprivileged:alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e AS runtime

# The revision is the one thing an operator cannot recover from the image otherwise: a version tag
# is a name someone chose, a commit is what actually built. Defaults keep a local build working.
ARG VYZIO_VERSION=0.0.0-dev
ARG VYZIO_REVISION=unknown
LABEL org.opencontainers.image.title="Vyzio dashboard"
LABEL org.opencontainers.image.description="Privacy-first home video surveillance with local AI: web interface."
LABEL org.opencontainers.image.url="https://github.com/KelianS/vyzio"
LABEL org.opencontainers.image.source="https://github.com/KelianS/vyzio"
LABEL org.opencontainers.image.licenses="AGPL-3.0-only"
LABEL org.opencontainers.image.version="${VYZIO_VERSION}"
LABEL org.opencontainers.image.revision="${VYZIO_REVISION}"

# Root only for the command below, back to the image's own user right after.
# curl: dropped with its dependency chain. Nothing here calls it, the healthcheck uses busybox
# wget, and a package that is not shipped never needs patching again.
# The base lags these Alpine security fixes: upgrade them alone, drop each once its digest carries it.
USER root
RUN apk del curl \
	&& apk add --no-cache --upgrade brotli-libs busybox busybox-binsh libcrypto3 libexpat libssl3 \
		libxml2 libxslt musl musl-utils ssl_client zlib
USER 101

COPY --from=build /app/dist /usr/share/nginx/html
COPY src/dashboard/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
# 127.0.0.1, not localhost: busybox resolves localhost to ::1 and nginx listens on IPv4 only.
HEALTHCHECK --interval=30s --timeout=5s --retries=3 --start-period=10s \
	CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:8080/ || exit 1
