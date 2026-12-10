# SWHI System — 智能体与工程执行约束（AGENTS.md）

## 1. 核心架构原则

- **Desktop First · Headless Core · SDK Driven · Shadcn First · Web First / Native Ready**
- 本阶段建设 **System**、**SDK**、**Platform API**、已交付业务 App，以及 **App Factory V1** 阶段。App Factory 的 DSH/模型调用只允许在 `services/app-factory` 与其隔离的 Node 24 SDK Runner 内运行；System 内置 AI 入口保持未开放，其他应用仍不得接入 LLM/Agent。不引入 Tauri/Rust、独立模型平台、RAG 或应用商城。
- 生产构建与生产运行时严禁包含测试应用 fixture、默认演示账号、隐藏测试、虚假设备仿真（假 Wi-Fi/蓝牙/电量）或未授权第三方商标素材。App Factory 生成任务的工作区、会话、产物与报告只能位于仓外持久卷，不得进入 Git 或生产镜像。

## 2. 包依赖边界（强制自动化检查 `pnpm check:boundaries`）

- `@swhi/system-contracts`：纯 TS 类型、Zod schema、协议常量；零 UI/Core/Runtime 依赖。
- `@swhi/system-core`：仅依赖 `@swhi/system-contracts` 与 `zustand/vanilla`；禁止依赖 React、DOM、`localStorage`、HTTP、Tauri 或任何业务 App。
- `@swhi/system-sdk`：仅依赖 `@swhi/system-contracts` 与 `zod`；框架无关，浏览器 `postMessage`/`MessageChannel` 仅封装在 `transport/` adapter 内。
- `@swhi/system-runtime`：仅依赖 `@swhi/system-contracts`；ports 与 `web/` adapter 清晰分离；Web 下 `localProcess`/`localSandbox` 恒为 `false`，不支持能力返回 `NOT_SUPPORTED`。
- `@swhi/system-ui`：仅依赖 React、Radix/shadcn primitives、Tailwind tokens 与 `lucide-react`；禁止依赖 Core、SDK 或业务域。第一方应用不得直接 import 这些第三方 UI 库，也不得在应用内复制平台控件或重定义全局主题色；`pnpm check:boundaries` 与 ESLint 强制执行。
- `apps/system`：系统装配根（bootstrap、services、bindings、shell、application-host）。
- `services/platform-api`：Fastify + PostgreSQL (`pg`) + Argon2id；仅引用 `@swhi/system-contracts`，严禁引入前端包。
- `examples/sdk-test-app`：仅依赖 `@swhi/system-sdk`（与 React/Vite）；严禁引用 `apps/system` 或 `system-core` 内部路径。

## 3. 工程质量与验证命令

所有 Sprint 完成前必须运行并记录以下检查结果：

```bash
pnpm check:boundaries   # 依赖边界与禁入依赖检查
pnpm lint               # ESLint 静态检查
pnpm typecheck          # 全工作区 TypeScript 严格类型检查
pnpm test               # Vitest 单元、契约与集成测试
pnpm build              # 全工作区生产构建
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

## 5. 阶段记录与完成定义

- 每个 Sprint 维护 `docs/sprints/Sx-plan.md`、`docs/sprints/Sx-validation.md` 并同步更新 `docs/progress.md`。
- 重大架构与协议变更必须同步记录于 `docs/adr/ADR-*.md`。
- 禁止跳过测试、伪造断言或用 Mock 替代真实 API 宣称通过；任何未完成或受阻项必须如实标记状态（`PASS / FAIL / BLOCKED / NOT RUN`）。
