# SWHI System 部署、运维与备份恢复手册

## 1. 生产部署拓扑（参考 `infra/compose.prod.example.yml`）

- **TLS 反向代理（Nginx unprivileged）**：对外同源托管 `apps/system/dist`，将公开 `/api/` 与 `/health/` 转发至私网，屏蔽 `/api/v1/internal/`。生产按已批准的应用 Origin 配置 CSP `frame-src`。
- **Platform API**：以非 root 用户（`10001:10001`）、只读根文件系统运行，使用无 DDL 权限的数据库账号 `swhi_app`。生产启动要求 `__Host-` Cookie 名、HTTPS `TRUSTED_ORIGINS` 和 `SESSION_CSRF_SECRET`。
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

升级时先运行 `0003_session_families.sql` 迁移，再替换 Platform API 实例。该迁移为已有会话回填会话族并保留会话及原绝对到期时间。部署期间应暂停旧版本的认证写入，避免旧写入方继续使用迁移前的会话结构。

### 业务 BFF 凭据与轮换

- `INTERNAL_SERVICE_CREDENTIALS` 接收 JSON 数组。每项包含 `id`、`appId`、`audienceOrigin` 和 `secretHash`，其中 `secretHash` 是随机 256-bit 密钥文本的 SHA-256 小写十六进制摘要。使用 `openssl rand -hex 32` 生成密钥时，对生成的 64 字符文本求摘要，不包含换行。明文密钥由对应 BFF 的密钥库保存，Platform API 保存摘要。服务 ID 与密钥摘要必须分别唯一，受众 Origin 必须列入 `ALLOWED_APP_ORIGINS`。
- 公共 Nginx 路由屏蔽内部端点。业务 BFF 使用部署方提供的受控私网 TLS 通道，通过 `X-SWHI-Service-Id` 与 `X-SWHI-Service-Secret` 调用 Platform API。注册表默认为空，应用缺少对应凭据时签发接口返回 `503`。从旧版本升级时，移除旧的全局 `INTERNAL_SERVICE_SECRET` 并为每个接入 App 单独配置。
- 轮换时先为同一 App 与 Origin 发布新 ID 与摘要，待所有 Platform API 实例加载后切换 BFF。发布移除旧 ID 的配置以完成轮换。现有业务会话绑定随 App 和 Origin 继续有效，BFF 改用新凭据即可核验。

### 业务 Provider

- `APP_PROVIDER_ENDPOINTS` 接收 JSON 数组。每项包含 `kind`（`widget` 或 `todo`）、`id`、`appId`、`endpoint` 与 `token`，Todo 另需 `label`。通过密钥库注入每个 App 的随机出站 token，生产端点使用已批准的 HTTPS URL。Widget 的 `id` 对应 Manifest 中的 `dataProviderKey`。
- Platform API 向固定端点发出 JSON POST，携带 `Authorization: Bearer <token>`。共同字段是 `appId`、`providerId`、`userId`。Widget 额外接收 `widgetId`，返回单个 `WidgetData`。Todo 额外接收 `status`，返回最多 100 个 `TodoItem`。Provider 校验出站 token 和业务数据权限后才读取对应用户的数据。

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
