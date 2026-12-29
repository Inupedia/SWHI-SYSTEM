# SWHI System 架构总览

## 1. 全栈分层与部署拓扑

```mermaid
flowchart TB
    User[企业员工 / 浏览器] --> Web[swhi-web · 多端口统一静态网关]
    Web --> Shell[apps/system · System Shell :3080]
    Web --> PM[apps/production-management :3082]
    Web --> FilesApp[apps/files :3083]
    Web --> MsgApp[apps/message :3087]
    Web --> AiApp[apps/ai :3088]
    Web --> FactoryApp[apps/app-factory :3085]
    Web --> DiagApp[apps/dev-diagnostics :3086]

    Shell --> Core[packages/system-core · Headless Core]
    Shell --> UI[packages/system-ui + system-theme]
    Shell --> Host[Application Host · iframe + HostRpcBridge]
    Host --> Core
    Host --> Contracts[packages/system-contracts · Zod Schemas]
    Shell --> Runtime[packages/system-runtime · Web Adapter]

    PM & FilesApp & MsgApp & AiApp & FactoryApp & DiagApp --> SDK[packages/system-sdk + system-theme-adapters]
    SDK --> Contracts
    SDK -. "MessageChannel / MessagePort" .-> Host

    Shell --> PlatformAPI[services/platform-api · Fastify 5 :3001]
    PM --> ProdAPI[services/production-api :3002]
    FilesApp --> FileAPI[services/file-api :3003]
    FileAPI --> Preview[services/file-preview · 无网 Office 预览沙箱]
    MsgApp --> MessageAPI[services/message-api :3005]
    AiApp --> AiAPI[services/ai-api :3006]
    FactoryApp --> FactoryAPI[services/app-factory :3004]
    FactoryAPI & Runner & MessageAPI & PlatformAPI -. "租约代理 / 内部推理网关" .-> AiAPI
    FactoryAPI --> Runner[services/app-factory/runner · 隔离 Node 24]
    FactoryAPI --> Gateway[services/app-factory/gateway · 只读制品网关]

    PlatformAPI & ProdAPI & FileAPI & MessageAPI & AiAPI & FactoryAPI --> ServiceKit[packages/service-kit · 会话/CSRF/PG 基础设施]
    PlatformAPI & ProdAPI & FileAPI & MessageAPI & AiAPI & FactoryAPI --> DB[(PostgreSQL 16 · 分库隔离)]
    ProdAPI -. "ADR-023 白名单 BFF" .-> Enterprise[企业上游系统]
    FileAPI --> Storage[POSIX / S3 托管 + 企业 NAS/SMB/WebDAV]
```

## 2. 核心设计边界

1. **Headless Core 绝对纯净与按域模块化**：`@swhi/system-core` 仅依赖 `@swhi/system-contracts` 与 `zustand/vanilla`，在纯 Node 环境下可完整运行全部窗口、焦点、目录与服务生命周期逻辑，通过 `pnpm check:boundaries` 与 ESLint 双重强制守护。核心命令按域拆分为 `applications/commands.ts`、`windows/commands.ts`、`overlays/commands.ts` 与 `context/commands.ts`，共享唯一权威 `SystemStore`。
2. **唯一权威状态源与 5 层窗口动效**：Dock 3.0、Launchpad、Spotlight、Mission Control 与 WindowLayer 全部从 `SystemStore` 派生视图状态；窗口拖拽/缩放暂态留在 `WindowFrame`（经 rAF 平滑渲染），松手后统一向 Core 提交并夹取边界（ADR-021）。
3. **显式服务生命周期、会话 Epoch 隔离与单流响应式同步总线**：`WorkspaceController` 装配 `process` 级（`runtime`）与 `session` 级服务，通过单调递增的 `sessionEpoch` 丢弃跨登出/切换账号的陈旧异步回调；宿主通过唯一一条 `/api/v1/me/events` 平台 SSE 连接汇聚跨服务（`@swhi/service-kit` + PG `LISTEN/NOTIFY`，具备丢弃计数诊断与断线重连全 topic 失效补偿）与同桌面 `client.sync` 轻量领域失效信号，经 `250ms` 幂等去重后向桌面壳（Dock 角标、小组件、待办、通知、Spotlight）与可见子窗口 0ms 扇出、对最小化 `idle` 窗口合并冲刷（[ADR-038](../adr/ADR-038-cross-app-reactive-sync-bus.md)）。
4. **独立 Origin 业务宿主、双向 Origin 强校验、按调用方服务凭据与 PM 三态隔离**：
   - 业务系统独立部署在各自 Origin（统一由 `swhi-web` 托管与 `infra/apps.catalog.json` 注册），仅依赖 `@swhi/system-sdk`、`@swhi/system-ui`、`@swhi/system-theme-adapters` 与 `@swhi/api-client`；宿主与子应用 SDK 双向实施默认拒绝的精确 Origin 握手校验（禁用 `'*'`）。
   - 支持本地 Argon2id 与企业账号登录（ADR-022）、ADR-011 Launch Assertion Ticket、服务间按调用方独立凭据与用户会话断言核验（`@swhi/service-kit` `verifyBearerServiceCaller` + `actorProof`），以及 ADR-023 企业上游受控 BFF 代理；PM 严格区分 `enterprise`、`native` 与 `preview-only` 三态数据源并在生产包与宿主态物理隔离演示模块（[ADR-039](../adr/ADR-039-pm-authoritative-data-sources-and-hosted-isolation.md)）。
   - 跨应用文件协作经 `@swhi/system-sdk` 的 `client.files.{pick,open,preview,reveal}` 由 Host 路由至 `files.workspace` 结算，零大文件二进制流经 `MessagePort`；退群/撤回文件撤权经 `message-api` 事务 Outbox 重试与周期对账保障最终一致（见 [`resource-architecture.md`](resource-architecture.md)）。
5. **平台级主题引擎与统一设计系统**：`@swhi/system-theme`（Theme System v3：原生 macOS 26 默认外观 + 五套可选主题皮肤、DTCG 规范、WCAG AA 对比度推导与水利语义色保护）与 `@swhi/system-theme-adapters` 驱动全站外观与跨源矢量硬件指针，切换主题不重挂载业务 iframe（ADR-015 / ADR-033）。
6. **受控扩展小组件 V2 与统一待办契约**：桌面 Widget 采用 `sm/md/lg` 三尺寸与无头二维最小扰动碰撞网格引擎（`@swhi/system-core/widgets`），由 `/api/v1/me/widgets/catalog` 按用户授权动态下发、经 `WidgetDataCacheStore` 解耦拉取并 Zod 校验后渲染；统一待办收口于 `/api/v1/me/todos` 与 `TodoAggregatorService`，与低信任通知严格分离（ADR-012、ADR-024）。
7. **统一 AI 中心与隔离 App Factory V1**：模型供应商配置、AES-256-GCM 加密密钥库、按应用授权/配额与用量审计统一收口于 `apps/ai` + `services/ai-api`（`swhi_ai`）；DSH 代码生成严格隔离在专属 `internal: true` 网络 `factory-runner-net` 上的 `services/app-factory/runner/`（Node 24 + Landlock + `PR_SET_DUMPABLE=0` + `/proc/self` 收敛 + 启动网络隔离自检，零直连 PG/平台内部网与外网），仅凭短期 `leaseToken`（锁定快照模型）经 `ai-api` 受限租约代理调用模型，原始 API Key 永不出 `ai-api`；跨应用 AI 动作通过 `Spotlight SDK` 由 `Spotlight (⌘K)` 与 `Message` 智能体按策略受控触发（ADR-016 ~ ADR-020、ADR-035）。
8. **Web First / Native Ready**：浏览器能力收口于 `@swhi/system-runtime/web`；原生文件/进程/Sandbox 能力明确报告 `false` / `NOT_SUPPORTED`。
