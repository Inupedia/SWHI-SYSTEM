# syntax=docker/dockerfile:1.7
# Multi-stage Dockerfile for @swhi/platform-api (non-root, BuildKit pnpm cache, fast incremental rebuilds)
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

# Layer 1: Workspace manifests only (cached across code edits)
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/system-contracts/package.json ./packages/system-contracts/
COPY packages/service-kit/package.json ./packages/service-kit/
COPY services/platform-api/package.json ./services/platform-api/
RUN --mount=type=cache,id=swhi-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter @swhi/platform-api...

# Layer 2: Source code & migrations
COPY packages/system-contracts/tsconfig.json ./packages/system-contracts/
COPY packages/system-contracts/src ./packages/system-contracts/src
COPY packages/service-kit/tsconfig.json ./packages/service-kit/
COPY packages/service-kit/src ./packages/service-kit/src
COPY services/platform-api/tsconfig.json ./services/platform-api/
COPY services/platform-api/src ./services/platform-api/src
COPY services/platform-api/migrations ./services/platform-api/migrations
COPY infra/apps.catalog.json ./infra/apps.catalog.json
COPY apps/message/app.manifest.json ./apps/message/app.manifest.json
COPY apps/ai/app.manifest.json ./apps/ai/app.manifest.json
RUN pnpm --filter @swhi/system-contracts build && pnpm --filter @swhi/service-kit build && pnpm --filter @swhi/platform-api build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN groupadd -g 10001 -r swhi && useradd -u 10001 -r -g swhi -s /usr/sbin/nologin swhi
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/system-contracts/package.json ./packages/system-contracts/
COPY --from=builder /app/packages/system-contracts/dist ./packages/system-contracts/dist
COPY --from=builder /app/packages/system-contracts/node_modules ./packages/system-contracts/node_modules
COPY --from=builder /app/packages/service-kit/package.json ./packages/service-kit/
COPY --from=builder /app/packages/service-kit/dist ./packages/service-kit/dist
COPY --from=builder /app/packages/service-kit/node_modules ./packages/service-kit/node_modules
COPY --from=builder /app/services/platform-api/package.json ./services/platform-api/
COPY --from=builder /app/services/platform-api/dist ./services/platform-api/dist
COPY --from=builder /app/services/platform-api/migrations ./services/platform-api/migrations
COPY --from=builder /app/services/platform-api/node_modules ./services/platform-api/node_modules
COPY --from=builder /app/infra/apps.catalog.json ./infra/apps.catalog.json
COPY --from=builder /app/apps/message/app.manifest.json ./apps/message/app.manifest.json
COPY --from=builder /app/apps/ai/app.manifest.json ./apps/ai/app.manifest.json
USER 10001:10001
EXPOSE 3001
CMD ["node", "services/platform-api/dist/server.js"]
