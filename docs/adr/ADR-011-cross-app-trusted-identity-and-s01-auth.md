# ADR-011：跨应用可信身份认证与 S01 业务接入契约

- **状态**：已采纳（Phase 1.1）
- **日期**：2026-12-07
- **关联问题**：P0-02（统一登录跨应用信任传递）、P0-03（应用信任模式与沙箱一致性）

## 背景

在 Phase 1 中，SWHI System 已经具备真实的 Argon2id 登录、HttpOnly Cookie Session、CSRF 与锁屏机制，但通过 `@swhi/system-sdk` 暴露给 iframe 的 `session.getUserSummary()` 仅包含 `{ id, displayName, login }`：

1. **不可信作后端鉴权**：业务系统后端（如即将接入的 S01 `swhi-production-management`）绝不能信任前端通过 HTTP Header / Body 传来的 `userId`。
2. **禁止泄露平台 Session**：System 绝不能将自身 `HttpOnly` 会话 Cookie 或会话 Token 通过 `postMessage` 暴露给 iframe 中的业务前端。
3. **禁止私造长期身份协议**：应优先复用成熟的同站点 OIDC/SSO 体系；在企业尚未提供统一 IdP 的过渡阶段，需要一个最小、可审计、短期一次性的服务端票据交换机制。

## 决策

### 1. 明确三种应用信任模式（P0-03）

在 `AppManifest.trustMode` 中强制显式声明信任模式，并通过 Zod `.superRefine`、Platform API 与 `EmbeddedAppHost` 三层一致拦截冲突配置：

| `trustMode` | 沙箱策略 | SDK 能力 | Phase 1.1 支持状态 |
|---|---|---|---|
| `trusted_internal` | 独立 Origin iframe + 审核后 `allow-same-origin`（与 Host 仍受浏览器同源策略隔离） | 受控授权能力交集 | **支持（默认）** |
| `external_link` | 独立新标签页（`noopener,noreferrer`），不进入 iframe 宿主 | 无（强制 `[]`） | **支持** |
| `restricted_external` | 不透明沙箱（`allowSameOrigin: false`），无 SDK 能力 | 无（强制 `[]`） | **明确拒绝注册（暂不支持）** |

### 2. 跨应用可信认证双轨制（Phase 2 S01 接入契约）

1. **首选方案（企业已具备 OIDC / SAML IdP）**：
   - 采用同站点独立子域名拓扑：`workspace.<corp>`、`s01.apps.<corp>`、`s02.apps.<corp>`。
   - S01 前端/后端直接通过标准 **OIDC Authorization Code + PKCE** 与企业 IdP 完成登录，签发 S01 独立作用域的 `HttpOnly` 业务会话 Cookie；SWHI System 不触碰也不代持 S01 业务凭证。
2. **内置过渡方案（企业 IdP 就绪前）：一次性应用启动票据（Launch Assertion Ticket）**：
   - **签发**：已登录且未锁屏的用户打开已授权的 `trusted_internal` 应用时，System Host 可调用 `POST /api/v1/apps/:appId/launch-ticket`（强制 Origin + CSRF + 实时授权校验），Platform API 生成 256-bit 随机票据，数据库 `app_launch_tickets` 仅存 SHA-256 哈希，绑定 `(user_id, session_id, app_id, audience_origin)`，有效期 **30 秒**。
   - **服务端核销**：业务应用 BFF（如 S01 后端）通过私网服务间通道调用 `POST /api/v1/internal/launch-tickets/redeem`（携带后端私有密钥 `X-SWHI-Service-Secret`，浏览器不可见），Platform API 原子执行 `UPDATE ... SET consumed_at = now()`，同时复核父会话未注销、未锁屏、未过期且用户仍持有该应用授权，核销成功后返回可信用户与角色声明；S01 后端据此签发自身独立的业务会话 Cookie。
   - **安全不变量**：票据单次有效（重放即 `401`）；受众 Origin 或 `appId` 不匹配即拒绝；父会话锁屏或注销后票据立即失效；浏览器无法直接核销。

## 后果

- S01 接入阶段无需修改 System 认证核心，可平滑对接企业 OIDC 或直接复用本契约完成可信会话建立。
- 彻底消除了默认 `allowSameOrigin: false` 与精确 Origin 握手自相矛盾的配置陷阱。
