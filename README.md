# SWHI System — 企业数字工作空间（InupediaOS / Web System）

> **核心原则**：Desktop First · Headless Core · SDK Driven · Shadcn First · Web First / Native Ready

SWHI System 是面向水利工程勘测设计企业的统一 Web 桌面工作空间，为多款独立业务应用（生产项目管理、统一文件中心、即时通讯、应用工厂及未来 20+ 独立业务系统）提供统一身份认证（本地 / 企业账号）、桌面发现、多窗口运行、应用宿主隔离、版本化 SDK 协议、平台级主题引擎、用户偏好持久化、标准小组件与通知中心能力。

## 架构与目录概览

- **共享包（`packages/*`）**：
  - `packages/system-contracts`：纯 TS 类型、Zod Schema、HTTP/RPC 协议常量（零 UI/Core/Runtime 依赖）。
  - `packages/system-core`：基于 `zustand/vanilla` 的无头系统内核（单权威状态、应用/窗口状态机、边界夹取、事件总线、拓扑服务容器）。
  - `packages/system-sdk`：框架无关的业务应用接入 SDK（`MessageChannel`/`MessagePort` RPC 客户端、能力门面、Files/Spotlight/Factory 协议）。
  - `packages/system-runtime`：运行环境能力契约（Ports）与 Web Runtime 适配（原生能力明确返回 `NOT_SUPPORTED`）。
  - `packages/system-theme` & `packages/system-theme-adapters`：无头 DTCG 主题引擎（WCAG AA 对比度校验、水利语义色保护）与跨框架适配器。
  - `packages/system-ui`：基于 Radix UI / shadcn 原语、Tailwind CSS 与 Liquid Glass Tokens 的共享组件，以及按需 tree-shake 隔离的原生 SVG 壁纸、可选主题外壳与表情贴纸。
  - `packages/api-client`：全仓 OpenAPI 类型与可调用客户端（含自研服务与 `legacy/*` 企业上游契约）。
  - `packages/production-domain` / `packages/file-service-core` / `packages/app-factory-contracts`：各领域纯 TS 校验、标准表单、路径/归档安全与 DTO 契约。
  - `packages/service-kit`：后端服务共享安全、会话校验、PG 连接池与咨询锁迁移基础设施。
- **官方前端应用（`apps/*`，权威目录见 [`infra/apps.catalog.json`](infra/apps.catalog.json)）**：
  - `apps/system`：System Shell（登录/锁屏、顶栏、Dock、Launchpad、Spotlight、控制中心、系统设置、多窗口管理器、iframe Application Host、WidgetBoard、通知中心、Mission Control）。
  - `apps/production-management`：生产项目管理系统（宿主企业真实模式 + 保留离线 `!hosted` 演示模式）。
  - `apps/files`：统一文件资源中心（企业空间、托管存储/S3/企业 OSS、企业 NAS/SMB/WebDAV 挂载、本地目录只读预览与 Quick Look）。
  - `apps/message`：即时通讯与工程协同消息中心（私聊/部门群/项目群、结构化提及与锁定版本附件、SSE 实时流）。
  - `apps/app-factory`：App Factory V1 创作与发布工作台。
  - `apps/dev-diagnostics`：按需开启的网关与企业上游联调诊断工作台（ADR-026）。
- **后端与隔离服务（`services/*`）**：
  - `services/platform-api`：Fastify 5 + PostgreSQL 16 平台核心服务（本地/企业登录、Cookie Session、CSRF、锁屏、授权应用目录、Launch Ticket、Widget/Todo/协同聚合、审计日志）。
  - `services/production-api`：生产管理纵向业务与企业上游白名单 BFF（ADR-023）。
  - `services/file-api` & `services/file-preview`：独立文件服务（托管 `wg_oss` / POSIX / S3、外部挂载、分片续传、提资锁定）与无网 Office 预览沙箱。
  - `services/message-api`：即时通讯与工程协同会话服务（ADR-028 / ADR-029）。
  - `services/app-factory`：App Factory BFF/Publisher、隔离 Node 24 DSH SDK Runner（`runner/`）与只读静态制品网关（`gateway/`）。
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
pnpm dev:web:message      # 仅即时通讯应用本地热更新，System 与其余应用透传远端
pnpm dev:web:diagnostics  # 仅联调诊断应用本地热更新，System 与其余应用透传远端
pnpm dev:web:all          # 全部官方前端本地热更新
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

## 一键部署与增量更新（远端 Local Server · Docker / SSH）

将 `.env.deploy.example` 复制为本地忽略的 `.env.deploy.local` 并填入目标 SSH 主机别名与远端目录（私有内网地址与目录不进入公开仓库）。全部官方前端由统一的 `swhi-web` 多端口 Nginx 网关按不可变发布目录原子托管，支持本地纯 Node 构建与秒级回滚（详见 [部署、运维与备份恢复手册](docs/ops/deployment-and-recovery.md)）：

```bash
pnpm deploy:local                       # 日常 6 容器栈（core + production + files）
pnpm deploy:local:core                  # 最小 3 容器栈（postgres + platform-api + swhi-web）
pnpm deploy:local:full                  # 全量 9 容器栈（含 App Factory）
pnpm deploy:local:web                   # 仅发布 System 前端静态产物（零容器重启）
pnpm deploy:local:pm                    # 仅发布 Production Management 前端静态产物
pnpm deploy:local:files-web             # 仅发布 Files 前端静态产物
pnpm deploy:local:message-web           # 仅发布 Message 前端静态产物
pnpm deploy:local:factory-web           # 仅发布 App Factory 前端静态产物
pnpm deploy:local:diagnostics-web       # 仅发布 Dev Diagnostics 前端静态产物
pnpm deploy:local:frontends             # 一次发布全部 6 个官方前端静态产物
pnpm deploy:local:message               # 仅更新 Message 后端容器 + 前端静态产物
pnpm deploy:local:rollback -- <app>     # 单个前端秒级原子回滚至上一版本
pnpm deploy:local:api                   # 仅更新后端 API 容器并执行幂等迁移
pnpm deploy:local:sdk                   # 启停独立 Origin SDK 验证应用（仅测试环境使用）
pnpm deploy:local -- --status           # 查看远端容器与健康状态
pnpm deploy:local -- --logs [service]   # 实时查看容器日志
pnpm deploy:local -- --down             # 停止容器（保留 PostgreSQL 与文件数据卷）
```

## 常用验证命令

```bash
pnpm check:static       # 秒级静态门禁（boundaries + design + docs + unused + ratchet）
pnpm check:boundaries   # 校验包依赖 DAG 无环、Core/SDK 纯净性及禁入依赖
pnpm check:design       # 校验设计系统 Token、控件边界与纯文本安全渲染
pnpm check:docs         # 校验活文档 0 死链、代码路径存在性、目录白名单与体积上限
pnpm check:unused       # 校验全仓孤儿源文件、无消费子路径组件与冗余依赖
pnpm check:ratchet      # 校验大文件与门禁豁免基线只降不升
pnpm lint               # 全仓统一 ESLint 静态检查
pnpm typecheck          # 全工作区 TypeScript 严格检查
pnpm test:scripts       # 根目录开发/部署/治理门禁脚本单测
pnpm test               # Vitest 单元、契约、对抗 RPC 与真实 PostgreSQL 集成测试
pnpm build              # 全工作区生产构建
pnpm check:artifacts    # 校验生产构建产物零测试/演示 fixture 残留
pnpm check:openapi      # 校验自研服务 OpenAPI 契约零漂移
pnpm check:api-types    # 校验 @swhi/api-client 生成类型零漂移
pnpm check              # 顺序执行上述全部检查（严格与 package.json 一致）
pnpm openapi:sync:legacy # 从企业上游 Swagger 同步 legacy OpenAPI 与 SDK（禁止手写）
pnpm test:e2e           # Playwright 全栈端到端验收（Chromium + WebKit）
```

## 关键文档索引

- 产品真相与设计规范：[PRODUCT.md](PRODUCT.md)、[DESIGN.md](DESIGN.md)、[docs/design/component-api.md](docs/design/component-api.md)
- [即时通讯交互原型](examples/message-prototype/index.html) · [原型说明与走查](examples/message-prototype/README.md) · [操作演示](examples/message-prototype/demo.mp4)
- 执行约束与第三方许可：[AGENTS.md](AGENTS.md)、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- 零 Docker 本地开发与前端清单：见上文「日常本地前端开发」与 [infra/apps.catalog.json](infra/apps.catalog.json)
- 架构总览与资源/存储：[docs/architecture/overview.md](docs/architecture/overview.md)、[docs/architecture/resource-architecture.md](docs/architecture/resource-architecture.md)、[docs/architecture/storage-architecture.md](docs/architecture/storage-architecture.md)
- SDK 接入与企业契约同步：[docs/sdk/integration-guide.md](docs/sdk/integration-guide.md)、[docs/guides/legacy-openapi-sdk-sync.md](docs/guides/legacy-openapi-sdk-sync.md)
- 安全与威胁模型：[docs/security/threat-model.md](docs/security/threat-model.md)
- 部署、备份与恢复运维：[docs/ops/deployment-and-recovery.md](docs/ops/deployment-and-recovery.md)、[docs/ops/files-backup-and-rollback.md](docs/ops/files-backup-and-rollback.md)
- App Factory 规范：[docs/app-factory/architecture.md](docs/app-factory/architecture.md)、[docs/app-factory/engineering.md](docs/app-factory/engineering.md)、[docs/app-factory/security.md](docs/app-factory/security.md)、[docs/app-factory/acceptance.md](docs/app-factory/acceptance.md)
- 架构决策记录：[docs/adr/](docs/adr/)
- 现役状态与近期演进：[docs/progress.md](docs/progress.md)
