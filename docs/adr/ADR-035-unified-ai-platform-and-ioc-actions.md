# ADR-035：统一 AI 中心（`ai.workspace`）、受控租约代理与跨应用控制反转（Spotlight + Message）架构

- **状态**：部分被 [ADR-040](ADR-040-unified-dsh-agent-and-skill-platform.md) 取代
- **日期**：2026-12-28
- **关联**：[ADR-006](ADR-006-sdk-protocol-and-capabilities.md)、[ADR-009](ADR-009-widgets-notifications-and-ai-boundary.md)、[ADR-011](ADR-011-cross-app-trusted-identity-and-production-auth.md)、[ADR-016](ADR-016-app-factory-runtime-and-release.md)、[ADR-017](ADR-017-app-factory-model-connections.md)、[ADR-027](ADR-027-unified-files-platform-and-oss-bridge.md)、[ADR-028](ADR-028-collaboration-foundation-and-consistency.md)、[ADR-030](ADR-030-message-maturity-and-agent-slots.md)、[ADR-040](ADR-040-unified-dsh-agent-and-skill-platform.md)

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
  - 建立**分应用准入与预算策略表（`ai_app_policies`）**：按 `caller_app_id` 统一控制启用开关、角色白名单、单任务调用次数与 Token 上限、日度 Token 配额及超时策略（**含 `ai.workspace` 个人工作台在内全入口共用同一套策略门禁**，关闭 `ai.workspace` 策略后工作台对话与流式接口同步阻断）。**默认出厂仅开启 `factory.workspace` 与 `ai.workspace`**；`system.spotlight`、`system.message`、`production.management`、`files.workspace` 等预置为关闭态，由管理员按演进节奏一键开启。`ai_usage_ledger` 记录单轮真实上游请求数 `model_calls`，并由 `ai_task_runs` 按全局 `runId` 串联智能体任务成功率、平均模型/工具轮次、证据支撑率与工具权限拦截指标。
  - 前台 `apps/ai` 按角色分层组织：**我的工作空间**面向全员默认落地「个人工作台」（接入统一 LangGraph 工具编排、二阶段变更确认与 `<AiActiveContextPill>` 业务上下文胶囊）及围绕任务/可交付成果/一键启动模板设计的「智能体目录」（对普通员工隐藏供应商、模型 ID 与应用准入参数）；**平台治理**仅对管理员开放「智能体编排管理 / 模型连接 / 应用准入与配额 / 用量与审计」。
- **同提交彻底减法**：从 `apps/app-factory`、`services/app-factory` 与 `@swhi/app-factory-contracts` 移除模型连接与预算配置实现，工厂界面改为展示实时 AI 底座就绪态并提供跳转 `ai.workspace` 的快捷入口。

### 2.2 受控预算租约代理（Scoped Lease Proxy）与代码沙箱物理隔离

- **代码执行沙箱留在 `app-factory/runner`**：Node 24 DSH、Landlock、Vite 构建与双浏览器 Playwright QA 继续严格限定在 `services/app-factory/runner/` 内，普通业务应用与通用智能体严禁获取代码执行或目录发布权限。
- **零明文密钥出境**：`app-factory` 派发任务前调用 `ai-api` `POST /api/v1/internal/ai/leases` 申请绑定 `jobId` 与预算硬上限的短期 `leaseToken`（数据库仅存 SHA-256 哈希）。`factory-runner` 内的 DSH 将 OpenAI 兼容端点指向 `ai-api` 内部代理 `/api/v1/internal/ai/proxy/v1` 并以 `leaseToken` 鉴权；`ai-api` 在代理层实时路由模型、统计 Token 并强制执行预算熔断，真实上游 API Key 永不离开 `ai-api`。

### 2.3 控制反转（IoC）的全平台 SDK 与双原生交互入口（删除右上角占位）

1. **删除顶栏 `IntelligencePanel`**：移除 `apps/system/src/intelligence/IntelligencePanel.tsx`、菜单栏 `menubar-ai-entry` 按钮与 `'intelligence'` overlay 状态；原 `client.context.publish(ref)` 发布的当前活动窗口 `WorkspaceContextRef` 转由 `Spotlight (⌘K)` 直接消费。
2. **跨应用 AI Tool SDK 三件套与 `Spotlight SDK` 协同协议**：
   - **声明面（`@swhi/system-sdk/ai-tools`）**：应用通过 `defineAiTool` + `defineAppAiTools(appId, [...])` 在 `AppManifest.aiTools` 声明可被系统级 AI 调度的工具契约（`kind: 'query' | 'mutation' | 'ui_action'`、`executionTarget: 'backend' | 'client'`、`requiredPermission`、`resultRenderer: 'file-list' | 'stats' | 'mutation-plan' | 'resource-list' | 'markdown'` 与 JSON Schema 参数约束），同时保留 `Spotlight SDK` 导航与草稿命令（含冷启动草稿队列）。
   - **服务端执行面与模型消费面（`@swhi/service-kit`）**：明确区分**工具提供方**（`defineBackendAiTool` + `registerAppAiToolRoutes` 挂载 `/api/v1/internal/ai-tools/execute`，平台 `APP_PROVIDER_ENDPOINTS` 原生支持 `kind: "ai-tools"` 独立端点发现，零硬编码接入新业务应用）与**模型消费方**（`registerAppAiBridgeRoutes` 挂载 `/api/v1/ai-bridge/{agents,completions,stream}` 对接 `@swhi/system-sdk` `createAiBridgeClient`）。工具执行面自动完成 Bearer 鉴权、Schema 校验、触发者 ReBAC 权限透传、**文件浏览权限与 AI 内容提取权限分离**（`ai_content_read` 要求 `preview` 或 `download` 有效动作且受 `AI_MAX_CONTENT_SENSITIVITY` 约束，仅 `browse` / `metadata_only` 授权禁止提取正文）、**群聊受众可见范围与项目目录四维交集批量鉴权**（文件统计/检索通过 `batchEvaluateAudienceNodeAccess` 以常数次集合 SQL 复用 `computeEffectiveAclActions` + `evaluateMandatoryConstraints` 替代 `O(N×M)` 串行查询；生产管理检索在 `ORDER BY / LIMIT` 前下推共享成员集合谓词）以及**零内存回退的租约化两阶段写计划与逐项业务幂等回执**（`ai_tool_mutation_plans` 数据库故障时严格失败关闭，执行权绑定 `lease_expires_at` 租约并在超时或上游网络中断时自动转入 `unverified`，提供 `GET /api/v1/me/ai-tools/plans/:planId` 查询持久化 `execution_receipt`；文件转换/归档/整理通过同事务 `fs_ai_plan_item_receipts (plan_id, item_key)` 保证中途失败重试自动跳过已生成项且零重复文件）。
   - **可信证据层（Evidence）与任务级上下文（`AiTaskContext`）**：文档读取工具返回结构化 `evidence`（锁定 `versionId`、章节/工作表范围及 `coverage: { total, extracted, deliveredToModel, complete, charOffset, nextCharOffset }`），支持 `charOffset` 分段续读；`ai-api` 编排层在 `maxEvidenceBytes` 与剩余 Token 预算内完整送达提取正文（消除 1,600 字静默截断），一旦受预算裁剪则同步修正 `data.truncated`、`evidence` 覆盖收据与前端 Markdown 卡片声明，绝不误报“全量完整读取”。跨端交接通过属主绑定、带有效期的 `ai_task_contexts`（`taskId`）及结构化 `activeContext.pinnedFiles` / `referencedObjects` 传递完整问题、多个附件锁定 `versionId` 与证据引用，消除 URL `140` 字符与上下文 `155` 字符拼接截断。
3. **`services/ai-api` 统一 Agent Runtime、Tool Router 与多维任务资源预算（`AiRuntimeBudget`）**：
   - `services/ai-api/src/orchestrator/agent-runtime.ts`（[ADR-040](ADR-040-unified-dsh-agent-and-skill-platform.md) 已将原 LangGraph 图循环统一收敛为受限 DSH `agent-runner` 热会话池 + 内部 MCP 桥）统一承接 Spotlight、Message 与 AI 中心个人工作台：平台工具目录上限扩展至 `500` 且在智能体 `allowedToolIds` 白名单过滤后再经确定性 `Tool Router`（`tool-router.ts`）按用户意图、当前应用对象与受众范围收敛本轮候选工具（零额外模型请求）；运行时统一强制执行 `AiRuntimeBudget`（分离 `maxModelCalls`、`maxToolCalls <= 16`、`maxMutationPlans`、`maxInputTokens`、`maxOutputTokens`、`maxEvidenceBytes` 与 `deadlineMs`），确保多轮并发工具爆发严格收敛于响应契约上限之内。
   - **共享群动态受众流式保护**：`message-api` 在共享群聊生成前校验 `triggerMessage.seq >= effectiveMinSeq`，生成期间仅广播 `agent.status` 处理进度而不提前泄露 `message.delta` 正文/推理流，在完成、中止与异常全部分支经受众变更复核后一次性投递正式回复。
4. **`Spotlight (⌘K)`、`Message` 与 `AI 个人工作台` 三端一致智能执行体验**：
   - **`Spotlight (⌘K)`**：本地确定性检索与 AI 推理首字延迟（TTFT）两项性能指标严格解耦——默认敲键维持 `< 50ms` 纯本地确定性检索，**严禁搜索停顿自动触发模型调用**，仅在用户显式按 `Tab`、点击运行、或本地检索零命中且输入不少于 2 个字符时按 `Enter` 后调用 `POST /api/v1/me/spotlight/ai-run`（AI 推理延迟单独记录于 `ai_task_runs`）；面板打开期间保留带 `#1..#N` 工具返回对象 UUID 摘要的临时多轮 `sessionHistory`，支持经 `ai.quick-playground`（热态）或 `/workbench?draft=`（冷启动）携带当前问题与对象引用一键「转入工作台」。
   - **`Message` 即时通讯智能体**：`ai-api` 经内部接口 `GET /api/v1/internal/ai/agents?callerAppId=system.message` 向 `message-api`（`GET /api/v1/agents`）实时同步已启用且授权即时通讯调用的编排智能体目录；聊天输入框 `@` 自动补全将智能体与会话成员统一纳入候选列表（支持中文显示名、拼音首字母与 `slug` 过滤及键盘 `↑↓ / Enter / Tab` 确认），插入结构化 `BusinessResourceRef` 胶囊（`type: 'agent'`、`provider: 'ai.workspace'`），后端优先从结构化 `mentions / segments`（同时兼容纯文本 `@智能体名` / `@agent:<slug>`）触发对应智能体并以其实时编排名称流式回复。`message-api` 严格按当前全体真人成员 `MAX(visible_from_seq)` 至 `triggerMessage.seq` 闭区间组装历史正文、锁定版本附件、回复引用与工具结果摘要，并在落盘前复核群成员未发生中途新增变更，彻底阻断向后入群成员披露历史上下文。
   - **`AI 中心 · 个人工作台`**：明确区分新任务草稿态与历史会话恢复态（切换智能体不串会话），复用同一套统一 Agent Runtime 编排、工具步骤流、`<AiToolOutputCard>` 与 `/api/v1/ai/threads/:threadId/messages/:messageId/commit-plan` 统一状态机确认闭环。
5. **补充 `@swhi/system-sdk` `client.ai` 双通道 SDK**：参照 `client.files`（[ADR-027](ADR-027-unified-files-platform-and-oss-bridge.md)）在 `@swhi/system-sdk` 提供控制面（`ai:invoke` / `ai:assist` 能力校验、可用态查询、打开 AI 中心与 `client.ai.registerTools` 客户端工具桥）与同源 HTTP/SSE 数据面（`createAiBridgeClient`）。

## 3. 影响与验证

- 取代 [ADR-009](ADR-009-widgets-notifications-and-ai-boundary.md) 第 4 条（顶栏内置 AI 占位）与 [ADR-017](ADR-017-app-factory-model-connections.md)（工厂独占模型连接），兑现 [ADR-028](ADR-028-collaboration-foundation-and-consistency.md) P3 AI 公共服务与 [ADR-030](ADR-030-message-maturity-and-agent-slots.md) 智能体插槽闭环。
- 通过 `pnpm check:static`、各服务/前端单测、Runner 租约代理回归测试、OpenAPI 3.1 零漂移校验与生产产物纯净扫描（`pnpm check`）全量验证。
