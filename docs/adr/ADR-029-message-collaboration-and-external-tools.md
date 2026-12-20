# ADR-029: 协同服务层、Message 即时通讯与外置专业工具接入协议（P1–P4）

- **状态**：已采纳（P1–P2 已落地，P3 契约就绪，P4 留待现场调研）
- **日期**：2026-12-20
- **关联文档**：`ADR-002`、`ADR-006`、`ADR-025`、`ADR-027`、`ADR-028`

## 1. Platform API 逻辑三层与 Collaboration 底座

在保持容器部署克制的前提下，[`services/platform-api/src/app.ts`](../../services/platform-api/src/app.ts) 按三层清晰组织：

1. **Platform Core**：身份认证、会话、Launch Ticket、应用目录、偏好、通知、用户与存储管理。
2. **Collaboration Foundation**（[`services/platform-api/src/collaboration/`](../../services/platform-api/src/collaboration/routes.ts)）：
   - 统一资源搜索与解析（`POST /api/v1/collaboration/resources/search`、`/resolve`）
   - 有向资源关系图（`collab_resource_relations`：`mentions` / `derived_from` / `attaches` / `tracks` / `references` / `blocks`）
   - 跨应用协作任务（`collab_tasks`，支持从消息一键转任务并自动建立 `derived_from` 关系）
   - 事务 Outbox（`collab_event_outbox`，与 `file-api` `fs_event_outbox` 对齐标准 `BusinessEvent` 协议）
3. **App Federation**：Widgets、Todos 聚合与 App Factory 发布集成。

## 2. System SDK 内部模块化解耦

- 将 [`packages/system-sdk/src/client.ts`](../../packages/system-sdk/src/client.ts) 按能力域拆分为内部模块：
  - `modules/spotlight-module.ts`
  - `modules/files-module.ts`
  - `modules/collaboration-module.ts`（HTTP 通道直连 `/api/v1/collaboration`，不挤占 MessagePort）
- 保持对外 `WorkspaceClient` 调用方式 100% 向后兼容，为未来按需独立拆包（`@swhi/resource-sdk`、`@swhi/message-sdk` 等）奠定边界。

## 3. P1/P2：Message 即时通讯、统一资源选择器与 Spotlight 联动

- **官方应用注册与诊断**：
  - 模板 [`apps/message/app.manifest.json`](../../apps/message/app.manifest.json) + 注册/诊断脚本 [`register-official-app.ts`](../../services/platform-api/src/scripts/register-official-app.ts)（`pnpm apps:doctor` / `pnpm apps:sync -- --app system.message --dry-run|--apply`），按 `appId` 幂等 upsert、仅内容变化递增 `revision`、保留手工禁用状态、不向全员自动授权。
  - `@swhi/system-ui` 的 `AppIcon` 已注册 `icon:message` 图标令牌。
- **独立后端 `services/message-api`（默认端口 `3005`，避开 App Factory `3004`）**：
  - 模块化 Compose：[`infra/compose.message.yml`](../../infra/compose.message.yml)；Nginx 站点模板：[`infra/web/conf.d/message.conf.template`](../../infra/web/conf.d/message.conf.template)（`:3087 -> :8087`，SSE 关闭缓冲且超时大于心跳）。
  - 真实业务会话认证（`GET /api/v1/auth/me`、`POST /api/v1/auth/redeem-ticket`、`POST /api/v1/auth/logout`）、平台会话状态复验与 `423` 锁屏阻断、同源 Collaboration BFF（经 Platform 内部服务凭证转发，不混用 Platform 与 Message CSRF）。
  - 事务化消息写入（会话行锁 + `clientMessageId` 冲突检测 `409` + 仅附件发送 + 单聊 `direct_pair_key` 并发去重）、成员管理（邀请/移除/群主交接）、历史分页（`beforeSeq` / `afterSeq` 互斥）与动态成员感知 SSE。
  - 单次幂等消息转任务 BFF（`POST /api/v1/messages/:id/create-task` + `collab_tasks.operation_id` 唯一索引）。
- **独立前端 `apps/message`**（注册于 [`infra/apps.catalog.json`](../../infra/apps.catalog.json)，`appId: system.message`）：
  - 统一启动态控制（Launch Ticket 兑换 + `sessionEpoch` 防旧回调污染 + 锁屏/离线可重试提示）、会话筛选与草稿保留、真实选人发起单聊/群聊、`@` 资源选择器、Files 选文件与预览、消息一键「转为任务」及 Spotlight 命令处理。
- **权限收敛与提资替换保护**：
  - Collaboration 资源聚合器严格基于 `app_grants` + JSONB `manifest` 与任务参与者范围鉴权，无权时返回受限态不泄漏标题。
  - 生产管理 `commit-links` 在任一新链接失败时阻断旧链接删除，保护原生效成果；新增 `pm_submission_batches` 批次指针迁移（`0006_submission_batches.sql`）。
- **升级与回滚顺序**：
  - 升级：数据库与凭据 → `message-api` / `platform-api` / `production-api` 增量迁移 → 网关与静态资源 → `pnpm apps:sync -- --app system.message --apply` 与小范围试用授权 → 桌面复测。
  - 回滚：停用入口或回退静态版本，保留 `swhi_message` 持久数据与未消费 Outbox，基础应用不受影响。

## 4. P3/P4 演进边界

- **P3 外置专业工具（CAD / WPS / BIM / GIS）接入协议**：已在 [`packages/system-contracts/src/external-tool-protocol.ts`](../../packages/system-contracts/src/external-tool-protocol.ts) 定义 `swhi.external-tool` v1 握手与文档意图（`checkout` / `checkin` / `submit` / `open_resource` / `publish_context`）契约，后续由外部进程适配器承接，不侵入 `@swhi/system-core`。
- **P3 DSH 公共智能体服务**：当前继续严格遵守 `AGENTS.md`（DSH 与模型调用仅限 `services/app-factory` 及其隔离 Runner，其他应用禁入 LLM/Agent）；未来独立抽象共享 AI 服务时，普通智能体仍不得获得 App Factory 代码执行与发布权限。
- **P4 水工专业实际工作流**：遵循「先抽象资源、事件、关系、命令与权限，暂缓固化专业审批节点与交付规则」原则，留待水工专业现场调研完成后落地。
