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

1. **Headless Core 绝对纯净**：`@swhi/system-core` 仅依赖 `@swhi/system-contracts` 与 `zustand/vanilla`，在纯 Node 环境下可完整运行全部窗口、焦点、目录与服务生命周期逻辑，通过 `pnpm check:boundaries` 与 ESLint 双重强制守护。
2. **唯一权威状态源**：Dock、Launchpad、Spotlight 与 WindowLayer 全部从 `SystemStore` 派生视图状态；窗口拖拽/缩放暂态留在 `WindowFrame`（经 rAF 平滑渲染），松手后统一向 Core 提交并夹取边界。
3. **显式服务生命周期**：`WorkspaceController` 作为 composition root 装配 `process` 级（`runtime`）与 `session` 级（`session-catalog`、`session-preferences`、`session-notifications`）服务；登出或会话失效时逆序销毁 `session` 作用域服务并清空敏感状态。
4. **独立 Origin 业务宿主**：业务系统独立部署在各自 origin，仅依赖 `@swhi/system-sdk`。`HostRpcBridge` 每次挂载生成独立 CSPRNG `nonce` 与 `MessageChannel`，强制精确 `targetOrigin`、能力交集校验、64 KiB 报文上限与频率限制，关闭或登出立即吊销端口。
5. **Web First / Native Ready**：浏览器存储、剪贴板、外链、可见性、跨标签页 `BroadcastChannel` 全部收口在 `@swhi/system-runtime/web`；原生文件/进程/Sandbox 能力明确报告 `false` / `NOT_SUPPORTED`。
