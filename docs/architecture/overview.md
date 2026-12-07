# SWHI System 架构总览

## 1. 分层与依赖方向

```mermaid
flowchart TB
    User[企业员工 / 浏览器] --> Shell[apps/system · System Shell]
    Shell --> Core[packages/system-core · Headless Core]
    Shell --> UI[packages/system-ui · Radix/shadcn + Tokens]
    Shell --> Host[Application Host · iframe + HostRpcBridge]
    Host --> Core
    Host --> Contracts[packages/system-contracts · Zod Schemas]
    App[独立 Origin 业务 App] --> SDK[packages/system-sdk]
    SDK --> Contracts
    SDK -. MessageChannel / MessagePort .-> Host
    Shell --> Runtime[packages/system-runtime · Web Adapter]
    Runtime --> Contracts
    Shell --> API[services/platform-api · Fastify 5]
    API --> Contracts
    API --> DB[(PostgreSQL 16)]
```

## 2. 核心设计边界

1. **Headless Core 绝对纯净与按域模块化**：`@swhi/system-core` 仅依赖 `@swhi/system-contracts` 与 `zustand/vanilla`，在纯 Node 环境下可完整运行全部窗口、焦点、目录与服务生命周期逻辑，通过 `pnpm check:boundaries` 与 ESLint 双重强制守护。核心命令已按域拆分为 `applications/commands.ts`、`windows/commands.ts`、`overlays/commands.ts` 与 `context/commands.ts`，并严格共享唯一权威 `SystemStore`。
2. **唯一权威状态源**：Dock、Launchpad、Spotlight 与 WindowLayer 全部从 `SystemStore` 派生视图状态；窗口拖拽/缩放暂态留在 `WindowFrame`（经 rAF 平滑渲染），松手后统一向 Core 提交并夹取边界。
3. **显式服务生命周期与会话 Epoch 隔离**：`WorkspaceController` 作为 composition root 装配 `process` 级（`runtime`）与 `session` 级（`session-catalog`、`session-preferences`、`session-notifications`、`session-widgets`）服务，通过单调递增的 `sessionEpoch` 丢弃跨登出/切换账号的陈旧异步回调；页面恢复可见时自动复核会话并同步最新应用目录与小组件目录。
4. **独立 Origin 业务宿主与显式信任模式**：业务系统独立部署在各自 origin，仅依赖 `@swhi/system-sdk`。Manifest 强制声明 `trustMode`（Phase 1.1 实装 `trusted_internal` 与 `external_link`，显式拒绝未实现的 `restricted_external`）；`HostRpcBridge` 绑定 `windowGeneration` 与 `sessionEpoch`，支持 iframe 内部刷新自动吊销旧端口并重建握手、锁屏冻结 RPC（`UNAUTHORIZED`）、以及按 `id + revision + grantedCapabilities` 稳定比对避免目录刷新误杀在线通道。
5. **受控扩展小组件与统一待办契约**：桌面 Widget 不再写死在前端 `switch`，而是由后端 `/api/v1/me/widgets/catalog` 按用户授权动态下发（含系统内置与业务 App 在 Manifest 声明的小组件），通过 `/api/v1/me/widgets/:widgetId/data` 经受控服务端 Provider 拉取并经 Zod 校验后交由标准渲染器渲染，**无需打开业务应用窗口即可展示业务指标**；统一待办通过 `/api/v1/me/todos` 与 `TodoAggregatorService` 聚合，与低信任通知严格分离（见 ADR-012）。
6. **Web First / Native Ready**：浏览器存储、剪贴板、外链、可见性、跨标签页 `BroadcastChannel` 全部收口在 `@swhi/system-runtime/web`；原生文件/进程/Sandbox 能力明确报告 `false` / `NOT_SUPPORTED`。
