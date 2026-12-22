---
name: swhi-deploy-and-ship
description: >-
  Guides incremental, minimal-blast-radius deployments (hotfix, static frontend
  release, single-module update, or full stack) and mandatory Git sync, commit,
  and push workflows for SWHI System. Use when deploying changes to the remote
  Linux server, choosing between hotfix and full deployment, rolling back a
  frontend release, or finishing and shipping a task.
---

# SWHI 按需部署与交付收尾手册

在 SWHI System 中部署或交付代码改动时，按以下 4 步执行，坚持 **先同步 Git、再按最小变更面热更新、最后完成核验与 Commit & Push**。

## 1. 部署前先同步远端分支（防代码漂移与二次发布）

1. 执行 `git fetch origin` 并检查 `git status -sb` 与 `git log --oneline HEAD..origin/main`。
2. 若远端已有新提交，先在本地合并/变基并补跑受影响包的 `typecheck` / `test`，再执行构建与部署，避免推送被拒或远端运行旧合入版本。

## 2. 按 `git diff` 决策最小部署粒度（Hotfix First）

严禁默认执行 `pnpm deploy:local:full`。先查看 `git diff --name-only`，按实际改动范围选择最轻量命令：

| 改动路径范围 | 首选最小发布命令 | 特点与说明 |
|---|---|---|
| 仅 `apps/system/**` | `pnpm deploy:local:web` | 秒级原子静态发布，零 Docker 构建、零容器重启 |
| 仅 `apps/production-management/**` | `pnpm deploy:local:pm` | 秒级原子静态发布，零 Docker 构建、零容器重启 |
| 仅 `apps/files/**` | `pnpm deploy:local:files-web` | 秒级原子静态发布，零 Docker 构建、零容器重启 |
| 仅 `apps/message/**` | `pnpm deploy:local:message-web` | 秒级原子静态发布，零 Docker 构建、零容器重启 |
| 仅 `apps/app-factory/**` | `pnpm deploy:local:factory-web` | 秒级原子静态发布，零 Docker 构建、零容器重启 |
| 仅 `apps/dev-diagnostics/**` | `pnpm deploy:local:diagnostics-web` | 秒级原子静态发布，零 Docker 构建、零容器重启 |
| 多个官方前端或仅影响前端的 `packages/system-ui` / `system-theme*` / `system-core` / `system-sdk` | `pnpm deploy:local:frontends` | 一次发布全部 6 个静态前端，仍为零容器重启 |
| 仅 `infra/web/**`（Nginx 配置/snippet） | `pnpm deploy:local -- --web-config` | 先 `nginx -t` 校验再热应用，不重建后端 |
| 仅 `services/production-api/**`（可含 PM 前端） | `pnpm deploy:local:production` | 仅重建 `production-api` + 静态发布 PM |
| 仅 `services/file-api/**` 或 `services/file-preview/**`（可含 Files 前端） | `pnpm deploy:local:files` | 仅重建 Files 模块；注意 `services/file-preview/**` 改动会触发 `libredwg` 镜像重建，非必要不改该目录 |
| 仅 `services/message-api/**`（可含 Message 前端） | `pnpm deploy:local:message` | 仅重建 `message-api` + 静态发布 Message |
| 仅 `services/app-factory/**`（可含 Factory 前端） | `pnpm deploy:local:factory` | 仅更新 App Factory 栈与必要配置同步 |
| `services/platform-api/**`、`packages/service-kit/**` 或多后端同时变更（不含 App Factory） | `pnpm deploy:local:api`（+ 对应前端静态发布命令） | 仅重建后端 API 容器，跳过 App Factory 重建 |
| 仅日常 6 容器栈跨前后端同步（不含 App Factory） | `pnpm deploy:local` | Core + PM + Files |
| **Core + PM + Files + App Factory 均需重建容器** | `pnpm deploy:local:full` | 耗时长，仅跨全栈容器变更时使用 |
| 前端发布后异常需紧急回退 | `pnpm deploy:local:rollback -- <app>` | 1 秒原子切回上一健康版本 |

> 若单模块后端仅改了 1 个独立服务（例如仅改 `services/file-api` 未改 `services/file-preview`），确认缓存命中后再执行模块发布；静态前端热修优先用对应的单个 `:web` / `:pm` / `:files-web` / `:factory-web` 命令。

## 3. 远端部署与运维安全红线

- **禁止本机 Docker**：所有容器命令仅通过 `scripts/deploy-local.sh` 在远端 Linux 主机执行。
- **局域网 HTTP 环境的 `NODE_ENV` 约束**：`infra/compose*.yml` 面向内网 HTTP 访问（`http://<host>:3080`），不得盲目改为 `NODE_ENV=production`（否则强制 `__Host-` / `Secure` Cookie 与 HTTPS-only 校验会导致登录与启动失败；HTTPS 生产模板见 `infra/compose.prod.example.yml`）。
- **清理隔离红线**：严禁对远端执行 `docker image prune -a` / `docker system prune -a`，严禁触碰非 SWHI 容器或 4 个锁定持久卷（`swhi-system_swhi_pgdata_local`、`swhi-system_swhi_files_data_local`、`swhi-system_swhi_preview_socket`、`swhi_factory_data`）。
- **发布后核验**：执行 `pnpm deploy:local -- --status` 核对目标容器 `healthy` 状态与关键 `/health/ready` 接口。

## 4. 交付收尾：门禁 + Commit & Push

1. 按变更面运行对应门禁（修改文档或规范文件必跑 `pnpm check:docs`；跨包或代码改动跑对应 `typecheck`、`test`、`lint`、`check:boundaries`、`check:design`、`build` 及 OpenAPI 零漂移检查）。
2. 检查 `git status -s`，确认无未预期临时文件或敏感配置（`.env.*`）。
3. 使用清晰提交信息执行 `git commit` 并 `git push origin <branch>`（若推送提示远端更新，先拉取合并/变基并复测后再推送）。
