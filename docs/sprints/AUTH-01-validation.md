# AUTH-01 · 企业账号登录验证

2026-12-14，本地开发环境。仅使用测试环境完成企业认证，未部署到远程服务器。

| 检查 | 结果 | 说明 |
|---|---|---|
| 企业认证服务联调 | PASS | 加密登录和当前用户查询均成功，应用和租户匹配。Chromium 实测登录、刷新、锁屏、解锁、轮换、退出。测试发生在内部命名统一前 |
| 身份隔离 | PASS | PostgreSQL 集成测试使用受控上游响应，覆盖同名用户、外部主体不一致、账号停用、租户错误、上游不可用和禁止本地改密 |
| 命名与数据库 | PASS | 扫描受版本控制的源码、新增文件和构建产物。开发库与测试库同步了本次尚未发布的迁移名称和认证域，保留已有企业用户 UUID。另在空白测试库验证迁移 |
| `pnpm check:boundaries` | PASS | 18 个包 |
| `pnpm lint` | PASS | 无错误 |
| `pnpm typecheck` | PASS | 27 个任务 |
| `pnpm test --concurrency=2` | PASS | 27 个任务。依赖额外环境变量的 PostgreSQL 用例在改名前独立启用并通过 |
| `pnpm build` | PASS | 18 个任务 |
| `pnpm test:e2e` 首轮完整运行 | FAIL | 47 通过，2 失败，1 项按既有 WebKit 条件跳过。两条失败用例仍查找旧的启动台分组标题。更新网格和 Spotlight 定位后按浏览器复测 |
| WebKit 完整桌面流程复测 | PASS | 包含登录、锁屏、解锁和跨标签退出 |
| 菜单权限同步与 SDK 扩展 | PASS | 独立应用 `SWHI 数字工作空间` 下拉取 `GET /system/menu/getRouters` + `getInfo.permissions`，自动同步 `platform_admin` 角色与 3 个第一方 App（`production.management`、`files.workspace`、`factory.workspace`）的隔离 `granted_permissions`；`0007_app_grant_permissions.sql` 已迁移，前端水合/空态刷新/子应用 `enterpriseLogin` 与 `session.getPermissions` / `hasPermission` 单测通过 |
| `pnpm test:e2e`（菜单同步后） | NOT RUN | 全量构建、边界、lint、typecheck、产物扫描与各包单元/集成测试均 PASS；菜单权限同步后未重跑全套 Playwright E2E |
