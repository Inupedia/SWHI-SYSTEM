# SWHI System — 智能体与工程执行约束（AGENTS.md）

## 1. 核心架构原则与按需文档路由

- **Desktop First · Headless Core · SDK Driven · Shadcn First · Web First / Native Ready**
- **现役范围**：System 宿主、SDK、Platform API、第一方应用（权威清单 [`infra/apps.catalog.json`](infra/apps.catalog.json)）、独立 AI 中心（`apps/ai` + `services/ai-api`）与 App Factory V1。模型连接、加密密钥库、按应用授权与配额统一收口于 `services/ai-api`（默认仅启用 `factory.workspace`）；DSH 代码生成沙箱严格隔离在 `services/app-factory/runner/` 并经 `ai-api` 短期租约代理调用模型；跨应用智能协同通过 Spotlight SDK（`⌘K`）与 Message 智能体驱动（[ADR-035](docs/adr/ADR-035-unified-ai-platform-and-ioc-actions.md)）；不引入 Tauri/Rust、RAG 或应用商城。
- **生产纯净性**：生产构建与运行时严禁包含测试 fixture（`sdk-test-app`）、演示数据/默认账号、隐藏测试、假设备仿真或未授权第三方素材。App Factory 工作区、会话与制品仅存仓外持久卷。
- **按任务按需读取唯一权威文档（禁止跨文档重复抄写细则）**：
  - 架构、安全与决策：[`docs/architecture/overview.md`](docs/architecture/overview.md) · [`docs/security/threat-model.md`](docs/security/threat-model.md) · [`docs/adr/`](docs/adr/) · [`docs/progress.md`](docs/progress.md)
  - 产品、界面与组件：[`PRODUCT.md`](PRODUCT.md) · [`DESIGN.md`](DESIGN.md) · [`docs/design/component-api.md`](docs/design/component-api.md)
  - SDK 与契约同步：[`docs/sdk/integration-guide.md`](docs/sdk/integration-guide.md) · [`docs/guides/legacy-openapi-sdk-sync.md`](docs/guides/legacy-openapi-sdk-sync.md)
  - App Factory 规范：[`docs/app-factory/architecture.md`](docs/app-factory/architecture.md) · [`docs/app-factory/engineering.md`](docs/app-factory/engineering.md) · [`docs/app-factory/security.md`](docs/app-factory/security.md) · [`docs/app-factory/acceptance.md`](docs/app-factory/acceptance.md)
  - 增量部署与恢复：[`.agents/skills/swhi-deploy-and-ship/SKILL.md`](.agents/skills/swhi-deploy-and-ship/SKILL.md) · [`docs/ops/deployment-and-recovery.md`](docs/ops/deployment-and-recovery.md) · [`docs/ops/files-backup-and-rollback.md`](docs/ops/files-backup-and-rollback.md)

## 2. 工作区拓扑与依赖边界（唯一真相源：`scripts/check-boundaries.mjs`）

- **共享包（`packages/*`）**：
  - 内核与协议：`@swhi/system-contracts`（纯 TS/Zod，零依赖）· `@swhi/system-core`（仅 contracts + `zustand/vanilla`，禁入 React/DOM/HTTP/存储）· `@swhi/system-sdk`（仅 contracts + `zod`，通信收口 `transport/` 含 `./http`）· `@swhi/system-runtime`（Web 适配，原生能力恒返 `false` / `NOT_SUPPORTED`）。
  - 主题与 UI：`@swhi/system-theme` · `@swhi/system-theme-adapters` · `@swhi/system-ui`（唯一第一方 UI 入口；业务应用严禁直引 Radix/lucide/motion/sonner 或重定义全局主题色）。
  - 契约、领域与后端基建：`@swhi/api-client`（OpenAPI 生成物，禁手写；内部走 `pnpm openapi:generate` + `pnpm api:types:generate`，上游走 `pnpm openapi:sync:legacy`）· `@swhi/production-domain` · `@swhi/file-service-core` · `@swhi/app-factory-contracts` · `@swhi/service-kit`（仅限 `services/*` 引入，统一 CSRF、Origin/会话校验、PG 连接池、咨询锁迁移、脱敏日志与配置解析）。
- **官方前端（`apps/*`）**：`apps/system`（宿主）及独立 Origin 应用 `apps/production-management`、`apps/files`、`apps/message`、`apps/ai`、`apps/app-factory`、`apps/dev-diagnostics`；`examples/sdk-test-app` 仅限开发/测试。
- **后端服务（`services/*`，禁引前端包）**：`services/platform-api`、`services/production-api`、`services/file-api`、`services/file-preview`（无网预览沙箱）、`services/message-api`、`services/ai-api`、`services/app-factory`（含 Node 24 `runner/` 与只读 `gateway/`）。

## 3. 持续减法与反熵增自检规程（每次任务必执行）

每次需求开发、缺陷修复或重构时，智能体必须主动做减法，按以下 4 步自检以保持仓库干净可控：

1. **改前先查复用与控体积（Reuse & Split First）**：新增组件、HTTP/服务工具或文档前，先检索 `@swhi/system-ui`、`@swhi/service-kit`、`@swhi/api-client`、领域包与现役专题文档；能复用或收口到共享基础设施则禁止各应用/服务重复造轮子。触碰接近或超过 `500` 行的文件时，先拆出独立职责模块再加逻辑。
2. **改中同提交彻底清理（Replace & Prune）**：任何方案升级、模块拆分或接口迁移，必须在**同一提交**追踪并删除旧实现、纯转发 barrel、无消费导出/类型、孤儿文件与冗余依赖；**禁止新增 `@deprecated` 过渡兼容壳或保留注释死代码**（由 `check:unused` 与 `check:ratchet` 拦截）。
3. **活文档单源同步（Single-Source Living Docs）**：Git 记历史，仓库只留现态真相。每条规范只保留**唯一权威文档**，其余用相对链接引用；代码变更同步更新关联文档与 `docs/adr/ADR-*.md` 标准头（`- **状态**` / `- **日期**`，被取代须显式标注），当场清理过期计划/`Phase·Sprint·已落地` 流水账与失效引用。严禁新建 `docs/archive/`、`docs/operations/`、`*-plan.md`、`*-validation.md` 或向 `docs/` 提交二进制媒体；高频失误优先沉入 `scripts/check-*.mjs` 自动拦截。
4. **收尾单向锁紧棘轮（Tighten the Ratchet）**：提交前必跑 `pnpm check:static`；凡删减了大文件数/行数、非 ADR 文档数、`@deprecated` 数或门禁豁免项（提示 `Debt decreased`），**同一提交必须运行 `node scripts/check-ratchet.mjs --update` 锁死更低基线**，严禁私自上调基线。

## 4. 开发、安全、按需部署与交付红线

- **零 Docker 本地开发 & 按需部署**：日常前端运行 `pnpm dev:web` 直连远端 Local Server，**严禁在本机（Mac / OrbStack）启动 Docker / PostgreSQL 容器**。远端发布严格按 `swhi-deploy-and-ship` 依 `git diff` 选用最轻量静态或单模块命令，**禁止未评估范围直接执行 `pnpm deploy:local:full`**。
- **安全红线**：Argon2id 密码哈希；256-bit 会话 token 仅存 SHA-256 哈希且禁写 `localStorage`/`BroadcastChannel`；写接口强校验精确 Origin + CSRF；锁屏态阻断受保护 API；iframe RPC 强校验 `source`/`origin`/`nonce`/版本与单次握手（禁用 `*`）；纯文本渲染（禁用 `dangerouslySetInnerHTML`/`eval`）。
- **真实证据与交付即推送**：禁止跳过测试、伪造断言或用 Mock 冒充真实 API；通过对应门禁（及必要的远端部署核验）后，先 `git fetch` 整合远端提交，再 `git commit` 与 `git push` 收尾。

```bash
pnpm check:static       # L0 秒级门禁（boundaries + design + docs + unused + ratchet）
pnpm lint && pnpm typecheck && pnpm test:scripts && pnpm test
pnpm build && pnpm check:artifacts && pnpm check:openapi && pnpm check:api-types
```

## 开发约定（oil-dev）

- 静态：`pnpm check:static`
- 快测：`pnpm --filter {target} test`
- 重测：`pnpm test && pnpm test:e2e`
- 门禁：`pnpm check`
- 验收：`pnpm deploy:local -- --status`
- 高风险：`packages/system-contracts/**`、`packages/system-core/**`、`packages/system-sdk/**`、`packages/service-kit/**`、`services/*/migrations/`、`services/platform-api/src/auth/**`、`services/ai-api/src/{models,leases}/**`、`services/app-factory/runner/**`、`scripts/deploy/**`
- 禁改：`contracts/openapi/**`、`packages/api-client/src/generated/**`、`services/app-factory/engineering/templates/app-template/`（含构建期生成的 vendor 目录）
- 重构建：`services/file-preview/`、`services/app-factory/runner/`
- 文件上限：`500`
