# syntax=docker/dockerfile:1.7
# Multi-stage Dockerfile for the independent-origin App Factory UI
# (`apps/app-factory`, package assumed @swhi/app-factory). Mirrors apps/files:
# Vite build on Node 22, served by nginx-unprivileged on :8080 with the
# Factory-specific nginx template mounted by compose at runtime.
#
# Runtime contract:
#   - SPA on :8080, proxied host port FACTORY_HTTP_PORT (3085)
#   - same-origin /api/ -> FACTORY_API_UPSTREAM (factory-api:3004)
#   - /api/v1/internal/ is denied by infra/proxy/nginx.app-factory.conf.template
#   - GET /health/ready proxies the BFF readiness endpoint
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

# Layer 1: workspace manifests only (cached across source edits)
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/api-client/package.json ./packages/api-client/
COPY packages/system-contracts/package.json ./packages/system-contracts/
COPY packages/app-factory-contracts/package.json ./packages/app-factory-contracts/
COPY packages/system-sdk/package.json ./packages/system-sdk/
COPY packages/system-theme/package.json ./packages/system-theme/
COPY packages/system-theme-adapters/package.json ./packages/system-theme-adapters/
COPY packages/system-ui/package.json ./packages/system-ui/
COPY apps/app-factory/package.json ./apps/app-factory/
RUN --mount=type=cache,id=swhi-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter @swhi/app-factory...

# Layer 2: source (workspace packages consumed as TS/CSS by Vite)
COPY packages/api-client ./packages/api-client
COPY packages/system-contracts ./packages/system-contracts
COPY packages/app-factory-contracts ./packages/app-factory-contracts
COPY packages/system-sdk ./packages/system-sdk
COPY packages/system-theme ./packages/system-theme
COPY packages/system-theme-adapters ./packages/system-theme-adapters
COPY packages/system-ui ./packages/system-ui
COPY apps/app-factory ./apps/app-factory
RUN pnpm --filter @swhi/app-factory... build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner
COPY --from=builder /app/apps/app-factory/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD ["sh", "-c", "wget -q -O /dev/null http://127.0.0.1:8080/health/ready || exit 1"]
