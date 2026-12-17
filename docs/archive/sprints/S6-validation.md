# S6 Validation — Widgets、持久化通知中心与系统级 AI 占位验收证据

> **阶段**：Sprint 6  
> **日期**：2026-12-07  
> **状态**：**PASS**

## 1. 验收矩阵状态

| ID | 验收项 | 状态 | 证据与说明 |
|---|---|---|---|
| T17（Unit） | Widget 标准数据 schema 校验与异常载荷隔离 | **PASS** | `widget-validation.test.ts` 验证 metric/list/timeline 与恶意 HTML/JS 载荷隔离 |
| T18（UI+API） | 通知中心真实持久化读写、来源展示、已读与受控深链跳转 | **PASS** | `NotificationCenterPanel.tsx` 完整对接 `/api/v1/me/notifications`（无假消息） |
| T20（UI） | AI 入口仅位于顶栏系统级菜单，不在应用目录且零外部模型请求 | **PASS** | `IntelligencePanel.tsx` 明确显示“尚未开放”且仅只读预览受控 Context |

## 2. 实际执行命令与结果

- `pnpm check` → 退出码 `0`（0 errors, 0 warnings，全部 8 包通过 lint/typecheck/test/build）。

## 3. 交付物

- `apps/system/src/widgets/{widget-registry,WidgetRenderers,WidgetBoard,widget-validation.test}.ts(x)`
- `apps/system/src/notifications/NotificationCenterPanel.tsx`
- `apps/system/src/intelligence/IntelligencePanel.tsx`
- `docs/adr/ADR-009-widgets-notifications-and-ai-boundary.md`
