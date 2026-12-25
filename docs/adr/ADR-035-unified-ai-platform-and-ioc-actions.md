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
2. **升级 `Spotlight SDK` 为跨应用动作注册协议**：
   - 在 `@swhi/system-contracts` 与 `@swhi/system-sdk` 向后兼容扩展 Spotlight 命令的语义 `description`、结构化参数契约 `paramsSchema` 及执行载荷 `params`，并支持静态 `AppManifest.spotlightCommands` 声明 `mode: 'draft'` 及宿主**冷启动草稿唤醒队列（Cold-Start Draft Queue）**。
   - 业务应用**无需各自开发 AI 聊天界面**，只需通过既有 `Spotlight SDK` 注册导航或草稿命令即可被系统级 AI 安全调度；一切写操作仅投递至目标应用草稿态（`draft_ready`）由用户确认，严禁静默落库。
3. **`Spotlight (⌘K)` 双速意图路由**：
   - 默认敲键维持 `< 50ms` 纯本地/协作资源确定性检索（零 Token 消耗）；当 `system.spotlight` 策略启用且用户显式触发 AI 意图解析时，融合当前活动窗口 `activeContext` 与当前用户已获授权应用的命令 Schema 解析出动作预览卡，确认后经同一 `executeSpotlightCommand` 派发。
4. **`Message` 即时通讯智能体点亮**：
   - 当 `system.message` 策略启用时，`message-api` 对接 `ai-api` 激活 [ADR-030](ADR-030-message-maturity-and-agent-slots.md) 预留的 `sender_kind = 'agent'`、`message.delta` 流式增量、`agent.status` 与 `approval_request` / `open_app` 动作卡片，实现私聊数字助手与群聊 `@智能体` 协同；一切数据查询严格继承触发者本人权限（AI 零特权）。
5. **补充 `@swhi/system-sdk` `client.ai` 双通道 SDK**：参照 `client.files`（[ADR-027](ADR-027-unified-files-platform-and-oss-bridge.md)）在 `@swhi/system-sdk` 提供控制面（`ai:invoke` / `ai:assist` 能力校验、可用态查询与打开 AI 中心）与同源 HTTP/SSE 数据面（`createAiBridgeClient`），供确有内部无感智能处理需求的应用按需申请接入。

## 3. 影响与验证

- 取代 [ADR-009](ADR-009-widgets-notifications-and-ai-boundary.md) 第 4 条（顶栏内置 AI 占位）与 [ADR-017](ADR-017-app-factory-model-connections.md)（工厂独占模型连接），兑现 [ADR-028](ADR-028-collaboration-foundation-and-consistency.md) P3 AI 公共服务与 [ADR-030](ADR-030-message-maturity-and-agent-slots.md) 智能体插槽闭环。
- 通过 `pnpm check:static`、各服务/前端单测、Runner 租约代理回归测试、OpenAPI 3.1 零漂移校验与生产产物纯净扫描（`pnpm check`）全量验证。
