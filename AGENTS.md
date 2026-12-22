# SWHI System — 智能体与工程执行约束（AGENTS.md）

## 1. 核心架构原则与任务路由

- **Desktop First · Headless Core · SDK Driven · Shadcn First · Web First / Native Ready**
- 现役范围：**System**、**SDK**、**Platform API**、第一方应用（`production-management`、`files`、`message`、`app-factory`、`dev-diagnostics`）与 **App Factory V1**。DSH/模型调用仅限 `services/app-factory` 及其隔离 Node 24 `runner/`；System 内置 AI 保持占位，其余应用禁入 LLM/Agent；不引入 Tauri/Rust、RAG 或应用商城。
- 生产构建与生产运行时严禁包含测试 fixture（`sdk-test-app`）、默认演示账号、隐藏测试、假设备仿真或未授权第三方商标素材。App Factory 任务工作区、会话、产物与报告仅存仓外持久卷。
- **按任务按需读取专题文档（不在此重复抄写细则）**：
  - 架构与边界：[`docs/architecture/overview.md`](docs/architecture/overview.md) · [`docs/security/threat-model.md`](docs/security/threat-model.md) · [`docs/adr/`](docs/adr/)
  - 界面与组件：[`DESIGN.md`](DESIGN.md) · [`PRODUCT.md`](PRODUCT.md) · [`docs/design/component-api.md`](docs/design/component-api.md)
  - SDK 与契约同步：[`docs/sdk/integration-guide.md`](docs/sdk/integration-guide.md) · [`docs/guides/legacy-openapi-sdk-sync.md`](docs/guides/legacy-openapi-sdk-sync.md)
  - App Factory 规范：[`docs/app-factory/architecture.md`](docs/app-factory/architecture.md) · [`docs/app-factory/engineering.md`](docs/app-factory/engineering.md) · [`docs/app-factory/security.md`](docs/app-factory/security.md)
  - 远端增量部署与回滚：[`.agents/skills/swhi-deploy-and-ship/SKILL.md`](.agents/skills/swhi-deploy-and-ship/SKILL.md) · [`docs/ops/deployment-and-recovery.md`](docs/ops/deployment-and-recovery.md)

## 2. 包与服务依赖边界（`pnpm check:boundaries` 强制执行）

- **共享包（`packages/*`）**：
  - `@swhi/system-contracts`：纯 TS 类型、Zod schema、协议常量；零 UI/Core/Runtime 依赖。
  - `@swhi/system-core`：仅依赖 `@swhi/system-contracts` 与 `zustand/vanilla`；禁入 React、DOM、`localStorage`、HTTP 或业务 App。
  - `@swhi/system-sdk`：仅依赖 `@swhi/system-contracts` 与 `zod`；浏览器通信收口于 `transport/` adapter（含 `@swhi/system-sdk/http` 业务会话客户端）。
  - `@swhi/system-runtime`：仅依赖 `@swhi/system-contracts`；Web 下原生进程/沙箱能力恒为 `false` / `NOT_SUPPORTED`。
  - `@swhi/system-theme` 与 `@swhi/system-theme-adapters`：无头 DTCG 主题引擎与跨框架适配器。
  - `@swhi/system-ui`：唯一第一方 UI 组件入口；第一方应用严禁直接依赖/导入 Radix、lucide、motion、sonner 或重定义全局主题色。
  - `@swhi/api-client`：全仓自研与 `legacy/*` 企业上游 OpenAPI 客户端；禁止手写生成物，内部契约走 `pnpm openapi:generate` + `pnpm api:types:generate`，企业上游走 `pnpm openapi:sync:legacy`。
  - `@swhi/production-domain`、`@swhi/file-service-core`、`@swhi/app-factory-contracts`：领域纯 TS 规则与契约。
  - `@swhi/service-kit`：后端服务共享安全与数据库基础设施（HMAC-SHA256 CSRF、会话/Origin 校验、PlatformAuthClient、PG 连接池与咨询锁迁移器）；仅限 `services/*` 引入。
- **官方前端应用（`apps/*`，唯一权威清单 `infra/apps.catalog.json`）**：`apps/system`（宿主装配根）及独立 Origin 第一方应用 `apps/production-management`、`apps/files`、`apps/message`、`apps/app-factory`、`apps/dev-diagnostics`。
- **后端服务（`services/*`）**：`services/platform-api`、`services/production-api`、`services/file-api`、`services/file-preview`（无网预览沙箱）、`services/message-api`、`services/app-factory`（含 Node 24 `runner/` 与只读 `gateway/`）；严禁引入前端包。
- `examples/sdk-test-app`：仅依赖 `@swhi/system-sdk` 与 `@swhi/system-theme-adapters`（仅开发/测试环境，禁入生产构建）。

## 3. 工程质量、迭代清理与安全红线

- **零 Docker 本地开发**：日常前端统一运行 `pnpm dev:web` 直连远端 Local Server；**严禁在本机（Mac / OrbStack）启动 Docker / PostgreSQL 容器**。
- **按需最小变更面部署（Hotfix First）**：严格遵循 `swhi-deploy-and-ship` Skill 按 `git diff` 选择最轻量静态或单模块发布命令，**禁止未评估范围直接执行 `pnpm deploy:local:full`**。
- **迭代替代即清理（Replace & Prune）**：任何功能升级或重构（如 V2 替换 V1）必须在**同一提交**删除旧实现、无消费导出、孤儿文件、冗余依赖与过期文档描述，并通过 `pnpm check:unused`、`pnpm check:docs` 与 `pnpm check:ratchet`（坏指标基线只许降不许升）。
- **安全红线**：Argon2id 密码哈希；256-bit 会话 token 仅存 SHA-256 哈希且禁写 `localStorage`/`BroadcastChannel`；写接口强校验精确 Origin + CSRF；锁屏态阻断受保护 API；iframe RPC 强校验 `source`/`origin`/`nonce`/版本与单次握手（禁用 `*`）；用户与组件文本纯文本渲染（禁用 `dangerouslySetInnerHTML`/`eval`）。

常用全量门禁（`pnpm check` 串联全部非 E2E 门禁）：

```bash
pnpm check:static       # L0 秒级静态门禁（boundaries + design + docs + unused + ratchet）
pnpm lint               # 全仓统一 ESLint 静态检查
pnpm typecheck          # 全工作区 TypeScript 严格类型检查
pnpm test:scripts       # 根目录开发/运维/治理门禁脚本单测
pnpm test               # Vitest 单元、契约与集成测试
pnpm build              # 全工作区生产构建
pnpm check:artifacts    # 生产构建产物纯净度扫描
pnpm check:openapi      # 自研服务 OpenAPI 契约零漂移检查
pnpm check:api-types    # 生成的 API 客户端类型零漂移检查
pnpm test:e2e           # Playwright 端到端回归（远端测试机或 CI 执行）
```

## 4. 活文档制度（Living Docs Only）与交付收尾

- **Git 记历史，仓库只留现态真相**：仓库仅保留现役规范、运维手册（统一归口 `docs/ops/`，禁建 `docs/operations/`）、架构决策（`docs/adr/ADR-*.md`）与定长滚动摘要 `docs/progress.md`（≤ 150 行）。**严禁在仓内新建 `docs/archive/`、提交阶段性 `*-plan.md` / `*-validation.md` 或向 `docs/` 提交二进制截图**（架构图统一用 Mermaid，历史记录由 Git 历史与 Tag 承载）。
- **真实证据与交付即推送（Commit & Push）**：禁止跳过测试、伪造断言或用 Mock 冒充真实 API；每次完成改动并通过门禁（及必要的远端部署核验）后，先 `git fetch` 整合远端提交，再 `git commit` 与 `git push` 收尾。

## 开发约定（oil-dev）

- 静态：`pnpm check:static`
- 快测：`pnpm --filter {target} test`
- 重测：`pnpm test && pnpm test:e2e`
- 门禁：`pnpm check`
- 验收：`pnpm deploy:local -- --status`
- 高风险：`packages/system-contracts/**`、`packages/system-core/**`、`packages/system-sdk/**`、`packages/service-kit/**`、`services/*/migrations/`、`services/platform-api/src/auth/**`、`services/app-factory/runner/**`、`scripts/deploy/**`
- 禁改：`contracts/openapi/**`、`packages/api-client/src/generated/**`、`services/app-factory/engineering/templates/app-template/`（含构建期生成的 vendor 目录）
- 重构建：`services/file-preview/`、`services/app-factory/runner/`
- 文件上限：`500`
