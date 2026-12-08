# syntax=docker/dockerfile:1.7
# Optional independent-origin SDK test app image (dev/demo profile ONLY; NEVER included in apps/system production bundle)
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages/system-contracts/package.json ./packages/system-contracts/
COPY packages/system-sdk/package.json ./packages/system-sdk/
COPY packages/system-theme/package.json ./packages/system-theme/
COPY packages/system-theme-adapters/package.json ./packages/system-theme-adapters/
COPY examples/sdk-test-app/package.json ./examples/sdk-test-app/
RUN --mount=type=cache,id=swhi-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile --filter @swhi/sdk-test-app...

COPY packages/system-contracts ./packages/system-contracts
COPY packages/system-sdk ./packages/system-sdk
COPY packages/system-theme ./packages/system-theme
COPY packages/system-theme-adapters ./packages/system-theme-adapters
COPY examples/sdk-test-app ./examples/sdk-test-app
RUN pnpm --filter @swhi/sdk-test-app... build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner
COPY --from=builder /app/examples/sdk-test-app/dist /usr/share/nginx/html
EXPOSE 8080
