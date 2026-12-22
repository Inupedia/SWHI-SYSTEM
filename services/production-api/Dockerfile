# syntax=docker/dockerfile:1.7
# Multi-stage Dockerfile for @swhi/production-api (independent Production Management business backend)
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/system-contracts/package.json ./packages/system-contracts/
COPY packages/production-domain/package.json ./packages/production-domain/
COPY packages/service-kit/package.json ./packages/service-kit/
COPY services/production-api/package.json ./services/production-api/
RUN --mount=type=cache,id=swhi-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter @swhi/production-api...

COPY packages/system-contracts/tsconfig.json ./packages/system-contracts/
COPY packages/system-contracts/src ./packages/system-contracts/src
COPY packages/production-domain/tsconfig.json ./packages/production-domain/
COPY packages/production-domain/src ./packages/production-domain/src
COPY packages/service-kit/tsconfig.json ./packages/service-kit/
COPY packages/service-kit/src ./packages/service-kit/src
COPY services/production-api/tsconfig.json ./services/production-api/
COPY services/production-api/src ./services/production-api/src
COPY services/production-api/migrations ./services/production-api/migrations
RUN pnpm --filter @swhi/system-contracts build && \
    pnpm --filter @swhi/production-domain build && \
    pnpm --filter @swhi/service-kit build && \
    pnpm --filter @swhi/production-api build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN groupadd -g 10001 -r swhi && useradd -u 10001 -r -g swhi -s /usr/sbin/nologin swhi
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/system-contracts/package.json ./packages/system-contracts/
COPY --from=builder /app/packages/system-contracts/dist ./packages/system-contracts/dist
COPY --from=builder /app/packages/system-contracts/node_modules ./packages/system-contracts/node_modules
COPY --from=builder /app/packages/production-domain/package.json ./packages/production-domain/
COPY --from=builder /app/packages/production-domain/dist ./packages/production-domain/dist
COPY --from=builder /app/packages/production-domain/node_modules ./packages/production-domain/node_modules
COPY --from=builder /app/packages/service-kit/package.json ./packages/service-kit/
COPY --from=builder /app/packages/service-kit/dist ./packages/service-kit/dist
COPY --from=builder /app/packages/service-kit/node_modules ./packages/service-kit/node_modules
COPY --from=builder /app/services/production-api/package.json ./services/production-api/
COPY --from=builder /app/services/production-api/dist ./services/production-api/dist
COPY --from=builder /app/services/production-api/migrations ./services/production-api/migrations
COPY --from=builder /app/services/production-api/node_modules ./services/production-api/node_modules
USER 10001:10001
EXPOSE 3002
CMD ["node", "services/production-api/dist/server.js"]
