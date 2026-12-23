# SWHI System 威胁模型与安全控制矩阵

## 1. 信任边界

1. **浏览器 ↔ Platform API / 业务 BFF**：公网/内网不可信客户端与后端可信边界。所有身份、权限、目录与数据持久化以服务端 PostgreSQL 为唯一权威。
2. **System Shell ↔ 业务 App / 生成 App iframe**：跨源不受控业务脚本与桌面宿主边界。`HostRpcBridge` 强制隔离来源、权限与所有权，严禁传递凭据或暴露其他窗口。
3. **Platform API ↔ PostgreSQL / 业务隔离库**：运行账号（`swhi_app`、`swhi_prod_app`、`swhi_files_app` 等）与迁移账号（`swhi_migrator`）分离，运行账号无 DDL/owner 权限，且对 `audit_events` 仅具备 `SELECT, INSERT`（不可删除篡改）。
4. **Platform API / Production BFF ↔ 企业上游系统（ADR-022 / ADR-023）**：企业上游 Bearer Token 以 AES-256-GCM 密文驻留服务端并仅经显式授权的内网通道受控桥接，绝不下发浏览器。
5. **File API ↔ 存储后端 / 无网预览沙箱**：`services/file-api` 经 `@swhi/file-service-core` 路径与归档安全校验访问物理存储，并通过无外网 `services/file-preview` 沙箱执行 Office 预览转换。
6. **App Factory BFF ↔ 隔离 Node 24 Runner / 只读制品网关**：DSH 与生成代码执行完全隔离于 `factory-runner` 独立容器及仓外持久卷，不能访问主仓密钥、隐藏测试或跨 Job 数据。

## 2. 关键威胁与已实施控制

| 威胁类别 | 防护措施 | 规范与验证索引 |
|---|---|---|
| 凭据暴力破解 / 账号枚举 | Argon2id（19 MiB, t=2, p=1）、用户不存在执行 dummy 哈希均衡耗时、统一错误提示、登录/解锁滑动窗口限流 `429` + 审计；登录页未登录头像预览端点 `POST /api/v1/auth/avatar-lookup` 强制校验精确 `Origin` 并施加独立按 IP 30次/分限流，且仅返回自定义头像配置或 `null`（未设置头像、停用与不存在账号统一返回 `null` 回落公司图标，绝不暴露姓名/角色/账号存在状态） | T04 (`platform-api.test.ts`, `me-routes.test.ts`) |
| 会话劫持 / 固定 / 失效残留 | 256-bit CSPRNG token 仅存 SHA-256 哈希；生产强制 `__Host-` + `HttpOnly; Secure; SameSite=Lax`；登录与解锁强制轮换会话；停用/改密立即撤销全部会话 | T05, T06, T24 |
| 锁屏绕过 / 锁屏后 iframe 通信残留 | 锁屏状态写入 DB `sessions.locked_at`；锁定后全部 `/me/*` 与 `/admin/*` 返回 `423 SESSION_LOCKED`；`EmbeddedAppHost` 同步冻结 `HostRpcBridge`（所有入站 RPC 立即拒绝为 `UNAUTHORIZED`、阻断出站事件并覆盖锁屏遮罩）；解锁须重验本地密码或企业认证且不延长绝对过期时间 | T06, P0-04 (`host-rpc-bridge.test.ts`, `system.e2e.spec.ts`) |
| CSRF / 跨站伪造 | 全部写接口（含 login）校验精确 `Origin` 白名单；已认证写接口强制校验会话绑定 HMAC `X-CSRF-Token`（恒定时间比对） | T22 |
| 跨用户越权 (IDOR) | 所有受保护端点严格从服务端会话读取 `userId`，不信任请求体 `userId`；通知 `PATCH` 按 `(id, user_id)` 过滤，越权返回 `404`；普通员工调用 `/admin/*` 返回 `403`；小组件与待办严格按用户授权应用目录交集校验 | T07, T18, T22, P1-02, P1-03 |
| 点击劫持 / XSS / 脚本注入 | `frame-ancestors 'none'`、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、动态 `CSP_FRAME_SRC_ORIGINS_1..8`（与 `ALLOWED_APP_ORIGINS` 同步）；所有标题/用户名/通知/Widget/Todo 数据纯文本渲染，禁止 `dangerouslySetInnerHTML` 与 `eval` | T17, T22, P1-04, `pnpm check:design` |
| 恶意 iframe / 沙箱冲突 / RPC 伪造 | 显式 `trustMode` 强校验（`trusted_internal` 禁止同源并校验 `ALLOWED_APP_ORIGINS`、`restricted_external` 显式拒绝）；每次挂载与 iframe 刷新独立递增 `windowGeneration`、生成 CSPRNG `nonce` 与 `MessageChannel`；精确 `targetOrigin`（禁用 `*`）；版本/大小(64KiB)/频控/能力交集校验；权限撤销/关闭/注销即刻吊销端口 | T14, T15, P0-03, P0-04 |
| 跨应用身份伪造（前端篡改 userId） | 绝不向 iframe 暴露 Platform Session Token；为业务应用 BFF 提供 30 秒短期、单次消费、绑定 `(appId, audienceOrigin, sessionId)` 的 Launch Assertion Ticket（仅存 SHA-256 哈希，需服务间 `X-SWHI-Service-Secret` 恒定时间校验后原子核销） | P0-02 ([ADR-011](../adr/ADR-011-cross-app-trusted-identity-and-production-auth.md)) |
| 企业登录凭据泄露 / 上游 BFF SSRF 与越权 | 接入企业账号登录与菜单权限同步（`app_grants.granted_permissions`）；上游 Bearer Token 以 AES-256-GCM 密文存库，仅向显式开启 `allowEnterpriseUpstreamToken: true` 的内网 BFF 桥接且锁屏即拒绝（`423`）；`services/production-api` `/api/v1/ext/*` 强制路径白名单（`system` 只读子集、`resource/oss` 业务子集）、反路径穿越/反双重编码/反重定向、请求响应头白名单清洗、短缓存（`≤15s`）即时淘汰与日志脱敏 | [ADR-022](../adr/ADR-022-enterprise-login.md)、[ADR-023](../adr/ADR-023-enterprise-upstream-bff-bridge.md) |
| Files 越权访问、路径越狱与预览 SSRF/RCE | `services/file-api` 逐请求核验平台会话族与空间/目录/回收站 ACL，外部只读挂载拒绝写操作（`403 READ_ONLY_MOUNT`）；`@swhi/file-service-core` 强制 `realpath` 越界与 Zip Slip 防护；Office 预览交由 `services/file-preview` 无网沙箱（`network_mode: none`、只读根文件系统、`cap_drop: [ALL]`、`mem_limit`/`pids_limit`、仅 Unix Socket IPC）执行；跨应用 `client.files.*` 仅经 Host 路由至白名单 `files.workspace`，零二进制经过 `MessagePort` | [ADR-013](../adr/ADR-013-resource-and-vfs-architecture.md)、[ADR-014](../adr/ADR-014-files-access-and-lifecycle.md)、[`resource-architecture.md`](../architecture/resource-architecture.md) |
| App Factory 跨 Job 逃逸、凭据泄漏与未验收发布 | 独立 Node 24 `factory-runner` 容器 + 仓外持久卷按 `<jobId>` 隔离工作区与 `dsh-home` + Landlock 约束；禁止 Agent 读写隐藏测试、门禁判定或发布证据；预分配独立正式/预览 Origin 与只读 `factory-gateway`（摘要校验 + 一次性 POST 换票 host-only Cookie）；发布与卸载经 `factory.publisher` 限权命名空间 `factory.generated.*` 与 CAS revision 执行 | [App Factory 安全规范](../app-factory/security.md)、[ADR-016](../adr/ADR-016-app-factory-runtime-and-release.md) ~ [ADR-020](../adr/ADR-020-factory-consistency-and-prototype-preview.md) |
| 低信任通知滥用 / 伪造业务待办 | `POST /api/v1/me/notifications` 仅允许写入本人通知且强制验证 `app_grants` 包含 `notification:create`；业务待办独立收口于 `TodoAggregatorService`（`/api/v1/me/todos`），禁止将通知冒充正式审批待办，并强制校验 `item.appId === provider.appId` | T18, P1-03 ([ADR-012](../adr/ADR-012-widget-registry-and-todo-provider-boundary.md)) |

## 3. 已知边界与后续演进

- 企业账号登录与上游受控 BFF 代理（ADR-022 / ADR-023）已落地；面向全员正式上线前，仍需按企业网络与安全要求完成独立第三方渗透测试与生产 SRE 运维签收。
- 当前阶段不包含本地 Tauri/Rust 进程与原生本地 Sandbox，相关安全边界将在原生桌面阶段单独评审。
