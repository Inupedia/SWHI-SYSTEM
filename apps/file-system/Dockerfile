FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/file-system ./apps/file-system
RUN corepack enable && pnpm install --filter @swhi/file-system... --frozen-lockfile=false \
  && pnpm --filter @swhi/file-system... build

FROM nginx:1.27-alpine
COPY apps/file-system/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/file-system/dist /usr/share/nginx/html
EXPOSE 8080
