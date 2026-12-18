# ADR-005：真实身份认证、Cookie 会话、锁屏与账号治理

- **状态**：已采纳
- **日期**：2026-12-07
- **相关规范**：[`docs/security/threat-model.md`](../security/threat-model.md)

## 背景

企业工作空间必须建立真实的后端身份认证与会话控制，禁止前端演示登录、禁止将凭据或会话 token 写入 `localStorage`、禁止客户端本地状态替代锁屏鉴权。同时当前尚未接入企业正式 IdP，需为未来 LDAP/AD/OIDC 留出清晰接口。

## 决策

1. **可替换 `AuthProvider` 抽象**：后端定义 `AuthProvider` 接口，V1 提供 `LocalAuthProvider`（Argon2id，`memoryCost: 19456 KiB`、`timeCost: 2`、`parallelism: 1`；用户不存在时执行等价耗时 dummy 校验以防时序枚举）；不宣称已完成企业 SSO。
2. **不透明随机 Token + HttpOnly Cookie**：会话 token 为 256-bit CSPRNG 随机值，数据库仅存 SHA-256 哈希。生产强制 `__Host-swhi_session` + `HttpOnly; Secure; SameSite=Lax; Path=/`；开发环境使用 `swhi_dev_session` 并在生产环境启动时拒绝不安全配置。
3. **双层防 CSRF**：所有写接口（含登录与解锁）强制校验精确 `Origin` 白名单；有会话的写接口额外强制校验会话绑定的 `X-CSRF-Token`（恒定时间比对）。
4. **服务端锁屏语义**：`POST /api/v1/auth/lock` 在数据库写入 `locked_at`；锁屏后所有业务与管理接口均返回 `423 SESSION_LOCKED`；`POST /api/v1/auth/unlock` 重新验证 Argon2id 密码、轮换会话 token 与 CSRF token 并解除锁定，但不延长绝对会话过期时间（默认 8 小时）。
5. **最小权限与账号治理**：不开放公开注册；无默认管理员密码，须经 `pnpm bootstrap:admin` 显式提供 >=12 位强密码初始化。账号停用或密码重置立即撤销其全部活跃会话。

## 后果

- 满足 T04–T07、T22 安全红线，且跨标签页可通过 `BroadcastChannel` 通知彼此向服务端重新拉取状态（不广播任何敏感凭据）。
