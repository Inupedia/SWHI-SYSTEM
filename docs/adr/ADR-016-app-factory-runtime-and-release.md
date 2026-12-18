# ADR-016 · App Factory 独立运行时与可信发行

- **状态**：已接受（阶段授权于 2026-12-09 由实施负责人下达；见 [`docs/app-factory/architecture.md`](../app-factory/architecture.md) 与 `AGENTS.md` §1）。
- **关联**：[ADR-004](ADR-004-application-host-and-trust-boundary.md)、[ADR-006](ADR-006-sdk-protocol-and-capabilities.md)、[ADR-011](ADR-011-cross-app-trusted-identity-and-production-auth.md)、[ADR-015](ADR-015-platform-theme-system.md)、[App Factory 架构](../app-factory/architecture.md)。

## 背景

App Factory 需要运行真实代码生成任务，并把经验证的独立应用投影到现有 Catalog。官方 DSH 候选运行包要求 Node ≥24.9，SWHI 主仓限定 Node 22。现有 Catalog 管理写接口使用管理员浏览器会话与 CSRF，应用核销凭证绑定特定 App 和 Origin。现有 SDK 宿主从已授权目录接收可信 Manifest。

## 决策

1. 保留 Web First 与宿主 SDK 边界。Engineering Service 管理任务，隔离的 Node 24 Runner 用同版本官方客户端连接 `sdk` profile。DSH 继续拥有 Agent、模型、Session、工具和 Subagent。
2. Design、Build、Ship 的晋级由可信服务依据绑定产物摘要的机器证据与独立审查记录执行。优先采用可受信任调用的 DSH Workflow 能力。AF-S2 若证明该机制无法保障持久化与返工，由 Factory 补最小状态控制，继续使用原生 Agent 和 Subagent。
3. App Factory 复用 ADR-011 交接平台身份。预览由可信宿主核发，使用独立 Origin 和最小能力。正式应用由可信 Publisher 请求 Catalog 激活，经现有授权目录和窗口启动，以稳定 App ID 和精确的独立 Origin 管理版本。
4. Catalog 复用 Manifest 验证、有效权限、目录及审计机制，新增绑定生成应用命名空间的服务发布契约。发布器只接收合格证据，原子提交 Manifest、启用状态及用户授权。发布与工作执行环境、凭据和数据访问分离。

### AF-S10 · Visual Reviewer 附件与权限

可信 Runner 负责把浏览器 QA 截图存入当前 Reviewer 的 DSH 附件目录。DSH 以内容引用接收截图，附件入库所需的祖先目录同步权限保留在 Runner。Reviewer 进程经 Landlock 限制，可写独立会话和空工作区，可读专用补丁和可信 Skills。专用补丁停用 Shell、文件工具和子代理。应用源码、项目制品和共享会话根不授予 Reviewer。报告继续由可信 Runner 按已查看截图和摘要验证。

## 影响与验证

主仓工具链可独立于 DSH 更新。新部署依赖隔离 Runner、可分配 HTTPS Origin、制品托管和可信发布凭据。旧目录读取与管理 API 行为须兼容。通过 AF-S1 运行实测、AF-S3 预览隔离、AF-S5 Catalog/回滚集成以及 AF-S6–S7 真实端到端证据确认本决策。[架构](../app-factory/architecture.md) · [安全](../app-factory/security.md) · [验收](../app-factory/acceptance.md)
