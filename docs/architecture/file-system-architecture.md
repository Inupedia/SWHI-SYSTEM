# SWHI 文件系统（File System）产品与双端底层架构方案

> **定位**：面向 SWHI System / InupediaOS 的新一代独立「文件系统」应用（`filesystem.workspace`）产品设计与底层架构总纲。  
> **参考主源**：产品交互与内核设计主要参考 `filessysdemo/Arke`（Rust/GPUI 高性能文件管理器）；企业存储与安全基线充分吸收本项目 `apps/files`、`services/file-api` 及 `services/file-preview` 的实机加固经验。  
> **运行形态**：**B/S 网页端（Web First）+ C/S 本地桌面端（Native Ready）** 双态一体，共用同一套 React UI、同一套纯 TypeScript 无头内核与强类型运行时端口。  
> **视觉基准**：严格遵循根目录 [`DESIGN.md`](../../DESIGN.md)（v2.3 · macOS 26 Liquid Glass）、[`PRODUCT.md`](../../PRODUCT.md) 与 [`docs/design/design-system.md`](../design/design-system.md)，**结构与效率学 Arke，材质与语言守 InupediaOS**。  
> **关联决策**：[`ADR-022`](../adr/ADR-022-file-system-app-and-independent-vfs.md)、[`ADR-008`](../adr/ADR-008-web-runtime-and-native-boundary.md)、[`ADR-011`](../adr/ADR-011-cross-app-trusted-identity-and-production-auth.md)、[`ADR-012`](../adr/ADR-012-widget-registry-and-todo-provider-boundary.md)、[`ADR-013`](../adr/ADR-013-resource-and-vfs-architecture.md)、[`ADR-014`](../adr/ADR-014-files-access-and-lifecycle.md)、[`ADR-015`](../adr/ADR-015-platform-theme-system.md)。  
> **分期实施**：[`docs/sprints/FS-plan.md`](../sprints/FS-plan.md)（S1 压缩最小原语集；S3 为 core 抽取后的增量能力；本地写/删 → FS-N2）。

---

## 1. 产品定位与演进边界

### 1.1 为什么新建独立「文件系统」App

现有 `apps/files`（`files.workspace`）与 `services/file-api`（`swhi_files`）已经完成了第一代企业文件底座闭环（F01–F07 与 H01 加固），验证了托管空间、企业 NAS 只读挂载、断点续传、共享授权与工程预览等能力。但面向水利工程企业高频多目录对比、大目录不卡顿浏览、跨应用文件流转以及未来 **B/S 网页 + C/S 本地桌面** 双端协同的长期演进，存在四类结构性诉求：

1. **多任务文件操作效率不足**：单窗格、单路径浏览在图纸比对、跨空间归档、多批成果核对等工程高频场景下需要频繁来回跳转，缺少 Arke 式的竖排标签页、命名工作区（Saved Workspaces）、单标签左右双窗格（Split View + 文件夹差异比对）与跨目录暂存架（Shelf）。
2. **渲染与状态耦合，难以支撑双端与万级目录**：现有前端目录列表、导航、选择、过滤逻辑直接散落在 React Hooks 中，缺少类似 `arke-core` 的独立无头内核（`DirModel` + `Gen` 代次取消 + `Delta` 增量补丁 + 成本熔断重扫），无法直接复用到 C/S 桌面端并保证十万级目录与离线共享场景下的零阻塞体验。
3. **跨应用使用文件尚未形成统一协议闭环**：生产项目管理（`apps/production-management`）、未来消息（Message）、知识库（Knowledge）、GIS 与 App Factory 生成应用在「选文件/选目录、另存为/导出、就地快览、版本锁定、定位原件」等场景仍缺少标准化的宿主中介 SDK 契约与 `@swhi/system-ui` 共享引用组件。
4. **独立演进且统一 ResourceRef 权威域**：新建独立前端 `apps/file-system`（`filesystem.workspace`）与面向新 App 的后端入口 `services/filesystem-api`；**禁止**从零再建第二套互不相通的文件身份空间。将既有 `services/file-api` 可复用能力抽取为共享 **`@swhi/file-service-core`**，`file-api` / `filesystem-api` 均为薄 Facade，共享节点身份、版本与 ACL，确保既有线上服务可渐进收敛、跨应用 `resourceId` 单一真相源。

### 1.2 核心设计信条（融合 Arke 哲学与 SWHI 红线）

| 原则 | Arke 原型启示 | SWHI System 落地约束 |
|---|---|---|
| **永不阻塞主线程** | 列目录、排序、缩略图、搜索、文件操作全部离主线程；离线共享秒级快速失败并保留最近缓存 | 无头内核支持流式快照 + `Gen` 代次淘汰 + `Delta` 批量阈值熔断；重计算进 Web Worker（B/S）或原生后台线程池（C/S）；网络存储探测超时即快速回退 `cached` 视图 |
| **一套核心，双端诚实** | `arke-core` 平台无关，`arke-platform` 封装 OS 差异，未移植平台诚实返回 unsupported | `packages/file-system-core` 零 DOM/OS 依赖；通过 `FsRuntimeCapabilities` 诚实协商 B/S 与 C/S 能力，不支持能力返回 `NOT_SUPPORTED`，严禁伪造原生行为 |
| **结构学 Arke，视觉守本系统** | 竖排标签、双窗格、瓷贴收藏、照片瀑布流、顶部 4 键右键菜单、命令面板、布局编辑器 | 100% 使用 `@swhi/system-ui` 与 `--swhi-*` DTCG Token，严格遵循 macOS 26 Liquid Glass 双层材质、语义排印、三材质、高对比度与去教学化文案 |
| **资源中心，跨应用零冗余拷贝** | 统一外部 JSON 集成接口（`integration.md`），禁止外部静默删改文件 | 严格遵循 `ResourceRef` 单一真相源，跨应用 SDK 通道严禁传二进制大载荷；支持版本锁定、逐请求 ACL 复核与宿主中介 Intent 路由 |
| **安全默认拒绝（Default Deny）** | 绝不以管理员权限自启，Shell 扩展/解码器隔离在子进程，不注入其他程序 | 遵循 ADR-011 票据认证、逐请求与长流每 5 秒会话复核、锁屏即刻冻结、Origin+CSRF 校验、纯文本渲染、隔离预览容器/子进程 |
| **引用优先，上传显式** | （案序工作台：linked folder + optional library copy） | 本地默认引用/书签；上传、本地磁盘删除均需显式确认；企业 trash 不得副作用删除本地原件；路径/FSA handle 永不作为跨应用身份 |
| **AGPL 洁净室** | Arke 为 AGPL-3.0 开源实现 | 仅借鉴行为与交互清单；禁止复制 Arke 源码/schema/协议/资源进入本仓或生产依赖 |

> **Arke 许可声明**：`filessysdemo/Arke`（Koimsurai/Arke）采用 AGPL-3.0。本方案仅作洁净室产品与性能参考；实现必须为自有 TypeScript/Fastify/PostgreSQL 代码。详见 [ADR-022](../adr/ADR-022-file-system-app-and-independent-vfs.md) §决策 2。

---

## 2. 总体双端架构（B/S 网页端 + C/S 本地桌面端）

### 2.1 分层全景图

```mermaid
flowchart TB
    subgraph desktopHost [InupediaOS Desktop Host]
        SystemShell["apps/system (:3080 · HostRpcBridge + Intent Router)"]
        PlatformApi["services/platform-api (:3001 · Auth / Catalog / Grants)"]
    end

    subgraph otherApps [Other Business Apps · Consumers]
        Production ManagementApp["apps/production-management (Production Management)"]
        FactoryApp["apps/app-factory & Generated Apps"]
        FutureApps["Future Apps (Message / Knowledge / GIS)"]
    end

    subgraph sharedCore [Shared File System Frontend & Headless Core]
        FsApp["apps/file-system (:3086 · filesystem.workspace)"]
        SystemUI["packages/system-ui (macOS 26 UI · S1 min + S4/S5 incremental)"]
        FsCore["packages/file-system-core (Headless TS Kernel)"]
        FsContracts["packages/file-system-contracts (VFS / Search / Journal / Queue / Ports)"]
        SysContracts["packages/system-contracts (ResourceRef / AppManifest / Resource RPC)"]
        SysSdk["packages/system-sdk + system-theme-adapters"]
    end

    subgraph bsRuntime [B/S Web Runtime · Web First]
        WebRuntime["packages/file-system-runtime (Web + BrowserLocal adapters)"]
        FsApiFacade["services/filesystem-api (:3005 · Thin Facade)"]
        FileApiFacade["services/file-api (:3003 · Thin Facade · transitional)"]
        FileServiceCore["@swhi/file-service-core (Shared ACL / VFS / Upload / Version / Journal)"]
        FsDb[(PostgreSQL 16 · Unified Resource Authority)]
        FsIndex["Search Index + Journal SSE Changed/CaughtUp/Lost/Disconnected"]
        FsAdapters["Backend Adapters (Managed / NAS / SMB / Synology / SFTP / WebDAV)"]
        PreviewWorker["Isolated Preview Service (Office / CAD / BIM / Thumbnails)"]
    end

    subgraph csRuntime [C/S Native · ADR-008 · Out-of-repo Shell or Companion]
        NativeShell["Desktop Shell or Signed Companion Daemon"]
        NativeAdapter["NativeRuntimeAdapter (Scoped Grants · Typed IPC)"]
        NativeFs["Grant-scoped Local FS + OS Watcher"]
        NativeIndex["Optional Local Indexer"]
        IsolatedHost["Isolated Subprocess Hosts"]
    end

    otherApps -. "client.resource.* IntentSession · Zero Binary · le 64KiB" .-> SystemShell
    SystemShell -. "Non-singleton Picker / Preview / Open / Reveal" .-> FsApp
    SystemShell -. "Launch Ticket (ADR-011)" .-> FsApp

    FsApp --> SystemUI
    FsApp --> FsCore
    FsApp --> SysSdk
    FsCore --> FsContracts
    FsContracts --> SysContracts

    FsCore -. "FsRuntimePorts (B/S enterprise + FSA local)" .-> WebRuntime
    WebRuntime -->|"HTTP Range 206 + SSE + Resumable Upload"| FsApiFacade
    FsApiFacade --> FileServiceCore
    FileApiFacade --> FileServiceCore
    SystemShell -. "Launch Ticket for legacy files.workspace" .-> FileApiFacade
    FileServiceCore -->|"Redeem & Verify Session"| PlatformApi
    FileServiceCore --> FsDb
    FileServiceCore --> FsIndex
    FileServiceCore --> FsAdapters
    FileServiceCore -. "Unix Socket" .-> PreviewWorker

    NativeShell --> FsApp
    FsCore -. "FsRuntimePorts (C/S)" .-> NativeAdapter
    NativeAdapter --> NativeFs
    NativeAdapter --> NativeIndex
    NativeAdapter --> IsolatedHost
    NativeAdapter -->|"Enterprise Spaces & Auth"| FsApiFacade
```

### 2.2 Workspace 包规划与严格依赖边界（DAG）

严格满足 `AGENTS.md` §2 与 [`scripts/check-boundaries.mjs`](../../scripts/check-boundaries.mjs) 的无环 DAG 与无头纯净约束：

| 包 / 服务 | 路径 | 职责 | 允许依赖的 Workspace 包 | 纯净性红线 |
|---|---|---|---|---|
| `@swhi/file-system-contracts` | `packages/file-system-contracts` | VFS 节点、存储源、搜索 AST、Change Journal、操作队列、双端端口契约与 Zod Schema | `@swhi/system-contracts` | 零 React / DOM / Node / HTTP |
| `@swhi/file-system-core` | `packages/file-system-core` | 对标 `arke-core`：无头状态机、目录模型、排序分组、搜索语法解析、双窗格比对、标签工作区、暂存架、操作队列、视图记忆 | `@swhi/system-contracts`、`@swhi/file-system-contracts` | 零 React / DOM / `localStorage` / `fetch` / OS API；纯 Node 可测 |
| `@swhi/file-system-runtime` | `packages/file-system-runtime` | 运行时端口实现：`web/`（HTTP + SSE + Browser Local FS）与 `native-contract/`（C/S IPC 客户端适配契约） | `@swhi/system-contracts`、`@swhi/file-system-contracts` | B/S 阶段不含任何 Rust / Tauri 依赖 |
| `@swhi/system-ui`（增量扩展） | `packages/system-ui` | 按 [`FS-plan`](../sprints/FS-plan.md)：**S1 最小原语集**先准入，瀑布流/Miller/布局编辑器等 **S4/S5 增量**；含跨应用文件引用组件 | 维持现有白名单 | 严禁依赖 Core / SDK / 业务域 |
| `@swhi/file-system` | `apps/file-system` | 独立 Origin 前端应用（`filesystem.workspace`，生产 `:3086` / 开发 `:5177`），同时作为 C/S 桌面壳的渲染前端 | `@swhi/system-contracts`、`@swhi/system-sdk`、`@swhi/system-theme-adapters`、`@swhi/system-ui`、`@swhi/file-system-contracts`、`@swhi/file-system-core`、`@swhi/file-system-runtime` | 纳入 `FIRST_PARTY_UI_APPS`；禁止直接引入 Radix / Lucide / Motion / Sonner 等第三方 UI 库 |
| `@swhi/file-service-core` | `packages/file-service-core`（或 `services/file-service-core`） | 共享企业文件内核：存储适配、ACL、节点/版本、上传会话、Range 流、Journal、检索索引、审计；**ResourceRef 权威实现** | `@swhi/system-contracts`、`@swhi/file-system-contracts`（类型） | 零 React；无 HTTP 路由装配；可被多 Facade 复用 |
| `@swhi/filesystem-api` | `services/filesystem-api` | 面向 `filesystem.workspace` 的薄 Facade（`:3005`）：Launch Ticket、路由、SSE、产品扩展 API | `@swhi/system-contracts`、`@swhi/file-system-contracts`、`@swhi/file-service-core` | 严禁引入任何前端包或 React |
| （既有）`@swhi/file-api` | `services/file-api` | 面向 `files.workspace` 的薄 Facade（`:3003`）；逐步改为调用同一 `file-service-core` | `@swhi/system-contracts`、`@swhi/file-service-core` | 过渡期保持对外 API 兼容 |

> **隔离与统一**：前端 `apps/file-system` 与 `apps/files` **互不引用源码**；后端通过共享 `file-service-core` 统一 `resourceId` / ACL / 版本语义。禁止并行维护两套互不相通的节点身份表作为长期态；schema 可渐进迁移，但跨应用解析必须收敛到单一权威域。

---

## 3. Arke 参考能力与双端映射矩阵

基于对 `filessysdemo/Arke`（`crates/core`、`crates/app`、`crates/ui`、`crates/remote`、`crates/indexd`、`docs/*.md`）的源码与文档调研，逐项制定在 SWHI System B/S 与 C/S 下的转化策略：

| 维度 | Arke 标杆能力 | B/S 网页端方案（Phase FS-S0~S6） | C/S 本地桌面端方案（Phase FS-N1~N3） |
|---|---|---|---|
| **核心目录模型** | `DirModel` + `Gen` 代次取消 + `Delta` 补丁 + 成本熔断（`MAX_INLINE_DELTA_COST`） | 在 `packages/file-system-core` 原样落地；排序/过滤大集合在 Web Worker 中运行 | 完全复用 `packages/file-system-core`；本地目录流式分页推送增量快照 |
| **实时变更感知** | OS watch + journal；事件含 `Changed` / `CaughtUp` / `Lost` / `Disconnected` | 服务端 `journal_seq` + SSE；客户端协议**必须**处理 `CaughtUp`（追上）、`Lost`（游标失效→整树重扫）、`Disconnected`（可续订）；失焦 `recheck` | Native OS watch（建议 80–150ms 去抖，对齐案序约 400ms 批量刷新策略可配置）+ 企业 SSE |
| **瞬时全局搜索** | 语法检索 + **Frecency**（频率×近因）+ 模糊/拼音 | `SearchQueryParser` + `pg_trgm`/拼音 + **Frecency 排序信号** + 文件名模糊；`content:` 强制超时/命中上限/MIME 白名单/单对象提取字节上限；ACL 不可旁路 | 企业索引 + 可选本机索引合并；同一 Frecency/模糊策略 |
| **网络存储与快速失败** | `NetProbe` + `cached` + SMB/SFTP/WebDAV | `FsBackendAdapter` + **NetProbe**（如 1500ms）超时快退 + `cached` 快照；禁止探针阻塞整进程 | 服务端挂载 + 本机映射盘；离线秒级提示 |
| **归档安全** | 压缩包浏览/解压 | ZIP/7z/tar：**zip-slip** 路径校验、条目数/总大小/单文件上限、拒绝符号链接逃逸；与操作队列 `Heavy` 任务联动 | 同左；本机解压仍走隔离队列 |
| **多任务标签与工作区** | 竖排标签（Arc/Arke 风格）、固定标签、命名工作区（Saved Workspaces）、关闭恢复 | `TabWorkspaceStore` 状态持久化至用户服务端偏好（企业路径）+ 本地非敏感快照 | 同套状态机，支持同时保存「企业空间标签 + 本机磁盘标签」混合工作区与多窗口会话恢复 |
| **双窗格与文件夹比对** | 单标签 Split View（左右独立 Pane Bar）+ 同步浏览 + 纯内存比对（`Unique/Newer/Older/Differs`，2s 容差） | `SplitPane` + `FolderCompare` 纯函数，支持两个企业目录、企业 vs NAS、或企业 vs 浏览器本地目录比对 | 额外支持「本机磁盘 ↔ 企业托管空间/NAS」左右直连比对与 `Alt+C` / `Alt+M` 跨端拷贝移动 |
| **暂存架（Shelf）** | 跨目录收集文件暂存引用（上限 2000 项），统一复制/移动到目标处，自动探测失效项 | `ShelfStore` 存 `ResourceRef` 列表（持久化至 `filesystem-api` 用户暂存表），支持跨应用将文件加入暂存架 | 同套模型，同时容纳本机路径与企业 `ResourceRef`，支持一次性批量落盘或拖出到外部应用 |
| **五种专业视图** | Details / List / Icons / Columns / Photos | **目标**支持全部 5 种；分期上：S4 先落地 Details/List/Icons 主路径，Columns（Miller）与 Photos 瀑布流随 S4/S5 组件增量准入；均经 `@tanstack/react-virtual` + `@swhi/system-ui`；目录视图记忆向上继承 | 100% 复用同一套前端视图组件 |
| **操作队列与撤销** | `op_queue` 按盘/路径锁（`Light`/`Heavy`/`Sized`）、单任务暂停/继续、批量冲突弹窗、Undo/Redo | 服务端与客户端协同操作队列（传输/复制/移动/归档/解压），断点续传短事务释放 DB 连接；删除进回收站提供 Undo Toast 与批量重名冲突统一决策 | 本机磁盘操作由原生队列按物理卷调度并发与小文件多线程拷贝；企业操作沿用服务端队列 |
| **预览与 Quick Look** | 空格 Quick Look（图片/RAW/PDF/Office/Markdown/代码/压缩包/音视频）+ 独立解码子进程 | 继承并升级 `apps/files` 的 Range PDF、工程 CAD/BIM、工作表、图片连续浏览、文本/Markdown/代码/压缩包与隔离 Office 转换服务；补充底部键盘提示与页数切换 | 同套 Quick Look 界面；本机大视频/RAW/系统缩略图由隔离 `thumb-host` / `video-host` 子进程解码，崩溃不影响主程序 |
| **本地文件访问** | 本机物理盘、卷容量、回收站、Open With、BitLocker、USB 设备 | 诚实降级为浏览器 File System Access API（`showDirectoryPicker`）+ `webkitdirectory` 兼容模式，原件不自动上传 | 完整释放 C/S 原生能力：物理卷列表、实时容量、系统回收站、默认关联程序打开与原生拖出 |
| **外部系统集成** | `integration.md`（统一 JSON 协议，禁止外部静默删改） | 升级为 **SWHI Host-Mediated Resource Intent Router**（`@swhi/system-sdk` 的 `client.resource.*`），供 Production Management/Message/Knowledge 等应用安全消费 | 同一套 SDK 接口 + 本机签名 IPC 通道，绝不向其他程序注入 DLL 或劫持系统全局对话框 |

---

## 4. 无头纯内核设计（`packages/file-system-core`）

对标 `arke-core`，`packages/file-system-core` 使用纯 TypeScript + `zustand/vanilla`（零 React/DOM/HTTP 依赖），作为 B/S 与 C/S 共同的大脑。

### 4.1 模块清单与核心数据结构

1. **`dir-model.ts`（目录快照与增量引擎）**：
   - `DirModel` 持有 `locationKey`、`generation: number`（单调 `Gen`）、`entries: readonly FsEntry[]`、`sortedBy: SortSpec`、`complete: boolean`、`cached: boolean`（网络离线快照标记）、`version: number`、`pendingDeltas: DirDelta[]`。
   - 借鉴 `arke-core/src/model.rs`：当未完成流式加载时收到的 `Delta` 先进 `pendingDeltas`；加载完成后按顺序合并；若单批 `Delta` 估算比较成本超过 `MAX_INLINE_DELTA_COST`（如单次超 500 项或成本超阈值），返回 `NeedsRescan` 交由后台 Worker / 服务端重新拉取快照，防止主线程掉帧。
   - **代次淘汰（Generation Guard）**：每次导航递增 `Gen`；所有过期的异步响应、分页返回、排序结果与缩略图回调在提交前比对 `generation`，不一致即静默丢弃。
2. **`selection.ts`（键盘游标与非连续多选）**：
   - 区分 `cursorId`（键盘焦点行，渲染 `signal_line` 风格焦点框）与 `selectedIds: ReadonlySet<string>`、`anchorId`（Shift 范围选择锚点）和单调递增 `revision: number`（避免大列表每次渲染做深比较）。
   - 支持 `Ctrl+方向键` 仅移动游标、`Ctrl+Space` / `Ctrl+Alt+Space` 切换当前游标选中（兼容中文输入法）、`Invert Selection` 反选。
3. **`sort-group.ts`（自然排序、拼音分组与文件夹策略）**：
   - 支持主/次多列排序（名称、修改时间、大小、类型、扩展名、相关性、标签）、文件夹位置策略（`always_first` / `before_files` / `mixed`）、分组折叠（按日期段今天/本周/本月/今年/更早、大小分桶、类型、首字母/拼音首字母）。
4. **`search-query.ts`（Arke 风格统一检索语法解析器）**：
   - 将用户输入实时解析为结构化 AST（`SearchQueryAst`）与前端词元胶囊（`FilterToken[]`）：
     - `type:`（`folder` / `document` / `image` / `audio` / `video` / `archive` / `code` / `cad` / `bim`）
     - `ext:` 或 `*.`（如 `ext:pdf;dwg`、`*.ifc`）
     - `size:`（`size:>10mb`、`size:1mb..50mb`、`size:large`）
     - `dm:`（`dm:today`、`dm:7d`、`dm:2026-11`、`dm:>2026-01-01`，同步支持中文关键字 `今天`/`本周`/`本月`）
     - `file:` / `folder:`、`tag:`、`owner:`、`folder/name` 路径限定、`'exact` 精确匹配、`content:"关键词"` 正文检索（服务端强制超时、命中上限、可索引 MIME 白名单与单对象提取字节上限）。
   - 结果排序默认叠加 **Frecency**（访问频率 × 近因），并支持文件名模糊 / 拼音匹配；空关键词但带筛选条件时默认按最新修改时间排序。
   - 支持在「当前目录 / 当前目录及子目录 / 全部已授权空间（C/S 含本机磁盘）」三种作用域切换。
5. **`compare.ts`（双窗格纯内存文件夹比对）**：
   - 借鉴 `arke-core/src/compare.rs`：直接消费左右窗格已加载的 `FsEntry[]`，不额外触发 I/O；名称比对忽略大小写差异，保留 `TIME_TOLERANCE_MS = 2000`（兼容 FAT/exFAT/SMB 时间戳步进），输出 `Unique` / `Newer` / `Older` / `Differs` 标记。
6. **`tabs-workspaces.ts`（多标签、双窗格与命名工作区）**：
   - 数据模型：`WorkspaceState -> tabs[] -> { id, title, pinned, split: { enabled, ratio, syncBrowsing, compareActive, activePane: 'left' | 'right' }, panes: [PaneState, PaneState?] }`。
   - 支持关闭标签撤销栈（`Ctrl+Shift+T`）、固定标签保护、保存/切换命名工作区（如「汛前检查资料」「施工图归档」，切换工作区时保留已固定标签）。
7. **`shelf.ts`（暂存架）**：
   - 最多保留 2000 条引用（超出淘汰最旧），存储 `{ ref?: ResourceRef, sourceKind: 'enterprise' | 'local_browser' | 'local_native', fingerprint?: ContentFingerprint, bindingId?: string, addedAt, status: 'ok' | 'missing' | 'forbidden' }`。
   - 企业项必须带 `ResourceRef`；本地项可在上传前仅持有 `fingerprint` + 本地授权根内的相对定位提示（**不对不可信业务 App 暴露绝对路径 / handle**）。
   - 移动成功后自动移出暂存架，复制后保留；支持 `missing` 后的指纹重绑事件供项目管理消费。
8. **`op-queue.ts`（操作队列、冲突决策与撤销栈）**：
   - 任务分级：`Light`（重命名、回收站、同存储池移动）、`Heavy`（大文件/跨存储池复制与上传下载）、`Sized`（待估算大小）；同资源路径冲突必须串行，同存储池 `Heavy` 任务受并发槽限制，绝不阻塞 `Light` 操作。
   - 支持单任务暂停/继续/取消、重名冲突集中决策模型（逐项或一键全选 `KeepBoth` / `Replace` / `Skip`）与可撤销操作栈（`Ctrl+Z` / `Ctrl+Y`）。
9. **`folder-views.ts` & `typeahead.ts`**：
   - 每个目录记住视图模式、排序、分组、Details 列显隐与列宽；未配置的目录自动向上继承最近已配置父目录的视图规则。
   - `TypeAhead` 支持英文前缀与中文拼音首字母键入跳转（含 IME 组合态防误触）。

### 4.2 双端运行时端口契约（`packages/file-system-contracts/src/ports.ts`）

严格承接 [`packages/system-runtime/src/ports.ts`](../../packages/system-runtime/src/ports.ts) 的端口与能力协商范式：

```ts
export interface FsRuntimeCapabilities {
  readonly runtimeKind: 'web' | 'desktop';
  readonly enterpriseSpaces: boolean;
  readonly localDisks: boolean;          // B/S: false, C/S: true
  readonly browserLocalPicker: boolean;  // B/S: true,  C/S: false
  readonly realtimeFsWatch: boolean;     // B/S: SSE on enterprise, C/S: OS watcher + SSE
  readonly localMftIndex: boolean;       // B/S: false, C/S: optional native-indexd
  readonly nativeRecycleBin: boolean;    // B/S: false, C/S: true
  readonly openWithNativeApp: boolean;   // B/S: false, C/S: true
  readonly nativeDragOut: boolean;       // B/S: false, C/S: true
}

export interface FsRuntimePorts {
  getCapabilities(): Promise<FsRuntimeCapabilities>;
  provider: FsProviderPort;        // 空间/卷列举、目录流式分页、元数据、属性与空间统计
  search: SearchIndexPort;         // 统一 SearchQueryAst 检索（企业 + C/S 本机合并）
  watcher: WatcherPort;            // SSE Journal（Changed/CaughtUp/Lost/Disconnected）/ C/S OS watch / 失焦 recheck
  operations: FileOperationsPort;  // 增删改移复、分层删除、断点续传、流式下载、安全 ZIP、撤销
  preview: PreviewPort;            // Range 流式读取、Office/CAD 转换（仅企业已授权对象）、缩略图
  shell: ShellActionPort;          // 剪贴板、打印、C/S 原生打开/定位（Web 抛出 NOT_SUPPORTED）
  localGrants?: LocalGrantPort;    // B/S FSA / C/S Companion 目录级授权（可选端口）
}
```

---

## 5. B/S 与 C/S 双端落地架构

### 5.1 B/S 后端：共享 `file-service-core` + 薄 Facade

- **共享内核（`@swhi/file-service-core`）**：沉淀存储适配、空间/成员 ACL、目录树与不可变版本、上传会话、Range 流、`fs_change_journal`、检索索引、审计、内部 `resolve`/`pin`/`stream-grant`。此为 **ResourceRef 权威实现**。
- **薄 Facade**：
  - `services/filesystem-api`（`:3005`）：服务 `filesystem.workspace`——Launch Ticket 核销、HTTP/SSE 路由、新 App 产品扩展（工作区/暂存架/比对辅助等）。
  - `services/file-api`（`:3003`）：过渡期继续服务 `files.workspace`，逐步改为调用同一 core，保持对外兼容。
- **数据与账号**：PostgreSQL 16；运行账号（`swhi_app`，无 DDL/owner，审计表仅 `SELECT, INSERT`）与迁移账号（`swhi_migrator`）分离。物理库名可渐进从 `swhi_files` 收敛到统一权威库，但 **禁止长期双权威 `resourceId` 空间**。
- **与 FS-plan 对齐**：先抽取/落地 `file-service-core`，再在 **FS-S3** 叠加 Journal 语义、Frecency、Archive 安全、NetProbe、内容检索上限等增量能力——不是另起空库重写。
- **身份认证与安全（ADR-011 & ADR-014 升级延续）**：
  - `POST /api/v1/auth/redeem` 接收宿主交付的一次性 Launch Assertion Ticket，携带独立服务凭据 `X-SWHI-Service-Id` / `X-SWHI-Service-Secret` 经私网向 `platform-api` 核销，签发主机限定 `HttpOnly; SameSite=Lax`（生产 `Secure`）业务 Cookie 及会话绑定 CSRF Token。
  - 每个受保护请求向 `platform-api` 复核 `businessSessionId` 状态（`active` 放行、`locked` 返回 `423`、`inactive` 销毁本地会话并返回 `401`）；持续传输流（下载/上传/SSE）每 5 秒复核一次平台会话与节点 ACL。
  - 所有写接口强校验精确 `Origin` 与恒定时间比对 `X-CSRF-Token`；文件内容响应强制 `X-Content-Type-Options: nosniff`、`Cache-Control: private, no-store` 与沙箱 CSP。
- **核心数据库域模型（经 `file-service-core` 统一权威；物理库可自 `swhi_files` 渐进收敛）**：
  - `fs_backends` / `fs_spaces` / `fs_space_members`：物理存储后端与逻辑空间解耦；个人空间按 `owner_user_id` 强隔离，企业/项目/部门/NAS 空间实行显式成员 ACL（含 `read` / `write` / `admin`），平台管理员不自动绕过空间授权。
  - `fs_nodes` / `fs_node_versions` / `fs_node_tags` / `fs_node_shares` / `fs_pinned_versions`：目录树由 `parent_id` + 空间行锁保障并发移动无环、同级唯一；版本表保存不可变历史对象（SHA-256 + 物理 `object_key`），支持跨应用锁定特定不可变版本。
  - `fs_change_journal`：单调递增 `journal_seq BIGSERIAL`，记录创建/重命名/移动/删除/恢复/版本更新/权限变更；SSE 推送必须表达 **`Changed` / `CaughtUp` / `Lost` / `Disconnected`** 语义（游标失效触发客户端整树重扫，禁止静默丢变更）。
  - `fs_search_entries`：规范化文件名、扩展名、拼音列（`pg_trgm`）、`size_bytes`/`updated_at`/`space_id` 复合索引；**Frecency 排序信号必达**（独立表或列均可：访问计数 + 近因衰减）；可选 `fs_content_index`（`content:`）须强制超时、命中上限、MIME 白名单与单对象提取字节上限；全部查询内联 ACL。
  - `fs_upload_sessions` / `fs_mount_scan_jobs` / `fs_user_favorites` / `fs_user_workspaces` / `fs_user_shelf` / `fs_audit_events`：分别承载断点续传租约（合并与哈希计算完全脱离 DB 事务）、NAS 分批后台索引与检查点恢复、用户收藏/竖排标签工作区/暂存架持久化，以及不可篡改审计日志。
- **多源存储适配器（`FsBackendAdapter`）**：
  - `ManagedPosixAdapter`（系统托管读写，分片目录 + 临时文件流式写 + SHA-256 + 原子 rename + 孤儿回收）；
  - `MountedNasAdapter`（本地挂载点，带 `realpath` Jail 防穿越 + `dev:ino` 指纹防误标）；
  - `SmbConnector` / `SynologyConnector`（支持每用户独立凭据加密存储与会话级/持久化策略）；
  - `SftpConnector` / `WebDavConnector`（借鉴 `arke-remote`，默认要求 HTTPS/SSH HostKey 校验，明文 HTTP 需管理员显式白名单）；
  - **NetProbe 快速失败层**：对外部挂载和远程连接执行带短超时（如 1500ms）的健康探针，离线时快速返回 `offline` 状态及上次已索引快照（`cached: true`），严禁阻塞目录树或整个服务进程。
- **预览与工程格式管线**：
  - 直接流式：图片、音视频、PDF（RFC 9110 `Range 206` 按页懒加载，超 32 MiB 缩略图按需开启）、文本/Markdown/代码（纯文本语法高亮渲染，严禁 `dangerouslySetInnerHTML`）、JSON/CSV 表格、ZIP/7z/tar 压缩包目录浏览与单文件预览；
  - **归档解压安全**：zip-slip 路径校验、条目数/总大小/单文件上限、拒绝符号链接逃逸，与操作队列 `Heavy` 任务联动；
  - 隔离转换：独立非特权、断网预览容器经 Unix Socket 承接 Office → PDF/工作表数据、DWG → DXF 以及 PDF/图片/Office 首页缩略图生成（**仅企业已授权对象**；本地原件不自动送入）；浏览器端按需懒加载 DXF/IFC WebAssembly Worker。
- **网页端本地电脑访问（演进自 F06）**：
  - Chromium 安全上下文：`showDirectoryPicker` + IndexedDB 持久化 handle + 丢权再授权；Safari / 非 HTTPS：`webkitdirectory` 会话快照。
  - Web 阶段默认 **只读浏览 + 显式上传**（对齐今日 `apps/files` F06）；本地写/删能力位诚实为 `NOT_SUPPORTED`；完整本地写/回收站仅 **FS-N2** Companion grant。
  - 原件默认保留本地；仅用户显式拖入企业窗格 / Picker 确认后上传。

### 5.2 本地文件 ↔ 企业系统生命周期

```mermaid
flowchart TB
  subgraph sources [Sources]
    LocalGrant[LocalGrant_FSA_or_Companion]
    EntSpace[EnterpriseSpace_ACL]
  end
  subgraph fsApp [apps/file-system]
    DualPane[DualPane_Browser]
    Shelf[Shelf_Bindings]
    Ops[Layered_Operations]
  end
  subgraph consumers [Consumers]
    HostPick[Host_resource.pick]
    PMApp[Future_Project_App]
    OtherApps[Other_Business_Apps]
  end
  LocalGrant -->|"browse_preview_Web_read_only"| DualPane
  LocalGrant -.->|"write_trash_only_FS_N2_grant"| Ops
  EntSpace -->|FileNode_ResourceRef| DualPane
  DualPane --> Shelf
  DualPane --> Ops
  Ops -->|explicit_upload| EntSpace
  Ops -->|unbind_Shelf_or_FS_N2_local_delete| LocalGrant
  Ops -->|trash_restore_purge| EntSpace
  HostPick -->|ResourceRef_only| OtherApps
  Shelf -->|bind_refs_fingerprints| PMApp
  HostPick -->|ResourceRef_only| PMApp
```

| 阶段 | 行为 |
|---|---|
| **Authorize** | B/S：FSA + IndexedDB；丢权再授权。C/S：Companion **目录级 grant**（list/read/write/trash），默认非整盘；拒绝重叠/嵌套冲突根（对齐案序 `add_location` 规则思想）。 |
| **Browse / Preview** | 双源统一 UI。企业：API Delta + HTTP Range。本地：provider + blob/native grant。Web 本地默认只读。**禁止**本地原件自动进入 Office/CAD 转换管道。 |
| **Upload** | 仅显式动作。upload session → 分块 PUT + CSRF → commit → 可选「保留/删除本地」二次确认。大文件默认先 Shelf 书签。Picker 选本地：上传后**只返回** `ResourceRef[]`。 |
| **Delete（三层）** | ① 解绑 Shelf/项目绑定（Web 即可）；② 企业 trash→restore→purge；③ 本地磁盘删除 **仅 FS-N2+ 且 grant 允许**。企业 trash **不得**副作用删本地盘。 |
| **Sync / Conflict** | 无隐式双向同步；双窗格比对提示；冲突显式确认。指纹=疑似同一内容/迁址，权威仍是 `resourceId`。 |
| **Revoke** | 企业撤销停新流；本地丢 handle/grant；锁屏暂停企业 I/O；业务 App 不缓存路径。 |

**案序桌面（WREA/desktop）对照**：吸收引用≠副本、指纹找回、分层删除、大文件先 link、watch 防抖、预览分级；**不吸收**任意路径 IPC、整文件 IPC、SQLite 多用户权威、USB 整库「同步」、主仓 Tauri。

### 5.3 C/S 本地桌面端架构（Native Ready，承接 ADR-008）

为确保「网页（B/S）与本地（C/S）均可用、共享同一技术栈与 UI」，同时**严格遵守当前仓库 `AGENTS.md` 与 `check-boundaries.mjs` 禁入 Rust/Tauri 的阶段红线**，C/S 端采用**双轨渐进、零前端重写**方案：

1. **阶段边界与代码组织**：
   - B/S 阶段（FS-S0–FS-S6）：主仓仅沉淀纯 TypeScript 的 `FsRuntimePorts` / `NativeRuntimeAdapter` 协议契约，**不引入** `.rs` / `Cargo.toml` / `@tauri-apps/*`。
   - 原生阶段（FS-N1–FS-N3）：在**仓外**桌面壳或经批准的 native workspace 装载 `apps/file-system` 产物，注入 `NativeRuntimeAdapter`。
   - **优先推荐**「本机签名 Local Companion Daemon（回环 + 短期配对 + 精确 Origin）」作为内网增强形态，与桌面壳共用 JSON-RPC 端口契约；**默认目录级 grant，禁止整盘开放**。
2. **C/S 原生引擎分层**：
   - **`native-fs`**：仅在 **grant 根内** 枚举/读写；OS 回收站、小文件并发拷贝、`Open With`、拖出（copy-only 优先）。
   - **`native-watcher`**：OS 目录监听，批量去抖输出 `DirDelta`；协议对齐 `CaughtUp`/`Lost` 语义。
   - **`native-indexd`（可选）**：本机毫秒检索；透明可控启停。
   - **`isolated-hosts`**：Shell/缩略图/视频隔离子进程，崩溃自动重启。
3. **C/S 企业融合与安全红线**：
   - Token 仅存 OS 钥匙串；左右窗格可「本机 grant ↔ 企业空间」比对与显式拖拽上传/下载。
   - **不以管理员自启**、**不注入 DLL**、**不静默上传本地文件**、**无未请求遥测**；**禁止**无 grant 的任意路径命令与整文件经 MessagePort/无界 IPC。

---

## 6. 跨应用文件使用与生态协作架构（供其他 Apps 消费）

围绕 生产项目管理（`apps/production-management`）、**未来独立项目管理 App**、App Factory 及生成应用、Message、Knowledge、GIS 与打印服务等场景，构建**宿主中介资源协作层**，贯彻 `Resource-Centric` 单一真相源。

### 6.1 Intent Session 与非单例 Picker

- 每次 `client.resource.*` 创建短生命周期 **`intentSessionId`**，绑定发起方 `appId`、用户会话、能力交集、约束与超时；完成 / 取消 / 锁屏即销毁。
- **禁止全局单例 Picker**：并发请求按 `requestId` 隔离模态层与选择状态，防止串话。
- 单次 RPC 载荷 **≤ 64 KiB**；仅 `ResourceRef`、可选只读 `fingerprint` / `sourceKind` / `bindingId`、短期 grant 描述；**零二进制、零绝对路径、零 FSA handle** 过 MessagePort。

```mermaid
sequenceDiagram
    participant BizApp as Business_App
    participant Host as Host_IntentRouter
    participant FsApp as FileSystem_Picker
    participant FsApi as filesystem_api_facade
    participant Core as file_service_core
    participant BizBff as Business_BFF

    BizApp->>Host: client.resource.pick (new intentSessionId)
    Host->>Host: capability + unlocked session + le 64KiB
    Host->>FsApp: modal Picker requestId constraints
    FsApp->>FsApi: browse / search / explicit local upload
    FsApi->>Core: commit FileNode
    Core-->>FsApp: ResourceRef
    FsApp-->>Host: ResourceRef[] only
    Host-->>BizApp: MessagePort resolve
    BizApp->>BizBff: bind ResourceRef optional pinVersion
    BizBff->>Core: resolve or pin with user session
    Core-->>BizBff: verified metadata
```

### 6.2 六大跨应用使用场景与契约设计

| 场景 | 业务触发方示例 | SDK 方法与所需 Capability | 执行机制与安全约束 |
|---|---|---|---|
| **A. 选文件 / 选目录** | Production Management、未来案管、消息附件、知识库 | `client.resource.pick` · `resource:pick` | 非单例 Picker；本地选中须用户确认上传后才签发 `ResourceRef`；**不回传路径** |
| **B. 另存为 / 导出** | Production Management 导出、App Factory 报告 | `client.resource.saveAs` · `resource:save` | 短时效单目录 `UploadGrant`；流式 PUT 返回新 `ResourceRef` |
| **C. Quick Look** | 任意附件卡片 | `client.resource.preview` · `resource:preview` | 就地预览层；`Space`/`Esc` 归还焦点；本地原件不自动进转换服务 |
| **D. Open / Reveal** | 成果编辑、定位原件 | `client.resource.open` · `resource:open`<br>`client.resource.reveal` · `resource:reveal` | B/S 路由处理器；C/S 可 `Open With`；`reveal` 聚焦 `filesystem.workspace` 并高亮 |
| **E. 版本锁定** | 审批/归档证据 | BFF `resolve` / `pin` | 业务库只存 `ResourceRef` + `pinMode`；逐用户 ACL |
| **F. 流授权与 Shelf** | 打包交付、Spotlight、Widget | `stream-grant` / `addToShelf` | 带用户会话；Shelf 可含 `fingerprint` 供迁址；Spotlight 不抢占未授权快捷键 |

### 6.3 项目管理消费契约（预留，案管为独立 App）

文件系统 **不内嵌** 案序式 canvas/GIS/MCP。未来项目管理 App：

1. 经 Host 只持有 `ResourceRef`（及可选只读 `fingerprint` / `sourceKind` / `bindingId`）。
2. 通过 Shelf API 挂「链接位置」与「文件引用」；订阅指纹重绑 / `missing`→恢复事件。
3. 交付/导出可复用「发送后内容变更检测」能力位（非双向 sync）。
4. 解析与流式读取永远经 ADR-011 会话重鉴权。

### 6.4 平台契约增量清单

1. **`packages/system-contracts/src/app.ts`**：新增 `resource:*` capabilities；`sandbox.allowFileActions` 升级为可审计白名单。
2. **双点白名单**：契约层与 [`EmbeddedAppHost.tsx`](../../apps/system/src/application-host/EmbeddedAppHost.tsx) **同时**维护 `ALLOWED_FILE_ACTION_APP_IDS`（含 `files.workspace`、`filesystem.workspace`）；任一侧拒绝即不放行 downloads/modals。
3. **`rpc.ts`**：新增 `resource.*` 方法；载荷 ≤ 64 KiB；Intent Session 字段进入 Schema。
4. **`@swhi/system-sdk`**：`client.resource.*`；B/S 与 C/S 业务调用面一致。
5. **快捷键**：系统 Spotlight `Ctrl/⌘+K` 优先；应用内全空间搜索默认 `Ctrl+Shift+F`，框聚焦 `Ctrl+F`；与宿主冲突键走协商。

---

## 7. UI 融合设计规范（借鉴 Arke 交互 × 严守 InupediaOS 风格）

### 7.1 视觉与材质铁律（对齐 `DESIGN.md` v2.3）

严格坚持 **「借鉴 Arke 的空间效率与清晰信息层次，完全使用 InupediaOS macOS 26 Liquid Glass 视觉语言」**——**禁止**引入 Windows 11 Mica/Fluent 样式、Arke 橙色品牌强调色或非语义硬编码像素字号：

| 设计维度 | Arke 参考亮点 | InupediaOS 落地规范（严格遵守 `DESIGN.md`） |
|---|---|---|
| **外壳与材质分层** | 左侧导航微透、右侧内容区清晰纸面（`paper`）抬升、浮层带层次阴影 | 复用 `AppShell` 材质规范：左侧栏 `.macos-sidebar-glass` + `<ProgressiveBlur>`、顶栏 `.macos-header-glass`、右键/弹出层 `.macos-popover-glass rounded-xl shadow-float`；主文件列表、双窗格、照片墙、属性面板一律采用高对比实色 `.surface-frame` / `bg-card` |
| **主题与状态色** | 明确区分状态色与强调色，禁用 `opacity` 防止透明背景透底 | 经 `bindWorkspaceTheme(client, { adapter: shadcnAdapter() })` 100% 消费 `--swhi-*` Token；完整支持 9 套主题、3 种材质（`liquid-glass` / `frosted` / `solid`）、深浅色、高对比度与减弱透明度；可编辑（`success`）、只读/离线（`warning`/`danger`）、差异对比色独立于强调色；控件悬停/按下/禁用一律使用实色语义 Token |
| **排印与字号缩放** | 按角色命名排印（`type_page_title` / `type_nav_group` 等） | 唯一允许 `text-display` / `text-page-title` / `text-detail-title` / `text-section-title` / `text-body` / `text-control` / `text-supporting` / `text-caption` 与 `.tabular`，自动响应系统 `fontScale`（紧凑 `14.5px` / 标准 `16px` / 大号 `17.5px`） |
| **窗口边界克制** | 紧凑顶栏与无冗余说明 | 宿主模式下**绝不**渲染窗口红黄绿交通灯、桌面 Dock 或重复登录页；坚持去教学化克制文案（不写自明副标题与架构宣传语）；空结果区一律使用 `<Empty fill>` 平铺居中 |
| **文件图标与类型辨识** | 约 40 类可辨识文件图标，颜色与形状明确区分 PDF/表格/代码/压缩包 | 基于语义 Token 打造水利工程增强版矢量 `FileGlyph`（覆盖文件夹、PDF、Word/Excel/PPT、DWG/DXF、IFC/BIM、GIS/GeoJSON、图片/RAW、音视频、ZIP/7z/RAR、Markdown/代码） |

### 7.1.1 资源洁净室：Arke 资产角色 → SWHI 替换矩阵

`filessysdemo/Arke` 仅作结构/行为参考（AGPL-3.0）。**默认禁止**将其中 SVG / WebP / ICO / 品牌橙或源码引入生产依赖或 Git 跟踪产物。

**授权例外（FS-arke-assets · 产品明确授权）**：允许将 `files/*.svg` 与必要 chrome `icons/*.svg` vendoring 至 `packages/system-ui/src/assets/arke-fs/`（见该目录 `NOTICE.md`）；**禁止**品牌 `arke.svg`/ICO/营销 WebP 与 Arke 业务源码；着色走 SWHI Token / `currentColor`，禁止 `#c2410c`。

| Arke 角色 | Arke 现状 | SWHI 策略 |
|---|---|---|
| Brand / installer / marketing | `arke.svg`、`.github/assets/*`、`whats_new/*.webp` | 永不引入；App 标题用文案 + 语义 accent |
| Chrome 工具栏/侧栏图标 | 自定义 mask SVG + 橙 tint | **例外**：`ArkeIcon` mask + Token；其余仍可用 Lucide |
| Places / 收藏色标 | `kf-*` 多层填色 | 瓷贴图标井：`bg-secondary` + 语义 accent，不用 Arke place 色盘 |
| File type art（~40 类） | `files/{type}-{s\|l}.svg` | **例外**：`FileGlyph` → vendored Arke file art |
| Photos / 缩略图 | 运行时解码 | `MasonryPhotoWall`：有 URL 用 `src`；无则语义色块；demo 不塞营销 WebP |
| Backdrop / Mica | OS 材质 + 用户图 | 宿主壁纸 + `.macos-*-glass`；列表实色 `.surface-frame` / `bg-card` |
| 橙强调色 `#c2410c` | 默认 signal | 仅 `--primary` / 主题引擎；禁止硬编码橙 |

**Lucide 角色映射**：Home→`Home`；收藏→`Star`/`Folder`；回收站→`Trash2`；Shelf→`Layers`；企业→`Building2`；NAS→`HardDrive`；本地→`Monitor`；视图 details/list/grid/photos→`Table2`/`List`/`Grid2X2`/`Image`；上传/新建/上级→`Upload`/`Plus`/`ArrowUp`。

### 7.2 界面结构蓝图

```text
+---------------------------------------------------------------------------------------------------+
| [<-] [->] [刷新] [编辑布局] | [侧栏折叠]        [  居中词元搜索栏 (Ctrl+F / ext: / size: / dm:)  ] | [传输队列] [命令面板] [• SWHI 统一认证] |
+-------------------------+-------------------------------------------------------------------------+
| 首页 Home                |  [Pane A 工具条: ↑ | 面包屑/路径输入 ⌄ | 新建 上传 粘贴 | 排序 视图 预览 分栏]     |
| ───────────             |  ┌──────────────────────────────────┬──────────────────────────────────┐|
| 收藏 (瓷贴 / 列表切换)    |  │ Pane A (实色 surface-frame)       │ Pane B (可选 Split View + 比对)   │|
| [我的文档] [常用图纸] [归档]|  │ 名称 ↑  修改日期      大小  类型    │ [↑ | 路径 ⌄ | 筛选 | 同步 | 比对]  │|
| 回收站                   |  │ > 文件夹 (可就地展开)              │ 独立视图 (Details/List/Grid/      │|
| 暂存架 Shelf         [5] |  │   设计说明.pdf   昨天 14:20  12 MB │  Columns/Photos 瀑布流)           │|
| ───────────             |  │   枢纽总图.dwg   昨天 11:05  48 MB │  差异徽标: 仅此侧 / 较新 / 不同    │|
| 企业空间                 |  │   (空态: <Empty fill>)            │                                  │|
|   我的文件 · 部门 · 项目  |  └──────────────────────────────────┴──────────────────────────────────┘|
|   知识库 · 聊天文件       |  [选中项浮层/上下文动作条: 仅在有选中时出现 — 预览 / 下载 / 移动 / 加入暂存架 / 删除] |
| 存储位置                 |  [右侧可折叠预览/属性 Inspector: 权限 / 版本历史 / 标签 / SHA-256 / 空间占用]        |
|   企业 NAS [只读]        |  ───────────────────────────────────────────────────────────────────── |
|   本地电脑 (B/S目录/C/S盘)|  [底部 StatusStrip: 128 项 · 已选 3 项 (64.2 MB) · 计算文件夹大小 · 同步状态]       |
| ───────────             |                                                                         |
| 标签页 Tabs   [+] [工作区]|                                                                         |
|  * 施工图审查            |                                                                         |
|    技术规范库       [×] |                                                                         |
| ───────────             |                                                                         |
| [统一员工身份底栏]        |                                                                         |
+-------------------------+-------------------------------------------------------------------------+
```

- **首页（Home）**：进入或点击左侧「首页」展示收藏瓷贴、最近访问、企业空间/C/S 本机磁盘容量卡片（带进度条与可用空间 `.tabular`）以及网络位置（NAS/SMB/SFTP/WebDAV），每张卡片支持右键菜单与键盘操作。
- **三层工具栏与焦点纪律**（兼容 [`scripts/check-design-gates.mjs`](../../scripts/check-design-gates.mjs) 哲学）：
  - 常驻页面操作（新建、上传、粘贴、存储位置、传输中心）；
  - 窗格浏览工具（返回上级、可编辑路径栏、搜索、排序/分组、5 视图切换、预览面板、分栏）；
  - 选中项动作条（仅在有选中项时显现：快览、属性、复制/移动、加入暂存架、分享、批量重命名、归档、删除）。
- **窄屏与窗口缩放适配**：正式覆盖 `1920×1080`、`1366×768` 与 SWHI System 窗口缩放态（最小 `760×480` 无水平溢出）；宽 `<1120px` 自动收起右侧 Inspector，宽 `<1024px` 侧栏切左侧 `<Sheet>`，窄于 `40rem` 工具栏优雅换行。

### 7.3 需在 `@swhi/system-ui` 新建/增强的通用组件规范（目标 15 项 · 按 FS-plan 分期）

依据 [`DESIGN.md`](../../DESIGN.md) §1 与 §7：**严禁在 `apps/file-system` 内直接依赖第三方 UI 库或手写平台级控件副本**。下列组件均须在 `packages/system-ui` 按准入门槛建设（完整 API、浅/深色、3 种材质、窗口自适应、键盘与焦点陷阱、统一动效、六态、组件单测、同步更新 [`docs/design/component-api.md`](../design/component-api.md)），但**不是**「全部先于 App 一次性交付」：

- **FS-S1 必达**：`SplitPane`、`StatusStrip`、`EditablePathBar`、`TokenSearchField`、`StagingShelf`、`SidebarTabList`、`ContextMenuActionRow`、`CommandPalette`、`QuickLookDialog`、`ResourceRefCard` / `ResourceAttachmentList` / `ResourcePickerTrigger`。
- **FS-S4 / S5 增量**：`FavoriteTileGrid`（完整拖拽）、`MasonryPhotoWall`、`ColumnMillerView`、`OperationCenterPopover`（完整态）、`LayoutEditor`。

完整清单如下（序号不代表必须同 Sprint 交付）：

| 序号 | 组件名 | 建议路径（`packages/system-ui/src/`） | 核心用途与交互契约 | 复用价值 |
|---|---|---|---|---|
| 1 | `SplitPane` | `ui/split-pane.tsx` | 左右/上下可拖拽双窗格容器，支持拖动分隔条、`ArrowLeft`/`ArrowRight` 键盘调节比例、双击重置 50/50、最小宽度夹取、活动窗格焦点标识与同步滚动钩子 | 文件双窗格、代码对比、知识库双栏阅读 |
| 2 | `StatusStrip` | `patterns/status-strip.tsx` | 底部紧凑信息汇总条（左/中/右三槽，`.tabular` 数字、按需触发按钮、状态指示点） | 文件系统、表格工作台、GIS 坐标状态条 |
| 3 | `FavoriteTileGrid` | `patterns/favorite-tile-grid.tsx` | 3 列紧凑瓷贴与列表视图一键切换组件，集成 `@dnd-kit` 拖拽排序与 `Shift+Alt+方向键` 键盘重排 | 文件收藏、工作台快捷入口 |
| 4 | `SidebarTabList` | `patterns/sidebar-tab-list.tsx` | Arc/Arke 风格竖排标签列表（支持固定标签、中键/按钮关闭、拖拽排序、命名工作区下拉切换器） | 文件系统多标签、未来多文档工作台 |
| 5 | `StagingShelf` | `patterns/staging-shelf.tsx` | 侧栏可折叠暂存架区块 + 展开浮层，支持项计数、拖入收集、一键批量动作（复制到此处/移动到此处/清空）与失效项标记 | 文件跨目录整理、多项目资料打包 |
| 6 | `EditablePathBar` | `patterns/editable-path-bar.tsx` | 默认渲染可点击面包屑（含根切换 `›` 与末尾历史下拉 `⌄`），点击空白或 `Ctrl+L`/`Alt+D` 切为带自动补全的路径输入框，`Esc` 取消 | 文件路径导航、知识库层级路径 |
| 7 | `TokenSearchField` | `patterns/token-search-field.tsx` | 支持结构化词元胶囊（如 `ext:pdf`、`dm:7d`）的搜索框：`Space` 自动成胶囊、`Backspace` 回删末尾胶囊、窄窗折叠为计数胶囊、下方挂载作用域与高级筛选 Popover | 文件搜索、生产台账高级检索 |
| 8 | `ContextMenuActionRow` | `ui/context-menu.tsx`（扩展） | 右键菜单顶部（向上展开时置底）4 键水平图标+文字快捷操作条（剪切/复制/重命名/删除），支持上下左右方向键与主菜单项无缝贯通 | 文件、项目、消息等桌面级右键菜单 |
| 9 | `CommandPalette` | `patterns/command-palette.tsx` | 统一命令面板与跳转面板（支持 `>` 命令模式与跳转模式），内建 `containTabKey` 焦点陷阱、分组列表、模糊匹配高亮与 `<Kbd>` 快捷键展示 | 文件系统（`Ctrl+Shift+P` / `Ctrl+T`）与所有专业应用 |
| 10 | `MasonryPhotoWall` | `patterns/masonry-photo-wall.tsx` | 虚拟化原比例不裁切瀑布流照片墙，支持粘性年月分组头、右侧年份速跳滑轨、方向键跨列导航与缩放调节 | 文件照片视图、工程现场影像库 |
| 11 | `ColumnMillerView` | `patterns/column-miller-view.tsx` | 多栏级联浏览原语（Miller Columns），支持水平滚轮、列宽拖动、左右键层级跳转与末列预览卡 | 文件分栏视图、多级 WBS/组织树 |
| 12 | `QuickLookDialog` | `patterns/quick-look-dialog.tsx` | 标准化快览模态层（升级自原 `QuickLook`）：顶部文件元信息+打开方式+关闭，中部缩放/分页插槽，底部快捷键提示与 `N / M` 前后切换，严格 `containTabKey` 与焦点归还 | 文件快览、跨应用附件快览 |
| 13 | `OperationCenterPopover` | `patterns/operation-center-popover.tsx` | 队列化后台任务中心浮层（等待/运行/暂停/完成/失败状态、总进度与速率 `.tabular`、单任务暂停/继续/取消、重试与关联冲突批处理弹窗） | 文件传输/归档/解压、批量导入导出 |
| 14 | `LayoutEditor` | `patterns/layout-editor.tsx` | 基于 `@swhi/system-ui/dnd` 的工具栏按钮与侧栏区块可视化拖拽 + 键盘（`Shift+Alt+方向键` / `Delete` 隐藏 / `Enter` 恢复 / 一键重置）布局定制器 | 文件系统、专业工作台自定义布局 |
| 15 | `ResourceRefCard` / `ResourceAttachmentList` / `ResourcePickerTrigger` | `patterns/resource-ref.tsx` | **跨应用文件引用套件**：标准化渲染 `ResourceRef` 图标、名称、大小、版本号、权限与失效/无权徽标，内置预览/打开/定位/解绑按钮及选择器触发器 | **全平台所有业务 App（Production Management / Message / Knowledge / App Factory）** |

### 7.4 键盘可达性与无障碍设计（借鉴 Arke `keyboard.md`）

完整保留 Arke 的全键盘操作纪律，并与 SWHI System 宿主快捷键零冲突（注意：`Ctrl/⌘+K` 优先保留给系统级 Spotlight，应用内「全空间搜索」默认绑定 `Ctrl+Shift+F` / 聚焦搜索框 `Ctrl+F`，且支持在应用设置中自定义键位）：

- **区域跳转**：`F6` / `Shift+F6` 在文件列表、侧栏、路径栏、工具栏、搜索框与错误横幅之间循环切换；`Ctrl+B` 折叠/展开侧栏；`Ctrl+I` 折叠/展开检查器。
- **浏览与选择**：`↑`/`↓`/`←`/`→`、`Home`/`End`、`PageUp`/`PageDown`、`Shift+方向键` 连续选、`Ctrl+方向键` 移游标 + `Ctrl+Space` / `Ctrl+Alt+Space` 非连续选、`Ctrl+A` 全选、直接键入字母/拼音首字母跳转（Type-to-Jump）、`Space` 快览、`Enter` 打开、`Backspace`/`Alt+↑` 上级目录、`Alt+←`/`Alt+→` 历史前进后退、`F5`/`Ctrl+R` 刷新。
- **标签与双窗格**：`Ctrl+T` 跳转目录/新标签、`Ctrl+Shift+T` 恢复已关闭标签、`Ctrl+W` 关闭当前标签（窗口宿主快捷键优先规则下做好事件协商与提示）、`Ctrl+Tab` 切换标签、`Alt+C` / `Alt+M` 复制或移动到另一窗格、`Ctrl+Shift+S` 同步浏览、`Ctrl+Shift+D` 文件夹比对。
- **文件操作与命令**：`F2` 重命名（多选直接进入批量重命名）、`Ctrl+Shift+N` 新建文件夹、`Ctrl+C`/`X`/`V` 复制剪切粘贴、`Ctrl+Shift+A` 加入暂存架、`Ctrl+Z`/`Ctrl+Y` 撤销/重做、`Delete` 移入回收站、`Shift+Delete` 永久删除（二次确认对话框默认聚焦动作按钮，支持 `Y`/`N`/`Esc`）、`Ctrl+Shift+P` 打开命令面板。
- **屏幕阅读器与动效降级**：全部纯图标按钮强制提供 `aria-label` 与 Tooltip；对话框与命令面板使用 `containTabKey` 锁定焦点并在关闭时恢复焦点；无动画闪烁与 `transition-all`（全部显式列出过渡属性），遵循 `prefers-reduced-motion` 与系统 `reduceMotion`。

---

## 8. 部署拓扑、配置适配与安全红线

### 8.1 端口与数据库拓扑（与现有服务零冲突）

| 组件 | 开发端口 | 本地/生产容器端口 | 数据库 / 存储 | 说明 |
|---|---|---|---|---|
| `apps/system` | `5173` | `3080` | — | 既有桌面宿主 |
| `services/platform-api` | `3001` | `3001`（内网） | `swhi_system` | 既有平台认证与目录服务 |
| `apps/files` | `5175` | `3083` | — | 过渡期并行运维的前端；**不**引用 `apps/file-system` 源码 |
| `services/file-api` | `3003` | `3003`（内网） | 渐进收敛至统一权威（现名可仍为 `swhi_files`） | 过渡期改为调用 `file-service-core` 的薄 Facade；**禁止**长期第二套 `resourceId` |
| **`apps/file-system`（新建）** | **`5177`** | **`3086`** | — | 新建独立 Origin 前端（`filesystem.workspace`） |
| **`services/filesystem-api`（新建 Facade）** | **`3005`** | **`3005`（内网）** | **同一 Resource 权威（经 core）** | 服务新 App 的薄 Facade |
| **`@swhi/file-service-core`（新建共享内核）** | — | — | 统一 Resource 权威 | 被 `file-api` / `filesystem-api` 共同调用 |

### 8.2 平台侧最小必要配置清单

后续编码实施时，平台侧需以下受控变更（**含** Host/SDK 契约扩展，但严禁无关业务 App 被顺带改写）：

1. **`packages/system-contracts` & `EmbeddedAppHost.tsx`**：`resource:*` 能力与 RPC、Intent Session、`allowFileActions` **双点白名单**纳入 `filesystem.workspace`。
2. **`@swhi/system-sdk`**：落地 `client.resource.*`（FS-S5 闭环）。
3. **`scripts/check-boundaries.mjs` & `scripts/check-design-gates.mjs`**：注册 `file-system-*`、`file-service-core`、`FIRST_PARTY_UI_APPS` 与设计门禁。
4. **`infra/compose.local-server.yml` & 部署环境变量**：登记 `filesystem-api` / `filesystem-web`、CSP Origin、`INTERNAL_SERVICE_CREDENTIALS`、`APP_PROVIDER_ENDPOINTS`。

### 8.3 安全与合规红线核对表

- **身份与会话**：不将任何 Token 存入 `localStorage` 或 `BroadcastChannel`；严格按 ADR-011 票据核销与逐请求/长流 5 秒会话复核；锁屏时即刻冻结全部 API、SSE 与 SDK RPC / Intent Session。
- **权限与隔离**：个人空间强绑定 `owner_user_id`，企业与 NAS 空间实行显式 ACL；搜索、分享、版本、暂存架、跨应用 `resolve` / `stream-grant` 均服务端校验。
- **路径与内容安全**：物理路径 `realpath` Jail；ZIP **zip-slip** 与条目/大小上限；下载/预览 `nosniff` + 沙箱 CSP；纯文本渲染，禁止 `dangerouslySetInnerHTML` / `eval`。
- **本地 ↔ 企业**：业务 App 经 Host 只能拿 `ResourceRef`；无确认不上传；无第二确认不删本地盘；企业 trash/purge 不影响本地 grant 原件；Web 上原生盘符/回收站/Open With 为 `NOT_SUPPORTED`；本地原件不自动进转换预览管道。
- **AGPL / 供应链**：不引入 Arke 源码或 AGPL 衍生依赖；第三方声明如实登记。
- **生产纯净性**：严禁默认弱密码、测试 fixture、假磁盘/设备仿真或未授权商标素材。
