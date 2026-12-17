# syntax=docker/dockerfile:1.7
# Isolated App Factory SDK Runner (Node 24 + official DSH SDK).
#
# Runtime contract (see infra/app-factory/README.md):
#   - GET /health/ready on FACTORY_RUNNER_PORT (3010), internal network only
#   - POST /internal/runner/jobs[...] authenticated with FACTORY_RUNNER_TOKEN
#   - callbacks to FACTORY_CALLBACK_BASE_URL with the runner/job tokens
#   - writes only /data/app-factory/{workspaces,dsh-home,artifacts,home}
#   - reads /opt/app-factory/{template,skills,hidden-tests,prompts,references} read-only
#   - no DEEPSEEK_API_KEY is baked into the image; it arrives at runtime
#   - no Docker socket, host home or platform secret is mounted
#
# Browsers: the runtime is based on node:24-bookworm-slim and installs only the
# Debian runtime dependencies for Playwright Chromium/WebKit (`playwright
# install-deps chromium webkit`). The Playwright 1.52 browser binaries are
# prepared once on the deploy host and mounted read-only at /ms-playwright.
# This avoids a ~350 MB browser download during image builds and keeps QA reproducible.
ARG BASE_IMAGE=node:24-bookworm-slim

FROM ${BASE_IMAGE} AS builder
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY services/app-factory/runner/package.json services/app-factory/runner/package-lock.json ./
RUN --mount=type=cache,id=swhi-runner-npm-v3,target=/root/.npm \
    npm ci --no-audit --no-fund
# Keep the compiler toolchain in its own layer before source copies; otherwise
# every source-only rebuild repeats apt and gcc for the Landlock helper.
COPY services/app-factory/runner/landlock /tmp/landlock
RUN apt-get update && \
    apt-get install -y --no-install-recommends gcc libc6-dev && \
    gcc -O2 -static -o /app/landlock-exec /tmp/landlock/landlock-exec.c && \
    rm -rf /var/lib/apt/lists/*
COPY services/app-factory/runner/tsconfig.json ./
COPY services/app-factory/runner/src ./src
RUN npm run build

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV TMPDIR=/tmp
ENV DEBIAN_FRONTEND=noninteractive
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
# Browser binaries are mounted read-only at /ms-playwright from the deploy
# runtime slot (Playwright 1.52 chromium/webkit); only their distro libraries
# are installed here. This keeps image builds network-independent of the CDN.
RUN apt-get update && \
    apt-get install -y --no-install-recommends ca-certificates curl git procps && \
    rm -rf /var/lib/apt/lists/* && \
    groupadd -g 10001 -r swhi && \
    useradd -u 10001 -r -g swhi -s /usr/sbin/nologin swhi && \
    mkdir -p \
      /data/app-factory/artifacts/jobs \
      /data/app-factory/artifacts/previews \
      /data/app-factory/artifacts/releases \
      /data/app-factory/workspaces \
      /data/app-factory/dsh-home \
      /data/app-factory/home \
      /data/app-factory/gateway && \
    chown -R 10001:10001 /data/app-factory && \
    node -v
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
RUN ./node_modules/.bin/playwright install-deps chromium webkit && \
    rm -rf /var/lib/apt/lists/*
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/landlock-exec /usr/local/bin/landlock-exec
COPY services/app-factory/runner/landlock/wrapper.cjs /opt/app-factory/landlock-wrapper.cjs
RUN chmod 755 /usr/local/bin/landlock-exec /opt/app-factory/landlock-wrapper.cjs
COPY services/app-factory/engineering/prompts /opt/app-factory/prompts
COPY DESIGN.md PRODUCT.md /opt/app-factory/references/
COPY docs/app-factory /opt/app-factory/references/docs/app-factory
COPY docs/design/component-api.md /opt/app-factory/references/docs/design/component-api.md
ENV FACTORY_PROMPTS_ROOT=/opt/app-factory/prompts
ENV FACTORY_REFERENCES_ROOT=/opt/app-factory/references
ENV HOME=/data/app-factory/home
ENV XDG_CACHE_HOME=/data/app-factory/home/.cache
RUN ./node_modules/.bin/playwright --version && node -v
USER 10001:10001
EXPOSE 3010
HEALTHCHECK --interval=20s --timeout=5s --start-period=60s --retries=6 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.FACTORY_RUNNER_PORT||'3010')+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/index.js"]
