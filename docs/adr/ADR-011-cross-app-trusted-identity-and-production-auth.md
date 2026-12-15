# ADR-011：跨应用可信身份认证与 Production Management 业务接入契约

- **状态**：已采纳（Phase 1.1，已补充第二轮评审的服务身份与会话核验）
- **日期**：2026-12-07
- **关联问题**：P0-02（统一登录跨应用信任传递）、P0-03（应用信任模式与沙箱一致性）

## 背景

在 Phase 1 中，SWHI System 已经具备真实的 Argon2id 登录、HttpOnly Cookie Session、CSRF 与锁屏机制，但通过 `@swhi/system-sdk` 暴露给 iframe 的 `session.getUserSummary()` 仅包含 `{ id, displayName, login }`：

1. **不可信作后端鉴权**：业务系统后端（如即将接入的 Production Management `swhi-production-management`）绝不能信任前端通过 HTTP Header / Body 传来的 `userId`。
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

### 2. 跨应用可信认证双轨制（Phase 2 Production Management 接入契约）

1. **首选方案（企业已具备 OIDC / SAML IdP）**：
   - 采用同站点独立子域名拓扑：`workspace.<corp>`、`production.apps.<corp>`、`files.apps.<corp>`。
   - Production Management 前端/后端直接通过标准 **OIDC Authorization Code + PKCE** 与企业 IdP 完成登录，签发 Production Management 独立作用域的 `HttpOnly` 业务会话 Cookie；SWHI System 不触碰也不代持 Production Management 业务凭证。
2. **内置过渡方案（企业 IdP 就绪前）：一次性应用启动票据（Launch Assertion Ticket）**：
   - **签发**：已登录且未锁屏的用户打开已授权的 `trusted_internal` 应用时，System Host 可调用 `POST /api/v1/apps/:appId/launch-ticket`（强制 Origin + CSRF + 实时授权校验），Platform API 生成 256-bit 随机票据，数据库 `app_launch_tickets` 仅存 SHA-256 哈希，绑定 `(user_id, session_id, app_id, audience_origin)`，有效期 **30 秒**。
   - **服务端核销**：业务 BFF 经私网调用 `POST /api/v1/internal/launch-tickets/redeem`，携带 `X-SWHI-Service-Id` 与 `X-SWHI-Service-Secret`。注册表为每个凭据固定一个 App 与精确受众 Origin，兑换请求的声明必须与服务身份一致。Platform API 在同一事务中消费票据并建立业务会话绑定，复核当前 App 清单、授权和父平台会话，再返回可信用户、角色、业务会话绑定 ID 和绝对过期时间。
   - **票据有效性**：票据只能消费一次。旧会话的票据在解锁轮换后失效。锁屏期间拒绝核销，注销、到期和授权撤销后拒绝核销。公开反向代理屏蔽内部接口。

### 3. 平台会话族与业务访问核验

- 每次登录建立新会话族。解锁保留会话族，轮换平台会话 ID、Cookie 和 CSRF，延用原绝对到期时间。退出、账号停用、密码重置撤销相应会话族。撤销应用授权会删除该授权关联的业务会话绑定，重新授权需要重新兑换。
- BFF 在它自己的服务端会话中保存 `businessSessionId`。每次处理受保护请求前，用本应用服务凭据调用 `POST /api/v1/internal/business-sessions/status`，Body 为 `{ "businessSessionId": "<uuid>" }`。只有 `active` 允许进入业务鉴权。`locked` 拒绝请求，平台解锁后可以恢复。`inactive` 拒绝请求并使业务 Cookie 对应的本地会话失效。平台请求超时、错误或响应无法验证时拒绝该次请求，随后可重新核验。BFF 不缓存允许结果，业务 Cookie 的最长有效期受核销返回的 `sessionExpiresAt` 约束。
- Platform API 按同一 App 和 Origin 范围核验绑定。未知绑定、其他 App 的绑定、已过期或已撤销的会话统一返回 `inactive`。

### 4. Production Management 真实接入验收

- Host 在当前授权的 `trusted_internal` iframe 完成既有精确 Origin、来源、nonce 与协议版本握手后，按业务登录需求签发票据。票据限定在当前会话与窗口代次，通过已绑定的 MessagePort 交付。锁屏、注销、授权撤销、窗口关闭或重载后，丢弃仍在途的发票响应。票据仅在内存中流转，避免进入 URL、持久存储、遥测与日志。
- Production Management 前端将票据提交到同 Origin 的 BFF；BFF 校验请求来源，经私网核销，建立独立、主机限定的 `Secure` 与 `HttpOnly` Cookie。BFF 接入上述状态核验，同时执行 Production Management 自身的业务权限判断。
- 验收覆盖真实浏览器票据交付、独立业务 Cookie、服务身份隔离、锁屏阻断、解锁恢复和平台退出后持旧业务 Cookie 的请求被拒绝。这个验收随真实 Production Management 接入执行。

## 后果

- Production Management 接入可选择企业 OIDC，或按本契约实现 Host 交付与 BFF 登录、业务会话和状态核验。
- 彻底消除了默认 `allowSameOrigin: false` 与精确 Origin 握手自相矛盾的配置陷阱。
