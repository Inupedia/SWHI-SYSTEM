# ADR-012：可扩展 Widget Registry、受控后端数据源与统一待办协议边界

- **状态**：已采纳（Phase 1.1）
- **日期**：2026-12-07
- **关联问题**：P1-02（业务 App Widget 扩展机制）、P1-03（通知中心与统一待办职责分离）

## 背景

1. Phase 1 初版中，桌面小组件由前端静态 `WIDGET_CATALOG` 与 `WidgetBoard.tsx` 中的 `switch(widgetId)` 硬编码渲染。这导致未来接入 S01（我的项目、生产待办、计划节点）时必须侵入式修改 System 源码，违背 SDK Driven 原则。
2. 通知中心持久化了消息记录，但通知本质上是“已发生事件”（已读/未读），不能替代具有真实业务办理状态（待办/处理中/已完成/已撤销）的统一待办中心。

## 决策

### 1. 可扩展 Widget Registry 与受控后端数据源（P1-02）

- **声明式注册**：业务应用可在 `AppManifest.widgets[]` 中声明标准化小组件（指定 `id`、`title`、`rendererKind: 'metric' | 'list' | 'timeline'`、`allowedSizes`、`dataProviderKey`、`refreshIntervalMs`）。
- **动态目录交集**：Platform API 提供 `GET /api/v1/me/widgets/catalog`，将系统内置小组件与当前用户**已启用且已授权**应用声明的小组件取交集下发；未授权或已停用应用的小组件自动消失。
- **离线数据拉取（无需打开业务窗口）**：桌面通过 `GET /api/v1/me/widgets/:widgetId/data` 拉取数据。后端根据受控注册的 `ServerWidgetProviderRegistry` 执行对应 `dataProviderKey`（5s 超时隔离 + Zod `WidgetDataSchema` 强校验），**严禁由前端传入任意外部 URL 代理请求**。
- **前端插件化渲染**：`WidgetBoard` 移除按 `widgetId` 的 `switch` 硬编码，完全由 `WidgetRegistry` 驱动（`clock`/`calendar` 走本地时钟/日历渲染器，其余标准数据组件统一走受控后端拉取 + `StandardDataWidgetView`）。

### 2. 通知与待办严格分层（P1-03）

| 维度 | 通知中心（Notification） | 统一待办（Todo） |
|---|---|---|
| 语义 | 已发生的事件消息 | 需要员工办理的业务对象投影 |
| 状态 | 已读 / 未读 | `pending` / `in_progress` / `completed` / `cancelled` |
| 状态所有权 | Platform API 持久化 | **源业务系统（如 S01）独占所有权**，System 只读聚合与跳转 |
| 行为 | 可标已读或忽略 | 点击 `deepLink` 跳入源业务系统办理，办理后状态实时回流 |

- 在 `@swhi/system-contracts` 中冻结 `TodoItemSchema`、`TodoProviderDescriptorSchema`、`TodoListQuerySchema`、`TodoListResponseSchema`。
- 在 Platform API 中实现 `TodoAggregatorService` 与 `GET /api/v1/me/todos`：强制按用户授权 `appId` 过滤、强制校验 Provider 不得伪造其他 `appId` 的待办与深链、单 Provider 故障降级为 `degraded` 不影响整体返回；Phase 1.1 默认注册 0 个业务 Provider，绝不虚构假待办数据。
