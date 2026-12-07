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
- Docker（运行本地 PostgreSQL 16 容器）

## 从零启动指南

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

## 一键部署与更新到 `ssh local`（Docker）

日常修改代码后，在本地工作区根目录运行**一条命令**即可自动增量同步源码到 `ssh local:/srv/data/ydjm-dev/swhi-system`、利用远程 BuildKit 缓存快速构建镜像、自动执行幂等数据库迁移并完成健康检查（PostgreSQL 数据卷与 `.env.local-server` 密钥自动保留）：

```bash
pnpm deploy:local                # 全量增量同步 + 重建 API & Web + 自动迁移 + 健康检查
pnpm deploy:local:web            # 仅修改前端 UI 时使用（跳过 API/DB，秒级热更新）
pnpm deploy:local:api            # 仅修改后端 API/迁移时使用（自动执行迁移并更新 API）
pnpm deploy:local:sdk            # 同时启停独立 Origin SDK 验证应用（:3081，仅测试环境使用）
pnpm deploy:local -- --status    # 查看 ssh local 容器与健康状态
pnpm deploy:local -- --logs      # 实时查看容器日志（可追加服务名如 platform-api）
pnpm deploy:local -- --down      # 停止容器（保留 PostgreSQL 数据卷）
```

部署完成后访问：
- SWHI System：`http://10.20.148.209:3080`
- 独立 Origin SDK 验证应用（开启 `deploy:local:sdk` 时）：`http://10.20.148.209:3081`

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
