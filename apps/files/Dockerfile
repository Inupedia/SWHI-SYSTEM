# syntax=docker/dockerfile:1.7
# Multi-stage Dockerfile for independent-origin Files app (@swhi/files)
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/api-client/package.json ./packages/api-client/
COPY packages/system-contracts/package.json ./packages/system-contracts/
COPY packages/system-sdk/package.json ./packages/system-sdk/
COPY packages/system-theme/package.json ./packages/system-theme/
COPY packages/system-theme-adapters/package.json ./packages/system-theme-adapters/
COPY packages/system-ui/package.json ./packages/system-ui/
COPY apps/files/package.json ./apps/files/
RUN --mount=type=cache,id=swhi-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter @swhi/files...

COPY packages/api-client ./packages/api-client
COPY packages/system-contracts ./packages/system-contracts
COPY packages/system-sdk ./packages/system-sdk
COPY packages/system-theme ./packages/system-theme
COPY packages/system-theme-adapters ./packages/system-theme-adapters
COPY packages/system-ui ./packages/system-ui
COPY apps/files ./apps/files
RUN pnpm --filter @swhi/files... build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner
COPY --from=builder /app/apps/files/dist /usr/share/nginx/html
EXPOSE 8080
