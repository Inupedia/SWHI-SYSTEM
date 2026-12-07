# SWHI System 威胁模型与安全控制矩阵

## 1. 信任边界

1. **浏览器 ↔ Platform API**：公网/内网不可信客户端与后端可信边界。所有身份、权限、目录与数据持久化以服务端 PostgreSQL 为唯一权威。
2. **System Shell ↔ 业务 App iframe**：跨源不受控业务脚本与桌面宿主边界。`HostRpcBridge` 强制隔离来源、权限与所有权，严禁传递凭据或暴露其他窗口。
3. **Platform API ↔ PostgreSQL**：运行账号（`swhi_app`）与迁移账号（`swhi_migrator`）分离，运行账号无 DDL/owner 权限，且对 `audit_events` 仅具备 `SELECT, INSERT`（不可删除篡改）。

## 2. 关键威胁与已实施控制

| 威胁类别 | 防护措施 | 验证用例 |
|---|---|---|
| 凭据暴力破解 / 账号枚举 | Argon2id（19 MiB, t=2, p=1）、用户不存在执行 dummy 哈希均衡耗时、统一错误提示、登录/解锁滑动窗口限流 `429` + 审计 | T04 (`platform-api.test.ts`) |
| 会话劫持 / 固定 / 失效残留 | 256-bit CSPRNG token 仅存 SHA-256 哈希；生产强制 `__Host-` + `HttpOnly; Secure; SameSite=Lax`；登录与解锁强制轮换会话；停用/改密立即撤销全部会话 | T05, T06, T24 |
| 锁屏绕过 / 锁屏后 iframe 通信残留 | 锁屏状态写入 DB `sessions.locked_at`；锁定后全部 `/me/*` 与 `/admin/*` 返回 `423 SESSION_LOCKED`；`EmbeddedAppHost` 同步冻结 `HostRpcBridge`（所有入站 RPC 立即拒绝为 `UNAUTHORIZED`、阻断出站事件并覆盖锁屏遮罩）；解锁须重验 Argon2id 密码且不延长绝对过期时间 | T06, P0-04 (`host-rpc-bridge.test.ts`, `system.e2e.spec.ts`) |
| CSRF / 跨站伪造 | 全部写接口（含 login）校验精确 `Origin` 白名单；已认证写接口强制校验会话绑定 HMAC `X-CSRF-Token`（恒定时间比对） | T22 |
| 跨用户越权 (IDOR) | 所有受保护端点严格从服务端会话读取 `userId`，不信任请求体 `userId`；通知 `PATCH` 按 `(id, user_id)` 过滤，越权返回 `404`；普通员工调用 `/admin/*` 返回 `403`；小组件与待办严格按用户授权应用目录交集校验 | T07, T18, T22, P1-02, P1-03 |
| 点击劫持 / XSS / 脚本注入 | `frame-ancestors 'none'`、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、动态 `CSP_FRAME_SRC_ORIGINS`（与 `ALLOWED_APP_ORIGINS` 同步）；所有标题/用户名/通知/Widget/Todo 数据纯文本渲染，禁止 `dangerouslySetInnerHTML` 与 `eval` | T17, T22, P1-04 |
| 恶意 iframe / 沙箱冲突 / RPC 伪造 | 显式 `trustMode` 强校验（`trusted_internal` 禁止同源并校验 `ALLOWED_APP_ORIGINS`、`restricted_external` 显式拒绝）；每次挂载与 iframe 刷新独立递增 `windowGeneration`、生成 CSPRNG `nonce` 与 `MessageChannel`；精确 `targetOrigin`（禁用 `*`）；版本/大小(64KiB)/频控/能力交集校验；权限撤销/关闭/注销即刻吊销端口 | T14, T15, P0-03, P0-04 |
| 跨应用身份伪造（前端篡改 userId） | 绝不向 iframe 暴露 Platform Session Token；为业务应用 BFF 提供 30 秒短期、单次消费、绑定 `(appId, audienceOrigin, sessionId)` 的 Launch Assertion Ticket（仅存 SHA-256 哈希，需服务间 `X-SWHI-Service-Secret` 恒定时间校验后原子核销） | P0-02 (`platform-api.test.ts`, ADR-011) |
| 低信任通知滥用 / 伪造业务待办 | `POST /api/v1/me/notifications` 仅允许写入本人通知且强制验证 `app_grants` 包含 `notification:create`；业务待办独立收口于 `TodoAggregatorService`（`/api/v1/me/todos`），禁止将通知冒充正式审批待办，并强制校验 `item.appId === provider.appId` | T18, P1-03 (`platform-api.test.ts`, ADR-012) |

## 3. 已知边界与 Phase 2 演进

- Phase 1.1 采用本地 Argon2id 账号体系 + 预留 `AuthProvider` 接口 + 面向业务 BFF 的 Launch Assertion Ticket 兑换机制，**尚未接入企业 LDAP/AD/OIDC IdP**；生产上线前仍需完成企业身份源对接、独立第三方渗透测试与生产 SRE 运维签收。
- Phase 1.1 不包含本地 Tauri/Rust 进程与 Sandbox，相关安全边界将在原生桌面阶段单独评审。
