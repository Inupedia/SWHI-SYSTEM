# ADR-030: Message 即时通讯成熟化、多实例实时链路与智能体四层扩展预留契约

- **状态**：部分被 [ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md) 取代
- **日期**：2026-12-22
- **关联文档**：`ADR-002`、`ADR-006`、`ADR-016`、`ADR-028`、`ADR-029`、[ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md)

## 1. 背景与架构边界

`apps/message` 与 `services/message-api` 在 `ADR-029` 基础上，面向高频水利工程团队协同与后续独立智能体（Agent）入群场景，确立成熟企业 IM 的完整会话、触达、多实例实时总线与扩展预留协议：

1. **成熟团队 IM 与实时协同**：覆盖会话成员偏好（置顶、免打扰分级、归档）、群信息与群公告治理、消息限时编辑与跨会话单条/多条转发、群主 `@所有人`、代码块与安全 Markdown 富文本渲染、跨应用免打扰通知/待办/桌面小组件/Dock 角标联动，以及基于 PostgreSQL Transactional Outbox + `LISTEN / NOTIFY` 的多实例 SSE 补发、反范式未读计数、输入态与已读回执聚合。
2. **智能体四层扩展预留（Slot Reservation Only）**：严格遵守 [`AGENTS.md`](../../AGENTS.md) 现役红线——DSH 与模型调用仅限 `services/app-factory` 及其隔离 Node 24 `runner/`，Message **不接入任何大模型、不发起推理调用、不执行代码或外部副作用**。智能体在 Message 中被定义为「一类会话成员与消息发送方」，提前在数据、契约、事件与界面四层冻结形状，确保后续独立智能体服务接入时只填充内容、零破坏性协议变更；且未来普通智能体服务仍严禁获得 App Factory 代码执行与发布权限。

## 2. 冻结的智能体四层预留规范

| 层级 | 预留标识 / 字段 | 现役约束与行为 |
|---|---|---|
| **数据层**（[`0006_conversation_settings_and_agent_slots.sql`](../../services/message-api/migrations/0006_conversation_settings_and_agent_slots.sql)） | `msg_messages.sender_kind`（`user` \| `agent` \| `system`）、`status`（`complete` \| `streaming` \| `failed`）、`metadata JSONB`；`msg_conversation_members.member_kind`（`user` \| `agent`） | 现役用户写入恒为 `sender_kind = 'user'`、`status = 'complete'`、`member_kind = 'user'`；已读回执分母自动排除 `member_kind = 'agent'` |
| **契约层**（[`packages/system-contracts/src/message.ts`](../../packages/system-contracts/src/message.ts)） | `MessageItem.senderKind` / `status` / `metadata`；`MessageSegmentSchema` 含 `code` 分段；`MessageCardKindSchema` 含 `tool_call` 与 `approval_request`，动作含 `agent_callback` | 全部新字段采用可选加性扩展，100% 向后兼容既有调用方 |
| **事件层**（SSE `/api/v1/stream`） | `MessageDeltaEventSchema`（`message.delta` 流式增量与状态更新）、`AgentStatusEventSchema`（`agent.status`：`idle` \| `thinking` \| `calling_tool` \| `responding`） | `MessageEventBus`（含 `pg_notify` 瞬态广播通道）与前端 `useMessageStream` 已具备完整类型与合并处理分支；后端现役不主动产生该两类事件 |
| **界面层**（[`apps/message/src/`](../../apps/message/src/App.tsx)） | 发送者「智能体」徽标、流式生成中气泡态、`tool_call` / `approval_request` 卡片渲染分支、输入框 `@智能体` 占位项与右侧「智能体」面板 | 智能体交互入口统一灰显并标注「即将开放」，不伪造模型回复或仿真会话 |

## 3. 会话与消息协同协议

### 3.1 会话成员偏好与群公告

- **成员级偏好**（`PATCH /api/v1/conversations/:id/settings`）：
  - `pinnedAt`：会话置顶时间戳；侧栏按置顶分区优先排列。
  - `notifyLevel`：`all`（全部提醒，默认）、`mentions`（仅 `@我` / `@所有人` 强提醒）、`none`（完全静默）；免打扰（`mentions` / `none`）会话在侧栏以静默态展示，不计入主筛选栏常规未读噪音。
  - `archivedAt`：归档隐藏时间戳；归档会话默认从主列表收起，可通过「已归档」筛选随时查看与恢复，收到新消息不影响历史完整性。
- **群信息治理**（`PATCH /api/v1/conversations/:id`）：非单聊会话支持更新 `title` 与 `announcement`（群公告，上限 1000 字），群公告仅允许群主（`role = 'owner'`）发布或清空，变更写入 Outbox 并通过 `conversation.updated` SSE 事件实时同步在线成员。

### 3.2 消息编辑、转发、`@所有人` 与安全渲染

- **消息编辑**（`PATCH /api/v1/messages/:id`）：仅允许发送者本人在发送后 **24 小时内**编辑未撤回的非卡片用户消息，同步重建 `msg_message_mentions`，写入 `edited_at` 并广播 `message.updated`（最新消息编辑同步附带 `ConversationPatchSummary`）。
- **消息转发**（`POST /api/v1/messages/forward`）：校验操作者在源会话与全部目标会话的成员身份，单次支持 1–20 条未撤回消息转发至 1–10 个目标会话，在 `forwarded_from` 记录源消息摘要与发送人，可选附带留言。
- **群主专属 `@所有人`**：复用统一资源引用协议 `{ v: 1, type: 'user', id: 'all', provider: 'system.message', label: '所有人' }`；后端强校验仅非单聊会话的 `owner` 可发送或编辑包含 `id = 'all'` 的提及，越权返回 `403 MENTION_ALL_OWNER_ONLY`。
- **纯 React 富文本与代码块渲染**：前端采用零 `dangerouslySetInnerHTML` 的纯 React 词法分段渲染器解析围栏代码块（` ```lang `）、行内代码、加粗与引用块，支持代码块一键复制，严守 XSS 纯文本安全红线。

## 4. 跨应用触达与桌面联动

- **服务端免打扰过滤与平台通知投递**：`message-api` 在消息提交后按成员 `notify_level` 经平台内部服务凭证调用 [`POST /api/v1/internal/notifications/deliver`](../../services/platform-api/src/notifications/internal-routes.ts)，仅向持有 `system.message` 有效授权的接收人投递带 `/conversations/:id?msg=:msgId` 深链的通知。
- **Todo Provider 与桌面小组件聚合**：[`services/message-api/src/routes/providers.ts`](../../services/message-api/src/routes/providers.ts) 与 [`apps/message/app.manifest.json`](../../apps/message/app.manifest.json) 提供 `system.message.mentions` 待办数据源及 `system.message.unread`、`system.message.mentions` 两款桌面小组件。
- **桌面 Dock 未读角标联动**：桌面宿主 [`useDockAppBadges.ts`](../../apps/system/src/dock/useDockAppBadges.ts) 与 [`DockTile.tsx`](../../apps/system/src/dock/DockTile.tsx) 基于受控未读指标与平台未读通知在程序坞图标右上角实时呈现有效未读数。

## 5. 多实例实时链路、反范式未读计数与在线活跃度

- **Transactional Outbox + PostgreSQL `LISTEN / NOTIFY` 多实例扇出**：
  - 持久化事件（`message.created`、`message.updated`、`message.task_linked`、`conversation.updated`、`member.added`、`member.removed`）在业务事务内写入 `msg_event_outbox.stream_event`（[`0007_realtime_outbox_and_unread_counters.sql`](../../services/message-api/migrations/0007_realtime_outbox_and_unread_counters.sql)），仅通过 `pg_notify('swhi_message_events', ...)` 广播 ~60 字节游标唤醒信号，规避 PostgreSQL `NOTIFY` 8 KB 载荷上限并由各实例 `MessageEventBus` 按游标去重拉取扇出。
  - SSE `/api/v1/stream` 为每条持久化事件输出 `id: <outboxSeq>`，断线重连时按 `Last-Event-ID` 在权限边界内精确补发缺失事件，回放期间缓冲实时新事件消除竞态空洞；超出回放窗口时通过 `connected.fullSyncRequired = true` 指示前端降级全量追平。
- **O(1) 会话列表增量更新与反范式未读计数**：
  - `msg_conversation_members` 维护反范式 `unread_count` 与 `unread_mention_count`（遵循 `visible_from_seq` 截断边界，在发送、转发、卡片创建、已读推进与消息撤回时同步维护），使 `GET /api/v1/conversations` 与 `widget-unread` 彻底移除逐行关联子查询。
  - `message.created` / `message.updated` 附带 `ConversationPatchSummary`，前端 `patchConversationListOnMessage` 在本地 O(1) 增量合并预览、未读数、`@我` 标记与置顶优先排序，消除每条消息触发 `GET /api/v1/conversations` 的重拉风暴。
- **批量 + TTL 缓存的 SSE 会话复核器**：[`SessionStatusRevalidator`](../../services/message-api/src/auth/session-revalidator.ts) 将全实例所有活跃 SSE 连接收敛为单一 25s 定时器、`ANY($1::uuid[])` 单条批量会话查询及 15s TTL + 并发去重的 `platform-api` 状态复核，桌面锁屏或吊销后即时推送 `session.locked` / `session.expired` 并断开流。
- **瞬态输入指示与实时已读回执**：
  - `POST /api/v1/conversations/:id/typing` 经 CSRF + 成员校验后通过 `publishEphemeral`（跨实例 `pg_notify`、零落库）广播 `typing.updated`，前端发送端 2.4s 节流 + 空闲自动停止，接收端 4.5s 自动过期并在收到对方新消息时立即清除。
  - `POST /api/v1/conversations/:id/read` 在游标前进时广播 `conversation.read`，前端实时推进 `membersByConv` 的 `lastReadSeq`，在自发消息旁展示单聊 `已读/未读` 与群聊 `N 人已读 / 全部已读` 标签，点击可展开含 `<ScrollArea>` 的已读/未读成员清单浮层。

## 6. 跨会话检索、资产聚合、跨设备草稿与快捷键效率体系

- **跨会话全局全文检索（`GET /api/v1/search/messages`）**：按成员关系与 `visible_from_seq` 入群历史截断边界安全检索全部会话的历史消息、发言人与会话标题，支持单会话限定与「仅含附件」过滤；前端 [GlobalSearchDialog.tsx](../../apps/message/src/GlobalSearchDialog.tsx) 以纯 React 高亮关键词并支持键盘上下选择直达任意历史消息（自动补拉目标 `seq` 附近切片并滚动高亮定位）。
- **跨会话文件 / 链接 / 任务聚合视图（`GET /api/v1/assets`）**：统一在成员可见边界内跨会话（或按当前会话）聚合工程附件文件、经严格 `http:` / `https:` 协议白名单校验的外部链接（过滤 `javascript:` / `data:` 等不安全协议，外链统一 `rel="noopener noreferrer"`），以及消息转化与引用的协作任务；前端 [AssetsHubDialog.tsx](../../apps/message/src/AssetsHubDialog.tsx) 支持一键预览文件、打开任务或跳回原消息。
- **跨设备草稿持久化与私密实时同步**：新增 [`0008_drafts_and_search_indexes.sql`](../../services/message-api/migrations/0008_drafts_and_search_indexes.sql) `msg_conversation_drafts` 复合主键表与 `GET /api/v1/drafts`、`PUT /api/v1/conversations/:id/draft` 接口；草稿变更以防抖同步落库并通过瞬态 `draft.updated` SSE 事件仅推送给同一登录用户（`stream.ts` 强隔离，严禁向其他成员泄漏），消息发送成功时在事务内自动清空并通知多端同步清除。
- **全局快捷键与速查面板**：[useMessageShortcuts.ts](../../apps/message/src/useMessageShortcuts.ts) 与 [KeyboardShortcutsDialog.tsx](../../apps/message/src/KeyboardShortcutsDialog.tsx) 提供 `⌘K` 全局检索、`⌘⇧A` 资产聚合、`Alt + ↑/↓` 切换会话及 `⌘/`（或非输入态 `?`）快捷键速查。
