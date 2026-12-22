# ADR-012：可扩展 Widget Registry、受控后端数据源与统一待办协议边界

- **状态**：部分被 [ADR-024](ADR-024-desktop-widget-system-v2.md) 取代
- **日期**：2026-12-07
- **关联问题**：P1-02（业务 App Widget 扩展机制）、P1-03（通知中心与统一待办职责分离）

## 背景

1. Phase 1 初版中，桌面小组件由前端静态 `WIDGET_CATALOG` 与 `WidgetBoard.tsx` 中的 `switch(widgetId)` 硬编码渲染。这导致未来接入 Production Management（我的项目、生产待办、计划节点）时必须侵入式修改 System 源码，违背 SDK Driven 原则。
2. 通知中心持久化了消息记录，但通知本质上是“已发生事件”（已读/未读），不能替代具有真实业务办理状态（待办/处理中/已完成/已撤销）的统一待办中心。

## 决策

### 1. 可扩展 Widget Registry 与受控后端数据源（P1-02）

- **声明式注册**：业务应用可在 `AppManifest.widgets[]` 中声明标准化小组件（指定 `id`、`title`、`rendererKind: 'metric' | 'list' | 'timeline'`、`allowedSizes`、`dataProviderKey`、`refreshIntervalMs`）。
- **动态目录交集**：Platform API 提供 `GET /api/v1/me/widgets/catalog`，将系统内置小组件与当前用户**已启用且已授权**应用声明的小组件取交集下发；未授权或已停用应用的小组件自动消失。
- **离线数据拉取（无需打开业务窗口）**：桌面通过 `GET /api/v1/me/widgets/:widgetId/data` 拉取数据。Widget ID 采用 `<appId>.<name>`，局部名称使用小写字母、数字、下划线或连字符。注册表按 App 与 Provider Key 查找已配置数据源，应用通知统计使用当前授权 App 的源 ID 过滤。未按命名空间声明或无受控 Provider 的旧 Widget 不进入有效目录；业务应用仍可从已授权应用目录启动。
- **前端插件化渲染**：`WidgetBoard` 移除按 `widgetId` 的 `switch` 硬编码，完全由 `WidgetRegistry` 驱动（`clock`/`calendar` 走本地时钟/日历渲染器，其余标准数据组件统一走受控后端拉取 + `StandardDataWidgetView`）。
- **刷新降级**：一次刷新结束后才开始下一次等待。数据源故障时，本次会话和该 Widget 的最近成功数据附带旧数据标记与源更新时间。状态变更及授权失败使上一份数据退出显示。

### 2. 通知与待办严格分层（P1-03）

| 维度 | 通知中心（Notification） | 统一待办（Todo） |
|---|---|---|
| 语义 | 已发生的事件消息 | 需要员工办理的业务对象投影 |
| 状态 | 已读 / 未读 | `pending` / `in_progress` / `completed` / `cancelled` |
| 状态所有权 | Platform API 持久化 | **源业务系统（如 Production Management）独占所有权**，System 只读聚合与跳转 |
| 行为 | 可标已读或忽略 | 点击 `deepLink` 跳入源业务系统办理，办理后状态实时回流 |

- 在 `@swhi/system-contracts` 中冻结 `TodoItemSchema`、`TodoProviderDescriptorSchema`、`TodoListQuerySchema`、`TodoListResponseSchema`。
- 在 Platform API 中实现 `TodoAggregatorService` 与 `GET /api/v1/me/todos`：强制按用户授权 `appId` 过滤、强制校验 Provider 不得伪造其他 `appId` 的待办与深链、单 Provider 故障降级为 `degraded` 不影响整体返回；Phase 1.1 默认注册 0 个业务 Provider，绝不虚构假待办数据。

### 3. 受控业务数据源与请求治理

- 运维通过 `APP_PROVIDER_ENDPOINTS` 配置 App、Provider ID、固定服务 URL 和独立的出站凭据。Manifest 与前端只提交目录中的标识符。生产通过 HTTPS 请求配置端点，禁用重定向，限制响应为 64 KiB，并应用 Widget 渲染契约、待办来源与深链校验。
- Widget 与 Todo 共用单进程 8 个并发槽、64 个排队位及 5 秒调用预算，预算含排队时间。超时与客户端断开通过 `AbortSignal` 通知 Provider。忽略取消的调用继续占用槽位直至结束，以保持并发上限。Todo 反馈各 Provider 降级状态并保留其他 Provider 返回的条目。
- 业务数据和审批状态由业务服务维护。Production Management 首次接入时配置真实 Provider，并用 Production Management 的权限和数据验证接口契约。
