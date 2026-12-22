# ADR-030: Message 即时通讯成熟化与智能体四层扩展预留契约

- **状态**：已采纳
- **日期**：2026-12-22
- **关联文档**：`ADR-002`、`ADR-006`、`ADR-016`、`ADR-028`、`ADR-029`

## 1. 背景与架构边界

`apps/message` 与 `services/message-api` 已在 `ADR-029` 中完成基础会话、结构化资源引用、文件版本锁定与消息转任务闭环。面向高频团队协作与未来智能体（Agent）入群协同场景，本决策一次性解决两类问题：

1. **成熟团队 IM 核心能力**：补齐会话级成员偏好（置顶、免打扰分级、归档）、群信息与群公告治理，以及消息级限时编辑、跨会话单条/多条转发、群主 `@所有人`、代码块与安全 Markdown 富文本展示。
2. **智能体四层扩展预留（Slot Reservation Only）**：严格遵守 [`AGENTS.md`](../../AGENTS.md) 现役红线——DSH 与模型调用仅限 `services/app-factory` 及其隔离 Node 24 `runner/`，Message 现阶段**不接入任何大模型、不发起推理调用、不执行代码或外部副作用**。智能体在 Message 中被定义为「一类会话成员与消息发送方」，本 ADR 提前在数据、契约、事件与界面四层冻结形状，确保后续独立智能体服务接入时只填充内容、零破坏性协议变更；且未来普通智能体服务仍严禁获得 App Factory 代码执行与发布权限。

## 2. 冻结的智能体四层预留规范

| 层级 | 预留标识 / 字段 | 现阶段约束与行为 |
|---|---|---|
| **数据层**（[`0006_conversation_settings_and_agent_slots.sql`](../../services/message-api/migrations/0006_conversation_settings_and_agent_slots.sql)） | `msg_messages.sender_kind`（`user` \| `agent` \| `system`）、`status`（`complete` \| `streaming` \| `failed`）、`metadata JSONB`；`msg_conversation_members.member_kind`（`user` \| `agent`） | 现役用户写入恒为 `sender_kind = 'user'`、`status = 'complete'`、`member_kind = 'user'` |
| **契约层**（[`packages/system-contracts/src/message.ts`](../../packages/system-contracts/src/message.ts)） | `MessageItem.senderKind` / `status` / `metadata`；`MessageSegmentSchema` 新增 `code` 分段；`MessageCardKindSchema` 新增 `tool_call` 与 `approval_request`，动作新增 `agent_callback` | 全部新字段采用默认值加性扩展，100% 向后兼容既有调用方 |
| **事件层**（SSE `/api/v1/stream`） | `MessageDeltaEventSchema`（`message.delta` 流式增量与状态更新）、`AgentStatusEventSchema`（`agent.status`：`idle` \| `thinking` \| `calling_tool` \| `responding`） | `MessageEventBus` 与前端 `useMessageStream` 已具备完整类型与合并处理分支；后端现阶段不主动产生该两类事件 |
| **界面层**（[`apps/message/src/`](../../apps/message/src/App.tsx)） | 发送者「智能体」徽标、流式生成中气泡态、`tool_call` / `approval_request` 卡片渲染分支、输入框 `@智能体` 占位项与右侧「智能体」面板 | 智能体交互入口统一灰显并标注「即将开放」，不伪造模型回复或仿真会话 |

## 3. 成熟 IM 一期会话与消息协议

### 3.1 会话成员偏好与群公告

- **成员级偏好**（`PATCH /api/v1/conversations/:id/settings`）：
  - `pinnedAt`：会话置顶时间戳；侧栏按置顶分区优先排列。
  - `notifyLevel`：`all`（全部提醒，默认）、`mentions`（仅 `@我` / `@所有人` 强提醒）、`none`（完全静默）；免打扰（`mentions` / `none`）会话在侧栏以静默态展示，不计入主筛选栏常规未读噪音。
  - `archivedAt`：归档隐藏时间戳；归档会话默认从主列表收起，可通过「已归档」筛选随时查看与恢复，收到新消息不影响历史完整性。
- **群信息治理**（`PATCH /api/v1/conversations/:id`）：
  - 非单聊会话支持更新 `title` 与 `announcement`（群公告，上限 1000 字），群公告仅允许群主（`role = 'owner'`）发布或清空，变更后通过 `conversation.updated` SSE 事件实时同步在线成员。

### 3.2 消息编辑、转发、`@所有人` 与安全渲染

- **消息编辑**（`PATCH /api/v1/messages/:id`）：仅允许发送者本人在发送后 **24 小时内**编辑未撤回的非卡片用户消息，同步重建 `msg_message_mentions`，写入 `edited_at` 并广播 `message.updated`。
- **消息转发**（`POST /api/v1/messages/forward`）：校验操作者在源会话与全部目标会话的成员身份，单次支持 1–20 条未撤回消息转发至 1–10 个目标会话，在 `forwarded_from` 记录源消息摘要与发送人，可选附带留言。
- **群主专属 `@所有人`**：复用统一资源引用协议 `{ v: 1, type: 'user', id: 'all', provider: 'system.message', label: '所有人' }`；后端强校验仅非单聊会话的 `owner` 可发送或编辑包含 `id = 'all'` 的提及，越权返回 `403 MENTION_ALL_OWNER_ONLY`；未读 `@我` 聚合查询自动包含非本人发送的 `@所有人`。
- **纯 React 富文本与代码块渲染**：前端采用零 `dangerouslySetInnerHTML` 的纯 React 词法分段渲染器解析围栏代码块（` ```lang `）、行内代码、加粗与引用块，支持代码块一键复制，严守 XSS 纯文本安全红线。

## 4. 二期跨应用触达闭环

- **服务端免打扰过滤与平台通知投递**：`message-api` 在消息提交后按成员 `notify_level`（`none` 完全静默、`mentions` 仅 `@我`/`@所有人`、`all` 私聊 + `@我`/`@所有人`）经平台内部服务凭证调用 [`POST /api/v1/internal/notifications/deliver`](../../services/platform-api/src/notifications/internal-routes.ts)，仅向持有 `system.message` 有效授权的接收人投递带 `/conversations/:id?msg=:msgId` 深链的通知。
- **Todo Provider 与桌面小组件聚合**：[`services/message-api/src/routes/providers.ts`](../../services/message-api/src/routes/providers.ts) 与 [`apps/message/app.manifest.json`](../../apps/message/app.manifest.json) 提供 `system.message.mentions` 待办数据源及 `system.message.unread`（未读指标）、`system.message.mentions`（提及与待回复列表）两款桌面小组件。
- **桌面 Dock 未读角标联动**：桌面宿主 [`useDockAppBadges.ts`](../../apps/system/src/dock/useDockAppBadges.ts) 与 [`DockTile.tsx`](../../apps/system/src/dock/DockTile.tsx) 基于受控未读指标与平台未读通知在程序坞图标右上角实时呈现有效未读数（阅读后自动清零，免打扰会话零噪音）。

## 5. 后续分期演进路线

- **三期（实时链路多实例化）**：以 PostgreSQL `LISTEN/NOTIFY` + Outbox `Last-Event-ID` 增量补发替代单实例内存总线，SSE 事件携带会话摘要实现前端本地增量更新，补充输入中状态与群已读回执聚合。
- **四期（全局检索与多端草稿）**：基于成员权限边界开放跨会话全文检索、文件/任务聚合视图与跨设备草稿同步。
