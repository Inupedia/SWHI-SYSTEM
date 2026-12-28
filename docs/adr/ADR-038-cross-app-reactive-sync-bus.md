# ADR-038：跨应用响应式状态失效总线与平台单流实时同步协议

- **状态**：已采纳
- **日期**：2026-12-28
- **关联**：[ADR-004](ADR-004-application-host-and-trust-boundary.md)、[ADR-006](ADR-006-sdk-protocol-and-capabilities.md)、[ADR-011](ADR-011-cross-app-trusted-identity-and-production-auth.md)、[ADR-024](ADR-024-desktop-widget-system-v2.md)、[ADR-028](ADR-028-collaboration-foundation-and-consistency.md)、[ADR-030](ADR-030-message-maturity-and-agent-slots.md)、[ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md)

## 1. 背景与问题

SWHI System 的各第一方业务应用独立构建并运行于隔离 Origin `<iframe>` 内，后端服务按领域拆库自治。此前各应用普遍采用「首屏挂载拉取一次 + 本地内存态 + 30s~60s 慢轮询或标签页 `visibilitychange` 对账」，在多窗口与多用户协同下暴露出四类联动断层：

1. **同桌面跨窗修改不即时联动**：例如管理员在 `AI 中心`（`ai.workspace`）关闭智能体、调整应用准入策略或切换模型连接后，已打开的 `即时通讯`（`system.message`）输入框 `@` 候选列表与工具栏菜单、`应用工厂`（`factory.workspace`）顶部 AI 就绪状态以及 `Spotlight (⌘K)` 均停留于旧快照，需手动刷新页面。
2. **桌面多窗口并排/叠放切焦点盲区**：无头内核 `WindowInstance.runtimeState` 仅在最小化入 Dock 时切换为 `idle`；两个未最小化窗口同时处于桌面并切换焦点时，`runtimeState` 始终维持 `active`，不会触发 `lifecycle.stateChanged('active')`。
3. **跨用户/跨设备服务端变更缺统一推送入口**：若让 20+ 业务子应用各自与多个微服务建立独立 SSE/WebSocket 长连接，会导致浏览器连接池膨胀与重复会话复核；而 `platform-api` 原先缺少实时推送流，应用启停、授权变更、通知投递、待办流转、项目文件空间新建与锁屏吊销均无法跨端秒级触达。
4. **单点补丁不可持续**：此前仅有 `factory.refreshCatalog` 针对单一应用硬编码了目录刷新 RPC，缺少通用的跨应用失效治理规范。

## 2. 核心决策

### 2.1 「推轻量失效信号 + 拉权威受控接口」安全原则

- 在 [`packages/system-contracts/src/sync.ts`](../../packages/system-contracts/src/sync.ts) 定义受控领域失效主题枚举 `SyncTopicSchema`（`ai.agents.changed`、`ai.policies.changed`、`ai.models.changed`、`catalog.apps.changed`、`catalog.widgets.changed`、`session.grants.changed`、`session.profile.changed`、`notifications.changed`、`todos.changed`、`message.unread.changed`、`files.node.changed`、`files.space.changed`、`pm.project.changed`、`pm.task.changed`）及按 `appId / serviceId` 约束的发布白名单 `APP_ALLOWED_SYNC_TOPICS`。
- **零敏感数据与防侧信道隔离**：失效载荷 `SyncInvalidationEvent` 仅携带 `{ eventId, topic, sourceAppId?, resourceId?, projectId?, occurredAt }`（无任何业务正文或认证凭据）；契约层强制要求仅精确用户受众（`scope.kind === 'users'`）允许附带 `resourceId` 或 `projectId`，全局（`broadcast`）与应用级（`app`）广播一律剥离资源标识，杜绝跨用户元数据侧信道泄露；接收端收到失效信号后始终通过自身同源会话接口拉取经 ReBAC 与应用权限过滤后的权威数据。

### 2.2 桌面宿主跨窗口同步总线（`Host Sync Bus`）与焦点生命周期补齐

- **SDK 协议扩展（`swhi.workspace` v1 加性兼容）**：
  - 新增 RPC 请求 `sync.invalidate` 与宿主推送事件 `sync.invalidated`、`window.focusChanged`（[`packages/system-contracts/src/rpc.ts`](../../packages/system-contracts/src/rpc.ts)）。
  - 在 [`packages/system-sdk/src/modules/sync-module.ts`](../../packages/system-sdk/src/modules/sync-module.ts) 提供 `client.sync.invalidate(...)`、`client.sync.subscribe(topics, listener, { debounceMs })`、`client.lifecycle.onFocusChange(cb)` 及统一响应式重验辅助 `subscribeWorkspaceSync`（自动兼顾宿主事件防抖、焦点超期 SWR 与独立 URL 开发态浏览器 `focus / visibilitychange` 回退）。
- **按可见性智能扇出与双通道防风暴去重**：
  - [`PlatformSyncCoordinator`](../../apps/system/src/services/platform-sync-coordinator.ts) 维护 `eventId` LRU 与 `(topic, resourceId, projectId)` `250ms` 幂等合并窗口，确保同一变更在「本地 `sdk.sync.invalidate` 0ms 直达 + 服务端 SSE 异步到达」双通道下仅触发一次重拉，且向子窗口扇出时自动跳过发起该变更的 `sourceWindowId`。
  - [`useEmbeddedAppSync`](../../apps/system/src/application-host/useEmbeddedAppSync.ts) 对桌面可见窗口（`runtimeState === 'active'`，含未获焦并排窗口）0ms 立即投递 `sync.invalidated`，对最小化（`idle`）或锁屏冻结窗口按 `topic` 合并暂存脏位并在恢复可见时一次性冲刷。
  - 复用 `@swhi/system-runtime` 既有 `CrossTabSignal`（`swhi:system:sync:v1`）跨标签页同步**本地发起**的失效信号，严禁将收到的服务端 SSE 事件二次转发至 `BroadcastChannel` 以消除多标签页双倍刷新。

### 2.3 平台单流 SSE 汇聚网关（`GET /api/v1/me/events`）

- 在 `services/platform-api` 新增 [`PlatformEventBus`](../../services/platform-api/src/events/bus.ts)（基于 PostgreSQL `LISTEN / NOTIFY` `swhi_platform_events`，构造期零数据库查询以保持离线 OpenAPI 导出纯净）与 [`registerPlatformEventRoutes`](../../services/platform-api/src/events/routes.ts)：
  - 浏览器端仅桌面宿主 `apps/system` 建立**唯一一条** `GET /api/v1/me/events` SSE 连接（Nginx [`system.conf.template`](../../infra/web/conf.d/system.conf.template) 显式关闭 `gzip` 与 `proxy_buffering`），服务端通过单一共享定时器批量 `ANY($1::uuid[])` 复核会话有效性、锁屏状态与最新 `app_grants`，在锁屏或会话吊销时即时下推 `session.locked` / `session.expired` 并断流。
  - 在 `@swhi/service-kit` 提供零新增环境变量的 [`createPlatformEventPublisher`](../../packages/service-kit/src/platform-events.ts)（复用既有 `platformApiInternalUrl + serviceId + serviceSecret` 调用 `POST /api/v1/internal/events/publish`）；OpenAPI SDK 生成器 [`generate-sdk.mjs`](../../packages/api-client/scripts/generate-sdk.mjs) 自动跳过纯 `text/event-stream` 流式路由。

### 2.4 全场景业务联动闭环

- **AI 中心 ↔ 即时通讯 / 应用工厂 / Spotlight**：`ai-api` 与 `apps/ai` 在智能体、准入策略与模型连接变更后同步触发失效；`apps/message` 实时增删 `@` 候选与工具栏菜单、对草稿内已插入但刚被停用的 `@智能体` 胶囊即时展示停用提示，并由 `message-api` 将 `AI_AGENT_DISABLED / AI_AGENT_FORBIDDEN / AI_AGENT_NOT_FOUND` 统一收口为友好停用卡片；`apps/app-factory` 与 `Spotlight` 实时刷新 AI 就绪态。
- **文件中心 ↔ 生产管理 ↔ 桌面壳**：`file-api` 经 [`platform-sync-forwarder.ts`](../../services/file-api/src/events/platform-sync-forwarder.ts) 按精确授权受众转发 `files.node.changed` 与 `files.space.changed`；`apps/files` 即时刷新新建项目空间；`apps/production-management` 即时失效 `attachmentsByOssId` 并重解可见附件名称/版本；宿主 Dock 未读角标、`WidgetDataCacheStore`、日历待办与通知中心全部接入对应主题即时刷新。

## 3. 影响与验证

- 保持 `swhi.workspace` v1 协议与 `factory.refreshCatalog` 同步等待语义 100% 向后兼容，同时抽离并压降 `auth/routes.ts`、`workspace-controller.ts`、`apps/app-factory/src/App.tsx`、`SystemSdkBridge.tsx` 与 `enterprise-archiving.ts` 等大文件体积。
- 通过 `pnpm check` 全量静态门禁、单元/集成回归测试与 OpenAPI 3.1 零漂移校验验证。
