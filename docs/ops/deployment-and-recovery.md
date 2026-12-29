# SWHI System 部署、运维与备份恢复手册

> **归口位置**：`docs/ops/deployment-and-recovery.md`（全仓运维手册统一收口于 `docs/ops/`，详见配套 Files 专项手册 [`docs/ops/files-backup-and-rollback.md`](files-backup-and-rollback.md)）。

## 1. 现役容器与静态网关拓扑

SWHI System 采用**「统一前端静态网关（`swhi-web`）+ 7 份模块化 Compose 编排 + 4 个显式锁定持久卷」**架构；所有容器构建与运行均在远端 Linux Local Server 或生产主机执行，**严禁在开发机 Mac / OrbStack 上启动 Docker / PostgreSQL 容器**。

### 1.1 官方前端统一清单与 `swhi-web` 多端口静态网关

全部 7 个官方前端应用由唯一权威清单 [`infra/apps.catalog.json`](../../infra/apps.catalog.json) 定义，统一由单容器 `swhi-web`（`infra/web/Dockerfile` + `infra/web/conf.d/*.conf.template`）挂载只读目录 `${SWHI_WEB_RUNTIME_DIR:-../runtime/web}:/srv/swhi:ro` 提供原子化静态发布与秒级回滚，无需为每个前端维护独立 Nginx 容器：

| 应用 Key | App ID | 本地 `dev:web` 端口 | 远端 `swhi-web` 宿主机端口 | Nginx 配置模板 |
| --- | --- | --- | --- | --- |
| `system` | —（桌面宿主） | `5173` | `${SYSTEM_HTTP_PORT:-3080}` → `8080` | `infra/web/conf.d/system.conf.template` |
| `production-management` | `production.management` | `5177` | `${PRODUCTION_HTTP_PORT:-3082}` → `8082` | `infra/web/conf.d/production.conf.template` |
| `files` | `files.workspace` | `5175` | `${FILES_HTTP_PORT:-3083}` → `8083` | `infra/web/conf.d/files.conf.template` |
| `message` | `system.message` | `5179` | `${MESSAGE_HTTP_PORT:-3087}` → `8087` | `infra/web/conf.d/message.conf.template` |
| `ai` | `ai.workspace` | `5180` | `${AI_HTTP_PORT:-3088}` → `8088` | `infra/web/conf.d/ai.conf.template` |
| `app-factory` | `factory.workspace` | `5176` | `${FACTORY_HTTP_PORT:-3085}` → `8085` | `infra/web/conf.d/factory.conf.template` |
| `dev-diagnostics` | `dev.diagnostics` | `5178` | `${DIAGNOSTICS_HTTP_PORT:-3086}` → `8086` | `infra/web/conf.d/diagnostics.conf.template` |

> **可选联调诊断说明（ADR-026）**：`dev-diagnostics` 默认关闭（`DIAGNOSTICS_ENABLED=false`，所有诊断 API 均返回 `404`）。如需在测试/联调环境开启，请在远端 `.env.local-server` 中设置 `DIAGNOSTICS_ENABLED=true`（可选 `DIAGNOSTICS_APP_GRANT_LOGINS=dev1,dev2` 显式授权外部联调账号，默认仅授权 `platform_admin`），并依次执行 `pnpm deploy:local:api`、`pnpm deploy:local:diagnostics-web` 与 `pnpm deploy:local -- --web-config`。

### 1.2 7 份模块化 Compose 编排文件

| 文件 | 角色与包含服务 | 说明 |
| --- | --- | --- |
| `infra/compose.yml` | **Core 最小 3 容器栈**：`postgres`、`platform-api`、`swhi-web` | 零 `FACTORY_*` 必填依赖；对外统一提供官方前端端口与动态 CSP `CSP_FRAME_SRC_ORIGINS_1..8` |
| `infra/compose.production.yml` | **Production 模块（+1）**：`production-api` | 独立库 `swhi_production`、ADR-011 统一认证与 ADR-023 企业上游白名单 BFF |
| `infra/compose.files.yml` | **Files 模块（+2）**：`file-api`、`files-preview` | 独立库 `swhi_files`；`files-preview` 为 `network_mode: none` 只读无网 Office 预览沙箱，通过 Unix Socket IPC 通信 |
| `infra/compose.message.yml` | **Message 模块（+1）**：`message-api` | 独立库 `swhi_message`，承载即时通讯会话、分段消息、SSE 实时流与协同动作（`:3005`） |
| `infra/compose.ai.yml` | **AI 中心模块（+2）**：`ai-api`、`agent-runner` | 独立库 `swhi_ai`（`:3006`）承载密钥库、智能体/Skill 双层治理、短期双凭据代理与内部 MCP 桥；`agent-runner` 为接入 `factory-runner-net` 的受限 Node 24 DSH 热会话池（零 `bash`/`fs`/`web`） |
| `infra/compose.factory.yml` | **App Factory 模块（+3）**：`factory-api`、`factory-runner`、`factory-gateway` | 隔离 Node 24 SDK Runner（经 `ai-api` 租约代理调用模型）与预分配只读静态制品网关（默认 `3110–3129` 正式 + `3210–3229` 预览） |
| `infra/compose.sdk-demo.yml` | **SDK 验证模块（+1，仅测试环境）**：`sdk-test-app`（`:3081`） | 仅开发/QA 显式启用，严禁进入生产部署 |

*(辅助参考：`infra/compose.dev.yml` 用于隔离数据库开发测试参考，`infra/compose.prod.example.yml` 为生产 TLS/安全基线示例。)*

### 1.3 4 个显式锁定持久卷

为防止 Compose 项目名漂移导致生产/测试数据卷孤立或重建，全部核心持久卷均在对应 Compose 文件中以 `name:` 显式锁定：

1. `swhi-system_swhi_pgdata_local`（`infra/compose.yml`）：PostgreSQL 16 主数据卷（承载 `swhi_system`、`swhi_production`、`swhi_files`、`swhi_message`、`swhi_factory` 各隔离库）。
2. `swhi-system_swhi_files_data_local`（`infra/compose.files.yml`）：`file-api` 托管对象存储（`SWHI-Managed`）与外部挂载根目录 `/data/swhi-files`。
3. `swhi-system_swhi_preview_socket`（`infra/compose.files.yml`）：`files-preview` 与 `file-api` 间的 Unix Domain Socket IPC 卷（`/run/swhi-preview`）。
4. `swhi_factory_data`（`infra/compose.factory.yml`）：App Factory 仓外工作区、隔离 `dsh-home`、不可变制品与网关注册表卷（`/data/app-factory`）。

### 1.4 镜像不可变标签、配置隔离与安全红线

- **不可变镜像标签与按服务指纹复用**：全部自研服务镜像均通过 `SWHI_IMAGE_TAG`（及按服务覆盖变量 `SWHI_<SERVICE>_IMAGE_TAG`）显式打标，并在镜像 metadata 写入输入指纹 `org.swhi.input-fingerprint`（由 `scripts/deploy/lib/fingerprint.mjs` 按各 Dockerfile 实际输入计算）。部署时自动跳过未改动服务的镜像构建、数据库迁移与容器重启（保留 `--force-rebuild` 与 `--force-migrate` 强制开关）；发布完成后由 `scripts/deploy/lib/prune.sh` 按保留策略清理过期镜像，BuildKit 热缓存默认保留 `168h` 且预留 `8GB`（可通过 `SWHI_BUILDER_CACHE_KEEP_UNTIL` / `SWHI_BUILDER_CACHE_KEEP_STORAGE` 或 `--skip-image-prune` 调整）。
- **敏感配置解耦**：私有内网主机、SSH 别名与远端目录收口于被 `.gitignore` 忽略的 `.env.deploy.local`（模板见 `.env.deploy.example`），服务器运行密钥收口于远端 `.env.local-server`，严禁写入受版本控制的源码或文档。
- **运行时隔离**：`platform-api`、`production-api`、`file-api`、`files-preview` 等后端均以非 root（`10001:10001`）、`read_only: true`、`no-new-privileges:true` 与最小权限数据库账号运行；测试库强制以 `_test` 结尾并由 `assertIsolatedTestDatabaseUrl()` 防护。
- **严禁事项**：生产环境严禁部署 Vite dev server、`examples/sdk-test-app`、测试 fixture 或预设弱密码账号。

---

## 2. 原子静态发布、模块化部署与秒级回滚

部署入口统一为 `scripts/deploy-local.sh`（通过根 `package.json` `deploy:local*` 命令调用）：

```bash
# 全栈 / 模块化容器编排（在远端 SSH 主机增量构建与切换；自动启用 SSH ControlMaster 连接复用）
pnpm deploy:local                         # 日常多容器栈（core + production + files + message）
pnpm deploy:local:core                    # 最小 3 容器栈（postgres + platform-api + swhi-web）
pnpm deploy:local:full                    # 全量 12 容器栈（含 message / ai+agent-runner / App Factory，仅重建有变更服务）
pnpm deploy:local:full -- --force-rebuild # 强制重建全部目标前端与镜像（跳过指纹复用）
pnpm deploy:local:production              # 仅更新 Production 后端 + 前端静态发布
pnpm deploy:local:files                   # 仅更新 Files 后端/预览沙箱 + 前端静态发布
pnpm deploy:local:message                 # 仅更新 Message 后端 + 前端静态发布
pnpm deploy:local:ai                      # 仅更新 AI 中心后端 + 前端静态发布
pnpm deploy:local:factory                 # 仅更新 App Factory（含 AI 中心依赖）+ 校验 swhi-web 配置
pnpm deploy:local:factory:down            # 仅停止并移除 App Factory 容器（保留数据卷与其他模块）
pnpm deploy:local:api                     # 仅更新全部后端 API 容器并执行幂等迁移

# 零容器重启静态前端原子发布（默认本机纯 Node 构建 + rsync，--remote-build 切远端构建）
pnpm deploy:local:web                     # System Shell 静态发布
pnpm deploy:local:pm                      # Production Management 静态发布
pnpm deploy:local:files-web               # Files 静态发布
pnpm deploy:local:message-web             # Message 静态发布（:3087）
pnpm deploy:local:ai-web                  # AI 中心静态发布（:3088）
pnpm deploy:local:factory-web             # App Factory 静态发布
pnpm deploy:local:diagnostics-web         # 网关与联调诊断静态发布（:3086）
pnpm deploy:local:frontends               # 一次发布全部 7 个官方前端

# 秒级原子回滚（切换 current 软链并立即健康核验，零容器重启）
pnpm deploy:local:rollback -- <app> [release_id]
# 示例：pnpm deploy:local:rollback -- production-management

# 运维检查与 Nginx 配置热校验
pnpm deploy:local -- --web-config         # nginx -t 校验并应用 swhi-web 配置
pnpm deploy:local -- --status             # 查看容器状态与各应用健康检查
pnpm deploy:local -- --logs [service]     # 查看服务日志
pnpm deploy:local -- --down               # 停止容器（保留全部锁定数据卷）
```

**原子发布、批量 Turborepo 构建与自动回退机制（`scripts/deploy/lib/web-release.sh` + `scripts/deploy/lib/web-batch.sh`）**：
1. 批量前端发布（`--frontends` / `--factory` / `--full` 等）先通过单次 `pnpm exec turbo run build --filter=...` 并行构建并复用共享包缓存，按 `dist/` 内容指纹跳过未变更应用，对变更应用并发执行增量 `rsync --copy-dest`；
2. 每次变更产物写入不可变目录 `runtime/web/<app>/releases/<release_id>/`，校验关键入口（`index.html`、`assets/` 及各应用必选静态资产，如 `production-management` 校验 `favicon.svg`）；
3. 通过 `ln -sfn` + `mv -Tf` 原子切换 `current` 软链，并在发布后立即执行远端健康与静态资源回归探测，通过后落盘 `.dist-fingerprint`；
4. 若校验失败则自动切回上一健康版本（`previous`），确保持续可用；历史发布目录按保留窗口清理。

### 2.1 远端隔离测试与门禁沙箱（`scripts/remote-verify.sh`）

开发机仅保留 `pnpm dev:web` 与秒级 `pnpm check:static`，所有单测、真实 PostgreSQL 集成测试、类型检查、构建与 Playwright E2E 均通过 `scripts/remote-verify.sh` 卸载至远端 Linux 服务器隔离沙箱执行：

```bash
pnpm test:remote [@swhi/<pkg>]        # 远端单包或全仓单测 + 真实隔离 PG _test 集成测试（--no-pg 可跳过 PG）
pnpm test:scripts:remote              # 远端运行根脚本单测（scripts/*.test.mjs）
pnpm typecheck:remote [@swhi/<pkg>]   # 远端增量类型检查
pnpm lint:remote                      # 远端 ESLint + oxlint
pnpm build:remote [@swhi/<pkg>]       # 远端清理旧 dist 后基于 .turbo 缓存执行构建
pnpm test:e2e:remote [playwright参数]  # 远端无头 Chromium/WebKit E2E（只读复用宿主机 ms-playwright）
pnpm check:remote [-- --with-e2e]     # 远端全套 CI 门禁（static+lint+typecheck+test+build+artifacts+openapi）
pnpm exec:remote -- <任意命令>         # 在远端隔离工作区执行单文件测试等自定义命令（加 --with-pg 挂载测试库）
bash scripts/remote-verify.sh down    # 停止并清理 swhi-ci-postgres（追加 --clean 一并清空远端 CI 缓存目录）
```

- **硬隔离边界**：代码同步至 `${SWHI_REMOTE_CI_DIR:-${SWHI_REMOTE_DIR}-ci}/workspace`（脚本强制拒绝与线上 `${SWHI_REMOTE_DIR}` 重合或嵌套）；测试数据库运行于独立桥接网络 `swhi-ci-net` 下的内存盘容器 `swhi-ci-postgres`（`tmpfs`，不暴露宿主机端口、不创建持久卷，每次运行重建 `*_test` 隔离库），**绝不触碰线上 `swhi-system-postgres-1` 与 4 个锁定持久卷**。
- **持久缓存加速**：同一宿主机绑定挂载下复用 `pnpm-store` 硬链接、`node_modules` 与 `.turbo` 构建/测试缓存，锁文件指纹未变时自动跳过 `pnpm install`。

---

## 3. 初始化、迁移与业务 BFF 凭据轮换

```bash
# 1. 使用独立迁移账号执行向前兼容 SQL 迁移（带 advisory lock 与 SHA-256 checksum 校验）
DATABASE_MIGRATION_URL="postgresql://swhi_migrator:<secret>@<pg-host>:5432/swhi_system" \
  pnpm db:migrate

# 2. 首次部署初始化平台管理员（显式强密码 >= 12 位，无默认弱密码）
DATABASE_URL="postgresql://swhi_app:<secret>@<pg-host>:5432/swhi_system" \
BOOTSTRAP_ADMIN_LOGIN="sysadmin" \
BOOTSTRAP_ADMIN_DISPLAY_NAME="平台管理员" \
BOOTSTRAP_ADMIN_PASSWORD="<strong-secret>" \
  pnpm bootstrap:admin
```

### 3.1 业务 BFF 凭据与轮换（ADR-011 / ADR-023）

- `INTERNAL_SERVICE_CREDENTIALS` 接收 JSON 数组。每项包含 `id`、`appId`、`audienceOrigin`、`secretHash`（随机 256-bit 密钥文本的无换行 SHA-256 小写十六进制摘要）以及可选 `allowEnterpriseUpstreamToken`（布尔值，默认 `false`；仅对已授权访问企业上游 Token 桥接的服务如 `production.management` 开启，见 [ADR-023](../adr/ADR-023-enterprise-upstream-bff-bridge.md)）。
- 公共 Nginx 路由屏蔽 `/api/v1/internal/`。业务 BFF 经私网通道携带 `X-SWHI-Service-Id` 与 `X-SWHI-Service-Secret` 调用 Platform API。
- 轮换流程：先为同一 `appId` 与 `audienceOrigin` 增配新 `id` 与 `secretHash`，待全部 `platform-api` 实例加载后切换业务 BFF 密钥，最后移除旧 `id`。

### 3.2 业务 Widget / Todo Provider（ADR-012）

- `APP_PROVIDER_ENDPOINTS` 接收 JSON 数组，每项包含 `kind`（`widget` 或 `todo`）、`id`、`appId`、`endpoint`、`token`（Todo 另需 `label`）。
- Platform API 向固定端点发起携带 `Authorization: Bearer <token>` 的 JSON POST，严格按当前已认证用户的 `userId` 隔离数据权限。

---

## 4. 日常运维操作

- **账号、应用分阶段开放与授权管理**：管理员通过 `POST /api/v1/admin/users`、`PATCH /api/v1/admin/users/:id`、`PUT /api/v1/admin/apps/:appId`（生产环境自动拒绝 `category: "testing"`）及 `POST/DELETE /api/v1/admin/grants`（企业认证模式下通过企业权限中心菜单 `swhi:app:<appId>` 按角色分发）管理账号、应用可见范围与能力授权；桌面图标、小组件、待办与 Spotlight 协同检索均自动按当前用户已授权且启用的应用范围隔离；停用账号或重置密码自动在事务内撤销全部活跃会话。
- **健康检查与请求追踪**：
  - 存活检查：`GET /health/live`
  - 就绪检查（含 DB / 依赖探测）：`GET /health/ready`
  - 所有响应均附带 `X-Request-Id` 并与 `audit_events` 及脱敏结构化日志关联。

---

## 5. PostgreSQL 备份与隔离恢复演练

> 生产与测试服推荐配置每日凌晨定时任务运行统一脚本 `scripts/nightly-backup.sh`（自动执行磁盘水位检查、`swhi_system` 与 `swhi_files` 一致性转储、双空白隔离库恢复核验及保留期清理）；Files 托管对象存储（`wg_oss` / POSIX / S3）专项细则见 [`docs/ops/files-backup-and-rollback.md`](files-backup-and-rollback.md)。

```bash
# 1. 在远端服务器对 PostgreSQL 逻辑一致转储（以 swhi_system 为例，其余库同理）
docker exec swhi-system-postgres-1 \
  pg_dump -U swhi_migrator -d swhi_system --format=custom --file=/tmp/swhi_backup.dump

# 2. 在空白隔离库验证恢复（严禁直接在运行库覆盖测试）
docker exec swhi-system-postgres-1 psql -U swhi_migrator -d postgres \
  -c "DROP DATABASE IF EXISTS swhi_restore_drill;" \
  -c "CREATE DATABASE swhi_restore_drill;"
docker exec swhi-system-postgres-1 \
  pg_restore -U swhi_migrator -d swhi_restore_drill --no-owner --exit-on-error /tmp/swhi_backup.dump

# 3. 核验关键表与迁移记录，演练结束后清理临时库
docker exec swhi-system-postgres-1 psql -U swhi_migrator -d swhi_restore_drill \
  -c "SELECT count(*) AS users FROM users; SELECT count(*) AS migrations FROM schema_migrations;"
docker exec swhi-system-postgres-1 psql -U swhi_migrator -d postgres \
  -c "DROP DATABASE IF EXISTS swhi_restore_drill;"
```

**回滚原则**：
1. 前端静态回归异常：直接执行 `pnpm deploy:local:rollback -- <app>` 秒级原子回切；
2. 后端服务回归异常：切回上一不可变镜像标签（`SWHI_IMAGE_TAG`）；数据库迁移遵循 expand-contract 向前兼容原则，旧版本后端可安全兼容新增列/表；
3. 极端数据故障：先对通过隔离恢复核验的备份包在新库重建，再停写切换，严禁未经核验直接覆盖现场库。
