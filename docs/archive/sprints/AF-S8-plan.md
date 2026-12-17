# AF-S8 · App Factory 通用化、质量门禁与隔离整改计划

> 状态：`PARTIAL / BLOCKED`。基线提交 `4488ca0`。生产引擎通用化、预算与隔离整改已落地；真实 NEG-06、三类 App 完整生成/安装和 Preset A/B 仍待执行。详细结果见[验收记录](AF-S8-validation.md)。本 Sprint 保留 DSH、三阶段工作流、发布生命周期与现有系统集成。
>
> 来源：[架构纠偏任务](https://chatgpt.com/s/t_6b1a17ed6a7481919879d261ba98cf41) · [开发总计划](../app-factory/plan.md) · [通用验收规格](../app-factory/acceptance.md)

## 目标与边界

1. 生产 Runner 只处理通用需求、规格、验收契约、源码、测试、构建和发布证据。计算器功能与 `CAL-*` 用例移入生产镜像之外的独立 benchmark；保留现有测试覆盖。
2. Design 根据真实需求生成可追踪的 App Spec 和动态验收契约。独立 Reviewer 可以补充并审查契约；可信宿主校验后冻结契约。Build 只能读取冻结契约，不能修改验收标准、隐藏测试或可信证据。
3. Reviewer 原始 verdict 与可信发布决策分离。Blocker、适用的 Major、无效/缺失报告、QA 失败与预算耗尽均不得晋级；Minor/Note 可以按策略保留为 advisory，不能改写原始报告。
4. 移除构建后注入的主题与布局 CSS。Design 与 Build 在同一 React/Vite 源码上工作，直接使用真实 `@swhi/system-ui` 和 SDK；通用 UI 合规检查复用平台设计规范与静态检查。
5. 收紧 Reviewer、生成 Agent、构建/测试进程与可信验证器的文件和凭据权限；修复 NEG-06，并实测取消、超时、预算和资源限制。
6. 研究并实际适配可用的 BMAD、Superpowers、gstack 等上游资产，保留来源、许可证、摘要及适配记录；不引入新的 Agent Framework，不修改 DSH Core。

## 先决条件与不可伪造项

- 仓库 `AGENTS.md` 已将 DSH/模型调用限制在 `services/app-factory` 的隔离 Node 24 Runner；该约束继续生效。
- 仓内静态检查和隔离测试可在本机完成。真实 DSH 生成、视觉模型审查、远端安装与 Launchpad 验收、跨 Job 容器攻击测试以及 General/Engineering Preset A/B，必须在授权的 SWHI QA 环境与真实 Provider 中执行；缺少环境或凭据时标为 `BLOCKED`，未启动则标为 `NOT RUN`。
- 不向 Git、生产镜像或普通生成工作区加入隐藏测试、默认演示账号、真实任务产物、会话或凭据。

## 实施顺序

1. 先更新本计划、[通用验收规格](../app-factory/acceptance.md)、本轮验收记录与 `docs/progress.md`。
2. 盘点并隔离生产路径中的业务固定项；引入版本化的通用 Acceptance Criteria 契约及 Design 冻结快照；将 calculator QA 迁入独立 benchmark 入口。
3. 修复 Design、Build、Ship gate 与 completion 序列化：保留报告原值、分类阻断项、允许有限真实返工，耗尽预算后以 `blocked`/`failed` 结束。
4. 改造同源 React 原型与通用系统 UI 校验，移除 `injectVisualGuard`；将平台级缺陷定位并修复到 system-ui、主题适配器或标准模板。
5. 明确进程环境白名单，建立只读 Reviewer 输入和隔离输出，保护冻结规格、隐藏测试及可信报告；覆盖 NEG-01–12 和进程生命周期。
6. 对照上游锁和许可证，按实际可加载资产更新 Engineering Preset；只将经过加载与调用证据验证的能力计为已融合。
7. 执行局部回归与六项仓库门禁，复核 diff 和原始证据；具备真实 QA 环境时再运行三个不同类型 App 的同一生产工作流及 Preset A/B。
8. 针对最新真实 DSH 会话暴露的上下文成本，压缩 Design 的发现/写入往返，并在 Design 与 Build 阶段之间切断历史会话上下文；不降低动态规格、真实 UI、独立审查和可信门禁要求。

## 完成条件

- Runner 生产模块、模板、Prompt、隐藏测试协议和发布报告不含 calculator 专属业务假设；calculator benchmark 独立运行且原有 24 项功能及 UI 覆盖不丢失。
- 冻结的动态契约由可信程序校验、哈希并用于通用 Ship 验收；未冻结、未通过审查或被 Build 修改的契约不能晋级。
- 任何 Reviewer/QA 失败均保留原始报告并进入真实返工；不能通过归一化、合成 screenshot viewed、或补写通过结果发布。
- 构建与测试进程不继承模型密钥、Runner Token 或平台凭据；Reviewer 不能写源工程、正式验收证据或其他 Job 数据。NEG-06 有真实隔离环境证据。
- 所有仓库门禁、UI 检查和真实运行项均记录准确状态。三个应用真实生成、部署验收及 A/B 仅在实际跑完后标为 `PASS`。

## 允许改动

- `services/app-factory/**`、`packages/app-factory-contracts/**`、`apps/app-factory/**`、`tests/app-factory/**`、`scripts/app-factory-*.mjs`、相关 CI / 容器清单及 App Factory 文档。
- `packages/system-ui/**`、`packages/system-theme-adapters/**` 或标准模板仅在证明确有平台公共缺陷时作最小修复，并补相应回归证据。
- `AGENTS.md` 的 DSH 隔离限制保持不变。不得改 DSH Core、系统认证、平台 API 无关逻辑或既有业务应用。
