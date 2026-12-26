# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

首要用户为**水利工程勘测设计企业全员**，包括设总、专业负责人、设计与校审工程师、生产管理与 PMO、综合职能人员及系统管理员。

他们在企业内网办公环境的桌面宽屏浏览器中开展日常工作，经常需要同时在多窗口之间切换处理生产项目进度、工程成果文件与 NAS 资料、待办提醒、消息协同，以及后续接入的各类专业业务与 GIS／数字孪生系统。

## Product Purpose

**SWHI System（界面品牌：InupediaOS）** 是面向水利工程企业的统一 Web 桌面数字工作空间与多应用宿主平台。

它旨在替代分散割裂的传统单点业务门户，为现有及未来 20+ 独立开发、不同技术栈的业务应用提供统一的身份会话与锁屏保护、桌面发现与全局检索、多窗口与资源生命周期管理、跨源隔离的 SDK 协议、平台级主题分发、统一文件资源底座、桌面小组件与持久化通知中心。

成功的标志是：一线员工能在一个工作空间内安全、连贯地多任务推进真实业务而不丢失上下文；接入新业务应用或发布新主题时，无需重写宿主或其他业务应用代码。

## Positioning

- **统一协议而非强绑技术栈**：参考桌面操作系统与 VS Code 宿主思路，通过独立 Origin iframe 沙箱、版本化 `MessageChannel` SDK（`@swhi/system-sdk`）、DTCG 主题协议（`--swhi-*` + 跨框架适配器）与统一 VFS 资源契约容纳 React、Vue、原生 HTML、GIS 及历史业务系统。
- **水利工程业务语义优先**：可选主题皮肤严格限定在系统外壳与渲染装饰层（默认采用无皮肤修饰的原生 macOS 26 外观），防洪预警、险情/正常状态及水文 GIS 语义始终独立受保护，不因换肤产生安全误判。
- **真实能力边界**：所有认证、权限、文件存储、偏好与通知均以真实服务端数据库与逐用户隔离为准，不以虚假设备仿真或前端假状态替代真实业务能力。

## Operating Context

- **部署与网络**：面向企业内网私有化 Docker 部署（当前通过 `scripts/deploy-local.sh` 同步至局域网测试服务器），不依赖公网 SaaS 托管或未授权第三方外部资源。
- **设备与视窗**：桌面宽屏浏览器优先（推荐 `≥ 1280 × 720`，兼容 Chromium 与 WebKit/Safari），在较窄视窗下提供非阻塞降级提示；工作语言为中文，业务时区为 `Asia/Shanghai`。
- **多应用并存**：宿主（`apps/system`）与独立业务应用（`apps/production-management`、`apps/files`、`apps/message`、`apps/ai`、`apps/app-factory`、`apps/dev-diagnostics` 及后续接入的知识库、GIS、数字孪生应用）分别部署在独立 Origin（统一由 `swhi-web` 多端口网关与 `infra/apps.catalog.json` 管理），通过 Launch Assertion Ticket（ADR-011）建立隔离业务会话，通过 Widget/Todo Provider（ADR-012 / ADR-024）脱离窗口实时汇聚关键待办与指标。
- **架构继承边界**：根目录 `PRODUCT.md` 作为全平台共享产品真相，`apps/system`、`apps/files`、`apps/message`、`apps/app-factory`、`packages/system-ui` 等默认继承；`apps/production-management/PRODUCT.md` 保留生产项目管理专项业务覆盖。

## Capabilities and Constraints

### 已落实核心能力

- **桌面宿主与内核**：`packages/system-core` 无头状态机 + `apps/system` 桌面外壳（本地与企业账号登录 ADR-022 / 服务端锁屏、顶栏与视图编排菜单、Dock 3.0、Launchpad、Spotlight `⌘K`、系统粘贴板与跨设备固定板 `⌥⇧V` ADR-036、控制中心、系统设置、多窗口边缘吸附分屏与双窗并排、可逆显示桌面与专注切换、Mission Control、桌面小组件与通知中心）。
- **跨源应用宿主与 SDK**：`EmbeddedAppHost` + `HostRpcBridge` 强制校验 `event.source`、精确 `event.origin`、nonce、协议版本与单次握手；支持 `active / idle / unloaded` 三态生命周期，切换主题不重挂载 iframe；SDK 涵盖窗口、主题、导航、会话权限（`session.getPermissions()`）、Spotlight 命令、跨应用文件协议（`client.files.*`）及 App Factory 专用预览/目录刷新扩展。
- **平台级主题引擎与适配器**：`@swhi/system-theme`（Theme System v3：默认原生 macOS 26 + 五套可选皮肤主题、DTCG 规范、WCAG AA 校验、`ui/shell/status/domain` 权限分层、内置高精矢量 SVG 硬件光标集）与 `@swhi/system-theme-adapters`（跨源 iframe 配色、硬件指针与表情标志同步、Element Plus / Ant Design / GIS 自定义适配），支持按需开关主题指针、外壳互动与一键专注模式（ADR-033）。
- **纵向业务与企业上游适配**：生产项目管理（`apps/production-management` + `services/production-api` + `@swhi/api-client`），落地 ADR-023 企业上游 Token 受控桥接与白名单 BFF 代理；宿主模式强制走企业真实接口，离线 `!hosted` 演示模式保留供外协团队 UI 对照。
- **统一文件资源底座**：`apps/files` + `services/file-api` + `packages/file-service-core` + `services/file-preview`（无网 Office 预览沙箱），支持企业 `wg_oss`、内网 S3/MinIO 与 POSIX 托管存储热切换、项目独立空间（`fs_project_spaces`）与提资保留锁、分片续传、备份恢复核验、企业 NAS/SMB/WebDAV 挂载，以及基于 `client.files.*` 的跨应用选文/预览/定位闭环（ADR-013 / ADR-025 / ADR-027）。
- **即时通讯与协同底座**：`apps/message` + `services/message-api`，支持私聊、部门群与项目群会话（置顶、免打扰分级、归档、群公告）、结构化分段消息（`@成员`、群主 `@所有人`、代码块、任务引用、锁定版本文件附件）、消息编辑与跨会话转发、按免打扰过滤的跨应用通知投递、Todo/Widget 聚合与宿主 Dock 未读角标、基于 Outbox + `LISTEN/NOTIFY` 与 `Last-Event-ID` 补发的多实例 SSE 实时流、正在输入指示与群聊/单聊实时已读回执、跨会话全局检索与文件/链接/任务聚合视图、跨设备草稿同步、快捷键面板、消息转协同任务及智能体四层预留扩展位（ADR-028 / ADR-029 / ADR-030）。
- **统一 AI 中心与跨应用智能协同底座**：`apps/ai` + `services/ai-api`（`ai.workspace`），集中管理多模型供应商加密密钥库（主模型 + 独立视觉连接）、按应用访问开关与任务/日配额矩阵（默认仅开启 `factory.workspace`）、企业智能体目录、员工沙盒试炼场、脱敏用量审计及面向隔离 Runner 的 OpenAI 兼容短期租约代理（Scoped Lease Proxy）；其他应用无需内嵌模型管理，通过升级后的 `Spotlight SDK`（支持结构化 `paramsSchema` 与静态 `mode: 'draft'` 冷启动草稿队列）由系统 `Spotlight (⌘K)` 与 `Message` 智能体统一驱动（ADR-035）。
- **App Factory V1**：`apps/app-factory` + `services/app-factory`（含隔离 Node 24 DSH SDK Runner 与只读多端口静态制品网关），作为统一 AI 中心的首个生产消费方经短期 `leaseToken` 代理调用模型，覆盖 Design → Build → Ship 三阶段工作流、动态验收契约、Design 隔离原型预览、检查点恢复与显式安装/更新/回滚/卸载闭环（ADR-016 ~ ADR-020 / ADR-035）。

### 强制工程与安全约束

- **严格包边界**：由 `pnpm check:boundaries` 自动化强制执行 DAG 无环与无头纯净性（`system-contracts`、`system-core`、`system-sdk`、`system-theme` 严禁引入 React 或 UI 依赖）。
- **安全与隐私红线**：Argon2id 密码哈希、256-bit 会话 Token 仅存 SHA-256 哈希、禁止 Token 写入 `localStorage` / `BroadcastChannel`、所有写接口强校验 Origin 与 CSRF、严禁 `dangerouslySetInnerHTML` 或任意 CSS/JS 注入。
- **生产纯净性**：生产包与生产运行时严禁包含测试应用 fixture、默认弱密码账号、假 Wi-Fi/蓝牙/电量仿真或未授权第三方商标素材。
- **能力诚实原则**：Web 环境下 `localProcess` / `localSandbox` 恒为 `false`，不支持的原生能力必须明确返回 `NOT_SUPPORTED`；AI 能力在未正式接入前保持清晰占位，不伪造对话或审批动作。

### 明确未决事项

- 原生桌面壳（Tauri/Rust）落地时间表、System 内置通用 AI 入口的正式开放条件与审批权限边界尚未最终冻结（当前仅 App Factory V1 在隔离 Runner 内使用 DSH/模型调用）。
- 面向公司全员正式上线前的组织级主题发布审批流、个人主题导入与分享机制（对应规划 T08–T10）属于后续迭代范围。

## Brand Commitments

- **品牌分工**：桌面界面与关于页统一署名 **InupediaOS**（Designed & Developed by Inupedia）；工程仓库、平台 API、SDK 协议与企业业务生态统一使用 **SWHI System**（`@swhi/*`）。
- **文案气质**：克制、直接、去教学化——用清晰的控件标签、实时预览与真实状态值表达信息，不在界面中堆砌面向开发者的架构宣传语或自明项解释段落。
- **资产合规**：原生默认壁纸与 20 枚主题硬件指针采用自产高精矢量 SVG，可选皮肤的日/夜场景壁纸、Spotlight 与锁屏互动角色及 18 枚主题立体表情贴纸均采用统一美术规范的自产透明 WebP 图像资产，开源字体按许可自托管（见 `THIRD_PARTY_NOTICES.md`），不引入未授权第三方版权素材。

## Evidence on Hand

- 架构与执行规范：[docs/architecture/overview.md](./docs/architecture/overview.md)、[AGENTS.md](./AGENTS.md)、[README.md](./README.md)
- 现役状态与近期演进：[docs/progress.md](./docs/progress.md)
- 架构决策记录：[docs/adr/](./docs/adr/)
- 第三方许可清单：[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)
- Production Management 子应用专项产品说明：[apps/production-management/PRODUCT.md](./apps/production-management/PRODUCT.md)
- 统一界面与主题工程规范：[DESIGN.md](./DESIGN.md)
- **当前尚无**：公开外部客户案例、第三方商业评测、生产环境全员并发压测回执或对外定价方案——后续设计不得虚构上述内容。

## Product Principles

1. **协议统一，应用自治**：宿主通过清晰、版本化的契约提供认证、主题、导航、通知与资源能力，不强迫所有业务应用绑定同一前端框架。
2. **多任务连续性优先**：窗口、表单草稿、筛选条件与业务上下文在切换主题、最小化或并行操作中不被静默刷新或破坏。
3. **专业语义不可侵犯**：水利行业状态（正常/预警/险情）与空间/工程语义色独立于外观皮肤与装饰效果，确保关键业务判断零歧义。
4. **真实状态，拒绝伪装**：所有数据、认证、权限、同步状态与系统能力均如实呈现，区分已同步、未同步、冲突与未支持状态。
5. **一次配置，全站一致**：用户在桌面或控制中心调整外观、排印或辅助功能后，宿主与全部授权应用按能力等级实时响应，不增加业务开发维护成本。

## Accessibility & Inclusion

- 所有内置主题、深浅色模式与自定义强调色均需保证正文与主操作标签满足 **WCAG AA（≥ 4.5:1）** 对比度要求。
- 系统级支持 `fontScale`（紧凑 `14.5px` / 标准 `16px` / 大号 `17.5px` 根字号 `rem` 等比缩放）、减弱动态效果（`reduceMotion`）、降低毛玻璃透明度 / 纯色材质降级（`reduceTransparency` / `solid`）以及高对比度模式（`highContrast`）。
- 全站交互需保持完整键盘焦点环与 `Escape` / `⌘K` 等标准键盘操作路径。
