# SWHI System — 智能体与工程执行约束（AGENTS.md）

## 1. 核心架构原则与按需文档路由

- **Desktop First · Headless Core · SDK Driven · Shadcn First · Web First / Native Ready**
- **现役范围**：System 宿主、SDK、Platform API、第一方应用（[`infra/apps.catalog.json`](infra/apps.catalog.json)）、AI 中心（`apps/ai` + `services/ai-api`）与 App Factory V1。模型连接、密钥库、按应用授权与配额统一收口 `services/ai-api`（默认仅启用 `factory.workspace`）；DSH 沙箱隔离于 `services/app-factory/runner/` 并经 `ai-api` 租约代理调用模型；跨应用协同通过 Spotlight SDK（`⌘K`）与 Message 智能体驱动（[ADR-035](docs/adr/ADR-035-unified-ai-platform-and-ioc-actions.md)）；不引入 Tauri/Rust、RAG 或应用商城。
- **生产纯净性**：生产构建与运行严禁含测试 fixture（`sdk-test-app`）、演示数据/默认账号、隐藏测试、假设备仿真或未授权素材；App Factory 工作区与制品仅存仓外持久卷。
- **按需读取唯一权威文档（禁止跨文档重复抄写）**：
  - 架构、安全与决策：[`docs/architecture/overview.md`](docs/architecture/overview.md) · [`docs/security/threat-model.md`](docs/security/threat-model.md) · [`docs/adr/`](docs/adr/) · [`docs/progress.md`](docs/progress.md)
  - 产品、界面与组件：[`PRODUCT.md`](PRODUCT.md) · [`DESIGN.md`](DESIGN.md) · [`docs/design/component-api.md`](docs/design/component-api.md)
  - SDK 与契约同步：[`docs/sdk/integration-guide.md`](docs/sdk/integration-guide.md) · [`docs/guides/legacy-openapi-sdk-sync.md`](docs/guides/legacy-openapi-sdk-sync.md)
  - App Factory 规范：[`docs/app-factory/architecture.md`](docs/app-factory/architecture.md) · [`docs/app-factory/engineering.md`](docs/app-factory/engineering.md) · [`docs/app-factory/security.md`](docs/app-factory/security.md) · [`docs/app-factory/acceptance.md`](docs/app-factory/acceptance.md)
  - 增量部署与恢复：[`.agents/skills/swhi-deploy-and-ship/SKILL.md`](.agents/skills/swhi-deploy-and-ship/SKILL.md) · [`docs/ops/deployment-and-recovery.md`](docs/ops/deployment-and-recovery.md) · [`docs/ops/files-backup-and-rollback.md`](docs/ops/files-backup-and-rollback.md)

## 2. 工作区拓扑与依赖边界（唯一真相源：`scripts/check-boundaries.mjs`）

- **共享包（`packages/*`）**：
  - 内核与协议：`@swhi/system-contracts`（纯 TS/Zod，零依赖）· `@swhi/system-core`（仅 contracts + `zustand/vanilla`，禁 React/DOM/HTTP/存储）· `@swhi/system-sdk`（仅 contracts + `zod`，通信收口 `transport/`）· `@swhi/system-runtime`（Web 适配，原生能力恒返 `false` / `NOT_SUPPORTED`）。
  - 主题与 UI：`@swhi/system-theme` · `@swhi/system-theme-adapters` · `@swhi/system-ui`（唯一 UI 入口；业务应用禁直引 Radix/lucide/motion/sonner 或重定义主题色）。
  - 契约、领域与基建：`@swhi/api-client`（OpenAPI 生成物，禁手写；内部 `pnpm openapi:generate` + `pnpm api:types:generate`，上游 `pnpm openapi:sync:legacy`）· `@swhi/production-domain` · `@swhi/file-service-core` · `@swhi/app-factory-contracts` · `@swhi/service-kit`（仅 `services/*` 引入，统一 CSRF/Origin/会话/PG 池/咨询锁迁移/脱敏日志/配置）。
- **官方前端（`apps/*`）**：`apps/system`（宿主）及独立 Origin 应用 `apps/production-management`、`apps/files`、`apps/message`、`apps/ai`、`apps/app-factory`、`apps/dev-diagnostics`；`examples/sdk-test-app` 仅限开发/测试。
- **后端服务（`services/*`，禁引前端包）**：`services/platform-api`、`services/production-api`、`services/file-api`、`services/file-preview`（无网预览沙箱）、`services/message-api`、`services/ai-api`、`services/app-factory`（含 Node 24 `runner/` 与只读 `gateway/`）。

## 3. 持续减法与反熵增自检规程（每次任务必执行）

每次开发、修复或重构必须主动做减法，按 4 步自检：

1. **改前查复用与控体积**：新增组件、工具或文档前先查 `@swhi/system-ui`、`@swhi/service-kit`、`@swhi/api-client` 与现役文档，禁重复造轮子；触碰接近或超过 `500` 行的文件先拆模块再加逻辑。
2. **改中同提交清理**：升级、拆分或迁移须**同提交**删除旧实现、纯转发 barrel、无用导出/依赖与孤儿文件；**禁新增 `@deprecated` 兼容壳或注释死代码**（`check:unused` + `check:ratchet` 拦截）。
3. **活文档单源同步**：规范只留唯一权威文档并用相对链接引用；代码变更同步更新文档与 `docs/adr/ADR-*.md` 标准头（`- **状态**` / `- **日期**`），清理流水账与失效引用。禁建 `docs/archive/`、`docs/operations/`、`*-plan.md`、`*-validation.md` 或 `docs/` 二进制媒体。
4. **单向锁紧棘轮**：提交前必跑本机 `pnpm check:static`；出现 `Debt decreased` 时**同提交运行 `node scripts/check-ratchet.mjs --update`**，严禁私自上调基线。

## 4. 本地轻量开发、远端隔离测试与按需部署红线

- **本地只开发、测试与重门禁强制上服务器**：本机（Mac / OrbStack）**严禁启动 Docker / PostgreSQL 容器**，日常仅运行 `pnpm dev:web` 与 L0 秒级静态检查 `pnpm check:static`。**严禁在本机执行 `pnpm test`、`test:scripts`、`test:e2e`、`lint`、`typecheck`、`build` 或 `pnpm check` 等重任务**；所有测试、类型检查、构建与 E2E **必须一律通过 `pnpm *:remote`（`scripts/remote-verify.sh`）丢给远端服务器隔离沙箱（`${SWHI_REMOTE_DIR}-ci` + `swhi-ci-postgres`）执行**。
- **按需最小部署**：远端发布严格按 `swhi-deploy-and-ship` 依 `git diff` 选用最轻量静态或单模块命令，**禁止未评估范围直接执行 `pnpm deploy:local:full`**。
- **安全红线**：Argon2id 密码哈希；256-bit 会话 token 仅存 SHA-256 哈希且禁写 `localStorage`/`BroadcastChannel`；写接口强校验精确 Origin + CSRF；锁屏态阻断受保护 API；iframe RPC 强校验 `source`/`origin`/`nonce`/版本与单次握手（禁用 `*`）；纯文本渲染（禁用 `dangerouslySetInnerHTML`/`eval`）。
- **真实证据与交付即推送**：禁止跳过测试、伪造断言或用 Mock 冒充真实 API；通过本机 `pnpm check:static` 与对应远端 `*:remote` 门禁（及必要的远端部署核验）后，先 `git fetch` 整合远端提交，再 `git commit` 与 `git push` 收尾。

```bash
pnpm check:static                           # 本机唯一必跑 L0 秒级静态门禁（<2s）
pnpm test:remote @swhi/<pkg>                # 远端单包快测（自动挂载隔离 PG _test 库）
pnpm typecheck:remote @swhi/<pkg> && pnpm lint:remote
pnpm check:remote                           # 远端全量门禁（static+lint+typecheck+test+build+openapi）
pnpm test:e2e:remote                        # 远端无头 Chromium/WebKit E2E
```

## 开发约定（oil-dev）

- 静态（仅本机允许）：`pnpm check:static`
- 快测（强制远端）：`pnpm test:remote {target}`
- 单文件测（强制远端）：`pnpm exec:remote -- pnpm --filter {target} exec vitest run {file}`
- 类型/构建（强制远端）：`pnpm typecheck:remote {target}` · `pnpm build:remote {target}`
- 重测（强制远端）：`pnpm test:remote && pnpm test:e2e:remote`
- 门禁（强制远端）：`pnpm check:remote`
- 验收：`pnpm deploy:local -- --status`
- 高风险：`packages/system-contracts/**`、`packages/system-core/**`、`packages/system-sdk/**`、`packages/service-kit/**`、`services/*/migrations/`、`services/platform-api/src/auth/**`、`services/ai-api/src/{models,leases}/**`、`services/app-factory/runner/**`、`scripts/deploy/**`
- 禁改：`contracts/openapi/**`、`packages/api-client/src/generated/**`、`services/app-factory/engineering/templates/app-template/`（含构建期生成的 vendor 目录）
- 重构建：`services/file-preview/`、`services/app-factory/runner/`
- 文件上限：`500`
