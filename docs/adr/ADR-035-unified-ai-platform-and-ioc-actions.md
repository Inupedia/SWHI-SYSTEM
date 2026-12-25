# ADR-035：统一 AI 中心（`ai.workspace`）、受控租约代理与跨应用控制反转（Spotlight + Message）架构

- **状态**：已采纳
- **日期**：2026-12-25
- **关联**：[ADR-006](ADR-006-sdk-protocol-and-capabilities.md)、[ADR-009](ADR-009-widgets-notifications-and-ai-boundary.md)、[ADR-011](ADR-011-cross-app-trusted-identity-and-production-auth.md)、[ADR-016](ADR-016-app-factory-runtime-and-release.md)、[ADR-017](ADR-017-app-factory-model-connections.md)、[ADR-027](ADR-027-unified-files-platform-and-oss-bridge.md)、[ADR-028](ADR-028-collaboration-foundation-and-consistency.md)、[ADR-030](ADR-030-message-maturity-and-agent-slots.md)

## 1. 背景与问题

在 App Factory V1 阶段，模型供应商配置、AES-256-GCM 密钥库、连通性探测、多角色路由（开发/推理/视觉）与 Token 预算策略全部内置于 `apps/app-factory` 与 `services/app-factory`（[ADR-017](ADR-017-app-factory-model-connections.md)），同时桌面顶栏保留了一个不发网络请求的占位浮层 `IntelligencePanel`（[ADR-009](ADR-009-widgets-notifications-and-ai-boundary.md)），即时通讯则在四层预留了智能体槽位（[ADR-030](ADR-030-message-maturity-and-agent-slots.md)）。

随着平台向多应用开放 AI 能力演进，原有耦合暴露出三个结构性问题：

1. **职责错位与密钥扩散**：通用模型连接与预算治理属于全平台基础设施，耦合在 `app-factory` 导致其他业务系统无法复用，且派发任务时需向隔离 Runner 传递解密后的上游 API Key。
2. **业务应用各自接 AI 的碎片化风险**：若让 20+ 业务应用各自集成大模型 UI 与提示词，会造成重复建设、体验割裂及权限失控。
3. **入口重叠**：顶栏右上角 `IntelligencePanel` 与全局 `Spotlight (⌘K)`、天然对话形态的 `Message` 以及独立 `AI 中心` 构成四个重叠入口。

## 2. 核心决策

### 2.1 抽离独立第一方应用「AI 中心」（`apps/ai` + `services/ai-api`）

- 新增独立 Origin 第一方应用 `apps/ai`（`appId: "ai.workspace"`，开发 `:5180` / 静态网关 `:3088`）与后端服务 `services/ai-api`（`:3006`，独立数据库 `swhi_ai` 与最小权限角色 `swhi_ai_app`），接入 `@swhi/service-kit` 的 ADR-011 Launch Ticket 换票、精确 Origin、会话绑定 CSRF 与锁屏阻断机制。
- **唯一权威模型与配额底座（SSOT）**：
  - `ai-api` 独占托管全部供应商连接（DeepSeek / 通义千问 / Kimi / 智谱 GLM / 受控自定义 HTTPS 端点）、AES-256-GCM 密钥保险箱、SSRF 与 DNS 重绑定防护、连通性实测（文本/推理/视觉）及多角色模型路由。
  - 建立**分应用准入与预算策略表（`ai_app_policies`）**：按 `caller_app_id` 控制启用开关、单任务/日度调用与 Token 上限及超限策略（`pause_for_approval` | `fail`）。**默认出厂仅开启 `factory.workspace`**；`system.spotlight`、`system.message`、`production.management`、`files.workspace` 等预置为关闭态，由管理员按演进节奏一键开启。
  - 前台 `apps/ai` 合一承载管理员的「模型连接 / 应用准入与配额 / 用量审计」控制面，以及面向授权员工的「专业智能体目录（一键跳 Message 开聊）」与不污染团队沟通记录的「调试沙盒（Playground）」。
- **同提交彻底减法**：从 `apps/app-factory`、`services/app-factory` 与 `@swhi/app-factory-contracts` 移除模型连接与预算配置实现，工厂界面改为展示实时 AI 底座就绪态并提供跳转 `ai.workspace` 的快捷入口。

### 2.2 受控预算租约代理（Scoped Lease Proxy）与代码沙箱物理隔离

- **代码执行沙箱留在 `app-factory/runner`**：Node 24 DSH、Landlock、Vite 构建与双浏览器 Playwright QA 继续严格限定在 `services/app-factory/runner/` 内，普通业务应用与通用智能体严禁获取代码执行或目录发布权限。
- **零明文密钥出境**：`app-factory` 派发任务前调用 `ai-api` `POST /api/v1/internal/ai/leases` 申请绑定 `jobId` 与预算硬上限的短期 `leaseToken`（数据库仅存 SHA-256 哈希）。`factory-runner` 内的 DSH 将 OpenAI 兼容端点指向 `ai-api` 内部代理 `/api/v1/internal/ai/proxy/v1` 并以 `leaseToken` 鉴权；`ai-api` 在代理层实时路由模型、统计 Token 并强制执行预算熔断，真实上游 API Key 永不离开 `ai-api`。

### 2.3 控制反转（IoC）的全平台 SDK 与双原生交互入口（删除右上角占位）

1. **删除顶栏 `IntelligencePanel`**：移除 `apps/system/src/intelligence/IntelligencePanel.tsx`、菜单栏 `menubar-ai-entry` 按钮与 `'intelligence'` overlay 状态；原 `client.context.publish(ref)` 发布的当前活动窗口 `WorkspaceContextRef` 转由 `Spotlight (⌘K)` 直接消费。
2. **跨应用 AI Tool SDK 三件套与 `Spotlight SDK` 协同协议**：
   - **声明面（`@swhi/system-sdk/ai-tools`）**：应用通过 `defineAiTool` + `defineAppAiTools(appId, [...])` 在 `AppManifest.aiTools` 声明可被系统级 AI 调度的工具契约（`kind: 'query' | 'mutation' | 'ui_action'`、`executionTarget: 'backend' | 'client'`、`requiredPermission`、`resultRenderer: 'file-list' | 'stats' | 'mutation-plan' | 'resource-list' | 'markdown'` 与 JSON Schema 参数约束），同时保留 `Spotlight SDK` 导航与草稿命令（含冷启动草稿队列）。
   - **服务端执行面（`@swhi/service-kit`）**：业务后端通过 `defineBackendAiTool` + `registerAppAiToolRoutes` 挂载标准内部端点 `/api/v1/internal/ai-tools/execute`，自动执行 Bearer 鉴权、参数 Schema 校验、触发者 ReBAC 权限透传与两阶段写安全门禁（`mutation` 工具在 AI 推理期恒定锁定 `phase: 'plan'` 生成带 HMAC-SHA256 签名与有效期的 `planToken`，仅在用户显式点击确认后进入 `phase: 'commit'`）。
   - **前端实时上下文与界面操控面（`@swhi/system-sdk`）**：应用通过 `client.context.publish(ref)` 实时上报当前目录、选中项或项目上下文，通过 `client.ai.registerTools(handlers)` 处理 `MessagePort` 客户端工具调用，并由标准 `AiClientAction`（`files.preview` Quick Look 预览、`files.reveal` 目录定位、`files.open_directory`、`app.open`、`client.tool`）驱动跨应用界面联动。
3. **`services/ai-api` LangGraph 多步编排与 `platform-api` 工具代理网关**：
   - `services/ai-api/src/orchestrator/agent-graph.ts` 基于 `@langchain/langgraph` `StateGraph`（`discover_context -> reason_model <-> execute_tools`）执行多步工具编排：按当前用户 `app_grants ∩ requiredPermission` 动态发现可用工具，自动注入活动窗口 `activeContext`，循环执行多步跨应用检索、聚合统计与界面动作，并在遇到 `mutation` 工具时自动停驻于 `phase: 'plan'` 等待人工确认。
   - `services/platform-api/src/spotlight/ai-tool-broker.ts` 统一担任内部工具目录与执行代理网关，复用既有 `APP_PROVIDER_ENDPOINTS` 服务凭据转发调用，确保公网模型出境流量严格收敛于 `ai-api`。
4. **`Spotlight (⌘K)` 与 `Message` 双原生智能执行舱**：
   - **`Spotlight (⌘K)`**：默认敲键维持 `< 50ms` 纯本地确定性检索；触发 AI 执行（`POST /api/v1/me/spotlight/ai-run`）时结合当前窗口上下文（例如 `files.workspace` 当前目录与已选文件）直接完成搜索、分类统计、格式转换/归档方案预览（支持原位点击确认调用 `POST /api/v1/me/ai-tools/commit`）及一键 Quick Look 预览。
   - **`Message` 即时通讯智能体**：`message-api` 接入 `aiClient.streamAgent` 流式多步工具编排与 `POST /api/v1/conversations/:id/messages/:messageId/agent-callback` 确认回执路由；消息流内嵌 `@swhi/system-ui` 统一 `<AiToolOutputCard>`（文件列表预览、统计指标分解、变更确认卡片与业务资源深链），1v1 私聊智能体回复自动拉起 Quick Look 预览或应用跳转，群聊 `@智能体` 则安全呈现交互卡片由成员按自身 ReBAC 权限点按。
5. **补充 `@swhi/system-sdk` `client.ai` 双通道 SDK**：参照 `client.files`（[ADR-027](ADR-027-unified-files-platform-and-oss-bridge.md)）在 `@swhi/system-sdk` 提供控制面（`ai:invoke` / `ai:assist` 能力校验、可用态查询、打开 AI 中心与 `client.ai.registerTools` 客户端工具桥）与同源 HTTP/SSE 数据面（`createAiBridgeClient`）。

## 3. 影响与验证

- 取代 [ADR-009](ADR-009-widgets-notifications-and-ai-boundary.md) 第 4 条（顶栏内置 AI 占位）与 [ADR-017](ADR-017-app-factory-model-connections.md)（工厂独占模型连接），兑现 [ADR-028](ADR-028-collaboration-foundation-and-consistency.md) P3 AI 公共服务与 [ADR-030](ADR-030-message-maturity-and-agent-slots.md) 智能体插槽闭环。
- 通过 `pnpm check:static`、各服务/前端单测、Runner 租约代理回归测试、OpenAPI 3.1 零漂移校验与生产产物纯净扫描（`pnpm check`）全量验证。
