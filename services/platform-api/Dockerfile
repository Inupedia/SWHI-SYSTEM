# Production multi-stage Dockerfile for @swhi/platform-api (non-root, pinned Node 22)
FROM node:22.22.2-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/system-contracts/package.json packages/system-contracts/tsconfig.json ./packages/system-contracts/
COPY services/platform-api/package.json services/platform-api/tsconfig.json ./services/platform-api/
RUN pnpm install --frozen-lockfile --filter @swhi/platform-api...
COPY packages/system-contracts/src ./packages/system-contracts/src
COPY services/platform-api/src ./services/platform-api/src
COPY services/platform-api/migrations ./services/platform-api/migrations
RUN pnpm --filter @swhi/system-contracts build && pnpm --filter @swhi/platform-api build

FROM node:22.22.2-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -g 10001 -S swhi && adduser -u 10001 -S swhi -G swhi
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/system-contracts/package.json ./packages/system-contracts/
COPY --from=builder /app/packages/system-contracts/dist ./packages/system-contracts/dist
COPY --from=builder /app/services/platform-api/package.json ./services/platform-api/
COPY --from=builder /app/services/platform-api/dist ./services/platform-api/dist
COPY --from=builder /app/services/platform-api/migrations ./services/platform-api/migrations
USER 10001:10001
EXPOSE 3001
CMD ["node", "services/platform-api/dist/server.js"]
