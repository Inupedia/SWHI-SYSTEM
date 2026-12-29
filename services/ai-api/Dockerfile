# syntax=docker/dockerfile:1.7
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/system-contracts/package.json ./packages/system-contracts/
COPY packages/service-kit/package.json ./packages/service-kit/
COPY services/ai-api/package.json ./services/ai-api/
RUN --mount=type=cache,id=swhi-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter @swhi/ai-api...

COPY packages/system-contracts/tsconfig.json ./packages/system-contracts/
COPY packages/system-contracts/src ./packages/system-contracts/src
COPY packages/service-kit/tsconfig.json ./packages/service-kit/
COPY packages/service-kit/src ./packages/service-kit/src
COPY services/ai-api/tsconfig.json services/ai-api/tsconfig.build.json ./services/ai-api/
COPY services/ai-api/src ./services/ai-api/src
COPY services/ai-api/migrations ./services/ai-api/migrations
COPY services/ai-api/agents ./services/ai-api/agents
COPY services/ai-api/skills ./services/ai-api/skills
RUN pnpm --filter @swhi/system-contracts build && pnpm --filter @swhi/service-kit build && pnpm --filter @swhi/ai-api build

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
COPY --from=builder /app/services/ai-api/package.json ./services/ai-api/
COPY --from=builder /app/services/ai-api/dist ./services/ai-api/dist
COPY --from=builder /app/services/ai-api/migrations ./services/ai-api/migrations
COPY --from=builder /app/services/ai-api/agents ./services/ai-api/agents
COPY --from=builder /app/services/ai-api/skills ./services/ai-api/skills
COPY --from=builder /app/services/ai-api/node_modules ./services/ai-api/node_modules
USER 10001:10001
EXPOSE 3006
CMD ["node", "services/ai-api/dist/server.js"]
