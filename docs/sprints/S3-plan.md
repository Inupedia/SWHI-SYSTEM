# S3 Plan — 真实 Platform API、PostgreSQL 持久化与 Web Runtime

> **阶段**：Sprint 3  
> **参考计划**：`plan.md` §9、§10、§12 (T04–T08, T16, T18, T22, T23)、§13  
> **日期**：2026-12-07

## 1. 目标与范围

1. 提供开发环境 `infra/compose.dev.yml`（PostgreSQL 16 + 迁移账号 `swhi_migrator` 与最小权限运行账号 `swhi_app` 分离）。
2. 编写显式 SQL Migration（`0001_initial_schema.sql`）与带 `pg_advisory_lock`、SHA-256 checksum 校验的迁移脚本 `pnpm db:migrate`。
3. 编写无默认弱密码的管理员初始化 CLI `pnpm bootstrap:admin`。
4. 完整实现 `@swhi/platform-api`（Fastify 5 + `pg` + Argon2id + Cookie Session + CSRF + 精确 Origin 校验 + 限流 + 安全头 + 审计日志）：
   - 认证与锁屏：`login`、`session`、`logout`、`lock`、`unlock`（登录/解锁轮换会话与 CSRF token，锁屏拒绝所有受保护 API，停用/改密立即撤销会话）。
   - 应用目录与授权：`GET /api/v1/me/apps` 默认拒绝，仅返回有效授权应用与能力交集。
   - 偏好持久化：`GET/PUT /api/v1/me/preferences`，带 `expectedRevision` 乐观锁冲突返回 `409`。
   - 通知持久化：`GET/POST/PATCH /api/v1/me/notifications` 与 `read-all`，严格用户隔离与低信任来源标注。
   - 受限管理员接口：`/api/v1/admin/users`、`/apps`、`/grants`，严格校验 `platform_admin` 角色。
5. 编写针对真实 PostgreSQL 的集成与安全负例测试（覆盖 T04、T05、T06、T07、T08、T16、T18、T22）。
6. 落盘 `ADR-005`（认证与锁屏）与 `ADR-008`（Web Runtime 与 Native 边界）。

## 2. 退出门槛（Exit Gate）

- [ ] 真实 PostgreSQL 容器启动，`pnpm db:migrate` 与 `pnpm bootstrap:admin` 实测成功且幂等。
- [ ] Platform API 集成与安全负例测试（未登录、错误密码、限流、锁屏拒绝、CSRF 缺失/伪造、Origin 伪造、跨用户 IDOR、停用账号、revision 冲突）全部通过。
- [ ] `pnpm check` 全绿，零默认账号密码与模拟认证。
