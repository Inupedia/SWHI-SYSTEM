# syntax=docker/dockerfile:1.7
# Multi-stage Dockerfile for @swhi/app-factory-service (App Factory Engineering
# Service / BFF). Node 22 + pnpm workspace, mirrors services/file-api conventions.
#
# Runtime contract (see infra/app-factory/README.md):
#   - listens on APP_FACTORY_PORT (3004) inside the compose network only
#   - reads Factory DB via DATABASE_URL (least-privilege swhi_factory_app role)
#   - writes /data/app-factory/{workspaces,artifacts,dsh-home,gateway} (uid 10001)
#   - reads /opt/app-factory/{template,skills,hidden-tests,distribution} read-only
#   - migrations: node services/app-factory/dist/scripts/migrate.js
#   - health: GET /health/live, GET /health/ready
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

# Layer 1: workspace manifests only (cached across source edits)
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/system-contracts/package.json ./packages/system-contracts/
COPY packages/app-factory-contracts/package.json ./packages/app-factory-contracts/
COPY packages/service-kit/package.json ./packages/service-kit/
COPY services/app-factory/package.json ./services/app-factory/
RUN --mount=type=cache,id=swhi-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter @swhi/app-factory-service...

# Layer 2: source + migrations
COPY packages/system-contracts/tsconfig.json ./packages/system-contracts/
COPY packages/system-contracts/src ./packages/system-contracts/src
COPY packages/app-factory-contracts/tsconfig.json ./packages/app-factory-contracts/
COPY packages/app-factory-contracts/src ./packages/app-factory-contracts/src
COPY packages/service-kit/tsconfig.json ./packages/service-kit/
COPY packages/service-kit/src ./packages/service-kit/src
COPY services/app-factory/tsconfig.json services/app-factory/tsconfig.build.json ./services/app-factory/
COPY services/app-factory/src ./services/app-factory/src
COPY services/app-factory/migrations ./services/app-factory/migrations
RUN pnpm --filter @swhi/system-contracts build && \
    pnpm --filter @swhi/app-factory-contracts build && \
    pnpm --filter @swhi/service-kit build && \
    pnpm --filter @swhi/app-factory-service build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOME=/tmp
# Shared, repo-external runtime data volume. Creating the tree here seeds a fresh
# named volume with 10001 ownership (Docker copies image dir metadata on first use).
RUN groupadd -g 10001 -r swhi && useradd -u 10001 -r -g swhi -s /usr/sbin/nologin swhi && \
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
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/system-contracts/package.json ./packages/system-contracts/
COPY --from=builder /app/packages/system-contracts/dist ./packages/system-contracts/dist
COPY --from=builder /app/packages/system-contracts/node_modules ./packages/system-contracts/node_modules
COPY --from=builder /app/packages/app-factory-contracts/package.json ./packages/app-factory-contracts/
COPY --from=builder /app/packages/app-factory-contracts/dist ./packages/app-factory-contracts/dist
COPY --from=builder /app/packages/app-factory-contracts/node_modules ./packages/app-factory-contracts/node_modules
COPY --from=builder /app/packages/service-kit/package.json ./packages/service-kit/
COPY --from=builder /app/packages/service-kit/dist ./packages/service-kit/dist
COPY --from=builder /app/packages/service-kit/node_modules ./packages/service-kit/node_modules
COPY --from=builder /app/services/app-factory/package.json ./services/app-factory/
COPY --from=builder /app/services/app-factory/dist ./services/app-factory/dist
COPY --from=builder /app/services/app-factory/migrations ./services/app-factory/migrations
COPY --from=builder /app/services/app-factory/node_modules ./services/app-factory/node_modules
USER 10001:10001
EXPOSE 3004
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=6 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.APP_FACTORY_PORT||'3004')+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "services/app-factory/dist/server.js"]
