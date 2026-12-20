FROM node:22-alpine AS builder
WORKDIR /workspace
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/system-contracts/package.json packages/system-contracts/
COPY services/message-api/package.json services/message-api/
RUN pnpm install --frozen-lockfile --filter @swhi/system-contracts --filter @swhi/message-api

COPY packages/system-contracts packages/system-contracts
COPY services/message-api services/message-api
RUN pnpm --filter @swhi/system-contracts build && pnpm --filter @swhi/message-api build

FROM node:22-alpine AS runner
WORKDIR /workspace
RUN addgroup -g 10001 -S swhi && adduser -u 10001 -S swhi -G swhi

COPY --from=builder /workspace/node_modules ./node_modules
COPY --from=builder /workspace/packages/system-contracts ./packages/system-contracts
COPY --from=builder /workspace/services/message-api ./services/message-api

USER 10001:10001
ENV NODE_ENV=production
EXPOSE 3005
CMD ["node", "services/message-api/dist/server.js"]
