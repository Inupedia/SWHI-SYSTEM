# ADR-022 · 企业账号登录

- **状态**：已采纳
- **日期**：2026-12-25
- **关联**：[ADR-005](ADR-005-auth-session-and-lock.md)、[ADR-011](ADR-011-cross-app-trusted-identity-and-production-auth.md)

## 范围

本期接入账号密码登录、锁屏解锁，以及基于企业独立应用菜单树（`GET /system/menu/getRouters`）的 SWHI App 授权与 App 内细粒度权限同步。企业认证服务保留账号、密码、身份核验与菜单角色配置；SWHI 继续管理工作空间会话、个人设置、App 清单白名单与宿主能力边界。暂不接入统一注销和老系统传统页面免登。

## 认证与权限同步过程

1. Platform API 启动时选择唯一认证源。默认使用本地 Argon2id。配置 `AUTH_PROVIDER=enterprise` 后，外部认证失败、超时和协议异常均不回退到本地密码。仅服务端读取对接参数。
2. 使用企业认证服务的 `@ApiEncrypt` 协议向 `POST /auth/login` 提交 PC 端密码登录请求。每次请求生成新的 AES 密钥，用前端请求加密公钥封装至 `encrypt-key`。检查登录结果、应用标识和有效期。
3. 携带本次 Bearer Token 与 `appid` 请求 `GET /system/user/getInfo` 与 `GET /system/menu/getRouters`，核验用户、租户及启用状态。数字 ID 必须可无损解析，大整数采用十进制字符串。请求不跟随重定向。
4. 基于 `getRouters` 返回的一级菜单（`swhi:app:<appId>` 与 `system` 宿主树）与 `getInfo.permissions`，无硬编码地提取用户可访问的已注册 SWHI App 列表、各 App 专属细粒度权限集合（`app_grants.granted_permissions`，迁移 `0007_app_grant_permissions.sql`）以及系统宿主细粒度权限（`users.system_permissions`，迁移 `0019_user_system_permissions.sql`，如 `swhi:admin:storage:view` / `swhi:admin:storage:switch` 等存储管理与引擎切换权限）；仅当菜单包含 `swhi:admin:access` 时同步授予 `platform_admin` 角色。
5. 密码仅用于登录与锁屏重认证，永不保存。上游访问令牌永不下发给浏览器、永不写入前端存储，仅在服务端使用 AES-256-GCM 加密绑定至当前 SWHI 会话（迁移 `0008_session_upstream_token.sql`），用于页面刷新或手动刷新目录时实时同步最新菜单权限；会话轮换、登出或过期时立即清空。数据库对浏览器会话仍只保存不透明令牌的 SHA-256 摘要，绝对到期时间取本地有效期与上游登录有效期中较早者。
6. 锁屏时沿用本地会话族。解锁重新认证、比对原始外部用户 ID 并同步最新菜单权限；成功后轮换 Cookie 和 CSRF，保留原绝对到期时间。退出撤销本地会话族，不调用可能影响其他门户会话的上游注销接口。企业密码由企业认证服务维护。
7. 对下游业务 App 统一采用两段式权限交付：前端经 `@swhi/system-sdk` 的 `session.getPermissions()` + `hasPermission()` 做界面显隐，后端经 ADR-011 Launch Ticket 兑换的 `grantedPermissions` 做接口鉴权，业务 App 对老系统完全零耦合。

## 身份与授权边界

迁移 `0006_enterprise_identity.sql` 增加认证域、外部主体 ID 与账号展示名。认证域由网关地址、应用 ID 和租户 ID 共同计算。企业通讯录预建档和首次认证都以认证域和主体 ID 唯一建档，分配独立平台 UUID 和普通员工角色。Production Management 和 Files 仍按 `users.login` 查询部分资源，所以内部登录名采用稳定的带前缀摘要，桌面显示 `enterpriseLogin`。同名不合并，不自动授予任何 App。切换域后会话、启动票据和业务会话校验均检查当前域。修改网关地址、应用或租户前应先规划身份迁移。

迁移 `0015_directory.sql` 按认证域保存部门层级与用户所属部门。Message 搜人使用当前域的启用账号，可按姓名、登录名、部门或上级部门检索。预建档只写普通员工角色，不复制密码或创建会话。应用访问权仍由登录时的企业菜单决定。组织数据为导入时的快照，人员调动或停用后需重新核对。

## 运行限制

- 外部账号停用在下次认证时生效。已登录会话不会持续查询企业认证服务状态。需要立即撤销时，在平台停用对应身份并撤销会话族。
- 当前覆盖单个配置租户、PC 账号密码登录。部署前确认目标应用可登录、密码校验已生效、无需图形验证码或短信二次认证。若目标环境要求额外挑战，需要先适配该流程。
- 本地联调用现有 PC 门户应用。上游登录并发策略可能影响同一用户已有的门户登录。生产建议使用独立应用和 HTTPS 网关，核对公钥及密码策略。测试环境的 HTTP 和旧版密钥配置仅用于联调。
