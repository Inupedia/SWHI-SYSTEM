# S2 Plan — Headless Core 与 React Bindings

> **阶段**：Sprint 2  
> **参考计划**：`plan.md` §6、§12 (T03, T09, T10, T11)、§13  
> **日期**：2026-12-07

## 1. 目标与范围

1. 在 `@swhi/system-core` 中实现纯 TypeScript、零 DOM/React 依赖的系统内核：
   - 类型化 `EventBus`（订阅取消、消费者异常隔离、重入防循环保护）。
   - 窗口几何与边界夹取算法（支持 1:1 CSS 像素、work area 变更、最小尺寸超限降级、最大化/最小化/恢复）。
   - 基于 `zustand/vanilla` 的唯一权威 `SystemStore` 及派生 selectors（应用目录与授权分离、实例与窗口分离、焦点与 z-order 单调不变量、Overlay 统一状态、业务上下文隔离）。
   - `createSystem()` 权威命令集（所有状态变更只能通过命令提交，先提交状态再广播事件；授权撤销时自动关闭运行实例与窗口）。
   - 轻量级 `ServiceContainer`（Kahn 拓扑排序、重复/缺失/循环依赖检测、`AbortSignal`、启动失败回滚、逆序幂等销毁、区分 `process` 与 `session` 生命周期域）。
2. 在 `apps/system/src/bindings/` 实现 `SystemCoreProvider` 与基于 `useSyncExternalStore` 的 React selector hooks。
3. 编写覆盖 T09、T10、T11 核心不变量与负例的高覆盖率单元测试（目标 branches ≥ 80%）。
4. 落盘 `docs/adr/ADR-003-core-store-and-lifecycle.md`。

## 2. 退出门槛（Exit Gate）

- [ ] `@swhi/system-core` 在纯 Node 环境下测试通过，零 React/DOM/HTTP 依赖。
- [ ] T09/T10/T11 核心状态机测试全部通过，branches 覆盖率 ≥ 80%。
- [ ] `pnpm check` 全绿，React bindings 与桌面 Shell 接入 Core 单一数据源。
