# S3 Validation — 真实 Platform API 与 Web Runtime 验收证据

> **阶段**：Sprint 3  
> **日期**：2026-12-07  
> **状态**：**PASS**

## 1. 验收矩阵状态

| ID | 验收项 | 状态 | 证据与说明 |
|---|---|---|---|
| T04 | 未登录拒绝、真实账号登录成功/失败、限流 | **PASS** | `platform-api.test.ts` 对真实 PG 16 验证 `401`、`403`、Argon2id 登录与 `429` 限流 |
| T05 | 合法会话保持，退出/停用后立即拒绝 API | **PASS** | `platform-api.test.ts` 验证账号停用后既有会话立即返回 `401` |
| T06 | 锁屏后受保护 API 拒绝，错误密码无法解锁，正确解锁轮换会话与 CSRF | **PASS** | `platform-api.test.ts` 验证锁屏返回 `423`、解锁后旧 Cookie 失效并下发新 Cookie + 新 CSRF |
| T07（API） | 用户 A/B 偏好与通知严格隔离 | **PASS** | `platform-api.test.ts` 验证 Alice/Bob 偏好与通知互不干扰 |
| T08（API） | 默认拒绝应用目录，仅返回启用且获授权的能力交集 | **PASS** | `platform-api.test.ts` 验证未授权用户返回空数组、授权用户仅获声明∩授予能力 |
| T16（API） | 偏好持久化与 `expectedRevision` 乐观锁冲突返回 `409` | **PASS** | `platform-api.test.ts` 验证 revision 1→2 及过期 revision 返回 `409 REVISION_CONFLICT` |
| T18（API） | 通知来源校验、越权应用拒绝 `403`、跨用户 IDOR 拒绝 `404` | **PASS** | `platform-api.test.ts` 实测通过 |
| T22（API） | CSRF、精确 Origin、角色越权 `403`、安全响应头/CSP、最小权限 DB 账号 | **PASS** | `swhi_app` 无法执行 DDL；缺 CSRF/错 Origin/普通员工调 `/admin/*` 均拒；响应含 `frame-ancestors 'none'` 与 `nosniff` |
| T23 | Web Runtime 原生能力返回 `false` / `NOT_SUPPORTED` | **PASS** | `@swhi/system-runtime` 单测通过 |
| T24（Config） | 生产环境拒绝非 `__Host-` Cookie、非 HTTPS Origin、缺失 CSRF Secret | **PASS** | `loadConfig` 负例单测通过 |

## 2. 实际执行命令与结果

- `docker compose -f infra/compose.dev.yml up -d --wait` → `postgres:16.8-alpine` healthy (`127.0.0.1:54329`)
- `pnpm db:migrate` → Applied `0001_initial_schema.sql`；二次执行返回 `up to date`（幂等 + checksum 校验）
- `pnpm --filter @swhi/platform-api test` → `Test Files 1 passed (1)`, `Tests 4 passed (4)` (1.63s)
- `pnpm bootstrap:admin` → Created platform admin `"admin"`（无默认弱密码）
- `pnpm check` → 全工作区 8 包全部绿灯

## 3. 交付物

- `infra/compose.dev.yml`、`infra/postgres/init-roles.sql`
- `services/platform-api/migrations/0001_initial_schema.sql`
- `services/platform-api/src/{config,db,audit,auth,middleware,catalog,preferences,notifications,users,scripts,app,server}`
- `docs/adr/ADR-005-auth-session-and-lock.md`、`docs/adr/ADR-008-web-runtime-and-native-boundary.md`
