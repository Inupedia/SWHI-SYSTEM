# syntax=docker/dockerfile:1.7
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/system-contracts/package.json ./packages/system-contracts/
COPY packages/service-kit/package.json ./packages/service-kit/
COPY services/message-api/package.json ./services/message-api/
RUN --mount=type=cache,id=swhi-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter @swhi/message-api...

COPY packages/system-contracts/tsconfig.json ./packages/system-contracts/
COPY packages/system-contracts/src ./packages/system-contracts/src
COPY packages/service-kit/tsconfig.json ./packages/service-kit/
COPY packages/service-kit/src ./packages/service-kit/src
COPY services/message-api/tsconfig.json ./services/message-api/
COPY services/message-api/src ./services/message-api/src
COPY services/message-api/migrations ./services/message-api/migrations
RUN pnpm --filter @swhi/system-contracts build && pnpm --filter @swhi/service-kit build && pnpm --filter @swhi/message-api build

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
COPY --from=builder /app/services/message-api/package.json ./services/message-api/
COPY --from=builder /app/services/message-api/dist ./services/message-api/dist
COPY --from=builder /app/services/message-api/migrations ./services/message-api/migrations
COPY --from=builder /app/services/message-api/node_modules ./services/message-api/node_modules
USER 10001:10001
EXPOSE 3005
CMD ["node", "services/message-api/dist/server.js"]
