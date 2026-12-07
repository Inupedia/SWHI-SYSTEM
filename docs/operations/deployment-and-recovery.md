# SWHI System 部署、运维与备份恢复手册

## 1. 生产部署拓扑（参考 `infra/compose.prod.example.yml`）

- **TLS 反向代理（Nginx unprivileged + 动态 CSP 模板）**：对外暴露 HTTPS，同源托管 `apps/system/dist` 静态产物并将 `/api/` 与 `/health/` 转发至私网 `platform-api:3001`；强制下发 HSTS、`frame-ancestors 'none'` 以及由 `CSP_FRAME_SRC_ORIGINS`（通过 Nginx `envsubst` 模板自动与 `ALLOWED_APP_ORIGINS` 同步）驱动的动态 `frame-src`。
- **Platform API**：以非 root 用户（`10001:10001`）、只读根文件系统运行；使用最小权限数据库账号 `swhi_app`（无 DDL 权限）；生产环境缺少 `__Host-` Cookie 名、HTTPS `TRUSTED_ORIGINS` 或 `SESSION_CSRF_SECRET` 时主动拒绝启动；面向业务 BFF 的 Launch Ticket 兑换需显式配置 `INTERNAL_SERVICE_SECRET`。
- **PostgreSQL 16 与测试库隔离**：位于内部私网，挂载持久卷 `swhi_pgdata_prod`，禁止对公网暴露端口。开发/CI 自动化测试强制运行在以 `_test` 结尾的专用测试库（如 `swhi_system_test`），由 `assertIsolatedTestDatabaseUrl()` 在破坏性清理前拦截任何非测试库连接。
- **部署环境敏感配置解耦**：私有内网 IP、SSH 别名与目标目录全部收口至被 `.gitignore` 忽略的本地 `.env.deploy.local`（模板见 `.env.deploy.example`），严禁写入受版本控制的公共源码或文档。
- **严禁事项**：生产环境不得部署 Vite dev server、不得部署 `examples/sdk-test-app`、不得在镜像或代码内预设管理员密码。

## 2. 初始化与升级流程

```bash
# 1. 使用独立迁移账号执行向前兼容 SQL 迁移（不可逆变更须先完成备份与审批）
DATABASE_MIGRATION_URL="postgresql://swhi_migrator:<secret>@<pg-host>:5432/swhi_system" \
  pnpm db:migrate

# 2. 首次部署初始化平台管理员（强密码 >= 12 位）
DATABASE_URL="postgresql://swhi_app:<secret>@<pg-host>:5432/swhi_system" \
BOOTSTRAP_ADMIN_LOGIN="sysadmin" \
BOOTSTRAP_ADMIN_DISPLAY_NAME="平台管理员" \
BOOTSTRAP_ADMIN_PASSWORD="<strong-secret>" \
  pnpm bootstrap:admin
```

## 3. 日常运维操作

- **账号创建 / 停用 / 密码重置**：管理员登录后通过受限接口 `POST /api/v1/admin/users`、`PATCH /api/v1/admin/users/:id` 执行；停用账号或重置密码时数据库事务自动撤销该用户全部活跃会话。
- **应用目录与授权**：管理员通过 `PUT /api/v1/admin/apps/:appId`（生产环境自动拒绝 `category: "testing"` 测试应用）及 `POST/DELETE /api/v1/admin/grants` 管理应用目录与用户能力授权。
- **健康检查与日志定位**：
  - 存活检查：`GET /health/live`
  - 就绪检查（含 DB 探测）：`GET /health/ready`
  - 所有 API 响应均携带 `X-Request-Id`，并在 `audit_events` 与结构化日志中关联（已自动脱敏 Cookie、CSRF token 与密码）。

## 4. PostgreSQL 备份与隔离恢复演练

```bash
# 备份（逻辑一致转储）
docker exec swhi-system-postgres-dev \
  pg_dump -U swhi_migrator -d swhi_system --format=custom --file=/tmp/swhi_backup.dump

# 在隔离库验证恢复（严禁直接在生产库覆盖测试）
docker exec swhi-system-postgres-dev psql -U swhi_migrator -d postgres \
  -c "DROP DATABASE IF EXISTS swhi_restore_drill;" \
  -c "CREATE DATABASE swhi_restore_drill;"
docker exec swhi-system-postgres-dev \
  pg_restore -U swhi_migrator -d swhi_restore_drill --no-owner /tmp/swhi_backup.dump

# 核验关键表与记录数
docker exec swhi-system-postgres-dev psql -U swhi_migrator -d swhi_restore_drill \
  -c "SELECT count(*) AS users FROM users; SELECT count(*) AS migrations FROM schema_migrations;"
```

回滚策略：发布异常时先切回上一版本应用镜像；由于数据库迁移遵循 expand-contract 向前兼容原则，旧版本代码可安全兼容新表结构；极端情况下按最近验证通过的备份在隔离库核验后切换恢复。
