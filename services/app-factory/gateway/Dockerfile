# syntax=docker/dockerfile:1.7
# App Factory static artifact gateway (Node 22). Nested service package (NOT a
# root pnpm workspace package). It prefers its own lockfile
# (package-lock.json / pnpm-lock.yaml); because the current package has zero
# runtime dependencies, a lockfile-less `npm install` is permitted during
# bring-up with a warning. Commit a lockfile before adding runtime deps. It binds one listener per pre-allocated official/preview
# Origin (3110-3309) and serves only digest-verified artifacts + the read-only
# registry. No browser/CDN worker, no DB, no model key.
#
# Runtime contract (see infra/app-factory/README.md):
#   - GATEWAY_OFFICIAL_PORT_BASE=3110 / COUNT=100, PREVIEW=3210 / COUNT=100
#   - GATEWAY_REGISTRY_PATH=/data/app-factory/gateway/registry.json (read-only
#     volume; the BFF/Publisher owns atomic writes — tolerate a missing file)
#   - GET /health/live on every listener (compose probes 3110)
FROM node:22-bookworm-slim AS builder
WORKDIR /app
# Layer 1: manifests only so source edits reuse dependency installation cache
COPY services/app-factory/gateway/package.json services/app-factory/gateway/package-lock.json* services/app-factory/gateway/pnpm-lock.yaml* ./
RUN --mount=type=cache,id=swhi-gateway-npm,target=/root/.npm \
    --mount=type=cache,id=swhi-gateway-pnpm,target=/pnpm/store \
    if [ -f package-lock.json ]; then \
      npm ci --no-audit --no-fund; \
    elif [ -f pnpm-lock.yaml ]; then \
      npm install --global pnpm@10.33.2 >/dev/null && \
      pnpm config set store-dir /pnpm/store && \
      pnpm install --frozen-lockfile; \
    else \
      echo "WARNING: services/app-factory/gateway has no lockfile; using npm install (zero runtime deps)." >&2; \
      npm install --no-audit --no-fund --no-package-lock; \
    fi
# Layer 2: TypeScript sources & build, then prune devDependencies before copying into runner
COPY services/app-factory/gateway/tsconfig.json ./
COPY services/app-factory/gateway/src ./src
RUN if node -e "const p=require('./package.json');process.exit(p.scripts && p.scripts.build ? 0 : 1)"; then npm run build; fi && \
    npm prune --omit=dev --no-audit --no-fund >/dev/null 2>&1 || true && \
    mkdir -p /app/node_modules

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOME=/tmp
RUN apt-get update && \
    apt-get install -y --no-install-recommends ca-certificates && \
    rm -rf /var/lib/apt/lists/* && \
    groupadd -g 10001 -r swhi && \
    useradd -u 10001 -r -g swhi -s /usr/sbin/nologin swhi && \
    mkdir -p \
      /data/app-factory/artifacts/jobs \
      /data/app-factory/artifacts/previews \
      /data/app-factory/artifacts/releases \
      /data/app-factory/workspaces \
      /data/app-factory/dsh-home \
      /data/app-factory/gateway \
      /data/app-factory/home && \
    chown -R 10001:10001 /data/app-factory
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
USER 10001:10001
EXPOSE 3110-3309
# Artifact ports bind lazily from the registry; the control listener is always
# up. Readiness accepts either signal.
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=6 \
  CMD ["node", "-e", "const t=(u)=>fetch(u).then(r=>r.ok).catch(()=>false);Promise.all([t('http://127.0.0.1:'+(process.env.GATEWAY_OFFICIAL_PORT_BASE||'3110')+'/health/live'),t('http://127.0.0.1:'+(process.env.GATEWAY_CONTROL_PORT||'3399')+'/health/live')]).then(([a,b])=>process.exit(a||b?0:1))"]
CMD ["sh", "-c", "if [ -f dist/index.js ]; then exec node dist/index.js; elif [ -f src/index.ts ]; then exec ./node_modules/.bin/tsx src/index.ts; else echo 'factory-gateway: dist/index.js missing' >&2; exit 1; fi"]
