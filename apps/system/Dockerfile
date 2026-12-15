# syntax=docker/dockerfile:1.7
# Multi-stage Dockerfile for @swhi/system static bundle (non-root nginx-unprivileged, fast incremental rebuilds)
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

# Layer 1: Workspace manifests only (cached across UI edits)
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/api-client/package.json ./packages/api-client/
COPY packages/system-contracts/package.json ./packages/system-contracts/
COPY packages/system-core/package.json ./packages/system-core/
COPY packages/system-runtime/package.json ./packages/system-runtime/
COPY packages/system-sdk/package.json ./packages/system-sdk/
COPY packages/system-theme/package.json ./packages/system-theme/
COPY packages/system-theme-adapters/package.json ./packages/system-theme-adapters/
COPY packages/system-ui/package.json ./packages/system-ui/
COPY apps/system/package.json ./apps/system/
RUN --mount=type=cache,id=swhi-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter @swhi/system...

# Layer 2: Source code only (fast rebuild on UI changes)
COPY packages ./packages
COPY apps/system ./apps/system
RUN pnpm --filter @swhi/system... build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner
COPY --from=builder /app/apps/system/dist /usr/share/nginx/html
EXPOSE 8080 8443
