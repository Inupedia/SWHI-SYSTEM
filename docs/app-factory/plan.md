# SWHI System · App Factory V1 开发总计划

> 状态：V1 基础设施与 AF-S8–S15 通用化/可靠化收敛已落地，历史 Sprint 计划与验收记录均归档至 [`docs/archive/sprints/`](../archive/sprints/)。
>
> 需求基线：[App Factory 完整建设方案](https://chatgpt.com/s/t_6b18f9865a408191b7f251d646876da4)。
>
> 给下一位实施 Agent：先读本文、关联规格（[架构](architecture.md)、[工程](engineering.md)、[安全](security.md)、[验收](acceptance.md)）与归档验收记录。阶段授权、运行时实测和交付验收是三个独立条件。

## 1. 目标与开工条件

员工从真实 SWHI Launchpad 打开 App Factory，输入任意合规应用需求。系统使用真实 DSH 完成 Design → Build → Ship、动态验收契约、独立审查和返工。员工在系统窗口试用合格产物，明确点击安装，获得独立可启动的应用。关闭 App Factory 后仍可从 Launchpad 打开应用。用户可基于已交付版本提出改进、更新、回滚和卸载。科学计算器只作为外部 benchmark，不定义生产引擎的业务语义。

App Factory 是 SWHI 第一方独立 Origin 应用。“原生”指真实 Catalog、Launchpad、窗口及 SDK 集成。架构分为 App Factory UI、Engineering Service 和官方 DSH Runtime 三部分。生产部署使用官方 `sdk` profile，DSH 与 SWHI 独立进程及升级。V1 不启用 DSH Web/Desktop UI，不改 DSH Core，不重写 Agent Loop、Session、Subagent、Provider 或工具运行时。沿用现行 Web Runtime 及其能力声明。V1 范围外为 Tauri/Rust、独立模型平台、可视化工作流、RAG、低代码引擎、应用商城、多智能体组织管理、独立 Preset 仓、自动合入 Monorepo 及系统 Core 自动修改。

- **阶段授权**。根目录 `AGENTS.md` §1 当前禁止接入 LLM/Agent。实施负责人开始写代码前须取得明确阶段授权，并在同一开工变更中限缩更新 §1，使 DSH 只允许在 App Factory 新阶段的隔离服务内运行。现有 System AI 占位、生产禁入 fixture、包依赖及安全约束继续生效。[ADR-016](../adr/ADR-016-app-factory-runtime-and-release.md)
- **运行环境**。实施负责人提供隔离 Linux Runner、独立 PostgreSQL 测试库、可分配的预览和正式 HTTPS Origin、系统 QA 环境。凭据走服务端秘密配置。候选 DSH 版本须在 AF-S1 实测，视觉审查模型须在 AF-S2 验证可用。[调研](../archive/research/2026-12-09-app-factory.md)
- **发布权限**。实施负责人将 Catalog 写权限限定在可信 Publisher 上。测试和演示仅使用获授权的目标环境。初次安装、更新、回滚与卸载均由用户明确操作。Codex 负责实现平台与保障机制，计算器业务代码必须由正式流程中运行的 DSH 生成。

## 2. 实施目录及所有权

| 路径 | 状态 | 边界 |
| --- | --- | --- |
| `apps/app-factory/` | 新增 | `src/app` 装配，`features/{conversation,creations,preview,releases}` 分域，`services` 调 BFF，`state` 为前端状态，根部含 Manifest 与包配置 |
| `packages/app-factory-contracts/` | 新增 | 纯 TS/Zod DTO、状态与判定契约，单向复用 System Contracts |
| `services/app-factory/` | 已交付 | `src/{artifacts,audit,auth,budget,config,db,domain,gateway,jobs,models,preview,release,routes,runner,verification}`、独立 Node 24 `runner/`、静态制品网关 `gateway/`、数据库迁移与测试 |
| `services/app-factory/engineering/` | 已交付 | `prompts/`、`skills/`、`templates/app-template/`、`upstream/`、`upstream.lock.json`、`NOTICE.md`、`README.md` |
| `infra/app-factory/` | 已交付 | Node 24 SDK Runner 运行契约、容器/Compose 配置（`infra/compose.factory.yml`）、Origin/端口规划、隔离 PostgreSQL 与制品托管配置 |
| `tests/app-factory/` 与 `tests/e2e/` | 已交付 | 场景测试、隐藏测试与真实宿主 E2E 入口。生产镜像排除隐藏测试、fixture 和测试账号 |
| `apps/system/src/{application-host,services}`、`services/platform-api/src/{catalog,auth,config,middleware}` | 按 Sprint 最小扩展 | 身份交接、用户授权预览、可信安装写入、目录刷新及精确 Origin 配置。公共协议变更须向后兼容 |
| `docs/app-factory/`、`docs/archive/sprints/AF-S*-{plan,validation}.md` | 权威规范 / 归档记录 | 现役规范留驻 `docs/app-factory/`，已完成 Sprint 计划与验收记录归档于 `docs/archive/sprints/`。任务源码、预览、产物与 DSH 会话持久卷位于仓外 |

禁止将生成任务的工作区、产物、报告和会话目录加入主仓 workspace 或 Git。模板在仓内维护。应用生成与每次发布只构建独立产物。Files、Production Management 和共享 UI 源码作为只读标准与回归基线。

## 3. 开发顺序与派发

| Sprint | 实施契约 | 验收记录 | 下游解锁 |
| --- | --- | --- | --- |
| AF-S1 DSH SDK 集成 | [计划](../archive/sprints/AF-S1-plan.md) | — | 精确客户端版本、真实模型与会话/后代、进程边界 |
| AF-S2 Engineering Preset | [计划](../archive/sprints/AF-S2-plan.md) | — | 六个 Skills、三阶段工作流、受信任状态与独立审查 |
| AF-S3 App 工程环境 | [计划](../archive/sprints/AF-S3-plan.md) | — | 空白模板、只读分发、外部验证、真实隔离预览 |
| AF-S4 App Factory UI | [计划](../archive/sprints/AF-S4-plan.md) | — | 创建、试用、反馈、取消、续看和版本管理可操作 |
| AF-S5 构建与发布 | [计划](../archive/sprints/AF-S5-plan.md) | — | 可信部署、授权、注册、安装、更新、回滚和卸载 |
| AF-S6 科学计算器 E2E | [计划](../archive/sprints/AF-S6-plan.md) | — | 从用户需求到正式安装的真实、可复核证据 |
| AF-S7 稳定性和对照 | [计划](../archive/sprints/AF-S7-plan.md) | [最终记录](../archive/sprints/AF-final-validation.md) | 失败注入、全系统回归、A/B 对照和现场交付 |
| AF-S8 通用化、真实质量门禁与隔离整改 | [计划](../archive/sprints/AF-S8-plan.md) | [记录](../archive/sprints/AF-S8-validation.md) | 生产引擎不含 benchmark 业务逻辑；动态验收契约被冻结；失败结论不可降级；真实隔离与上游能力有证据 |
| AF-S9 Harness Engineering 与 L1 真实交付 | [计划](../archive/sprints/AF-S9-plan.md) | [记录](../archive/sprints/AF-S9-validation.md) | Ship→Build 自动返工、实时预算、Engineering Pack、固定 UI 矩阵与真实 L1 应用闭环 |
| AF-S10 工作台与 Harness 效率 | [计划](../archive/sprints/AF-S10-plan.md) | [记录](../archive/sprints/AF-S10-validation.md) | 单侧栏工作台、统一 Composer、Visual Reviewer 隔离与上下文成本治理 |
| AF-S11 创建与交付体验收敛 | [计划](../archive/sprints/AF-S11-plan.md) | [记录](../archive/sprints/AF-S11-validation.md) | 简短需求引导、System 窗口试用、发布状态恢复、版本证据与组件 AST 校验 |
| AF-S12 模型 API 连接管理 | [计划](../archive/sprints/AF-S12-plan.md) | [记录](../archive/sprints/AF-S12-validation.md) | 管理员在工厂设置内测试并持久化多模型 Provider 连接（ADR-017） |
| AF-S13 执行检查点与任务恢复 | [计划](../archive/sprints/AF-S13-plan.md) | [记录](../archive/sprints/AF-S13-validation.md) | 证据驱动返工、持久卷检查点恢复与暂停续跑（ADR-018） |
| AF-S14 DSH Runner 编排升级 | [计划](../archive/sprints/AF-S14-plan.md) | [记录](../archive/sprints/AF-S14-validation.md) | 分级调度、会话交接与用量计量（ADR-019） |
| AF-S15 可靠性收敛、多轮回归与设计原型预览 | [计划](../archive/sprints/AF-S15-plan.md) | [记录](../archive/sprints/AF-S15-validation.md) | 任务/取消原子提交、跨库发布补偿与对账、Design 隔离原型预览、持久化预算策略与真实 20 关游戏全链路验收（ADR-020） |

依赖顺序为 AF-S1 → AF-S2 → AF-S3 → AF-S4 → AF-S5 → AF-S6 → AF-S7。可提前编写互不依赖的测试与运维资料。发布与宿主的跨包接口由主集成 Agent 固定后再拆写，避免多个 Agent 同改契约、边界规则、迁移或入口。流程沿用 Plan → Develop → Test → Review → Commit → Push。由有提交或推送授权的角色执行对应动作。

派给实施 Agent 时同时交付：本总计划、Sprint 允许改动清单、关联规格、前序实测证据和隔离环境入口。新增独立模块按职责拆文件，避免扩写已有路由、控制器或 Shell 大文件。迭代先跑关联模块快测。每个 Sprint 收口统一运行边界、设计、lint、typecheck、test、build、E2E，并在涉及 UI 时记录 `test:quality` 与 `test:visual`。以仓库项目门禁为准。合并前核对变更范围、既有行为、测试覆盖及证据与提交一致性，严禁删除或弱化断言掩盖失败。

## 4. 规范索引与需求覆盖

| 共享方案 | 本仓权威规格 |
| --- | --- |
| §1–4 产品目标、三单元、目录、官方 SDK | 本文 §1–2、[架构](architecture.md)、[上游](upstream.md)、AF-S1 |
| §5–6 专业能力、六个 Skills、三阶段 Workflow | [工程](engineering.md)、[上游](upstream.md)、AF-S2 |
| §7–8 设计系统、模板、合规验证、应用体验 | [工程](engineering.md)、[架构 §5](architecture.md#5-app-factory-交互)、AF-S3–S4 |
| §9–10 发布、Manifest、隔离和权限 | [架构 §6](architecture.md#6-预览部署与发布)、[安全](security.md)、AF-S3–S5 |
| 计算器、任务清单、库存管理及 Preset 对照 | [验收](acceptance.md)、AF-S6–S8；计算器逻辑仅用于 benchmark |
| §17–21 Sprint、十项交付、16 项现场检查、开发目标及排除项 | 本文、[验收](acceptance.md)、七个 Sprint 计划与记录 |

## 5. 实施默认值与待实证项

- **研究确认**。SWHI Node 22 和候选 DSH Node ≥24.9 必须分开。复用 Manifest 和 Catalog 域能力，补充发布器专用入口、授权预览和即时目录刷新。发布器复用正式平台数据路径。
- **实施设计**。选择独立 Node 24 SDK Runner、独立 Factory 数据库、稳定的每 App 正式 Origin、隔离的预览 Origin、显式安装和不可变版本。使用持久队列及有序事件，首版 BFF 支持游标轮询。详细决定见架构、安全和 ADR。
- **待验证**。真实模型凭据及视觉路由、官方 Workflow 的宿主控制与重启语义、五个上游能力的 DSH 兼容性、双浏览器跨源结果复制与历史隔离、测试及正式环境 Origin/证书。每个 Sprint 的阻塞处理以对应计划为准。愿景、接口建议和发布证据分别记录。
