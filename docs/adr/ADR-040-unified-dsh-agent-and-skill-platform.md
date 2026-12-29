# ADR-040：统一 DSH 智能体执行引擎、原生 Skill 体系与企业双层治理架构

- **状态**：已采纳
- **日期**：2026-12-29
- **关联**：[ADR-016](ADR-016-app-factory-runtime-and-release.md)、[ADR-018](ADR-018-app-factory-job-recovery.md)、[ADR-019](ADR-019-dsh-runner-orchestration.md)、[ADR-020](ADR-020-factory-consistency-and-prototype-preview.md)、[ADR-030](ADR-030-message-maturity-and-agent-slots.md)、[ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md)

## 1. 背景与阶段 0 实证结论

[ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md) 确立了 `apps/ai` + `services/ai-api` 作为全平台模型连接、密钥库、应用准入与业务工具编排中心，但在智能体编排与工程维护层面仍存在三项核心短板：

1. **缺乏可复用的 Skill（标准操作规程）抽象**：内置智能体以硬编码常量维护在 `services/ai-api/src/agents/store.ts`，专业规程（如水利四步校审、提资依赖核查）只能塞入单段 `systemPrompt`，无法按需加载、独立演进或在多智能体间复用，也不兼容业界标准 `SKILL.md`。
2. **双运行时割裂**：通用对话采用 `ai-api` 内置的 `@langchain/langgraph` 手写图循环，而 App Factory 采用 `@deepseek-ai/dsh` 原生 Harness，推理循环、子智能体与会话持久化存在两套体系。
3. **治理与权限粒度不足**：仅支持管理员单层全局智能体配置，缺少「组织级 / 个人级」双层治理、不可变版本快照锁定、挂载 Skill 后的最终生效权限预览，以及长耗时审批暂停期间短期访问凭据的安全续签机制。

在冻结本决策前，已在 `Node v24.24.0` + `@deepseek-ai/dsh@0.4.0-rc.1` 上完成阶段 0 源码核查与六项真实验证：

- **源码边界核实**：`0.4.0-rc.1` 新增 `sdk-preset` profile、按智能体作用域隔离的 `dsh-mcp-client` / `dsh-skill-filesystem`（支持 `includeDefaultRoots: false`）以及子智能体 `allowedAgentPresets` 白名单；但 `dsh-agent-preset` 的原始 Cordis YAML 仍可执行宿主代码（含 `!!js` 标签），且 `dsh-fs-sandbox` 在所有模式下均放行本地文件读取（`Reads pass through in every mode`），`dsh-agent-team` 亦不负责跨进程协调或异常归属释放。
- **实测延迟与内存基线**：单次冷启动拉起 `dsh` 子进程并完成 MCP 握手首字耗时 `1,793–1,900 ms`，单个 `dsh` 子进程常驻 RSS 约 `516 MB`；而在已就绪的常驻受限子进程内执行热轮次首字仅 **`16–26 ms`**（跨进程重启 `resumeSession` 约 `1.59s`）。该数据直接证明：受限业务环境必须采用**有界并发热会话池 + 空闲 TTL 回收**，既避免每轮 `1.8s` 冷启动，又防止子进程无上限驻留引发宿主机 OOM。

## 2. 核心架构决策

### 2.1 架构总纲：统一 DSH 引擎，平台掌握治理权，分离两类执行环境

SWHI 以 `@deepseek-ai/dsh`（基线 `0.4.0-rc.1`）作为统一智能体执行引擎，原生复用其推理循环、按需 Skill 加载、子智能体与任务图能力；`services/ai-api` 统一掌管身份治理、定义版本、权限上限、模型密钥、租约凭据、真人审批与脱敏审计：

1. **一套统一执行协议，两类物理分离的执行环境**：
   - **受限执行环境（业务智能体）**：采用 `profile: 'sdk-preset'`，有界热子进程池（默认 `4–6` 个并发热槽位，空闲 `3–5` 分钟 TTL 自动回收，后续轮次经 `resumeSession` 无缝恢复）。启动补丁**彻底移除 `tool-bash`、`tool-pwsh`、`tool-fs`、`tool-fs-search`、`tool-web`、`tool-cordis`、`tool-plugin-manager`、`upstream-skills` 与 `mcp-resources`**，仅允许经内部 MCP 桥调用已授权业务工具与按需加载锁定快照中的 Skill。
   - **隔离执行环境（代码与构建前推理任务）**：按 Job 独立进程、独立工作区、独立临时目录与独立短期凭据，外层叠加 Linux `landlock-exec` 与无外网容器网络隔离。
2. **App Factory 职责解耦（审视并继承 ADR-016 / 018 / 019 / 020）**：
   - **完整保留** App Factory 的 `Design / Build / Ship` 工程状态机、原子检查点、Worker 冻结制品与 `IntegrationReceipt`、确定性构建、Chromium/WebKit 双浏览器隐藏 QA、`verifyAndRenderShipEvidence` 确定性证据核验及跨库发布回滚机制。
   - 在阶段 4 仅将其中的智能体推理调用收拢至统一 DSH 运行时隔离档，不削弱任何既有工程门禁。

### 2.2 Skill 原生化、Agent 定义受控化与不可变版本锁定

1. **定义格式分层**：
   - **Skill（操作规程）**：全面采用兼容 Anthropic Agent Skills 的原生 `SKILL.md`（YAML frontmatter `name`、`description`、`allowed-tools` + Markdown 步骤正文）及可选 `references/*` 参考资料目录；内置 Skill 存放于 `services/ai-api/skills/<slug>/SKILL.md`（只读受信），支持 `SKILL.md` 一键导入与导出。
   - **内置智能体**：从 TS 硬编码常量迁出为 `services/ai-api/agents/<slug>/` 文件化受信定义，删除 `BUILTIN_AI_AGENTS` 大常量；管理员或员工可一键「复制内置为自定义」。
   - **自定义智能体**：用户与管理员仅编辑 SWHI 声明式业务字段（名称、分类、角色指令、模型角色、挂载 Skills、工具策略、允许委派的子智能体），由平台使用纯 `JSON.stringify` 编译生成受控 `sdk-preset` 启动补丁（**严禁开放原始 Cordis YAML 或任意插件配置**，根绝 `!!js` 宿主代码执行风险）。
   - **受控参考资料读取**：由于受限环境不挂载 `tool-fs`，Skill 附带的 `references/*` 统一由内部 MCP 桥提供受路径收敛与 `maxEvidenceBytes` 约束的 `read_skill_reference` 工具按需读取。
2. **仓外不可变快照与运行版本四元组锁定**：
   - 自定义智能体与 Skill 每次保存均在仓外持久目录生成递增不可变版本快照（`v1, v2, ...` + `contentSha256`），PostgreSQL 仅存治理元数据与版本索引，支持任意历史版本回滚。
   - 每次任务运行在 `run` 记录中强制锁定 `{ agentVersion, skillVersions, runtimeVersion, policyVersion }`，进程重启或审批跨天恢复时严格挂载原锁定快照。

### 2.3 授权上限公式、内部 MCP 桥与双用途可续签短期凭据

1. **严格区分授权上限与按需激活范围**：
   $$\text{授权上限} = \text{用户权限} \cap \text{应用策略} \cap \text{智能体授权范围} \cap \text{会话受众权限} \cap \text{父任务委派范围（如有）}$$
   $$\text{本轮可用工具} = \text{授权上限} \cap (\text{基础工具} \cup \text{已加载 Skill 声明工具})$$
   保留 `toolPolicy` 的 `none` / `allowlist` / `all_authorized` 三种语义；**Skill 只能按需激活已处于授权上限内的工具，绝不能扩大智能体授权上限**。智能体编辑器提供实时「最终生效权限预览」，显式标出被授权上限拦截的越界 Skill 工具。
2. **逐智能体身份绑定的内部 MCP 桥（`/api/v1/internal/ai/mcp`）**：
   - 每个智能体/子智能体实例使用独立 MCP 凭据连接 `ai-api` 内部 Streamable-HTTP MCP 桥，禁止不同权限的父子智能体共用同一 MCP 连接。
   - **MCP 仅开放 `query`、`mutation` 的二阶段 `plan` 以及受控 `read_skill_reference`**；写操作真实 `commit` 继续由 `platform-api` 真人确认二阶段状态机唯一权威执行（继承 [ADR-035](ADR-035-unified-ai-platform-and-ioc-actions.md)）。
3. **长任务生命周期与双用途短期凭据分离 + 单点记账**：
   - 分离长任务记录（`runId` / `parentRunId`）与分钟级可续签短期凭据，分别签发 `model_proxy` 与 `mcp_tools` 两类用途隔离的 Bearer 凭据（跨用途混用直接 `403` 拒绝）。等待真人审批期间短期凭据过期后，恢复前必须实时重验用户与会话受众权限方可续签。
   - **费用配额与执行硬上限分离**：每日/组织 Token 费用配额支持默认不限（`0`），但**最大委派深度、最大并行子智能体数、单任务最大工具调用次数、最大变更方案数、最大证据体积与任务总时长硬上限始终生效**，且所有子智能体共享单一根任务账本。实际 Token 用量由模型代理单点权威记账，运行轨迹按 `runId` 聚合，消除重复记账。

### 2.4 组织级 / 个人级双层治理、精简版 Orca 群聊协作与双层界面

1. **两级治理边界**：
   - **组织级（`org`）**：管理员创建并发布后全员可用；**组织级智能体严禁挂载个人级 Skill**。
   - **个人级（`personal`）**：员工在「我的工作空间」自建自用（工具仍受本人实时权限约束，零提权可能），可提交升级申请由管理员审核发布为组织级。
   - **群聊安全硬规则**：多人共享群聊仅允许调用**已正式发布的组织级智能体与组织级 Skill**，彻底阻断个人 Skill 私有参考资料借模型回复泄露至群聊。
2. **多智能体协作职责划分**：DSH 负责推理循环、Skill 加载、子智能体生命周期与内存任务图（`dsh-subagent` / `dsh-agent-team`）；SWHI 负责身份治理、委派预算、跨重启业务持久化恢复、群聊动态受众复核、真人审批卡与群内折叠「协作任务卡」投影。
3. **AI 中心双层界面**：延续「**我的工作空间**（个人工作台 / 智能体目录 / 我的 Skills）+ **平台治理**（智能体管理 / Skills 管理 / 运行与审计 / 模型与策略设置）」分层，智能体编辑器统一按「基本信息 → 身份与指令 → 挂载 Skills → 工具与最终生效权限预览 → 协作委派 → 试运行 → 版本与发布」组织。
4. **Spotlight 指标解耦**：`< 50ms` 严格定义为本地确定性检索延迟指标，AI 推理首字延迟（TTFT）独立观测计量；本期关闭外部 MCP 与插件市场，暂缓用户自定义脚本与 Tauri 本地版。

## 3. 分阶段演进路径与验证

- **阶段 0（已完成）**：`DSH 0.4.0-rc.1` 升级、六项隔离/权限/版本恢复/重验权/5,000 字长文证据/多模态与延迟内存基准实测通过。
- **阶段 1（已完成）**：内置智能体与 Skill 文件化（`services/ai-api/agents/*`、`services/ai-api/skills/*`）、自定义声明式定义与仓外不可变版本快照、组织级/个人级治理与升级审批、`SKILL.md` 导入导出、最终生效权限预览、`ai-api` 内部 MCP 桥及按需 Skill 试运行闭环。
- **阶段 2（已完成）**：独立部署受限执行环境 `services/ai-api/runner`（容器 `agent-runner`，`sdk-preset` 热会话池 + 空闲 TTL 回收），将个人工作台、Message 单聊与 Spotlight 全部切至统一 `runSwhiAgentTurn`（模型代理实时流式直推 + 单点用量记账 + 5,000 字证据覆盖对账），彻底移除 `@langchain/langgraph` 与 `@langchain/core`。
- **阶段 3（已完成）**：落地群聊精简版 Orca 多智能体无环任务图（`ai_team_runs` / `ai_team_tasks`）、单张可折叠「多智能体协作任务卡」（`collab_task_board`）、专员收窄授权、真人补充问答恢复与群成员动态变更熔断。
- **阶段 4（已完成）**：将 App Factory 隔离 DSH 启动补丁升级为纯 JSON 受控编译（`factory.patch.json` + 版本四元组标记），并在 `ai_leases` 分离长任务租约周期与分钟级可续签短期访问凭据（`POST /api/v1/internal/ai/leases/:leaseId/renew`），完整保留既有确定性构建、双浏览器 QA、`verifyAndRenderShipEvidence` 与发布回滚体系。
