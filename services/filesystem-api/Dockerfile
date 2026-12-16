FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY services/filesystem-api ./services/filesystem-api
RUN corepack enable && pnpm install --filter @swhi/filesystem-api... --frozen-lockfile=false \
  && pnpm --filter @swhi/filesystem-api... build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
USER node
EXPOSE 3005
CMD ["node", "services/filesystem-api/dist/server.js"]
