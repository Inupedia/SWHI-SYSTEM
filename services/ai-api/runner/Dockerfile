# syntax=docker/dockerfile:1.7
# Restricted Business Agent Runner (Node 24 + official DSH 0.4.0-rc.1 sdk-preset warm pool).
#
# Security & isolation contract (ADR-040):
#   - Joined exclusively to internal `factory-runner-net` (`internal: true`):
#     zero access to PostgreSQL, platform-api, file-api, message-api, or external Internet.
#   - Runs strictly as non-root `10001:10001` with `read_only: true` and `cap_drop: [ALL]`.
#   - Launches DSH exclusively with `profile: 'sdk-preset'` and pure-JSON compiled patches
#     (zero `tool-bash`, `tool-pwsh`, `tool-fs`, `tool-web`, `tool-cordis`, `tool-plugin-manager`).
#   - Talks solely to `ai-api` scoped Model Proxy (`swhi_mdl_`) and Internal MCP Bridge (`swhi_mcp_`).
ARG BASE_IMAGE=node:24-bookworm-slim

FROM ${BASE_IMAGE} AS builder
WORKDIR /app
COPY services/ai-api/runner/package.json services/ai-api/runner/package-lock.json ./
RUN --mount=type=cache,id=swhi-agent-runner-npm-v1,target=/root/.npm \
    npm ci --no-audit --no-fund
COPY services/ai-api/runner/tsconfig.json ./
COPY services/ai-api/runner/src ./src
RUN npm run build

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV TMPDIR=/tmp/swhi-agent-runner/tmp
RUN groupadd -g 10001 -r swhi && \
    useradd -u 10001 -r -g swhi -s /usr/sbin/nologin swhi && \
    node -v
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
ENV HOME=/tmp/swhi-agent-runner/home
ENV XDG_CACHE_HOME=/tmp/swhi-agent-runner/home/.cache
USER 10001:10001
EXPOSE 3011
HEALTHCHECK --interval=15s --timeout=4s --start-period=20s --retries=8 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.AGENT_RUNNER_PORT||'3011')+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/index.js"]
