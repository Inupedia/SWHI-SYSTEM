# S6 Plan — Widgets、持久化通知中心与系统级 AI 占位入口

> **阶段**：Sprint 6  
> **参考计划**：`plan.md` §8.1、§8.3、§10、§12 (T17, T18, T20)、§13  
> **日期**：2026-12-07

## 1. 目标与范围

1. **桌面 WidgetHost（`apps/system/src/widgets/`）**：
   - 系统内置 `ClockWidget` 与 `CalendarWidget`（真实时间与公历月历）。
   - 标准受控数据渲染器：`metric`、`list`、`timeline`（全部经 `WidgetDataSchema` 强校验、纯文本渲染、零外部脚本执行、单卡错误隔离）。
   - `WidgetBoard`：支持添加、删除、上下排序（键盘与指针均可用），布局变更写入用户偏好并跨刷新恢复。
2. **真实通知中心（`apps/system/src/notifications/NotificationCenterPanel.tsx`）**：
   - 对接 `/api/v1/me/notifications` 展示真实系统通知、获授权应用通知与个人提醒，支持来源标签、单条已读、全部已读、受控深链跳转与空态展示，不虚构任何未实现业务提醒。
3. **系统级 AI 内置占位面板（`apps/system/src/intelligence/IntelligencePanel.tsx`）**：
   - 仅从 MenuBar AI 按钮打开，不属于 App Registry、不出现在 Dock 或 Launchpad；明确提示尚未开放、展示受控 Context 引用预览（如有）、零模型网络请求。
4. 落盘 `ADR-009` 与 Widget 数据校验单元测试。

## 2. 退出门槛（Exit Gate）

- [ ] Widget 添加/删除/排序、schema 校验与单卡异常隔离单测通过（T17）。
- [ ] 通知中心完整对接后端持久化接口，不伪装成功（T18）。
- [ ] AI 入口不出现在应用目录且零外部模型请求（T20）。
- [ ] `pnpm check` 全绿。
