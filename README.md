# SWHI System — 企业数字工作空间（Phase 1 / Web System）

> **核心原则**：Desktop First · Headless Core · SDK Driven · Shadcn First · Web First / Native Ready

SWHI System 是面向企业的统一 Web 桌面工作空间，为未来 20+ 独立业务系统提供统一身份认证、桌面发现、多窗口运行、应用宿主隔离、版本化 SDK 协议、用户偏好持久化、标准小组件与通知中心能力。

## 架构与目录概览

- `packages/system-contracts`：纯 TS 类型、Zod Schema、HTTP/RPC 协议常量（零 UI/Core/Runtime 依赖）。
- `packages/system-core`：基于 `zustand/vanilla` 的无头系统内核（单权威状态、应用/窗口状态机、边界夹取、事件总线、拓扑服务容器）。
- `packages/system-sdk`：框架无关的业务应用接入 SDK（`MessageChannel`/`MessagePort` RPC 客户端、能力门面、错误类型）。
- `packages/system-runtime`：运行环境能力契约（Ports）与 Web Runtime 适配（原生能力明确返回 `NOT_SUPPORTED`）。
- `packages/system-ui`：基于 Radix UI / shadcn 原语、Tailwind CSS 与 Liquid Glass Tokens 的共享组件与原创壁纸。
- `apps/system`：System Shell（登录/锁屏、顶栏、Dock、Launchpad、Spotlight、控制中心、系统设置、窗口管理器、iframe Application Host、WidgetBoard、通知中心、AI 未开放占位）。
- `services/platform-api`：Fastify 5 + PostgreSQL 16 模块化单体（Argon2id、Cookie Session、CSRF、锁屏、授权应用目录、乐观锁偏好、持久化通知、审计日志）。
- `examples/sdk-test-app`：仅依赖 `@swhi/system-sdk` 的独立 origin 测试应用（开发与测试环境专用，不进入生产部署）。

## 环境前置要求

- Node.js `22.22.2`（见 `.nvmrc`）
- pnpm `10.33.2`（见 `packageManager`）
- 日常前端开发（连接远端 Local Server 后端）：**无需本地 Docker 或本地 PostgreSQL**
- 如需本地运行后端集成测试 / E2E：PostgreSQL 16（本机或 Docker）

## 日常本地前端开发（零 Docker，直连 Local Server 后端）

推荐的日常开发方式：后端与数据库继续运行在局域网测试机（Local Server，配置见 `.env.deploy.local`），本机仅运行 Vite 前端热更新；后端有改动时直接执行 `pnpm deploy:local:api`（或模块部署命令）推送即可，无需重启本地前端。

```bash
# 1. 安装依赖（首次或锁文件变更时）
pnpm install --frozen-lockfile

# 2. 启动本地前端热更新（自动读取 .env.deploy.local，直连远端 Local Server 后端）
pnpm dev:web              # 默认：system + pm + files 本地 Vite HMR，factory 透传代理
pnpm dev:web:system       # 仅 System Shell 本地热更新，其余业务应用透传远端
pnpm dev:web:pm           # 仅生产管理本地热更新，System 与其余应用透传远端
pnpm dev:web:files        # 仅文件管理本地热更新，System 与其余应用透传远端
pnpm dev:web:factory      # 仅应用工厂本地热更新，System 与其余应用透传远端
pnpm dev:web:all          # 全部 4 个官方前端本地热更新
pnpm dev:web -- pm files  # 任意组合指定本地热更新的应用

# 如未配置 SSH 别名，也可手动指定远端地址或先做健康探测：
pnpm dev:web -- --remote <local-server-ip>
pnpm dev:web -- --check-only
```

启动后在浏览器打开 **`http://127.0.0.1:5173`**（请使用 `127.0.0.1` 而非 `localhost`，以保持与 `127.0.0.1:5175~5177` 子应用 iframe 的同站 `SameSite=Lax` Cookie 行为一致）。

工作原理：
- `scripts/dev-web.mjs` 会自动在本地 `127.0.0.1` 维护轻量代理桥，完成 `Origin`/`Referer` 改写、`/api/v1/me/apps` 入口映射与透传应用的 CSP `frame-ancestors`/`frame-src` 适配，**不修改远端服务器配置、Nginx 或数据库**；
- 真实登录（本地/企业登录）、跨源 iframe SDK 握手、Launch Ticket 单点登录、CSRF、SSE（`/api/v1/events`）与分片上传全部直接走远端真实后端；
- 修改 `packages/system-ui` 组件会即时触发 Vite HMR；修改其他 `packages/*` 共享包时可加 `--build-deps` 重建。

## 从零启动全栈（本地后端 + 数据库）

```bash
# 1. 安装冻结依赖
pnpm install --frozen-lockfile

# 2. 启动开发 PostgreSQL（自动分离迁移账号 swhi_migrator 与运行账号 swhi_app）
docker compose -f infra/compose.dev.yml up -d --wait

# 3. 执行数据库迁移（带 advisory lock 与 SHA-256 checksum 校验）
DATABASE_MIGRATION_URL="postgresql://swhi_migrator:swhi_dev_migrator_password@127.0.0.1:54329/swhi_system" \
  pnpm db:migrate

# 4. 初始化平台管理员（强制显式强密码 >=12 位，代码无默认密码）
DATABASE_URL="postgresql://swhi_app:swhi_dev_app_password@127.0.0.1:54329/swhi_system" \
BOOTSTRAP_ADMIN_LOGIN="admin" \
BOOTSTRAP_ADMIN_DISPLAY_NAME="系统管理员" \
BOOTSTRAP_ADMIN_PASSWORD="ReplaceWithStrongPassword!2026" \
  pnpm bootstrap:admin

# 5. 启动 Platform API + System Shell + 独立 Origin SDK Test App
DATABASE_URL="postgresql://swhi_app:swhi_dev_app_password@127.0.0.1:54329/swhi_system" \
ALLOWED_APP_ORIGINS="http://127.0.0.1:5174" \
  pnpm dev
```

启动后访问：
- System Shell：`http://127.0.0.1:5173`（Vite 代理 `/api` 与 `/health` 至 `127.0.0.1:3001`）
- 独立 Origin SDK 测试应用：`http://127.0.0.1:5174`（由管理员注册并授权后在桌面内打开）

## 企业账号登录

本机联调沿用上面的依赖安装、开发 PostgreSQL 和迁移步骤。首次运行先执行 `pnpm build`，在仓库根目录创建受 Git 忽略的 `.env.enterprise.local`。仅 Platform API 读取此文件。不要填写员工密码、私钥或 Token。

```dotenv
AUTH_PROVIDER=enterprise
ENTERPRISE_BASE_URL=https://identity.example.internal
ENTERPRISE_APP_ID=<已开通密码登录的 PC 应用 ID>
ENTERPRISE_TENANT_ID=000000
ENTERPRISE_PUBLIC_KEY=<前端请求加密公钥的 Base64 DER/SPKI>
DATABASE_URL=<沿用 .env.example 的本地开发数据库连接串>
PLATFORM_API_PORT=3018
TRUSTED_ORIGINS=http://127.0.0.1:5188
SESSION_COOKIE_NAME=swhi_enterprise_dev
```

执行 `pnpm dev:enterprise`，访问 [企业账号登录页](http://127.0.0.1:5188/login)。运行标准 E2E 前先停止该 Vite 实例。默认 `pnpm dev` 仍保留本地登录。容器环境需在 Platform API 的 Compose 环境中显式配置 `AUTH_PROVIDER` 和四个 `ENTERPRISE_*` 参数，生产要求 HTTPS。

首次登录创建独立员工档案，不同步应用和角色。登录与解锁会访问企业认证服务，退出仅注销本工作空间。参见 [ADR-022](docs/adr/ADR-022-enterprise-login.md)。

## 一键部署与增量更新（Docker / SSH）

将 [.env.deploy.example](.env.deploy.example) 复制为本地忽略的 `.env.deploy.local` 并填入目标 SSH 主机别名与远端目录（私有内网地址与目录不进入公开仓库）。配置完成后，在项目根目录运行**一条命令**即可增量同步源码、利用远端 BuildKit 缓存构建、自动同步 Nginx 动态 CSP `frame-src` 与 `ALLOWED_APP_ORIGINS`、执行幂等迁移并完成健康检查：

```bash
pnpm deploy:local                # 全量增量同步 + 重建 API & Web + 自动迁移 + 健康检查
pnpm deploy:local:web            # 仅修改前端 UI 时使用（跳过 API/DB，秒级热更新）
pnpm deploy:local:api            # 仅修改后端 API/迁移时使用（自动执行迁移并更新 API）
pnpm deploy:local:sdk            # 同时启停独立 Origin SDK 验证应用（仅测试环境使用）
pnpm deploy:local -- --status    # 查看远端容器与健康状态
pnpm deploy:local -- --logs      # 实时查看容器日志（可追加服务名如 platform-api）
pnpm deploy:local -- --down      # 停止容器（保留 PostgreSQL 数据卷）
```

## 常用验证命令

```bash
pnpm check:boundaries   # 校验包依赖 DAG 无环、Core/SDK 纯净性及禁入依赖
pnpm lint               # ESLint 静态与边界规则检查
pnpm typecheck          # 全工作区 TypeScript 严格检查
pnpm test               # Vitest 单元、契约、对抗 RPC 与真实 PostgreSQL 集成测试
pnpm build              # 全工作区生产构建
pnpm check              # 顺序执行上述全部检查
pnpm test:e2e           # Playwright 全栈端到端验收（Chromium + WebKit）
```

## 关键文档索引

- 建设计划：[plan.md](plan.md)
- 执行约束：[AGENTS.md](AGENTS.md)
- 第三方许可声明：[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- 架构总览：[docs/architecture/overview.md](docs/architecture/overview.md)
- 设计体系：[docs/design/design-system.md](docs/design/design-system.md)
- SDK 接入指南：[docs/sdk/integration-guide.md](docs/sdk/integration-guide.md)
- 安全与威胁模型：[docs/security/threat-model.md](docs/security/threat-model.md)
- 部署与备份恢复：[docs/operations/deployment-and-recovery.md](docs/operations/deployment-and-recovery.md)
- 架构决策记录（ADR-001 ~ ADR-010）：[docs/adr/](docs/adr/)
- 项目进度与阶段验收：[docs/progress.md](docs/progress.md)、[docs/sprints/S7-validation.md](docs/sprints/S7-validation.md)
