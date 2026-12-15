# syntax=docker/dockerfile:1.7
# Multi-stage Dockerfile for @swhi/file-api (independent Resource & File Service)
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/system-contracts/package.json ./packages/system-contracts/
COPY packages/file-system-contracts/package.json ./packages/file-system-contracts/
COPY packages/file-service-core/package.json ./packages/file-service-core/
COPY services/file-api/package.json ./services/file-api/
RUN --mount=type=cache,id=swhi-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter @swhi/file-api...

COPY packages/system-contracts/tsconfig.json ./packages/system-contracts/
COPY packages/system-contracts/src ./packages/system-contracts/src
COPY packages/file-system-contracts/tsconfig.json ./packages/file-system-contracts/
COPY packages/file-system-contracts/src ./packages/file-system-contracts/src
COPY packages/file-service-core/tsconfig.json ./packages/file-service-core/
COPY packages/file-service-core/src ./packages/file-service-core/src
COPY services/file-api/tsconfig.json services/file-api/tsconfig.build.json ./services/file-api/
COPY services/file-api/src ./services/file-api/src
COPY services/file-api/migrations ./services/file-api/migrations
RUN pnpm --filter @swhi/system-contracts build && \
    pnpm --filter @swhi/file-system-contracts build && \
    pnpm --filter @swhi/file-service-core build && \
    pnpm --filter @swhi/file-api build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN groupadd -g 10001 -r swhi && useradd -u 10001 -r -g swhi -s /usr/sbin/nologin swhi && \
    mkdir -p /data/swhi-files/SWHI-Managed /data/swhi-files/Enterprise-Shared && \
    chown -R 10001:10001 /data/swhi-files
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/system-contracts/package.json ./packages/system-contracts/
COPY --from=builder /app/packages/system-contracts/dist ./packages/system-contracts/dist
COPY --from=builder /app/packages/system-contracts/node_modules ./packages/system-contracts/node_modules
COPY --from=builder /app/packages/file-system-contracts/package.json ./packages/file-system-contracts/
COPY --from=builder /app/packages/file-system-contracts/dist ./packages/file-system-contracts/dist
COPY --from=builder /app/packages/file-system-contracts/node_modules ./packages/file-system-contracts/node_modules
COPY --from=builder /app/packages/file-service-core/package.json ./packages/file-service-core/
COPY --from=builder /app/packages/file-service-core/dist ./packages/file-service-core/dist
COPY --from=builder /app/packages/file-service-core/node_modules ./packages/file-service-core/node_modules
COPY --from=builder /app/services/file-api/package.json ./services/file-api/
COPY --from=builder /app/services/file-api/dist ./services/file-api/dist
COPY --from=builder /app/services/file-api/migrations ./services/file-api/migrations
COPY --from=builder /app/services/file-api/node_modules ./services/file-api/node_modules
USER 10001:10001
EXPOSE 3003
CMD ["node", "services/file-api/dist/server.js"]
