# ADR-009：Widget 标准受控数据协议、低信任通知边界与 AI 占位架构

- **状态**：部分被 [ADR-024](ADR-024-desktop-widget-system-v2.md) 与 [ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md) 取代
- **日期**：2026-12-07
- **关联**：[ADR-012](ADR-012-widget-registry-and-todo-provider-boundary.md)、[ADR-024](ADR-024-desktop-widget-system-v2.md)、[ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md)

## 背景

桌面小组件与通知中心在未来将承接 Production Management 及其他业务系统的摘要、待办与节点提醒，但在第一阶段严禁引入任意第三方 Widget 脚本执行、严禁伪造企业待办数据，也严禁把客户端浏览器发出的 SDK 通知误当作高信任服务端业务审批事件。

## 决策

1. **受控标准 Widget Renderer（无任意 JS/iframe）**：Widget 定义（`WidgetDefinition`）与用户布局实例（`WidgetLayoutItem`）分离。所有数据必须通过 `WidgetDataSchema`（`metric`、`list`、`timeline`）校验，纯文本渲染，单卡包裹 `ShellErrorBoundary` 与 schema 降级态。
2. **CSS Grid + 轻量无障碍排序（已被 [ADR-024](ADR-024-desktop-widget-system-v2.md) 二维碰撞网格引擎取代）**：初版使用原生 CSS Grid 与轻量上下排序/增删控件；现役布局已升级为 `sm/md/lg` 三尺寸二维最小扰动网格。
3. **通知低信任边界**：V1 通过 SDK 经 Host 创建的通知仅限当前用户本人可见、后端强制校验应用授权与 `notification:create` 能力，并明确标注来源为“应用消息（仅本人）”，不可作为跨员工或正式审批凭证；未来跨用户正式业务通知须由已认证业务后端推送。
4. **AI 系统级入口分离（已被 [ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md) 取代）**：初版将 AI 作为顶栏占位入口；现役已移除顶栏 `IntelligencePanel`，抽离独立第一方应用 `ai.workspace`（`apps/ai` + `services/ai-api`），并将活动窗口 `WorkspaceContextRef` 与跨应用智能交互收敛至 `Spotlight (⌘K)` 与 `Message`。

## 后果

- 零 XSS 与第三方脚本注入风险，未来接入 Production Management 工作台摘要仅需对接已认证后端供数即可复用现有渲染器。
