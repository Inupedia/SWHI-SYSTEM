# Production multi-stage Dockerfile for @swhi/system static bundle (non-root nginx-unprivileged)
FROM node:22.22.2-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/system ./apps/system
RUN pnpm install --frozen-lockfile --filter @swhi/system...
RUN pnpm --filter @swhi/system... build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner
COPY --from=builder /app/apps/system/dist /usr/share/nginx/html
EXPOSE 8443
