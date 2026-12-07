# S2 Validation — Headless Core 与 React Bindings 验收证据

> **阶段**：Sprint 2  
> **日期**：2026-12-07  
> **状态**：**PASS**

## 1. 验收矩阵状态

| ID | 验收项 | 状态 | 证据与说明 |
|---|---|---|---|
| T03 | Core 不依赖 React/DOM/业务 App，依赖图无环 | **PASS** | `pnpm check:boundaries` + Node 环境单测 `core-purity.test.ts` 通过 |
| T09 | 单例应用重复启动去重、恢复并聚焦主窗口 | **PASS** | `system-core.test.ts` 验证重复启动复用原窗口并更新深链路由 |
| T10 | 窗口移动、尺寸、最大化、最小化、恢复、关闭、焦点和 z-order | **PASS** | `system-core.test.ts` 覆盖完整状态转换、焦点回退与 dirty 关闭保护 |
| T11 | 视窗缩放、Dock 变更与最小尺寸超限边界降级 | **PASS** | `system-core.test.ts` 验证 `updateViewport` 与 `clampWindowBounds` 降级 |
| T15（Core） | 授权撤销与会话重置清理实例/窗口/上下文 | **PASS** | `system-core.test.ts` 验证 `registerCatalog` 撤销即时关闭与 `resetSession` |
| T25（Core） | 连续 50 次打开/失败/重试/关闭无状态与监听累积 | **PASS** | `system-core.test.ts` 50 次循环后实例/窗口/监听计数均为 `0` |

## 2. 实际执行命令与覆盖率

- `pnpm --filter @swhi/system-core exec vitest run --coverage`
  - Test Files: `2 passed (2)`，Tests: `10 passed (10)`
  - Coverage: **Stmts `95.56%`** · **Branch `81.58%`**（满足 ≥80% 目标） · **Funcs `98.33%`** · **Lines `95.56%`**
- `pnpm check`（boundaries + lint + typecheck + test + build）→ 全部退出码 `0`（0 errors, 0 warnings）

## 3. 交付物

- `packages/system-core/src/events/event-bus.ts`
- `packages/system-core/src/windows/bounds.ts`
- `packages/system-core/src/lifecycle/service-container.ts`
- `packages/system-core/src/store/system-store.ts`、`selectors.ts`
- `packages/system-core/src/create-system.ts`、`index.ts`
- `apps/system/src/bindings/useSystemCore.ts`、`SystemCoreProvider.tsx`
- `docs/adr/ADR-003-core-store-and-lifecycle.md`
