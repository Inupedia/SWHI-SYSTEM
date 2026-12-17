# SWHI System — 企业数字工作空间建设计划

> **历史基线提示**：本文件保留为 **Phase 1 原始建设计划基线**（供源码注释中 `plan.md §...` 溯源与审计对照，保持原位不迁移）。现役全栈架构、产品真相、部署运维与最新进展请以 [`README.md`](README.md)、[`AGENTS.md`](AGENTS.md)、[`PRODUCT.md`](PRODUCT.md)、[`DESIGN.md`](DESIGN.md)、[`docs/progress.md`](docs/progress.md)、[`docs/ops/deployment-and-recovery.md`](docs/ops/deployment-and-recovery.md) 及 [`docs/adr/`](docs/adr/)（ADR-001 ~ ADR-023）为准。

> **文件定位**：System 第一阶段架构基线、实施计划与智能体执行契约  
> **版本**：1.0 · 2026-12-07  
> **阶段**：Phase 1 / Web System  
> **状态**：历史基线（Phase 1 已完成，后续阶段见 `docs/progress.md`）  
> **核心原则**：Desktop First · Headless Core · SDK Driven · Shadcn First · Web First / Native Ready

> **后续阶段**：[App Factory V1 开发总计划](docs/app-factory/plan.md) · [调研（已归档）](docs/archive/research/2026-12-09-app-factory.md)。本页保留 Phase 1 基线，App Factory 按独立阶段授权及验收管理。

---

## 0. 给执行智能体的总指令

在一个独立的新 Monorepo 中，建设可运行、可测试、可独立部署的企业级 Web Desktop System。以 ThanasOS 的真实源码及交互为主要基础，参考 AspectOS 的 Headless Core 和 OS.js 的 Service Provider 架构，建立自己的系统内核、服务、SDK、应用宿主和设计系统。不要拼装三个完整运行时，不要将系统做成传统门户或管理后台。

本阶段只做 System，不迁移生产项目管理系统（Production Management），不建设其他业务 App，不接入大模型，不开发 Tauri 或移动客户端。使用独立构建的 SDK 验证应用在开发、测试环境中完成真实接入验证；正式部署不出现任何虚假业务应用或测试数据。AI 是系统内置入口，不属于 App Registry，当前明确显示尚未开放。

执行约束：

1. 首先读取本文件、仓库现有文档与约束，检查 Git 状态；不要覆盖未提交修改，不使用 force push，不修改上游仓库或原 Production Management 仓库。
2. S0 固定上游真实 commit、验证构建、许可证和资产授权、记录视觉及交互基线。未经确认的代码不得直接复制；如复用受阻，采用自主实现并记录原因，不另起一个无关框架。
3. 按 Sprint 逐项实施，持续保持可运行状态。每个 Sprint 必须提供实现、测试、证据及未解决问题；不允许只写架构文档、只写测试、只做 Mock 页面或将计划当作交付成果。
4. 可以并行使用不超过 3 个 sub-agent 处理互不冲突的工作；主智能体负责公共契约、集成与最终验收。避免多个智能体同时改动同一模块。所有第三方新增依赖、重大架构偏差均需 ADR。
5. 不得因重构降低 ThanasOS 的视觉质量。保留精致的交互、窗口动画和桌面质感；无业务意义的仿真功能应删除，不应以虚假数据补齐。
6. 每个 Sprint 前读取目标、列变更范围，结束执行检查并更新 `docs/progress.md`。出现阻塞记录可复现证据，继续其他不依赖任务；安全或授权阻塞不得绕过。未通过的验收不标记完成。
7. 不把未明确的企业组织制度、真实账号、权限矩阵、项目数据或正式部署环境编造成事实。本文中的技术默认值属于第一阶段建议基线，可依据实测与 ADR 调整。

## 1. 产品定位与范围

### 1.1 为什么建设 System

企业存在二十多个独立业务系统。System 是企业员工的统一工作环境，而不是一个业务系统的首页。员工登录一次，在桌面发现应用、查看信息、切换窗口和恢复工作环境；业务系统通过 SDK 接入，不必了解桌面源码。未来 Production Management 的个人工作台摘要、待办、计划节点、最近项目可以成为桌面 Widget 或统一待办条目，业务办理仍在 Production Management 内部完成。

三个产品层级：

- **System**：身份、桌面、应用运行、窗口、搜索入口、通知、设置、系统级 AI 入口。
- **SDK**：第三方/内部应用的稳定接入协议与能力接口，不是 System Core 的对外泄漏。
- **Apps**：独立业务域，未来可放在同一个 Monorepo，也可以独立仓库与独立部署。

### 1.2 本阶段交付范围

| 优先级 | 能力 | 交付标准 |
|---|---|---|
| P0 | Monorepo、设计体系、上游复用 | 可复现构建，许可清晰，桌面视觉保持质量 |
| P0 | 登录、会话、退出、锁屏 | 真实服务端认证，锁屏语义明确，跨标签页退出同步 |
| P0 | 桌面、Dock、Launchpad、菜单栏 | 同一个应用目录与运行状态，支持真实交互 |
| P0 | Headless Core | 注册、启动、窗口、焦点、生命周期、错误隔离 |
| P0 | Application Host + SDK | 独立应用构建，启动、握手、深链、最小能力调用 |
| P0 | 系统设置与用户偏好 | 壁纸、主题、Dock、桌面布局，按用户持久化 |
| P0 | Web Runtime、平台 API | 环境能力隔离、真实数据持久化、权限与审计 |
| P1 | Spotlight、通知、Widget | 可用的应用搜索、真实系统通知、内置 Widget 与 SDK 标准数据能力 |
| P1 | AI 内置占位 | 菜单栏全局入口，明确未开放；无模型请求 |
| P1 | 独立应用接入验证 | 独立 origin 测试应用，验证协议、故障、权限和恢复 |

**明确不做**：Production Management 迁移及业务页面、真实企业待办聚合和跨业务数据检索（仅实现协议/测试 fixture）、Tauri/Electron/移动端、LLM/RAG/Agent/MCP/Sandbox、虚拟文件系统、真实 OS 进程、应用市场或任意远程代码安装、复杂多桌面、工作流引擎、微服务/Kubernetes、动态微前端、第三方任意 Widget JS、模拟电量/Wi-Fi 等无意义功能。

## 2. 架构决策与上游策略

| 来源 | 采用方式 | 复用边界 |
|---|---|---|
| [ThanasOS](https://github.com/Thanas-R/Thanas-OS) | 唯一主要视觉与交互源码基础 | Desktop、Dock、Launchpad、Window、Menu Bar、Spotlight、Control Center、Notification Center、锁屏等，实际存在性以固定 commit 为准 |
| [AspectOS](https://github.com/wdzierson/aspect-os) | Headless 架构参考；许可明确且验证收益后可选取小模块 | App Registry、Window Manager、Focus、Event Bus、Core/UI 分离；不默认安装其全部 npm 包 |
| [OS.js](https://github.com/os-js/OS.js) | Service Provider 与生命周期参考 | 显式服务依赖、初始化/启动/销毁、客户端服务与后端适配分离；不引入其完整框架 |
| [shadcn/ui](https://ui.shadcn.com/docs/monorepo) | 基础 UI 源码规范 | 按需添加；共享 tokens 与组件，避免多套 UI 库 |
| [Tauri 2](https://v2.tauri.app/security/) | 未来运行时约束 | 不安装、不实现、不引入 Rust；原生权限单独设计 |

### 2.1 S0 必须验证的事项

- 获取真实 commit SHA、默认分支、许可证文本、文件树、依赖 lockfile、启动方式与构建结果；不要猜测上游文件路径、API 或许可证。
- 分别核查源码与资产：图标、字体、壁纸、声音、Apple 品牌标识、第三方媒体；源码许可不自动覆盖全部资产。对不明确授权的素材替换为自有或明确许可素材。不要仿造 Apple 登录品牌，不暗示 Apple 官方关联。
- 记录 ThanasOS 桌面在 1366×768、1920×1080 的截图、交互录像或可复现步骤；检查暗色/浅色、Dock 放大、窗口拖拽缩放、Launchpad、Spotlight、登录/锁屏已有形态。
- 阅读 AspectOS Core 与 OS.js 服务注册实现，输出 `docs/upstream/reuse-matrix.md`：模块、原路径、commit、许可证、复用/参考/放弃、测试、风险与改造理由。
- 保留原作者版权与许可声明。创建 `THIRD_PARTY_NOTICES.md`、`docs/upstream/sources.md`，记录来源与改动；不得从无明确许可源码复制。选择性导入源码与同步策略由 ADR-001 确定，避免未来盲目合并 upstream。
- 先保留原可运行基线，再替换状态和组件。任何上游重大更新作为独立任务、视觉回归后合入，不执行无审查自动同步。

## 3. 总体架构与依赖方向

```mermaid
flowchart TB
    U[员工 / 浏览器] --> Shell[System Shell · React / ThanasOS]
    Shell --> Core[System Core · Headless TypeScript]
    Shell --> UI[System UI · shadcn / Tokens]
    Shell --> Host[Application Host · iframe / RPC]
    Host --> Core
    Host --> SDK[System SDK · Contracts / Client]
    App[独立构建的业务 App] --> SDK
    SDK -. 受控通信 .-> Host
    Core --> Ports[系统服务接口与 Runtime Ports]
    Web[Web Runtime / Service Adapters] -. 实现 .-> Ports
    Web --> API[Platform API · Fastify]
    API --> DB[(PostgreSQL)]
    Future[未来 Tauri Runtime] -. 将来实现 .-> Ports
    AI[System Intelligence · 当前仅入口] --> Shell
```

> 图中依赖箭头表示调用或依赖关系，虚线表示适配/未来扩展。运行时装配统一发生在 `apps/system/src/bootstrap`，不是 Core 自行创建浏览器或后端依赖。

### 3.1 分层

| 层 | 负责 | 不负责 |
|---|---|---|
| Shell | 视觉、手势、键盘、界面组合、路由装配 | 业务授权、直接修改窗口状态、持久化细节 |
| Core | 应用/窗口状态机、生命周期、焦点、服务契约 | DOM、浏览器 API、React、具体 App、HTTP 实现 |
| Services | Auth、Preferences、Catalog、Search、Widget、Notification 等用例及适配 | Production Management 业务规则、任意动态插件执行 |
| Runtime | 环境能力、浏览器存储/剪贴板、可替换适配 | 业务应用授权与系统状态的第二份副本 |
| SDK | Manifest、消息契约、客户端 transport、错误类型 | 引用 Core、宿主 React、直接访问系统 Store、原生权限 |
| Platform API | 身份认证、应用授权、配置、审计、数据持久化 | 桌面渲染、未来业务域规则 |

### 3.2 包依赖规则（必须自动检查）

- `system-contracts`：纯 TS 类型、运行时 schema、协议常量；无 UI、Core、Runtime 依赖。
- `system-core` → contracts；允许 `zustand/vanilla` 或纯 TS store（二选一，默认 vanilla），禁止 React、DOM、`localStorage`、HTTP、Tauri、App。
- `system-sdk` → contracts；框架无关。浏览器 transport 可使用 Web API，但仅在明确的 adapter 内。SDK 发布不包含 System Core。
- `system-runtime` → contracts；Web 实现独立 export，Core 仅使用 ports。未来可新增 Tauri adapter，无须改变 Core。
- `system-ui` → React、shadcn primitives、tokens；不得依赖 Core、SDK 或具体业务域。组件通过 props/callback 接收状态。
- `apps/system` → 上述 packages，负责 React binding、services 实例、Host、UI 与运行时装配。
- `services/platform-api` → contracts 的平台 API schemas（不得依赖前端运行时）。
- `examples/sdk-test-app` → SDK（可选 UI），不可 import System 内部路径。未来 `apps/production-management` 同样遵守。
- 禁止循环依赖、跨包 `../../src` 深层访问、共享可变业务 Store。公开入口由 package exports 管理。用 ESLint `no-restricted-imports` 或等效边界检查、TS project references/独立 typecheck 验证。

`system-contracts` 单独存在是为了避免 Core 与 SDK 相互依赖；其余模块保持克制，不拆为十几个微包。

## 4. 工程与文件结构

以下为目标结构，不要求 S1 创建大量空目录或空接口。按实际 Sprint 逐步创建文件。所有文件以职责归属为准。

```text
swhi-workspace/
├── plan.md
├── AGENTS.md                         # 执行约束、测试与完成定义
├── README.md                         # 从零启动、使用与开发说明
├── THIRD_PARTY_NOTICES.md
├── package.json                      # workspace root、统一 scripts
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── turbo.json
├── tsconfig.base.json
├── eslint.config.js
├── .editorconfig
├── .gitignore
├── .env.example                      # 仅变量名与非敏感示例
├── .github/workflows/ci.yml
│
├── apps/
│   └── system/                       # 主产品，唯一 System Shell
│       ├── package.json
│       ├── vite.config.ts
│       ├── components.json
│       ├── index.html
│       ├── public/                    # 经过授权的本地资产
│       └── src/
│           ├── main.tsx
│           ├── bootstrap/             # createSystem、服务装配、启动/清理
│           ├── router/                # /login、/desktop、/open 等系统路由
│           ├── bindings/              # Core → React selectors/hooks
│           ├── shell/                 # DesktopShell、OverlayManager、ShellErrorBoundary
│           ├── login/                 # 登录、会话恢复、锁屏 UI
│           ├── desktop/               # Wallpaper、桌面区域、桌面菜单
│           ├── menubar/               # 顶栏、当前应用菜单、用户入口
│           ├── dock/                  # DockView、DockItem、运行状态
│           ├── launchpad/             # 网格、搜索、分页、收藏/排序
│           ├── windows/               # WindowFrame、WindowLayer、拖拽缩放交互
│           ├── application-host/      # iframe 宿主、握手、Host RPC、授权路由
│           ├── spotlight/            # 全局搜索与系统命令
│           ├── widgets/              # WidgetHost、网格、标准 renderer
│           ├── notifications/        # Toast、通知中心
│           ├── settings/             # 主题、壁纸、Dock、偏好
│           ├── control-center/       # 真实快捷设置
│           ├── intelligence/         # AI 入口和未开放面板（无模型）
│           ├── services/             # 真实平台 API adapters、数据查询
│           └── styles/               # Shell 专属样式
│
├── packages/
│   ├── system-contracts/
│   │   └── src/
│   │       ├── app.ts                # Manifest、AppId、App grants
│   │       ├── window.ts             # WindowId、Bounds、WindowState
│   │       ├── session.ts
│   │       ├── rpc.ts                # Envelope、错误、版本协商
│   │       ├── widget.ts
│   │       ├── notification.ts
│   │       ├── context.ts
│   │       ├── platform-api.ts
│   │       └── index.ts
│   ├── system-core/
│   │   └── src/
│   │       ├── create-system.ts
│   │       ├── store/                # 唯一权威状态、selectors
│   │       ├── applications/         # catalog、registry、launch、terminate
│   │       ├── windows/              # bounds、focus、z-order、state transitions
│   │       ├── lifecycle/            # service graph、startup、disposal
│   │       ├── events/               # typed events、unsubscribe
│   │       ├── services/             # service ports 与系统用例
│   │       └── index.ts
│   ├── system-sdk/
│   │   └── src/
│   │       ├── define-app.ts
│   │       ├── client.ts             # createWorkspaceClient
│   │       ├── transport/            # MessagePort/postMessage adapter
│   │       ├── capabilities/         # window、theme、context 等 facade
│   │       ├── errors.ts
│   │       └── index.ts
│   ├── system-runtime/
│   │   └── src/
│   │       ├── ports.ts
│   │       ├── web/                  # storage、clipboard、visibility、external link
│   │       └── index.ts
│   └── system-ui/
│       ├── components.json
│       └── src/
│           ├── primitives/           # shadcn 源码
│           ├── components/           # AppIcon、GlassPanel、SearchField 等
│           ├── tokens/               # CSS custom properties
│           ├── styles/
│           └── index.ts
│
├── services/
│   └── platform-api/
│       ├── package.json
│       ├── migrations/
│       └── src/
│           ├── app.ts                # Fastify factory
│           ├── server.ts
│           ├── config/
│           ├── db/
│           ├── auth/
│           ├── users/
│           ├── catalog/
│           ├── preferences/
│           ├── notifications/
│           ├── audit/
│           ├── middleware/
│           └── scripts/              # bootstrap admin、migration
│
├── examples/
│   └── sdk-test-app/                 # 独立 Vite 构建和独立 origin
├── tests/
│   ├── e2e/
│   ├── contracts/
│   ├── fixtures/                     # 测试专用，不进入生产 catalog
│   └── visual/
├── infra/
│   ├── compose.dev.yml
│   ├── compose.prod.example.yml
│   └── proxy/
├── scripts/                         # 边界检查、验证、启动辅助
└── docs/
    ├── architecture/                # 架构图、模块与信任边界
    ├── adr/                         # 架构决策记录
    ├── upstream/                    # 来源、基线、复用矩阵
    ├── design/                      # tokens、交互、组件规范
    ├── sdk/                         # manifest、RPC、接入指南、错误码
    ├── security/                    # threat model、测试、权限矩阵
    ├── operations/                  # 部署、恢复、故障诊断
    ├── sprints/                     # 每阶段验收证据
    └── progress.md
```

未来 `apps/production-management/`、`services/production-api/`、`apps/desktop/`、原生 Runtime adapter 有真实需求再加入。不要提前创建假的 Production Management、Tauri 空壳或 Agent 服务。

## 5. 技术栈与依赖政策

| 技术 | 决策 |
|---|---|
| Node.js / pnpm | 选择 S0 实测的受支持 LTS Node 与兼容 pnpm，固定精确版本；根 `packageManager`、engines、版本文件、CI 一致 |
| Monorepo | pnpm Workspace + Turborepo；任务依赖、缓存、过滤构建，不引入 Nx 等第二套工具 |
| React / TS / Vite | 以 ThanasOS 实测兼容版本为起点，统一锁定；不为追求最新版本而大规模升级 |
| CSS | Tailwind CSS + CSS Variables；迁移中保留上游必要 CSS，逐步收敛 tokens |
| UI | ThanasOS + 自研 + shadcn 官方/兼容 registry 源码；统一一套 Radix 或上游兼容 primitives，默认 Radix |
| Motion | 优先上游已用动效库；如需统一，使用 Motion for React，不并存重复动画运行时 |
| State | Zustand vanilla + React selector binding，唯一 Core 权威 Store；表单局部 state 不必上收 |
| Schema | Zod（单套契约 schema，服务端 Fastify JSON Schema 适配需验证）；所有边界输入校验 |
| 路由 | React Router，系统路由和 App 内路由完全分离 |
| Icons | Lucide + 经过许可的自有 App 图标，不复制未经授权品牌资产 |
| API | Fastify + PostgreSQL + `pg`，显式 SQL migration；Argon2id、Cookie Session、CSRF |
| 测试 | Vitest、Playwright（Chromium + WebKit；正式桌面浏览器 Edge/Chrome） |
| 质量 | ESLint + Prettier + TS strict；依赖边界、许可证与审计 |
| 部署 | Docker Compose、TLS 反向代理；单实例服务先行，PostgreSQL 持久卷及备份 |

组件决策顺序：复用 ThanasOS → 查找已有共享组件 → shadcn 官方源码 → 审核 shadcn 兼容 registry → 自主开发缺失的系统交互。对于系统特有的 Dock、Launchpad、Widget、窗口组件，优先自主维护而不是引入另一个完整库。

**禁止默认引入** Ant Design、MUI、Element Plus、第二套窗口管理器、第二套全局状态框架、复杂拖拽/布局库、复杂 DI、微前端框架、ORM/消息队列/Redis 等无实际需求的依赖。新增依赖须记录体积、许可证、替代方式、维护成本及实际需要。非 UI 基础库不受 shadcn 兼容性的字面限制，但必须满足必要性。

根命令约定（必须真正实现）：`pnpm dev`、`pnpm build`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm test:e2e`、`pnpm check:boundaries`、`pnpm check`、`pnpm db:migrate`、`pnpm bootstrap:admin`。`pnpm install --frozen-lockfile` 在 CI 通过。生产 secrets 不写入 Turbo cache、前端产物、环境示例或 Git。

## 6. System Core 领域模型与状态机

### 6.1 实体与状态归属

```ts
// 示意契约：实际定义需经 schema、测试与版本控制确认。
type AppId = string;
type InstanceId = string;
type WindowId = string;
interface AppInstance {
  id: InstanceId;
  appId: AppId;
  status: 'starting' | 'running' | 'stopping' | 'failed';
}
interface WindowInstance {
  id: WindowId;
  instanceId: InstanceId;
  title: string;
  mode: 'normal' | 'maximized' | 'minimized';
  bounds: { x: number; y: number; width: number; height: number };
  restoreBounds?: WindowInstance['bounds'];
  restoreMode?: 'normal' | 'maximized';
  zIndex: number;
  status: 'loading' | 'ready' | 'failed';
}
```

- App Definition（已注册定义）与 App Grant（当前用户获授权）分离；目录加载不等同运行。AppInstance 是逻辑运行实例，不伪装成 OS 进程。WindowInstance 独立于 AppInstance，支持数据模型一对多，V1 每个业务 App 只支持单实例单主窗口。
- `App Registry` 是 Dock、Launchpad、Spotlight 的唯一应用数据来源；收藏和排序是用户配置；运行点、角标、焦点由 selectors 派生，不在三个组件分别存储。
- Window bounds 使用 CSS 像素、以桌面可用区域为坐标，不把 DPR、屏幕物理像素混入逻辑。
- 持久化只保存可序列化的偏好及允许恢复的窗口描述；不保存 iframe 实例、Promise、RPC 请求、身份令牌、完整业务对象或旧授权。
- DOM refs、拖拽暂态、动画进度留在 Shell；最终位置由 Core commit。高频移动通过 rAF 合并，不逐次发送 API。

### 6.2 关键命令与不变量

Core 公开 `registerCatalog`、`launchApp`、`terminateApp`、`focusWindow`、`moveWindow`、`resizeWindow`、`minimizeWindow`、`maximizeWindow`、`restoreWindow`、`closeWindow`、`updateViewport`、`resetSession` 等命令；返回类型化结果/错误。命令是唯一合法的权威写入口。

- 未授权、禁用或未知 App 不可启动；App 启动重复点击去重，已有主窗口优先恢复并聚焦。
- 每个可见窗口最多一个活动焦点；z-order 始终有序，关闭/最小化后焦点回到最近可见窗口；无窗口则返回桌面。
- 最大化前保存正常尺寸，恢复后重新夹取到当前 work area；最小化后恢复其之前的 normal/maximized 状态。
- 显示器/浏览器大小变化、缩放、Dock 位置变化时，窗口不得完全移出可访问区域；最小尺寸超过工作区时按可用区域降级，内容滚动，不强行撑破桌面。
- 关闭、失败、注销必须释放订阅、RPC、计时器、事件监听器和 iframe；V1 最小化保留 iframe 以保存导航/草稿，关闭销毁并保留有限恢复描述（有未保存修改时提示）。不提供任意后台 App 执行。
- App 授权撤销后关闭相应窗口、清理该应用配置中的敏感状态，后端权限即时生效；登录用户切换不能恢复旧用户窗口。
- iframe 内容不能越过宿主窗口控制区域；拖拽过程中使用临时 pointer shield/捕获，拖拽完成释放。禁止通过修改任意 DOM style 绕开 Core。

生命周期：`registered → starting → running → stopping → terminated`，`starting/running → failed`。启动失败支持重试和安全关闭；登录初始化取消时不继续完成旧会话启动。可观测事件包含 app.started、app.failed、window.focused、window.closed、session.expired 等；事件监听不承担权限校验。命令先提交状态，再发布事件；消费者错误隔离、禁止事件无限循环。

### 6.3 系统服务（OS.js 思路，轻量实现）

```ts
interface SystemService {
  readonly id: string;
  readonly dependencies?: readonly string[];
  initialize?(ctx: ServiceContext, signal: AbortSignal): Promise<void>;
  start?(signal: AbortSignal): Promise<void>;
  dispose?(): Promise<void>;
}
```

由 composition root 显式注册服务，启动前检查重复 ID、缺失依赖及循环，按拓扑序 initialize/start，销毁逆序执行。失败回滚已初始化资源；dispose 幂等。禁止从任意模块访问全局 service locator，依赖通过构造或 factory 传入。区分进程级服务（API client、runtime）和用户会话级服务（catalog、preferences、notifications、widget）；注销清理后者。Auth/Catalog 属于关键服务，失败不能进入未经授权的桌面；非关键 Widget/通知失败只降级对应区域。

| 服务 | 第一阶段实现 |
|---|---|
| Session/Auth | 服务端会话读取、登录、退出、锁定/解锁、401 统一处理 |
| Catalog | 读取已授权 app 定义，刷新、验证、撤销处理 |
| Preferences | 按用户读取、修改、版本控制、默认值及恢复 |
| Search | 已授权 App 与系统命令本地索引；未来业务搜索 provider 契约 |
| Widget | 注册标准 renderer、校验数据、刷新、布局及错误降级 |
| Notifications | 系统级通知与获授权的 SDK 通知；持久化、已读 |
| Context | 当前活动窗口的有限业务上下文（当前仅测试验证），不跨用户 |
| Runtime | 平台能力读取、环境相关操作的受控适配 |

## 7. Application Host 与 SDK（为未来 20+ Apps）

### 7.1 运行模式与信任边界

V1 只实现 `embedded`（iframe 独立构建）以及 `system-surface`（System 自己的设置、通知等界面，不注册为业务 App）。允许未来新增可信本地组件、微前端等，不提前实现。生产应用目录由后端/运维受控配置，不允许用户输入任意 URL 安装应用。

**部署默认**：System 静态页与 Platform API 同源（如 `https://workspace.example.internal`），业务 App 使用受控的独立 origin（如 `https://production.apps.example.internal`，示例域名而非实际地址）。V1 SDK 验证应用必须用独立 origin 测试。仅可信内部开发模式可同源嵌入；同源 iframe 不是安全隔离，不得宣称 sandbox 可以隔离同源可信 JS。

跨源 App 的身份认证另行使用企业 SSO/OIDC 或后端受控身份交换；V1 不提前实现完整 SSO 联邦。SDK 提供脱敏用户摘要，不传递 Cookie、access token、refresh token，不以 host 声称的身份替代 App 后端鉴权。后续 Production Management 接入需要单独 ADR 选择身份联邦方式。

### 7.2 Manifest

```json
{
  "schemaVersion": 1,
  "id": "example.sdk-test",
  "version": "0.1.0",
  "name": "SDK 验证应用",
  "description": "仅开发及测试环境",
  "icon": "/assets/example.svg",
  "category": "testing",
  "entry": "https://sdk-test.example.internal/",
  "allowedOrigins": ["https://sdk-test.example.internal"],
  "defaultRoute": "/",
  "window": {
    "defaultMode": "maximized",
    "minWidth": 640,
    "minHeight": 420,
    "singleton": true
  },
  "capabilities": ["window:title", "theme:read", "notification:create", "context:write"],
  "sdkVersion": {"min": 1, "max": 1}
}
```

Manifest 由 server catalog 校验，实际能力为 `声明 ∩ 管理员授予 ∩ 当前用户/App 授权 ∩ Host 支持`，默认拒绝。严格校验 ID、版本、允许协议、origin 精确匹配、路由相对路径与长度、图标来源、窗口最小尺寸和枚举值。禁止 `javascript:`、`data:`、任意 open redirect、协议相对 URL、路径越权及远程 manifest 自动安装。测试应用不进入正式 catalog。

### 7.3 RPC 协议

采用结构化消息（Zod 校验）及基于 `postMessage`/`MessageChannel` 的 transport，优先握手后使用专用 MessagePort。协议与 transport 解耦，不定义浏览器或 Tauri 原生命令为公共 SDK API。

```ts
type RpcEnvelope = {
  protocol: 'swhi.workspace';
  version: 1;
  kind: 'request' | 'response' | 'event';
  requestId?: string;
  method?: string;
  payload?: unknown;
};
```

实际实现使用判别联合，区分成功响应、错误响应、请求与事件。Host 生成每次挂载的随机连接 ID/nonce；验证 `event.source === iframe.contentWindow`、精确 `event.origin`、nonce、版本与已授权实例；拒绝非预期窗口消息和重复握手。使用精确 `targetOrigin`，不使用 `*` 传递敏感信息。端口与实例绑定，关闭/导航/注销时撤销，必要时重新握手。客户端不能自行选择其他 windowId、appId 或 userId 作为授权对象。

请求超时默认 10 秒，握手默认 10 秒（可配置），最大消息默认 64 KiB；并发、频率限制、请求去重、超时清理。错误码至少 `UNAUTHORIZED`、`CAPABILITY_DENIED`、`INVALID_ARGUMENT`、`UNSUPPORTED_VERSION`、`NOT_SUPPORTED`、`TIMEOUT`、`DISCONNECTED`、`INTERNAL`。不向 App 泄露堆栈、token 或其他用户数据。

### 7.4 V1 SDK API（规范示意）

```ts
const client = await createWorkspaceClient({ timeoutMs: 10000 });
const boot = await client.app.getBootInfo();
await client.window.setTitle('项目概况');
await client.window.requestClose();
const theme = await client.theme.get();
const unsubscribe = client.theme.subscribe(next => updateTheme(next));
await client.notification.create({ title: '操作完成', body: '验证消息' });
await client.context.publish({ type: 'example.record', id: 'test-1' });
client.navigation.onOpenRoute(route => navigate(route));
// 关闭/卸载时 unsubscribe()、client.dispose()
```

| V1 方法组 | 规则 |
|---|---|
| app.getBootInfo | appId、instanceId、版本、有效 capabilities、启动参数；不含认证凭据 |
| window | 设置本窗口标题、请求关闭/最小化/聚焦，宿主验证所有权；不可控制其他 App 窗口 |
| theme | 读取当前主题并订阅变化 |
| notification | 受限发送通知，宿主标记真实来源；文本限长、频控、禁止 HTML |
| navigation | 接收合法深链接、返回 ready/结果；同一 App 路由变化不强制重挂载 iframe |
| context | 发布有限类型化对象引用，宿主校验、按会话/窗口隔离；不传原始业务文件或秘密 |
| session | 读取最少必要的用户摘要（按能力授权），不得获取 session token |

未来 Widget 数据 provider、Todo、业务 Search、Intent/跨应用上下文协作仅在本阶段确定基础 schema 与扩展点，不承诺完整运行时。借鉴 [FDC3](https://fdc3.finos.org/) 的 context/intent 概念，不实现整个标准。SDK 需有独立 build、类型声明、版本策略、兼容测试及开发文档；不依赖 host 路由或 React。

### 7.5 深链接与恢复

System 规范入口 `/open?app=<id>&route=<encoded-relative-route>`，可增加版本化结构；路由需通过服务端目录和宿主 schema 校验，不把个人信息、令牌、敏感业务全文放进 URL。未登录先保存短期受控跳转意图，登录及授权后继续。未知、无权、过期路由显示受控错误。重复启动聚焦现有窗口并发送导航请求；应用 ready 前有界排队。刷新恢复偏好、收藏及授权允许的窗口布局；不默认恢复未提交表单、历史凭据或危险业务动作。宿主应提供 dirty/close-request 握手扩展，V1 测试应用验证确认取消与关闭；超时不能静默保存或自动提交。

## 8. Shell 产品与组件规范

### 8.1 系统界面

| 模块 | 具体功能与约束 |
|---|---|
| Login | 基于 ThanasOS 锁屏视觉，自有品牌、员工账号/密码、加载/失败/会话恢复；禁止 demo 登录绕过 |
| Desktop | 壁纸、真实日期、Widget、右键菜单、空白桌面；无 App 仍正常启动 |
| Menu Bar | 当前活动 App 名称、系统菜单、时间、用户菜单、Spotlight、AI 内置入口；不显示假设备状态 |
| Dock | 收藏 + 运行应用去重；点击启动/恢复、右键关闭/取消收藏、运行点、键盘与可见焦点；复用原动效 |
| Launchpad | 仅显示授权应用，搜索、网格、分页/滚动、键盘导航；空目录合理空态；文件夹/跨页拖拽非 V1 必须 |
| Windows | 统一 WindowFrame、焦点、拖拽、缩放、最小化、最大化、关闭、恢复、加载/失败/重试；窗口和 OS 浏览器全屏区分 |
| Spotlight | 搜索已授权 App、系统命令；支持中文、英文、别名和可选拼音关键词（不额外引入复杂索引）；快捷键 Ctrl/Meta+K，避免浏览器/OS 冲突 |
| Widgets | 真实时间/日期等系统组件，标准 metric/list/timeline renderer；测试 provider 验证数据契约；可添加/删除、排序、布局保存 |
| Notifications | 真实系统事件与获授权 App 消息，来源、时间、已读、清除、可选深链；不模拟未实现业务提醒 |
| Control Center | 实际主题、动画偏好、壁纸、Dock 等快捷配置；不伪装 Wi-Fi/音量/系统电池 |
| Settings | 个人偏好、恢复默认、会话与关于信息；应用目录管理由受限运维/管理接口执行，不开发复杂管理后台 |
| Lock Screen | 明确为应用隐私锁屏，服务端锁定会话后拒绝受保护请求，重新验证身份解锁；不是 OS 锁屏 |
| Intelligence | 菜单栏 AI 按钮，可打开系统内置占位面板，明确未接入；不出现在 App Registry、Dock 业务列表、Launchpad，不发模型请求 |

### 8.2 设计系统

- 保留上游桌面材质、空间层级、弹簧动画、图标布局。主体自有品牌、中文优先，国际化字符串集中管理，V1 不要求全部英文翻译。
- Tokens：颜色（语义色）、字体、字号、间距、圆角、阴影、玻璃透明度、z-index 层级、窗口边框、时长/缓动、focus ring。Tailwind 与 shadcn CSS variables 共享；禁止到处硬编码颜色。
- 玻璃材质仅用于桌面、Dock、菜单、窗口外框和浮层；正文/表格区域保持高对比实色。字体用系统字体栈或经许可字体。支持 light/dark/system 与 `prefers-reduced-motion`，高对比/低性能设备有不模糊 fallback。
- System UI primitives 与 desktop 专属组件分离。仅当真实出现复用才提取 composite（AppIcon、GlassPanel、SearchField、SettingsGroup 等）。未来业务 App 的 Inspector/StudioLayout 不在 V1 提前建设。
- OverlayManager 统一层级、焦点与 Escape：背景 < widgets < windows < dock/menu < launchpad/spotlight < dialog/lock；实际层级根据交互细化。Dialog 使用 shadcn 无障碍 primitives，关闭恢复焦点。窗口不是任意 modal，不能把所有窗口都做 focus trap。
- 鼠标操作必须有键盘替代；双击非唯一打开方式；右键有按钮或菜单替代。使用语义 HTML、ARIA labels、合理焦点顺序、中文可读字号。目标 WCAG 2.2 AA 的关键交互要求，不宣称已取得认证。
- Web 桌面以 1366×768 与 1920×1080 为主要尺寸；1280×720、缩放 125%/150%、窗口尺寸变化做降级测试。窄屏采用可用的简化布局或明确提示桌面使用，不建设移动端，也不阻挡登录/退出。

### 8.3 Widget 与通知协议细节

WidgetDefinition 与用户 WidgetInstance 分开；定义含 id、来源 appId/system、renderer kind、允许尺寸、数据版本。实例含布局、配置与刷新时间。布局用 CSS Grid + 自研少量 pointer/键盘排序逻辑，不先引入布局库；避免重叠，缩放后重排。Widget 数据只接收受控结构，不执行外部 JS/HTML，不任意 iframe 嵌入，不接受未审查外部数据 URL。V1 系统 renderer + 测试 fixture/provider；未来 Production Management 待办/节点由 Production Management 后端供数，不直接 import Production Management Store。

通知包含 id、来源、title/body（纯文本）、createdAt、readAt、可选已校验 action。通知按用户隔离；系统通知与浏览器 OS 通知分离，后者需用户授权，不是 V1 硬要求。登出停止订阅/轮询；刷新可恢复已持久化消息，不把失败请求伪装成成功。

## 9. Platform API：真实认证、权限与持久化

### 9.1 服务端架构

采用 Fastify + PostgreSQL 模块化单体。静态 System 和 `/api/v1` 同源部署；开发环境由 Vite proxy 指向 API。真实账号、会话、应用授权、偏好、通知与审计均在后端持久化。不要将企业账号建立在 Production Management 数据库上；将 Production Management 已有 Argon2id/Cookie Session 的设计作为参考，当前独立实现公共身份底座，不迁移或接管 Production Management 现有数据库。

V1 采用本地账号认证作为可运行的默认实现（用户尚未明确企业现有 IdP），预留 AuthProvider 接口，未来对接 LDAP/AD/OIDC 时可以替换。**没有真实企业目录接入不意味着已经完成企业 SSO。** 不开放公开注册。使用 CLI 初始化管理员，由管理员受控创建普通用户、授权应用、停用及重置账号；无需建设一套大型管理员前端。

### 9.2 数据模型（逻辑表）

| 表 | 必要字段与约束 |
|---|---|
| users | id UUID、唯一规范化 login、display_name、password_hash、status、created_at、updated_at；账号不以展示名作主键 |
| sessions | token_hash 唯一、user_id、expires_at、revoked_at、locked_at、csrf_hash、created_at；服务端校验当前用户状态 |
| roles / user_roles | 最小 platform_admin / employee 角色与关联；禁止将 platform_admin 自动视为未来业务审批人 |
| apps | id、manifest JSONB、enabled、revision、created_at、updated_at；Manifest 需严格 schema 校验 |
| app_grants | user_id、app_id、allowed_capabilities、granted_by、created_at；默认无授权，唯一组合键；后续扩展角色/组织授权 |
| user_preferences | user_id 唯一、schema_version、revision、preferences JSONB、updated_at；独立用户命名空间 |
| notifications | id、user_id、source_app_id 或 system、title、body、action、created_at、read_at；按 user_id + 时间索引 |
| audit_events | id、actor_id、action、target_type、target_id、outcome、request_id、created_at、最小必要 metadata；仅追加 |
| schema_migrations | 迁移编号、checksum、applied_at；迁移有锁，已应用迁移不可改写 |

DB migrations 创建索引、FK、唯一约束、检查约束。使用 UUID、`timestamptz`、业务时间按用户/企业配置呈现（初始 Asia/Shanghai），不以浏览器时区作为业务时钟。服务端密钥与部署配置单独管理；API 运行角色无 DDL/owner 权限，迁移账号与运行账号分离。清理过期会话、通知/审计保留期需配置并遵守企业制度；不擅自承诺法定保留周期。

### 9.3 HTTP API 最小集合

| 方法与路径 | 行为 |
|---|---|
| GET `/health/live`、`/health/ready` | 进程与依赖健康；无敏感信息 |
| POST `/api/v1/auth/login` | 凭据验证、会话轮换、CSRF 初始化、审计 |
| GET `/api/v1/auth/session` | 当前会话状态、用户摘要、服务端过期时间 |
| POST `/api/v1/auth/logout` | 撤销会话，清除 Cookie；幂等 |
| POST `/api/v1/auth/lock` | 服务端锁定当前会话 |
| POST `/api/v1/auth/unlock` | 重新验证身份，轮换会话/CSRF，恢复 |
| GET `/api/v1/me/apps` | 仅返回当前用户有效授权的应用与 capabilities |
| GET `/api/v1/me/preferences` | 当前用户偏好、revision、schemaVersion |
| PUT `/api/v1/me/preferences` | 完整或明确定义的部分更新，带 revision/If-Match，冲突返回 409/412 |
| GET `/api/v1/me/notifications` | 游标分页、未读过滤 |
| PATCH `/api/v1/me/notifications/:id` | 标记已读/未读，校验归属 |
| POST `/api/v1/me/notifications` | 受控的 Host 通知创建；不得接受客户端自称其他 app/user 的授权身份；仅允许用户自提醒或 system 受控来源，App 来源按后端校验后的 app grant 记录，不作为正式业务事件 |
| POST `/api/v1/me/notifications/read-all` | 标记本人的通知已读 |
| Admin CLI 或受限 `/api/v1/admin/*` | 用户创建/停用/重置、应用目录、授权/撤销；仅平台管理员 |

所有受保护端点都从服务端会话确定用户，不信任请求中的 userId。统一响应错误 `{ error: { code, message, requestId, fieldErrors? } }`，请求参数及返回 schema、请求日志、分页限制、超时与事务明确。使用 OpenAPI 文档生成或维护契约测试；不得把 REST 类型单独复制成两套互不一致定义。健康检查不返回连接串、版本敏感配置、内部堆栈。

> SDK 通知的安全说明：浏览器内的 Host 不是可证明 App 身份的服务端信任主体，普通客户端可能伪造自用请求。V1 SDK 通知仅为当前用户的低信任 UI 消息；不得当作签署、审批、正式业务通知或向其他员工发送的证据。未来真实跨用户业务通知必须来自经过认证的 App 后端/事件源。

### 9.4 认证与浏览器安全

- 密码 Argon2id；遵守 OWASP 最低建议并实测资源消耗，支持合理长度上限、无默认账号和密码、无公开注册、统一错误提示避免账户枚举；登录/解锁限流和审计。默认会话绝对有效期 8 小时，是否启用闲置过期由配置决定；锁屏不延长绝对过期。不得以客户端本地标记代替身份验证。
- 服务端生成至少 256-bit 不透明随机会话 token，仅哈希入库。生产 Cookie 使用 `__Host-`、HttpOnly、Secure、SameSite=Lax、Path=/，不设置 Domain；本地 HTTP 开发使用明确不同名称和配置，生产启动拒绝不安全配置。登录/解锁轮换 token；密码重置、账号停用、注销及时撤销相关会话。
- 所有写请求执行精确 Origin 校验和 CSRF 策略（会话绑定的随机 token + header；login 无会话时执行 Origin 校验和严格 JSON 接受规则）。不使用宽泛 CORS 或 credentials + wildcard；API 只接受明确可信 origin。
- 使用 CSP：`default-src 'self'`、`object-src 'none'`、`base-uri 'none'`、`frame-ancestors 'none'`（System 不被任意嵌入）、`frame-src` 白名单、`connect-src` 最小化。实际 CSP 根据上游动画 inline style 需求实测调整，不默认启用 `unsafe-eval`/任意 script origin；生产静态资产自托管。App 端设置 `frame-ancestors` 允许指定 System origin。配置 HSTS（TLS 生产）、nosniff、Referrer-Policy、Permissions-Policy。
- iframe 的 sandbox 权限按受控 origin 与应用需求分配，默认只开必要脚本/表单能力；跨源可信 App 如需 `allow-same-origin` 必须明确评估；禁止默认 top navigation、popups、downloads、camera/microphone/geolocation。Host 不将其原生能力或任意 HTTP 代理暴露给 iframe。必要文件下载等未来通过受控接口实现。
- 服务端授权每次请求检查账号状态；客户端在会话失效时统一进入登录界面，清理窗口、订阅、缓存、未授权恢复描述。使用 BroadcastChannel（Web adapter）广播 logout/lock/preference revision，接收端重新向服务器确认，不信任广播身份或权限。支持无 BroadcastChannel 环境通过 visibility/focus 复查；禁止把 token 放进广播或 localStorage。
- 审计至少覆盖登录成功/失败、退出、锁定/解锁、账号状态、应用授予/撤销、目录变更；避免记录密码、CSRF、Cookie、完整敏感消息。结构化日志 requestId、错误码、耗时。权限不足与资源不存在根据资源敏感性返回 403 或 404。
- XSS：用户名称、应用标题、Widget 数据、消息均纯文本或严格受控组件；禁止未清洗 HTML、动态 eval、远程脚本及从配置构造可执行代码。限制 JSON body、RPC 大小、应用数量和通知频率。生产依赖审计，重大漏洞阻断发布或记录正式风险接受。

### 9.5 偏好、跨设备与失败语义

偏好默认结构：`theme`、`wallpaperId`、`dock`（固定项、大小、位置）、`launchpad`（排序）、`widgets`（布局）、`accessibility`（reduceMotion 等）、`windowRestore`（允许恢复的 appId、route、bounds、mode）。服务端为用户偏好的权威来源；浏览器可保存非敏感的加载缓存，但必须包含用户隔离及版本，退出清理。主题在登录前可使用单独的设备级非敏感偏好。

使用 revision + 防抖（默认 500ms）保存，失败显示未同步而不是静默丢失；多标签页冲突重新拉取并按明确策略合并或提示，不默认覆盖别人最新配置。恢复时过滤已撤销、禁用和不合法 App，重新计算窗口边界。当前阶段不提供完整离线模式：网络断开提示状态、保留已显示非敏感界面、拒绝未经验证的写操作；恢复联网重新检查会话。不能把缓存作为授权凭据。

## 10. Native Ready：为 Tauri 2 留出真正的边界

本阶段只实现 Web Runtime，不安装 Tauri CLI、Rust、移动端工具链或原生插件。Tauri 适配是将来明确的新阶段，并非 V1 隐性任务。

```ts
interface RuntimeCapabilities {
  clipboard: boolean;
  systemNotifications: boolean;
  localFilesystem: boolean;
  localProcess: boolean;
  localSandbox: boolean;
}
interface SystemRuntime {
  readonly kind: 'web' | 'desktop';
  getCapabilities(): Promise<RuntimeCapabilities>;
  storage: PreferenceCachePort;
  clipboard: ClipboardPort;
  externalLinks: ExternalLinkPort;
  notifications: DeviceNotificationPort;
  lifecycle: EnvironmentLifecyclePort;
}
```

Web 中 `localProcess/localSandbox` 必须为 false；浏览器选择文件不等同任意本地文件系统权限。当前不为未实现的文件/进程/Sandbox 生成大批空实现，只记录 ports 的演进方案。所有环境能力必须明确 `NOT_SUPPORTED`，禁止伪装成功。

迁移规则：

- Core 纯 TypeScript，Shell UI 可使用 DOM 和 React，但浏览器独有的 I/O 集中在 Runtime/Host adapter。不要为了抽象而把正常 React DOM 渲染、事件、布局测量全部包裹一遍。
- 静态资源打包自包含；路径解析使用明确 base/asset helper，API base、App origin 由环境配置，避免散布 `window.location.origin` 或硬编码内网域名。浏览器历史路由在非 HTTP host 的 fallback 需集中处理。
- 未来原生客户端本地资产 origin 与远程 API 的 Cookie、跨站限制、CORS、SSO 回调与安全存储需要重新验证，不能假定 Web 同源会话可原样移植。
- 未来通过 Tauri capabilities 限定可信窗口/来源/命令/作用域；远程业务 App 不得获得默认原生权限。高风险原生命令必须经过可信 host 授权，不能从 SDK 任意调用。
- 现在用 Playwright WebKit + Chromium 验证渲染、模糊、指针、键盘、视窗尺寸及动画降级；这只是兼容性预筛，不等于已验证 Windows WebView2、WKWebView、Linux WebKitGTK 或真实 Tauri。

未来 AI 安全边界（仅架构记录）：`System Intelligence UI → Agent Host → Sandbox Provider / LLM Gateway / Business Tool API`。Agent Host 与执行环境隔离；LLM 推理与本地执行分离。企业模型网关负责模型密钥、数据分类、允许模型和传输策略；本地 Sandbox 必须具备文件范围、网络、CPU/内存/时间、用户确认及审计，不允许把普通子进程称为安全 Sandbox。不把这些服务带入 V1。AI 入口只保留受控 Context 引用，不获取全量业务数据。

## 11. 性能、可用性与运维

### 11.1 性能基线（建议验收目标，需实测修订）

| 指标 | 初始目标及测量方式 |
|---|---|
| 桌面启动 | 在固定测试机、局域网/明确网络条件下，登录成功至桌面可交互 p95 ≤ 2.5s；冷启动、热启动分别记录 |
| 首屏资源 | 记录 JS/CSS gzip 体积与壁纸等静态资源；与 S0 比较，新增 >20% 须解释，避免为目标盲删上游质量 |
| 应用加载 | iframe 按需加载；桌面启动不加载所有业务 App；测试 app 启动至 ready p95 ≤ 2s（明确环境） |
| 窗口拖拽 | 目标接近 60fps；记录 Chrome trace 或 rAF 帧间隔，普通拖动不频繁卡顿；低性能设备可降级玻璃与动画 |
| API | 50 并发活跃用户的初始开发环境负载基准：会话/目录/偏好读取 p95 ≤ 300ms（同内网环境，排除外部服务）；记录机器配置、请求数、失败率及数据库状态；未测试不得宣称容量 |
| 生命周期 | 连续打开关闭/注销 50 次，检查监听、iframe、RPC、timer 无持续累积；保留测试证据 |

这些是工程建议，不是已实测数据或正式 SLA。登录 Argon2id 成本独立测量，不用低安全参数追逐 API 目标。

### 11.2 错误隔离与监控

- Shell ErrorBoundary 兜底；每个 App window、Widget、Overlay 有局部错误处理。App 加载超时展示重试/关闭；不能因一个 App 无响应而导致桌面崩溃。
- 跨源 iframe 的 `load` 不保证内容可用，通过 SDK ready/握手判断；记录错误类型，不用不可读的 iframe DOM 探测。
- API 请求使用 AbortController、合理重试（只对安全读/明确幂等操作）、统一 401 清理；避免重试风暴。
- 记录 build version、requestId、关键状态转换、API latency、错误率及登录失败；不接入第三方遥测默认上传企业信息。预留可替换日志接收器，当前结构化日志足够。

### 11.3 部署与恢复

- 开发：Compose PostgreSQL、Platform API、System Vite、SDK test app 独立 origin；明确端口与启动顺序；数据库迁移和管理员初始化独立命令。
- 生产：System 静态构建 + TLS proxy + API 私网 + PostgreSQL 持久卷；禁止 Vite dev server 对外、禁止 SDK fixture、禁止默认管理员密码；环境配置有 schema，缺少必要项即拒绝启动。
- 容器非 root、最小权限、固定基础镜像版本；API 数据库账号不能执行 migration；秘密由环境/秘密管理系统提供。不要提交真实 `.env`。
- 运维文档包含初始化、更新、回滚、数据库备份与恢复、用户停用、目录配置、日志定位。迁移采用向前兼容/expand-contract 思路；备份在隔离库进行恢复演练；任何不可逆迁移先有备份和批准。生产拓扑与企业网络/合规要求后续确认。
- CI：锁文件安装 → 边界检查 → lint/typecheck → unit/contract → build → DB integration → E2E → 许可证/安全检查。PR 不访问生产 secrets；Playwright trace、截图及日志脱敏保存。

## 12. 测试体系与验收矩阵

测试遵循真实行为而非实现细节，禁止通过跳过、降低断言、伪造截图或将 Mock 当作真实 API 达成验收。

| ID | 验收场景 | 证据 |
|---|---|---|
| T01 | S0 上游 commit、许可证与资产来源已确认；视觉基线可重现 | 来源清单、原版截图、构建日志 |
| T02 | fresh clone 后冻结锁文件安装、构建、测试成功 | CI + 本地命令记录 |
| T03 | Core/SDK 不依赖 React/DOM/业务 App，依赖图无环 | 边界检查 + Node 单测 |
| T04 | 未登录不能进入受保护桌面/API；真实账号成功/失败/限流 | DB integration + E2E |
| T05 | 刷新保持合法会话，过期/退出/停用后拒绝 API | E2E + HTTP tests |
| T06 | 锁屏后受保护 API 拒绝，错误密码无法解锁，正确解锁轮换会话 | E2E + API tests |
| T07 | 用户 A/B 配置与通知隔离，跨标签页退出/锁屏同步 | 两账号/两 context E2E |
| T08 | Catalog 禁用/撤销/无权限 App 不出现在 Dock/Launchpad/Spotlight，深链不可绕过 | API + E2E |
| T09 | 三入口启动同一个 App；重复点击不创建第二主窗口 | Core + E2E |
| T10 | 窗口移动、尺寸、最大化、最小化、恢复、关闭、焦点和边界正确 | Core 状态机 + E2E |
| T11 | 浏览器尺寸变化、缩放、Dock 变化后仍可访问窗口 | E2E |
| T12 | Launchpad 搜索/空态、Spotlight 中英文/键盘、Escape、焦点恢复 | E2E |
| T13 | 独立 origin 测试 App 只安装 SDK 就能握手、设置标题、订阅主题、深链与通知 | 契约 + E2E |
| T14 | 错误 origin/source/nonce/version、越权 method、超大消息、超时均拒绝 | adversarial RPC tests |
| T15 | App 导航/关闭/注销撤销端口，旧 RPC 不得修改新窗口/会话 | Core + E2E |
| T16 | 偏好真实保存、跨会话恢复、revision 冲突、请求失败显示未同步 | API + E2E |
| T17 | Widget 添加、删除、排序、恢复，错误数据隔离 | unit + E2E |
| T18 | 通知来源、已读、合法深链、跨用户越权拒绝 | API + E2E |
| T19 | App 不 ready、资源加载失败、服务失败、网络断开有受控 UI 与重试 | E2E 故障注入 |
| T20 | AI 不属于业务目录，仅系统级入口，不产生模型网络请求 | E2E + network assertion |
| T21 | 1366×768、1920×1080、1280×720、125%/150% zoom、暗色、reduced-motion | 截图、键盘、WebKit/Chromium |
| T22 | CSRF、XSS 文本、跨用户 IDOR、禁用账号、CSP/frame policy | 安全集成测试 |
| T23 | Runtime 在 Web 返回不支持原生权限；代码中无 Tauri/Rust/Agent 实现 | 边界检查 |
| T24 | 生产构建没有 test app、假账号、秘密或 Mock 业务数据 | 产物扫描与生产配置 E2E |
| T25 | 性能基线、窗口生命周期资源回收、备份恢复验证完成 | 性能报告与恢复日志 |

每项标记 `PASS / FAIL / BLOCKED / NOT RUN`，给出命令、日期、环境、证据路径、原因；不得只写“全部通过”。单元覆盖率初始目标：Core/SDK 关键模块 branches ≥80%，重点不变量和负例必须覆盖，不能用覆盖率替代安全验证。

## 13. Sprint 路线与退出条件

每个 Sprint 独立提交、实现和回归。不要提前做后续产品功能来掩盖当前阶段不足；基础契约可在当前需要时建立。以下不是日历工期承诺。

| Sprint | 主要任务 | 必须交付 / Exit Gate |
|---|---|---|
| S0 上游验证 | 下载固定版本、审阅许可/资产/依赖/关键实现、构建运行 ThanasOS，AspectOS 和 OS.js 架构映射 | `docs/upstream/*`、基线截图、ADR-001；T01，明确可复用范围，无法核验的源码不复制 |
| S1 工程基线 | pnpm/turbo、五个 packages、将可复用 ThanasOS 迁入 `apps/system`、CI、共享 tsconfig/shadcn 配置 | 原桌面仍运行；T02、T03 初版；无假业务数据进入生产构建；保留原许可证 |
| S2 Headless Core | 拆分 MacOSContext，应用目录、实例、窗口状态机、焦点、事件及 React bindings；Shell 逐模块接入 | Dock/Launchpad/Window 使用统一 Core；T09、T10、T11 的 Core 测试与 UI 回归；删除旧重复权威状态 |
| S3 真实平台服务 | Fastify/PostgreSQL migrations、CLI 初始化、认证、会话、目录、授权、偏好、审计；Web Runtime、服务生命周期 | 真实登录及退出、无默认密码、默认拒绝、API 安全测试；T04–T08、T16、T22 的相关部分；生产模式禁止演示认证 |
| S4 System Shell 产品化 | 登录/锁屏、桌面、Menu Bar、Dock/Launchpad、系统设置、主题、Control Center、Spotlight；清理无关仿真功能 | 真实用户配置、授权应用目录与系统操作；T08、T11、T12、T16、T21；视觉与 S0 对比 |
| S5 SDK + Host | schema、Manifest、独立 iframe、握手/RPC、深链、主题/标题/关闭、故障隔离；独立 origin 示例 | 仅用 SDK 的独立应用正常接入；T13–T15、T19；外部 App 开发文档与权限矩阵 |
| S6 Widgets / Notifications | 系统 Widget、标准数据 renderer、布局、通知持久化、受控测试 provider、AI 占位 | T17、T18、T20；未开放能力明确，不虚构业务待办；无模型请求 |
| S7 系统验收与交付 | 完整回归、依赖和许可审查、CSP、安全负例、性能、WebKit、生产配置、部署/备份恢复 | T01–T25 状态记录；`docs/sprints/S7-validation.md`、release checklist、部署及 SDK 文档；未通过项目明确标记，不宣称生产就绪 |

### 13.1 每阶段的工作输出格式

`docs/sprints/Sx-plan.md` 记录范围、前置条件、实现任务、目标文件、测试与退出门槛；`Sx-validation.md` 记录 commit、实际改动、命令、结果、截图/trace、偏差、风险、未完成事项。`docs/progress.md` 汇总完成情况及下一步。架构或协议变更须更新 ADR 与 plan 版本，不能静默漂移。

建议 Git 提交按功能闭环，例如 `feat(core): introduce window lifecycle`，不使用 force push；保留上游历史/来源信息。通过明确的集成负责人解决冲突。每个 Sprint 至少有一条可运行的用户路径，而不仅是新增目录或接口。

### 13.2 关键 ADR 清单

- ADR-001：上游选择、固定 commit、许可证与复用矩阵；ThanasOS 主底座，AspectOS/OS.js 参考。
- ADR-002：Monorepo 与五个核心 packages、公开 exports、依赖边界。
- ADR-003：单权威 Store、应用/窗口生命周期、持久化语义。
- ADR-004：应用宿主选择（独立 origin iframe）、CSP、信任边界与未来 SSO。
- ADR-005：真实身份与会话策略、锁屏、账号管理方式。
- ADR-006：SDK 协议版本、消息校验、capabilities、深链接。
- ADR-007：shadcn/ThanasOS 自研组件政策、资产与 tokens。
- ADR-008：Web Runtime、Tauri 未来迁移限制。
- ADR-009：Widget 数据协议、通知低信任来源、未来 Production Management 待办聚合。
- ADR-010：部署、性能基准、数据恢复、安全验收。

## 14. 最终交付物与 Definition of Done

### 14.1 文件及产品交付

- 可运行的 Web System、真实 Platform API、PostgreSQL migrations、独立构建的 SDK 与测试应用。
- `README.md`、`AGENTS.md`、`plan.md`、上游来源/第三方许可证、架构及 ADR、设计规范、SDK 接入指南、权限与 threat model、部署和恢复文档。
- 可复现的单元、集成、契约、E2E 与视觉回归；性能与安全测试报告；明确的未通过项和已知限制。
- 一套可验证的部署配置及无敏感信息的 `.env.example`；无生产默认账号、无开发 fixtures。

### 14.2 最终演示路径

1. fresh clone，安装依赖、启动 PostgreSQL、执行 migration、初始化管理员并创建一个测试员工。
2. 用户使用真实凭据登录，显示个人桌面；修改主题、壁纸、Dock 或 Widget 布局，刷新/重新登录后恢复。
3. 管理员在测试环境注册并授权独立 origin SDK 应用。员工从 Dock、Launchpad 或 Spotlight 启动同一个应用实例。
4. 进行拖拽、最大化、最小化、恢复和关闭；SDK 控制本窗口标题、响应主题、接收深链、发送自用通知，Host 不暴露其他窗口或敏感能力。
5. 模拟 App 加载失败和无权限消息，桌面保持正常；撤销应用授权后入口及实例消失；用户 B 看不到用户 A 的配置和通知。
6. 点击 AI 入口，只出现明确未开放的系统面板；锁屏/解锁、退出及会话过期行为真实，敏感状态清理。
7. 在生产配置下确认测试应用、Mock 和测试账号不会被自动注册或部署；系统没有业务 App 时可用。

### 14.3 下一阶段交接（不在 V1 实施）

System 验收后再迁入 Production Management；保留原仓库、PRD、测试与业务实现。先通过 SDK 接入独立 App，再调整默认入口从 `/workbench` 到 `/projects`，将 Workbench 摘要、待办、计划节点、最近访问项目转换为受授权的数据 provider。Production Management 后端继续承担项目权限与业务规则，公共认证采用后续确认的 SSO/身份交换方式；不复制 Production Management 的 Store 或 Mock 到 System，不把桌面权限当作项目权限。Production Management 项目浏览器、专业工作空间、Inspector、Task Studio 属于下一阶段业务设计任务。

## 15. 风险、未决事项与禁止提前承诺

| 风险/未决项 | 处理方式 |
|---|---|
| ThanasOS 代码及资产许可不明或实际组件与预期不符 | S0 固定 commit 核查；缺失则自研替代，保留视觉基线；禁止未经许可复制 |
| AspectOS 成熟度或许可证不足 | 只参考架构，必要时独立实现；不默认依赖 npm 或复制代码 |
| 直接迁移 ThanasOS 导致交互退化 | 增量替换、每阶段截图与操作回归，保持唯一窗口状态源 |
| 现有企业身份系统未知 | V1 本地真实账号；实际 IdP、组织结构、SSO 在企业提供资料后确认 |
| 未来跨源业务 App 与 SSO 复杂性 | SDK 和 API 身份分离；独立 origin 测试；不得透传 token 或宣称已完成企业 SSO |
| iframe 并非绝对安全边界 | 精确 origin/权限/CSP；同源只用于可信内部；不接受任意远程代码 |
| Tauri 与浏览器差异 | 当前仅做结构与 WebKit 兼容预检；真实 Tauri、Sandbox 与跨平台验证单列阶段 |
| 多 App 数量增长和 Widget 并发 | 懒加载、统一请求生命周期、限流与缓存；不预先建设复杂调度系统 |
| 正式企业安全、备份、容量指标尚未签认 | 使用本文建议基线，实际生产发布须完成企业验收；不得把开发测试当作生产认证 |
| 视觉目标与企业可访问性冲突 | 保留 macOS 设计语言，必要时降低透明度、提供键盘替代与高对比 fallback |

## 16. 参考资料（S0 复核并固定版本）

- ThanasOS：https://github.com/Thanas-R/Thanas-OS — 视觉与交互来源；具体源码及许可由 S0 核实。
- AspectOS：https://github.com/wdzierson/aspect-os — Headless Core 分层参考。
- OS.js 架构：https://manual.os-js.org/resource/overview/；Service Provider：https://manual.os-js.org/guide/provider/ — 服务注册与依赖生命周期。
- shadcn monorepo：https://ui.shadcn.com/docs/monorepo；package imports：https://ui.shadcn.com/docs/package-imports — 共享组件与 workspace 导入。
- Tauri 2 安全：https://v2.tauri.app/security/；Capabilities：https://v2.tauri.app/security/capabilities/；CSP：https://v2.tauri.app/security/csp/ — 后续原生信任边界。
- MDN postMessage：https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage；iframe：https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe；同源策略：https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy — App Host 通信与隔离。
- pnpm workspace：https://pnpm.io/workspaces；Turborepo：https://turborepo.dev/docs — Monorepo 工程。
- OWASP Cheat Sheet Series：https://cheatsheetseries.owasp.org/ — 密码存储、Session、CSRF、XSS 等安全基线。
- FDC3：https://fdc3.finos.org/ — 后续跨应用上下文与 Intent 参考，非 V1 强制标准。
- Production Management（私有项目）：https://github.com/Inupedia/swhi-production-management — 后续接入对象；本阶段不迁移、不修改。

---

**执行目标**：交付一个有真实登录、完整 macOS 风格桌面、独立 Core、轻量 Services、可版本化 SDK、真实持久化和安全接入能力的 Web System。它不依赖任何具体业务 App，不依赖未来 AI 或原生客户端，也不需要通过引入一堆组件库来维持外观。以可运行、可验证的系统为最终成果，而不是以代码行数、目录数量、截图或架构概念数量作为完成依据。
