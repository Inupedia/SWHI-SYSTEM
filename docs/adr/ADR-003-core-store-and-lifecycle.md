# ADR-003：单权威 Store、应用/窗口生命周期与服务容器语义

- **状态**：已采纳
- **日期**：2026-12-07
- **相关规范**：[`docs/architecture/overview.md`](../architecture/overview.md)

## 背景

ThanasOS 将所有状态散落在 `MacOSContext` 的多个 `useState` 中并直接读写 `localStorage` 与 `window.innerWidth`；AspectOS 则同时维护 `WindowManager` 内部 Map 与 Zustand Store 导致双源同步风险。企业工作空间要求可测试、无头、单权威状态与可撤销的会话生命周期。

## 决策

1. **单一权威 Store（`zustand/vanilla`）**：`@swhi/system-core` 使用 `createStore`（vanilla）维护唯一真相，Shell 仅通过 `useSyncExternalStore` 选择性订阅，严禁在 Dock、Launchpad、Spotlight 中复制运行状态或焦点状态。
2. **命令驱动写入口 + 提交后发事件**：所有变更通过 `SystemCore` 命令执行并返回判别联合 `CommandResult<T>`；状态先原子提交，随后经 `EventBus` 派发（带单消费者 `try/catch` 隔离与最大递归深度限制，防止事件死循环）。
3. **实体分离与 V1 单例约束**：`GrantedApp`（目录与授权）、`AppInstance`（逻辑运行实例）、`WindowInstance`（窗口几何与焦点）分离建模；数据模型允许 1:N 窗口，V1 单例应用重复启动时自动去重、恢复并聚焦主窗口。
4. **可访问性优先的边界夹取**：采用 1:1 CSS 像素坐标；当视窗缩小、缩放或 Dock 位置变化时，窗口尺寸在超过工作区时按可用区域降级，标题栏抓手区域始终保持在可视工作区内。
5. **轻量拓扑服务容器**：借鉴 OS.js 思路自研 `ServiceContainer`，静态校验重复 ID、缺失依赖与环依赖，区分 `process` 与 `session` 作用域；启动失败自动逆序回滚已初始化服务，注销时仅清理 `session` 作用域服务并保持幂等。

## 后果

- 全部窗口与生命周期不变量可在纯 Node 中毫秒级确定性单测。
- 未来接入 Tauri 桌面壳时无需重写任何 Core 逻辑。
