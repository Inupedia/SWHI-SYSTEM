# App Factory V1 架构与接口

## 1. 部署单元与调用方向

```mermaid
flowchart LR
    A[SWHI System] -->|Catalog 与身份交接| P[Platform API]
    A -->|第一方独立 Origin 窗口| U[App Factory UI]
    U -->|同源 API| E[Engineering Service]
    E --> F[(Factory PostgreSQL)]
    E -->|申请短期租约 leaseToken| AI[AI Center · services/ai-api]
    E -->|任务租约与事件| R[隔离 Node 24 SDK Runner]
    R -->|官方 SDK · stdio JSON-RPC| D[DSH sdk profile]
    D -->|OpenAI 兼容租约代理| AI
    AI --> M[配置的模型 Provider]
    E --> V[可信验证器]
    V -->|绑定不可变版本的证据| S[可信 Publisher]
    S -->|限权目录写入| P
    S --> G[静态制品网关]
    A -->|隔离 Origin · SDK| G
```

`@swhi/app-factory` UI（经 `swhi-web` 在 `:3085` 静态发布）和 `@swhi/app-factory-service` 控制服务沿用根仓 Node 22 与 pnpm。独立 Runner 位于 `services/app-factory/runner/`（配套部署与运行契约见 `infra/app-factory/`），在隔离容器内固定 Node 24 版本、独立锁文件和同版本 DSH/SDK。根 workspace 构建与服务入口不直接引入 DSH 适配实现，独立 Runner 通过自有 `package.json`、`tsconfig.json` 与 `node --test` 校验构建与测试，验证 Node 22/24 两套依赖解析及交付物互不串入。控制服务与 Runner 之间采用内部、版本化的任务输入及事件 DTO（`/internal/runner/*`）。SDK 原始通知在 Runner 内归一，禁止浏览器访问 Runner。DSH SDK 连接使用 stdio，进程输出与 JSON-RPC 传输分流。App Factory BFF 与 Publisher 共用代码包、隔离部署角色，交付态各自仅拥有所需凭据。

> **反向代理与 Origin 边界**：`swhi-web` 的 `:3085` 承载 App Factory 工作台静态托管，`factory-gateway`（`services/app-factory/gateway`）在预分配端口 `3110–3309` 为每个生成应用与预览任务提供独立精确 Origin 隔离（无通配符）。

`@swhi/app-factory-contracts` 只放 Factory 领域类型、Zod schema、状态与报告 DTO。Platform API 继续只引用 `@swhi/system-contracts`，发布与宿主协议所需的最小通用 DTO 放在已使用的 System Contracts，Factory Contracts 单向复用。System、Files、Production Management 到 Factory 不形成依赖。平台写入与应用宿主变更严格限定在可复用的 Catalog、授权和精确 Origin 流程。

## 2. 数据模型与恢复

| 记录 | 字段与约束 |
| --- | --- |
| Creation | `creationId`、`ownerUserId`、稳定 `appId`、标题、创建时间、当前安装 revision。Factory 自身 ID 为 `factory.workspace`。生成应用由服务分配 `factory.generated.<id>`，预览标识使用 `factory.preview.<id>`，按 `AppIdSchema` 限制长度和字符。用户输入不能指定目标 ID |
| Job | `jobId`、创建项目、类型 create/refine、不可变需求版本、`baseVersionId?`、阶段、状态、执行 attempt、预算上限与已消费计量、截止时间、幂等键、租约 epoch、脱敏错误 |
| DSH checkpoint | `jobId + stage + attempt`、原生 Session ID、隔离 DSH home 引用、工作区引用、最后持久事件/回执。完整 Session 只在隔离持久存储可见 |
| JobEvent | 每个 job 有单调 `seq`，包含 schemaVersion、事件类型、阶段、时间、摘要、必要证据引用。服务事务写入状态变化和事件 |
| Artifact / Evidence | 按版本和摘要不可变，保存源码快照、Manifest、dist、哈希清单、测试与独立审查证据，防止覆盖及串用。私有下载 |
| Release / Operation | `appId + version` 唯一，绑定 Manifest、制品摘要、来源 Job、预验证结果、访问策略、目录 revision、激活/回滚记录。操作含 `operationId`、预期 Catalog revision 与处理结果 |

Factory PostgreSQL 使用独立库和角色。按所有者筛选用户请求，使用 keyset/cursor 分页。创建和操作以 actor、操作类别、幂等键唯一。同键同请求返回原结果，同键不同内容返回冲突。发布动作按 App 串行，校验目标版本与 Catalog revision，避免多标签页把新版覆盖成旧版。恢复和重复投递都按租约 epoch 拒绝旧 worker 写入。同一作业只允许一个有效执行租约。回写/取消和证据晋级均在可信服务完成。

阶段 `design | build | ship` 与运行状态分开。状态为 `queued | running | cancelling | cancelled | failed | blocked | succeeded`。返工保留原 attempt 的证据并另起 attempt。成功指通过 Ship 验收并具有可安装候选版本。安装和发布操作另有状态，既有应用不因创建下一版任务退出可用状态。UI 不把终止信号已发送展示为取消完成。确认模型活动、后代和当前任务外部进程停止后才记 `cancelled`。超过有限等待则关闭独立 Runner/容器，无法确认清理时置 `blocked` 并隔离该任务。取消与成功的并发结果由持久转换先后决定，已开始的安装按独立操作处理。

进程重启后先恢复可信检查点，复用同一个 Job 的 DSH home、工作空间和会话 ID。DSH 恢复历史与当前阶段的服务端状态分别判断。上一执行期的 Shell、浏览器和未持久输出视为丢失，重新获取租约，重跑未验证的阶段，已验证证据须重新校验摘要。遇到会话锁定、持久状态损坏或可疑的重复执行，保留证据并明确失败/阻塞。不可盲目重发已按原生消息回执接纳的提示词。任务所有者关闭窗口或锁屏时，已接受的后台任务继续运行，新增 API 操作仍须解锁。

## 3. Factory BFF v1

所有写接口均强制执行精确 Origin、会话绑定 CSRF 和严格 DTO 校验。成功响应不下发密钥、原生 DSH Session ID、磁盘路径或底层 stderr。

| 方法与路径 | 输入 → 输出 | 条件 |
| --- | --- | --- |
| `POST /api/v1/app-factory/auth/exchange` | 一次性 launch ticket → Factory Cookie 与 CSRF 引导 | ADR-011 核销，沿用初次会话建立的精确 Origin 与票据校验。无会话时不能供应会话 CSRF，后续所有写操作均需 CSRF |
| `GET /api/v1/app-factory/session` | 当前 Factory 会话与写操作 CSRF | 逐请求核验平台会话族、当前 app 授权、解锁状态 |
| `GET /api/v1/app-factory/creations` | cursor、limit → 我的应用与最近创建 | 用户只能读取自己记录 |
| `POST /api/v1/app-factory/creations` | 自然语言、幂等键 → `202 {creationId, jobId}` | 限制请求体、配置并发与预算，空白或超界输入提示 |
| `GET /api/v1/app-factory/creations/:id` | → 任务摘要、当前安装状态、版本列表 | 项目 owner 校验 |
| `POST /api/v1/app-factory/creations/:id/refinements` | feedback、`baseVersionId`、幂等键 → 新 Job | 从用户选择的已保留版本起新工作区。并发冲突须提示，不能覆写源版本 |
| `GET /api/v1/app-factory/jobs/:id` | → 当前结构化状态、阶段、预览是否可用 | 重连先读快照 |
| `GET /api/v1/app-factory/jobs/:id/events?after=<seq>` | → 有序增量事件与下一游标 | 首版轮询，客户端依 seq 去重。超出保留窗口返回重新取快照信号 |
| `POST /api/v1/app-factory/jobs/:id/cancel` | 幂等键 → 当前取消操作状态 | 重投不生成额外取消动作 |
| `POST /api/v1/app-factory/jobs/:id/preview` | 指定已构建 attempt 或候选 → 受限预览引用 | 浏览器只提交标识，由 Host 按授权向可信后端获得描述符 |
| `POST /api/v1/app-factory/creations/:id/releases/:version/install` | 幂等键、预期当前 revision → operation | 首装或升级。版本须有全套合格证据 |
| `POST /api/v1/app-factory/creations/:id/rollback` | 旧的合格版本、幂等键、预期 revision → operation | 复验可达性及兼容性，指回已有版本 |
| `POST /api/v1/app-factory/creations/:id/uninstall` | 幂等键、预期 revision → operation | 取消可见性与启动授权，保留有期限的发行证据 |
| `GET /api/v1/app-factory/operations/:id` | → 准备、检查、激活、失败、完成状态 | owner 校验及安全错误摘要 |

固定语义：未认证/已失效返回 401，已锁定或无功能授权返回受控的无权错误，其他 owner 的不透明 ID 与缺失资源同记 404，状态或 revision 冲突 409，输入不合约 400，限额 429，基础设施暂不可用 503。具体平台锁屏错误保持现有会话约定。管理员诊断单独走角色校验、审计、分页与脱敏。浏览器状态不得作为执行判据。

## 4. 既有系统接入点

| 现有文件/接口 | 复用及新增职责 |
| --- | --- |
| [ADR-011](../adr/ADR-011-cross-app-trusted-identity-and-production-auth.md)、[launch-ticket-routes.ts](../../services/platform-api/src/auth/launch-ticket-routes.ts)、[Files BFF](../../services/file-api/src/auth/routes.ts) | 第一方 `factory.workspace` 的 Manifest 与 grant 含 `session:summary`，现有 Host 用该能力限制 `session.getLaunchTicket`。Factory 专属服务凭据绑定自身 appId 与 Origin，核销后逐请求校验平台会话族，使用独立 host-only HttpOnly Cookie。部署在同一 schemeful site 的独立 HTTPS Origin，兼容现有 SameSite 策略。生成应用与预览无 `session:summary` |
| [Catalog 路由](../../services/platform-api/src/catalog/routes.ts)、[AppManifestSchema](../../packages/system-contracts/src/app.ts) | 继续通过 `GET /api/v1/me/apps` 分发授权。管理端 `PUT /api/v1/admin/apps/:appId` 和用户授权管理保持原契约。共用 Manifest 及 Catalog 规则，增加专属 Publisher 调用入口 |
| [WorkspaceController](../../apps/system/src/services/workspace-controller.ts)、[Core 应用命令](../../packages/system-core/src/applications/commands.ts) | 从服务器刷新目录。可信 Factory 回传的完成事件只触发刷新，宿主自行获取授权目录，不采信客户端的 Manifest。撤销授权后关闭失效实例 |
| [EmbeddedAppHost](../../apps/system/src/application-host/EmbeddedAppHost.tsx)、[Host RPC](../../apps/system/src/application-host/host-rpc-bridge.ts)、[SDK 指南](../sdk/integration-guide.md) | 复用独立 iframe、精确 Origin、一次握手和窗口生命周期。新增预览、目录刷新动作仅授权 `factory.workspace`，由宿主再校验有效 grant、会话及已认证的 Origin。发布完成通知仅为刷新提示，预览请求仅含预览记录 ID |
| [主题 ADR](../adr/ADR-015-platform-theme-system.md)、[Files 主题绑定](../../apps/files/src/features/auth/useFilesSession.ts)、[Production Management SDK](../../apps/production-management/src/integration/SystemSdkBridge.tsx) | 使用 `createWorkspaceClient`、`bindWorkspaceTheme`、`shadcnAdapter`，部署 Manifest 声明主题 `full`。桌面分发最新 revision，切主题不重载业务界面 |

AF-S3 提交专用的 private preview Host 路径和短时访问机制。预览是同一 System 下的独立应用窗口，复用窗口框架和 SDK 连接，记录由可信后端生成并绑定用户、会话、Origin 与制品摘要。预览记录只存在于预览授权域，不进入用户正式 Catalog、Launchpad 或 Spotlight。禁止通过通用任意 URL 打开预览。服务端验证预览权限且过期可撤销。Design 的可交互原型可预览，状态显示“原型”。Build 未通过 Ship 时显示“待验收”，正式安装禁用。预览与正式站从 DNS/Origin、存储、Cookie、制品权限上隔离。

### 4.1 Host RPC 扩展（仅授权 `factory.workspace`）

Host 在 handler 内再次校验 `appId === 'factory.workspace'` 与有效 grant：

| 方法 | 载荷 | 说明 |
| --- | --- | --- |
| `factory.refreshCatalog` | `{}` | Host 自行调用 `GET /api/v1/me/apps` 并 `registerCatalog`，不采信客户端 Manifest |
| `factory.openPreview` | `{ previewId }` | Host 调 Platform API `POST /api/v1/me/app-factory/previews/:previewId` 获取可信 `PreviewDescriptor`，创建不入 Catalog/Dock/Launchpad/Spotlight 且不持久化恢复的 transient 窗口（复用 `EmbeddedAppHost`） |

### 4.2 Platform API 内部与预览/票据接口

| 方法与路径 | 调用方 | 说明 |
| --- | --- | --- |
| `POST /api/v1/internal/app-factory/publish` | Publisher（`factory.publisher`） | 原子 upsert `factory.generated.*` Manifest + owner grant + 审计；CAS `expectedRevision`；返回新 revision |
| `POST /api/v1/internal/app-factory/unpublish` | Publisher（`factory.publisher`） | 原子停用 + 撤销 owner grant + 审计；CAS `expectedRevision` |
| `POST /api/v1/me/app-factory/previews/:previewId` | 浏览器（平台会话） | 校验 Factory grant + 解锁状态，调用 Factory BFF 内部接口换取 `PreviewDescriptor`（含带一次性访问票据 fragment 的 `entry`、`origin`、`stage`、`capabilities`、`window`、`title`、`expiresAt`） |
| `POST /api/v1/me/apps/:appId/access-ticket` | 浏览器（平台会话） | 为 `factory.generated.*` 正式应用换发静态制品网关一次性访问票据 |

Platform API 对应运行配置：`APP_FACTORY_INTERNAL_URL`、`APP_FACTORY_INTERNAL_TOKEN`、`FACTORY_GATEWAY_TICKET_SECRET`、`FACTORY_PUBLIC_HOST`、`FACTORY_ORIGIN_SCHEME`、`FACTORY_OFFICIAL_PORT_BASE` / `COUNT`、`FACTORY_PREVIEW_PORT_BASE` / `COUNT`；生产/测试环境 `ALLOWED_APP_ORIGINS` 与 `CSP_FRAME_SRC_ORIGINS_1..8` 须同步包含 Factory UI Origin 及所有已启用网关 Origin。

## 5. App Factory 交互

| 员工任务 | 页面行为 | 可恢复与失败表现 |
| --- | --- | --- |
| 创建 | Launchpad 打开后显示需求输入区、最近创建和我的应用。一个主操作提交自然语言要求 | 提交锁住重复点击。显示排队、设计、开发、验收的用户可读状态。空、失败、超时、预算耗尽提供实际下一步 |
| 试用 | 候选卡片显示应用名称、版本及验收状态。由宿主打开独立窗口，可继续反馈 | 未就绪或过期有明确状态。窗口关闭不停止任务。重新打开后恢复进度和可用的预览 |
| 修改 | 对当前候选或已发布版本输入反馈，显示基于的版本，启动新 Job | 已安装版本保持可启动，新候选通过验收再显式更新 |
| 安装和管理 | 合格候选展示安装或更新。能在我的应用查看版本、回滚、卸载，完成后可到 Launchpad 打开 | 处理中可关闭页面再续看。发布失败保留上一版本。用户取消、锁屏、权限失效的错误可区分 |

使用真实 `Button`、`Textarea`、`ScrollArea`、`Sidebar`、`Dialog`、`SegmentedControl` 等公开组件与语义 Token。进度使用简短可访问状态，键盘可完成核心操作，窗口小尺寸下布局自适应。普通员工不需要解读日志、Session 或工程方案。管理员诊断可查看分阶段证据摘要，原始输出仍受安全边界控制。设计示意表达任务路径，正式以真实仓库组件和验收为准。

## 6. 预览、部署与发布

1. 进入 Build 前由可信服务预留稳定 App ID、发行版本和正式独立 HTTPS Origin。验证器构建 `dist` 并固化其摘要，生成正式 Manifest。正式 entry 指向不可变版本路径，`allowedOrigins` 由分配记录确定。审查并冻结正式 Manifest 后，把其摘要与源码、制品、验收计划及报告绑定。授权预览可用相同 `dist` 和不同预览描述符，允许的差异限为预览 ID、入口、Origin、访问授权和必要的收窄能力。正式 Manifest 的域、路径或能力变更须使相应发行证据失效并重验。发布历史和回滚沿用同一 App 的正式 Origin。
2. 按环境预分配或明确登记所需 Origin。平台环境的 `ALLOWED_APP_ORIGINS` 启动配置、系统真实入口代理的 `frame-src`、Host 期望 Origin 及制品 `frame-ancestors` 协同。V1 使用预授权的精确 Origin 分配方式。正式 Origin 在卸载后继续保留给同一 App 和 owner，预览 Origin 不跨任务或用户复用。容量耗尽或配置不一致置阻塞。新增环境域须由部署方配置并验证真实响应头，应用生成不获 DNS/代理写权限。
3. 静态网关只提供摘要验证后的对应制品及必要授权引导。宿主从可信端获取仅对指定 App、版本、Origin 和用户会话有效的一次性访问凭证，以受控换票写入该 Origin 的短期 host-only Cookie。凭证经 POST 体传递，禁止进入 URL、日志或 SDK 消息。采用精确 CORS 与来源校验，网关校验当前平台会话、owner、授权和版本。浏览器已下载内容的边界详见安全文档。网关协议由 AF-S3/AF-S5 实机联测后定稿。
4. Ship 的测试通过后由可信 Publisher 把合格制品部署到待激活位置。复用私有 Host 路径，由专用验收身份拿到短期预激活访问许可，在精确正式 Origin 检查入口、主要资产与宿主握手。该许可只绑定验收态、指定版本、制品摘要、目标 Origin 和验收会话，不产生普通用户 grant 或目录记录。预激活检查合格后 UI 提供安装。用户点击后 Publisher 复验操作权限、版本、全部证据与尚在有效期的健康状态。Platform API 内网入口使用独立服务身份，限制 `factory.generated.*`、允许的 owner/caps 与当前操作，复用管理路由的校验与审计领域逻辑。一次平台事务先登记 Manifest，再写入 owner grant 与最小审计记录，操作键与 CAS revision 阻止重复和乱序写入。公开浏览器管理接口继续维持原鉴权。
5. 通过预激活检查并提交后，才在 `/me/apps` 投影正式可启动状态。提交后的健康检查失败时立即补偿回最近健康版本，首装则撤销激活和授权。跨库步骤保留操作阶段和关联 ID，重启先与平台操作结果对账。状态不明时暂停候选的新启动许可，已确认健康且仍授权的旧版持续可用。发布成功后触发可信 `refreshCatalog()`，已打开的窗口按既有 revision 重载与握手。
6. 升级创建新不可变版本。回滚以新 Catalog revision 引用旧的已通过且仍兼容的摘要，旧制品仍需重验兼容性。涉及用户持久数据结构时在计划中规定升级、向后读取与回滚策略。卸载撤销 Catalog grant、访问许可及预览引用。保留审计、版本和历史策略按运维配置执行，禁用 App 的既有窗口由目录刷新关闭。V1 生成应用默认仅创建者可安装及访问，不引入跨用户分发。

计算器可按稳定的、创建者独占的发行 Origin 持久化非认证历史数据。预览历史与正式历史分开。对同一应用的版本遵守兼容历史格式。访问引导和会话失效时不把持久数据交给其他用户。剪贴板能力由 AF-S3 先做 Chromium/WebKit 实测。由真实用户手势触发，若宿主必须授予 Permissions Policy，仅显式授权指定正式/预览 Origin 所需的 `clipboard-write`，或经过 ADR 的等价窄能力。不可为所有 iframe 开放。
