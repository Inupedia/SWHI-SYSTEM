# ADR-026 · 独立第一方「网关与联调诊断」应用（`dev.diagnostics`）

- **状态**：已采纳
- **日期**：2026-12-18
- **关联**：[ADR-011](ADR-011-cross-app-trusted-identity-and-production-auth.md)、[ADR-022](ADR-022-enterprise-login.md)、[ADR-023](ADR-023-enterprise-upstream-bff-bridge.md)

## 背景

SWHI System 采用「桌面宿主 + 独立 Origin 第一方应用 + 服务端 BFF 白名单转发」架构（如 `production-api` 将 `/api/v1/ext/{pm,system,resource}/*` 转发至外部团队维护的企业微服务 `sw-pm` / `system` / `resource`）。

在跨团队联调过程中，业务前端看到的往往只是脱敏后的统一错误提示（例如 `502 UPSTREAM_BUSINESS_ERROR`：「服务器内部错误，请联系管理员。」）。外部业务服务团队没有 SWHI 宿主机 SSH 或 Docker 日志权限，难以快速区分以下四类根因：

1. SWHI 平台会话 / 锁屏 / `app_grants` 权限问题；
2. ADR-023 企业上游令牌桥接缺失、过期或解密异常；
3. SWHI 网关到外部上游服务之间的网络连通性或 `AppId` / `ClientId` 头配置问题；
4. 外部上游服务自身内部异常（如 `/sw-pm/v3/api-docs` 可达但 `/sw-pm/workbench/calendar` 返回 RuoYi `code=500`）。

同时，引入联调诊断能力不得破坏既有的安全红线：绝不向浏览器暴露任何 `Bearer` 令牌、Cookie、CSRF 密钥或 `X-SWHI-Service-Secret`；绝不允许 SSRF 或任意写操作探测；在未显式启用的环境中必须默认关闭（Fail Closed）。

## 决策

采用**零新增后端容器、零新增数据库表**的轻量化架构，落地独立第一方诊断应用 `apps/dev-diagnostics`（App ID：`dev.diagnostics`，包名：`@swhi/dev-diagnostics`）：

### 1. 独立 Origin 与 Nginx 严格路由隔离

- `apps/dev-diagnostics` 作为独立 Origin 第一方应用登记在 `infra/apps.catalog.json`（本地开发端口 `5178`，远端 `swhi-web` 端口 `${DIAGNOSTICS_HTTP_PORT:-3086}:8086`），完全复用 `@swhi/system-ui`、`@swhi/system-sdk`、`@swhi/system-theme-adapters` 与 `@swhi/api-client`。
- `infra/web/conf.d/diagnostics.conf.template` 仅将 `/api/v1/diagnostics/` 与 `/health/` 反向代理至 `platform-api:3001`，并显式对 `/api/v1/internal/` 及所有其他 `/api/` 路径返回 `404`。
- `DIAGNOSTICS_PUBLIC_ORIGIN` 绝不加入 System Shell 的 `TRUSTED_ORIGINS`，仅在 `DIAGNOSTICS_ENABLED=true` 时加入 `ALLOWED_APP_ORIGINS` 与 `CSP_FRAME_SRC_ORIGINS_*`。

### 2. 双闸门开关与零新表会话认证

- **环境总闸门（Fail Closed）**：`platform-api` 与 `production-api` 新增 `DIAGNOSTICS_ENABLED`（默认 `false`）；未开启时，所有 `/api/v1/diagnostics/*` 与 `/api/v1/internal/diagnostics/*` 路由恒返回 `404 NOT_FOUND`。
- **独立应用会话（零新增 DB 表）**：`dev.diagnostics` 遵循 ADR-011 Launch Ticket 协议，向 `POST /api/v1/diagnostics/auth/redeem-ticket` 兑换一次性票据，复用现有 `business_session_bindings` 表建立绑定记录，签发独立的 `HttpOnly` HMAC 签名 Cookie（`swhi_diagnostics_session`，生产环境强制 `__Host-` 前缀与 HTTPS）与绑定会话的 `X-CSRF-Token`。每次请求实时回查 PostgreSQL 会话、锁屏态（`423 SESSION_LOCKED`）、账号状态与 `app_grants` 授权。
- **最小权限注册**：注册脚本 `services/platform-api/src/scripts/register-dev-diagnostics.ts` 默认仅授权 `platform_admin`（可选通过 `DIAGNOSTICS_APP_GRANT_LOGINS` 显式追加联调工程师账号），绝不向全体普通员工默认开放。

### 3. 脱敏追踪缓冲区与只读白名单探针

- **`production-api` 内存环形缓冲区（`EnterpriseProxyTraceBuffer`）**：容量 300 条 FIFO，记录每次 `/api/v1/ext/*` 转发与诊断探针的脱敏元数据（`requestId`、`domain`、`method`、脱敏 `extPath`、`upstreamPath`、透传请求头**名称列表**、`upstreamStatus`、`upstreamCode`、`statusCode`、`errorCode`、`upstreamMessage`、`durationMs`、`outcome`），严格过滤查询参数与响应体中的敏感字段，绝不缓存任何令牌或原始凭据。
- **用户隔离**：`GET /api/v1/diagnostics/traces` 对普通被授权用户强制锁定 `scope=self`（仅可见本人请求），仅 `platform_admin` 可切换 `scope=all`。
- **只读白名单试调（零 SSRF、零写操作）**：`POST /api/v1/diagnostics/probes/run` 经由 `platform-api` 复用的 `business_session_bindings` ID 委派 `production-api` 执行真实令牌桥接与头透传，服务端 `validateSafeDiagnosticProbe` 仅允许非流式 `GET` 与显式只读 `POST` 查询白名单，响应预览经 `redactJsonPreview` 脱敏并截断至 4 KiB，同时写入平台 `audit_events`。
- **6 级分层链路自检（`POST /api/v1/diagnostics/connectivity-check`）**：按顺序验证平台会话 → 企业上游令牌解密可用性 → `GET /system/user/getInfo` → `GET /sw-pm/v3/api-docs` → BFF 心跳 `GET /sw-pm/hello/` → BFF 业务探针 `POST /sw-pm/workbench/calendar`，自动输出中文根因研判结论与可一键复制的跨团队排查摘要（含 `Request ID`，零凭据）。

## 后果

- **正面收益**：外部团队无需 SSH 或服务器日志即可在桌面内自助定位网关 vs 上游故障，并一键复制带 `Request ID` 的脱敏排查回执；零额外容器与零新数据库迁移；对现有默认部署零影响。
- **运维约束**：内存追踪缓冲区仅保存最近 300 条（进程重启即清空），不替代长期集中日志；开启诊断需在远端 `.env.local-server` 显式设置 `DIAGNOSTICS_ENABLED=true` 并完成 `swhi-web` 与后端更新。
