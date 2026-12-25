# App Factory V1 安全边界与运行要求

## 1. 隔离与信任主体

| 主体 | 权限和强制点 |
| --- | --- |
| 已解锁的员工 | 创建与访问自己的 Job、事件和发行记录。每次写防 CSRF。取消和发布经 BFF 校验，其他用户资源不可枚举 |
| App Factory BFF | 依据 ADR-011 换票及逐请求核验。使用 Factory DB 控制面角色，只传最小信息给任务 Runner |
| SDK Runner / DSH / 生成代码 | 独立任务容器、专属 UID/文件系统、资源限额。只写当前工作区和该 Job 的 DSH home。只读系统规范、公共包和预审模板。无 Pipeline 控制状态、隐藏测试或部署凭据 |
| 独立 Reviewer 与 QA | 读取已冻结的候选和需求，通过专用浏览器测试身份访问明确目标。只能写独立证据区，不能授权、注册或改产物 |
| 可信验证器 | 使用只读测试与评估代码。隔离执行生成项目的编译和测试，产物摘要与证据由可信进程写入。不会执行任意 Agent 提供的发布指令 |
| 可信 Publisher | 只接收来源可信且结构合约通过的 evidence。服务身份绑定 Factory 命名空间和允许操作。使用单独存储和最小 Catalog 能力 |
| 静态制品网关 | 按 Origin/版本/用户授权只读提供产物，预览与正式分域。Cookie 和可用资源范围均局限在该应用 |
| 平台宿主与 Platform API | 权威身份、窗口、目录和能力校验。隔离发布写入与浏览器管理写入，保留审计 |
| 模型 Provider | 仅接收当前任务必要模型输入。上线前确认目标 Provider、模型、企业源码及需求数据政策，首版工作区不提供生产业务数据 |

所有名称、标题、事件和可见错误按纯文本渲染。诊断可截断及脱敏，报告的文件链接由服务从已验证对象生成。未登录、锁屏、退出、撤销授权的业务 API 与静态访问引导失败。所有浏览器写操作校验精确 Origin 和绑定会话的 CSRF。首个会话换票的身份依据沿用 ADR-011。服务器间入口使用私网、专用凭据和请求合约。部署使用 host-only Secure、HttpOnly Cookie，无父域会话共享。禁止把平台认证 Token 转给 iframe 或放入浏览器存储。

## 2. Runner、模型及日志

- 容器以非 root、默认无额外 capabilities、只读根文件系统启动。配置进程、CPU、内存、磁盘、单产物与总输出大小、最大执行时长。任务只挂载当前工作区、只读可信输入和独立持久 DSH home。Worktree 只用于 Git 工作版本。禁止挂载 Docker socket、宿主 home、其他任务卷、平台秘钥及生产网络。构建与测试执行生成项目代码时同样隔离。
- 网络默认拒绝。DSH 模型通道只允许配置的 Provider，构建使用受控镜像/包源，QA 浏览器只允许指定 SWHI 测试 Host 与已授权预览。普通 Shell 和生成应用不能复用模型出站能力。明确禁用未批准的 MCP、可被模型修改的插件配置和不需要的工具。调研时识别官方 SDK 启动安装可能含 Web 包，运行验收检查实际监听器及 profile 组合。
- 模型原始 API Key 统一加密保存在独立 `services/ai-api`（`swhi_ai`）中，永不下发至 App Factory BFF 或 Runner（[ADR-035](../adr/ADR-035-unified-ai-platform-and-ioc-actions.md)）。任务派发时，Factory BFF 向 `ai-api` 申请绑定当前任务预算上限与有效期的短期 `leaseToken` 及受控代理端点 `/api/v1/internal/ai/proxy/v1`；Runner 子进程仅持有该短期租约凭据，工具进程环境和可读挂载均不含上游密钥。
- DSH `approval/request` 或原生权限实现执行期策略辅助。进程/文件/网络的外层隔离继续独立强制。启动时验证 profile 路由、版本、挂载、权限、出站和凭据隔离，不能满足则拒绝接单。
- 输出先解析 schema，再按允许字段写用户事件。原始会话、模型 payload、stdout/stderr、截图、trace、测试输入和报告分别控制保留期与访问。返回稳定错误码、可说明原因和关联 Job，不返回具体 Key、内部连接地址、文件系统位置或原始授权头。管理端调阅按角色授权并审计。
- 容器和所有后代停止前不承诺取消成功。开发环境也必须检验超时、Runner 异常退出和凭据失效后的安全回收。Runner 不能写工作流定义、状态表、上游锁、测试夹具、浏览器系统凭据、发布证据或可信应用目录。

## 3. iframe、制品和权限

- 每 App 正式 Origin 独立，长期与 App ID 及 owner 绑定，包含卸载及重装。预览用不同于正式环境的 Origin，按隔离任务分配，不跨任务或用户重新分配。禁止不同应用共享 Origin 的路径隔离。用户无法用未验证的 URL、Manifest 或脚本直接创建正式窗口。
- 延续 Host `event.source`、精确 `event.origin`、单次 nonce、协议版本和 MessagePort 连接检查。匹配环境的精确 HTTPS allowlist，避免多应用共用 Origin 或同 Origin 嵌入。使用现有兼容的 `trusted_internal` 运行夹具，生成 App 经可信准入且只分配必要 SDK 权限。初始候选限 `theme:read` 与确实用到的 `window:title`。屏蔽 launch ticket、session summary、widget、context 等与计算器不相关的能力。
- 预览和正式产物的 CSP 由托管服务控制，限制脚本、默认网络访问、连接、下载、弹窗、顶级导航、表单、摄像头等权限，只按合规需求开最小能力。System 的 `frame-src` 只许可预登记来源。产物 `frame-ancestors` 只许可实际 System Origin。除了验证时的显式授权，拒绝缓存或注册可在发布治理之外长期运行的 Service Worker。配置按环境提供。
- 制品网关按 Origin/版本/当前会话授权请求，发布状态改变触发后续访问撤销。使用有期限、限定 audience 且一次性兑换的访问引导。权限缓存用明确短时限，撤销后阻止新请求或启动并关闭失效宿主窗口。已交付到浏览器的字节无法远程销毁，私有响应禁止共享缓存，避免提前向无权用户下发。
- 发布核验路径范围、非普通文件、摘要、资产和 Origin，拒绝跨命名空间更新。Catalog admin 通道保持既有会话要求。服务发布通道单独校验身份、命名空间、允许运行能力、owner、目标 revision、操作幂等和环境。生产验证报告不能由应用控制，任何校验未完成时不进入可安装状态。
- 构建及模型日志禁止直接进入 Web HTML。预览、生产制品和发布伤害范围在 AF-S3、AF-S5 通过隔离测试核验，隐藏测试仅运行在授权 QA 环境。产品流程中默认拒绝读取或处理真实业务身份、Files 内容、Production Management 数据及生产账号。

## 4. 运营与故障恢复

生产默认关闭 `APP_FACTORY_ENABLED`。部署启用前填写版本/摘要、精确 Origins、DSH Provider 与视觉路由、数据和日志保留期、库/资源后台配额、支持联系角色及开关关闭流程。配置 `APP_FACTORY_RUNTIME=dsh`、`APP_FACTORY_MAX_CONCURRENT_JOBS`、`APP_FACTORY_MAX_SUBAGENTS`、`APP_FACTORY_WORKSPACE_ROOT`、`APP_FACTORY_ARTIFACT_ROOT`、预算和截止时间。路径及凭据只能由运维设置，不接受用户指定。首次启用先阶段验收，回退顺序为停接单与授权变更、核对运行中操作、撤销有问题版本、恢复最近合格版本、保留证据。

诊断日志关联 Job、阶段、attempt、Session 引用、候选摘要、发布 operation 和 Catalog revision。对未知发布结果按记录对账再重试。未达健康的候选不得进入正式可启动目录。后台启动后 reconciler 清理超出保留期且无活跃引用的工作区和回收失败产物，已安装与可回滚制品保留依据版本策略。生产移除制品和永久删历史由明确的运维操作负责。验证清单见 [验收](acceptance.md)。
