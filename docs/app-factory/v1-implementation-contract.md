# App Factory V1 实施契约（内部）

> 本文件是 AF-S1–S7 实施期间各工作流的共享接口说明，不是用户文档。权威需求仍为 [总计划](plan.md)、[架构](architecture.md)、[工程](engineering.md)、[安全](security.md) 与 [验收](acceptance.md)。

## 1. 运行单元与端口（Local Server）

| 单元 | 容器/服务 | 端口 | Origin |
| --- | --- | --- | --- |
| App Factory UI | `apps/app-factory` | 3085 | `http://<host>:3085` |
| Factory BFF | `services/app-factory` | 3004（仅内网） | 由 UI 同源 nginx `/api/` 代理 |
| SDK Runner | `services/app-factory/runner` | 3010（仅内网） | 不暴露浏览器 |
| 制品网关（正式） | `services/app-factory/gateway` | 3110–3209 | 每个生成 App 一个独立 Origin |
| 制品网关（预览） | 同上 | 3210–3309 | 每个预览一个独立 Origin |
| Factory PostgreSQL | 同一 postgres 容器 | 5432 | 数据库 `swhi_factory` |

浏览器只访问 3085 与 3110–3309。Runner、Factory BFF 内部端口不得通过 nginx 暴露。

## 2. 认证与访问

- Factory UI 是 `trusted_internal` 第一方应用 `factory.workspace`，Manifest 声明 `session:summary`、`theme:read`、`window:title`；Host 通过 `session.getLaunchTicket` 发 30 秒一次性票据。
- UI `POST /api/v1/app-factory/auth/exchange`（同源，Body `{ticket}`）→ 设置 `HttpOnly` host-only `swhi_factory_session` Cookie，返回 `csrfToken`。
- 所有写请求带 `x-csrf-token`；BFF 对每个请求回查平台业务会话族与锁屏状态。
- 生成 App 只申请 `theme:read` 与 `window:title`。预览不进入 Catalog/Launchpad/Spotlight。
- 制品访问：Factory BFF 签发 HMAC 一次性票据，票据放 URL fragment（不发送到服务器/日志），网关 bootstrap 用 POST 换取 host-only Cookie，再跳转 `/__gw/app/`。

## 3. Factory BFF API（浏览器）

成功响应不含密钥、原生 Session ID、磁盘路径。

| 方法/路径 | 请求 | 响应 |
| --- | --- | --- |
| `POST /api/v1/app-factory/auth/exchange` | `{ticket}` | `SessionResponse` |
| `GET /api/v1/app-factory/session` | — | `SessionResponse` |
| `POST /api/v1/app-factory/auth/logout` | — | `{ok}` |
| `GET /api/v1/app-factory/creations?cursor=&limit=` | — | `{creations, nextCursor}` |
| `POST /api/v1/app-factory/creations` | `CreateCreationRequest` | `202 {creationId, jobId}` |
| `GET /api/v1/app-factory/creations/:id` | — | `CreationDetail` |
| `POST /api/v1/app-factory/creations/:id/refinements` | `CreateRefinementRequest` | `202 {jobId}` |
| `GET /api/v1/app-factory/jobs/:id` | — | `JobSnapshot` |
| `GET /api/v1/app-factory/jobs/:id/events?after=` | — | `{jobId, events, nextAfter, resyncRequired}` |
| `POST /api/v1/app-factory/jobs/:id/cancel` | `{idempotencyKey}` | `{jobId,status,operationState}` |
| `POST /api/v1/app-factory/jobs/:id/preview` | `{versionId?}` | `{previewId,versionId,status,expiresAt}` |
| `POST /api/v1/app-factory/creations/:id/releases/:version/install` | `{expectedRevision,idempotencyKey}` | `202 {operationId}` |
| `POST /api/v1/app-factory/creations/:id/rollback` | `{versionId,expectedRevision,idempotencyKey}` | `202 {operationId}` |
| `POST /api/v1/app-factory/creations/:id/uninstall` | `{expectedRevision,idempotencyKey}` | `202 {operationId}` |
| `GET /api/v1/app-factory/operations/:id` | — | `ReleaseOperation` |

错误码：401 未认证、423 平台锁屏、403 CSRF/Origin、404 owner 不匹配或不存在、409 revision/幂等冲突、400 输入、429 限额、503 未启用/基础设施不可用、410 预览过期。

DTO 定义在 `packages/app-factory-contracts/src/`。所有响应由 Zod schema 校验。

## 4. Host 接口（System）

新增 RPC（仅 `factory.workspace` 可调用，Host 在 handler 内再次校验 appId 与有效 grant）：

| 方法 | 载荷 | 说明 |
| --- | --- | --- |
| `factory.refreshCatalog` | `{}` | Host 自行调用 `/me/apps` 并 `registerCatalog` |
| `factory.openPreview` | `{previewId}` | Host 调 Platform API `POST /api/v1/me/app-factory/previews/:previewId` 获取可信描述符，创建 transient 窗口 |

Host 侧新增 transient 窗口能力：不进入 Catalog/Dock/Launchpad/Spotlight，不持久化恢复；窗口渲染复用 `EmbeddedAppHost`。描述符 `PreviewDescriptor`（见 contracts）含 `entry`（已带访问票据 fragment）、`origin`、`capabilities`、`window`、`title`、`expiresAt`。

## 5. Platform API 新增内部接口

| 方法/路径 | 调用方 | 说明 |
| --- | --- | --- |
| `POST /api/v1/internal/app-factory/publish` | Publisher (`factory.publisher`) | 原子 upsert `factory.generated.*` Manifest + owner grant + 审计；CAS `expectedRevision`；返回 revision |
| `POST /api/v1/internal/app-factory/unpublish` | Publisher | 原子停用 + 撤销 owner grant + 审计；CAS |
| `POST /api/v1/me/app-factory/previews/:previewId` | 浏览器（平台会话） | 校验 Factory grant + 解锁，调用 BFF 内部接口换取 `PreviewDescriptor` |
| `POST /api/v1/me/apps/:appId/access-ticket` | 浏览器（平台会话） | 为生成 App 换发网关一次性票据；仅 Factory 生成命名空间 |

Platform API 需要配置：`APP_FACTORY_INTERNAL_URL`、`APP_FACTORY_INTERNAL_TOKEN`、`FACTORY_GATEWAY_TICKET_SECRET`、`FACTORY_PUBLIC_HOST`、`FACTORY_OFFICIAL_PORT_BASE/COUNT`。

## 6. Runner 内部接口

`services/app-factory/runner` Node 24 + `@deepseek-ai/dsh@0.2.2-rc.5` + `@deepseek-ai/dsh-sdk-client@0.2.2-rc.5`。

- `GET /health/ready` → `RunnerHealth`
- `POST /internal/runner/jobs`（`RunnerStartRequest`）→ `RunnerStartResponse`
- `POST /internal/runner/jobs/:id/cancel` → `{ok}`
- `GET /internal/runner/jobs/:id` → `{state: running|idle|unknown}`
- Runner → BFF：`POST /internal/runner/events`（`RunnerEventNotification`）、`POST /internal/runner/complete`（`RunnerCompleteRequest`）。所有调用带 `x-factory-runner-token`。

Runner 三阶段：Design → Build → Ship。DSH `sdk` profile，`DSH_PERMISSION_MODE=danger-full-access`（外层容器隔离），`customSkillDirs` 指到只读 preset。每阶段独立 DSH session；阶段结束后关闭 harness，再由可信 verifier 执行静态检查、构建、隐藏测试。Agent 不能写隐藏测试、gate 判定或发布证据。

## 7. 产物布局

```
/data/app-factory/
  workspaces/<jobId>/           # 每次 job 独立，仓外
  dsh-home/<jobId>/             # 原生会话与凭据隔离
  artifacts/
    jobs/<jobId>/               # 原始证据与 dist
    previews/<previewId>/       # 预览制品（不可变）
    releases/<appId>/<version>/ # 正式制品（不可变）
  gateway/registry.json         # 网关只读注册表（原子写）
```

## 8. 部署端口与环境

`.env.local-server` 追加：

```
FACTORY_HTTP_PORT=3085
FACTORY_API_PORT=3004
FACTORY_RUNNER_PORT=3010
FACTORY_OFFICIAL_PORT_BASE=3110
FACTORY_OFFICIAL_PORT_COUNT=100
FACTORY_PREVIEW_PORT_BASE=3210
FACTORY_PREVIEW_PORT_COUNT=100
```

`ALLOWED_APP_ORIGINS` 与 `CSP_FRAME_SRC_ORIGINS` 必须包含 `factory.workspace` Origin 以及 3110–3309 全部预分配 Origin。生成 App 的 Manifest `allowedOrigins` 只包含自己的正式 Origin。
