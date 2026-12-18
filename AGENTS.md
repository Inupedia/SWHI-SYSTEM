# SWHI System — 智能体与工程执行约束（AGENTS.md）

## 1. 核心架构原则

- **Desktop First · Headless Core · SDK Driven · Shadcn First · Web First / Native Ready**
- 本阶段建设 **System**、**SDK**、**Platform API**、已交付业务 App，以及 **App Factory V1** 阶段。App Factory 的 DSH/模型调用只允许在 `services/app-factory` 与其隔离的 Node 24 SDK Runner 内运行；System 内置 AI 入口保持未开放，其他应用仍不得接入 LLM/Agent。不引入 Tauri/Rust、独立模型平台、RAG 或应用商城。
- 生产构建与生产运行时严禁包含测试应用 fixture、默认演示账号、隐藏测试、虚假设备仿真（假 Wi-Fi/蓝牙/电量）或未授权第三方商标素材。App Factory 生成任务的工作区、会话、产物与报告只能位于仓外持久卷，不得进入 Git 或生产镜像。

## 2. 包与服务依赖边界（强制自动化检查 `pnpm check:boundaries`）

- **共享包（`packages/*`）**：
  - `@swhi/system-contracts`：纯 TS 类型、Zod schema、协议常量；零 UI/Core/Runtime 依赖。
  - `@swhi/system-core`：仅依赖 `@swhi/system-contracts` 与 `zustand/vanilla`；禁止依赖 React、DOM、`localStorage`、HTTP、Tauri 或任何业务 App。
  - `@swhi/system-sdk`：仅依赖 `@swhi/system-contracts` 与 `zod`；框架无关，浏览器 `postMessage`/`MessageChannel` 仅封装在 `transport/` adapter 内。
  - `@swhi/system-runtime`：仅依赖 `@swhi/system-contracts`；ports 与 `web/` adapter 清晰分离；Web 下 `localProcess`/`localSandbox` 恒为 `false`，不支持能力返回 `NOT_SUPPORTED`。
  - `@swhi/system-theme` 与 `@swhi/system-theme-adapters`：无头 DTCG 主题引擎与跨框架适配器，不依赖业务域。
  - `@swhi/system-ui`：仅依赖 React、Radix/shadcn primitives、Tailwind tokens 与 `lucide-react`；禁止依赖 Core、SDK 或业务域。第一方应用不得直接 import 这些第三方 UI 库，也不得在应用内复制平台控件或重定义全局主题色；`pnpm check:boundaries`、`pnpm check:design` 与 ESLint 强制执行。
  - `@swhi/api-client`：全仓 OpenAPI 类型与可调用客户端（含自研服务与 `legacy/*` 企业上游契约）；外部企业旧系统契约严禁手写，必须执行 `pnpm openapi:sync:legacy` 自动同步生成并提交。
  - `@swhi/production-domain`、`@swhi/file-service-core`、`@swhi/app-factory-contracts`：各领域纯 TS 规则、安全工具与 DTO 契约，单向复用 `@swhi/system-contracts`。
- **官方前端应用（`apps/*`，唯一权威清单为 `infra/apps.catalog.json`）**：
  - `apps/system`：系统装配根（bootstrap、services、bindings、shell、application-host）。
  - `apps/production-management`、`apps/files`、`apps/app-factory`：独立 Origin 第一方应用，仅通过 `@swhi/system-sdk`、`@swhi/system-ui`、`@swhi/system-theme-adapters` 与各自 BFF 交互。
- **后端服务（`services/*`）**：
  - `services/platform-api`：Fastify + PostgreSQL (`pg`) + Argon2id；仅引用 `@swhi/system-contracts`，严禁引入前端包。
  - `services/production-api`、`services/file-api`、`services/file-preview`（无网 Office 预览沙箱）、`services/app-factory`（含隔离 Node 24 `runner/` 与只读 `gateway/`）：独立职责与独立数据库，严禁引入前端包。
- `examples/sdk-test-app`：仅依赖 `@swhi/system-sdk`（与 React/Vite）；严禁引用 `apps/system` 或 `system-core` 内部路径（仅开发/测试环境使用，禁入生产构建）。

## 3. 工程质量、开发规范与验证命令

- **零 Docker 本地开发与容器红线**：日常前端开发统一使用 `pnpm dev:web`（读取 `infra/apps.catalog.json` 并代理至远端 Local Server 后端）；**严禁在本机（Mac / OrbStack）启动 Docker / PostgreSQL 容器**，所有容器构建与实机运行仅在远端 Linux Local Server 或 CI 执行。
- **按需最小变更面部署（Hotfix First）**：远端发布前先按 `git diff` 影响范围选择最轻量命令——纯前端改动仅做秒级零重启静态发布（`pnpm deploy:local:web` / `:pm` / `:files-web` / `:factory-web` / `:frontends`），Nginx 配置仅用 `pnpm deploy:local -- --web-config`，单模块改动仅用 `pnpm deploy:local:production` / `:files` / `:factory`，多后端 API 改动用 `pnpm deploy:local:api`；**禁止未评估范围直接执行 `pnpm deploy:local:full`**（仅在 Core + PM + Files + App Factory 确实同时需要容器重建时使用）。
- **OpenAPI 同步铁律**：内部服务契约变更后执行 `pnpm openapi:generate` + `pnpm api:types:generate`；企业外部旧接口契约变更一律经 `pnpm openapi:sync:legacy` 同步（见 `docs/guides/legacy-openapi-sdk-sync.md`），并通过 `pnpm check:openapi` / `pnpm check:api-types` 校验零漂移。

所有 Sprint 完成前必须运行并记录以下检查结果（`pnpm check` 串联全部静态、单测、构建与契约门禁）：

```bash
pnpm check:boundaries   # 依赖边界与禁入依赖检查
pnpm check:design       # 设计系统 Token、控件与安全渲染门禁
pnpm check:docs         # 活跃文档 0 死链、脚本存在性、黑名单与 docs/ops 口径门禁
pnpm lint               # ESLint 静态检查
pnpm typecheck          # 全工作区 TypeScript 严格类型检查
pnpm test:scripts       # 根目录运维/开发/文档门禁脚本单测
pnpm test               # Vitest 单元、契约与集成测试
pnpm build              # 全工作区生产构建
pnpm check:openapi      # OpenAPI 契约零漂移检查
pnpm check:api-types    # 生成的 API 客户端类型零漂移检查
pnpm test:e2e           # Playwright 端到端与视觉/安全回归（需启动服务）
```

数据库与运维命令：

```bash
pnpm db:migrate         # 执行 SQL migrations（带迁移锁与 checksum 校验）
pnpm bootstrap:admin    # 初始化平台管理员（仅允许无默认弱密码的显式输入/环境变量）
```

## 4. 安全与合规红线

- 认证凭据必须经 Argon2id 哈希存储，会话 token 至少 256-bit 随机且仅存 SHA-256 哈希；禁止将 token 写入 `localStorage` 或 `BroadcastChannel`。
- 所有写接口强制校验精确 Origin 与会话绑定 CSRF token；未登录与已锁屏会话均不得访问受保护 API。
- iframe 宿主通信强制校验 `event.source`、精确 `event.origin`、连接 `nonce`、协议版本与单次握手；`postMessage` 禁用 `*` 传递敏感载荷。
- 所有用户名称、应用标题、通知与 Widget 文本严格纯文本渲染，禁止 `dangerouslySetInnerHTML` 或 `eval`。

## 5. 文档归口、阶段记录与完成定义

- **文档目录单一口径**：部署、备份、恢复与回滚等运维手册统一归口至 `docs/ops/`（禁止新建或回潮 `docs/operations/`）；已完成的历史 Sprint 计划/验收、迁移矩阵、历史性能基线、调研与上游研究归档于 `docs/archive/`（`sprints/`、`migration/`、`perf/`、`research/`、`upstream/`）。
- 阶段进展统一更新至 `docs/progress.md`；重大架构与协议变更必须同步记录于 `docs/adr/ADR-*.md`；提交前必须通过 `pnpm check:docs`。
- 禁止跳过测试、伪造断言或用 Mock 替代真实 API 宣称通过；任何未完成或受阻项必须如实标记状态（`PASS / FAIL / BLOCKED / NOT RUN`）。
- **交付即提交推送（Commit & Push）**：每次完成代码修改、通过对应门禁（及必要的远端部署核验）后，必须先 `git fetch` 同步并整合远端新提交（避免分支漂移与线上代码不一致），再执行 `git commit` 与 `git push` 后收尾汇报。
