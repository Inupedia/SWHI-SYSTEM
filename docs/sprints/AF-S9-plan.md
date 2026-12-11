# AF-S9 · Harness Engineering 优化与真实交付闭环计划

> 状态：**PASS（P0 工程整改与 L1 真实交付）/ PARTIAL（L2/L3 与 A/B 未执行）**。基线提交 `5f40930`（2026-12-10 合并 `codex/af-s8-generalization`）。
>
> 结果见 [AF-S9 验收记录](AF-S9-validation.md)。
>
> 来源：[上一轮源码审查](https://chatgpt.com/s/t_6b1a7ef79e9c8191b6b4f8f90dd63b3f) · [App Factory 总计划](../app-factory/plan.md) · [验收规格](../app-factory/acceptance.md) · [AF-S8 验收记录](AF-S8-validation.md)

## 1. 本轮判断

AF-S8 已把「Calculator Factory」改为通用生产架构，动态验收契约、独立 Reviewer 否决权、同源 React 源码和安全隔离都有真实代码与证据。当前主要矛盾不再是门禁过松，而是：

1. 智能体上下文探索成本高，Design 阶段耗尽预算仍不能稳定交付；
2. Ship 验收失败后没有真正回到 Build 修复，只记录原因后整体失败；
3. Visual Reviewer 绕过实时预算；
4. 动态验收契约允许「只有操作、没有断言」，文本断言过宽；
5. UI 合规只要出现一个系统组件即通过，通用 QA 矩阵较旧版退化；
6. 上游能力仍以方法借鉴为主，缺少 A/B 证据；
7. 三类应用的真实生成/安装闭环尚未完成。

本轮不新增基础设施、不扩展 App Factory 前端、不引入 MCP Server 或新 Agent 框架；只优化 Engineering Layer 的执行效率、返工闭环和可验证性。

## 2. 七项工作与验收标准

| 优先级 | 工作 | 实现落点 | 完成标准 |
| --- | --- | --- | --- |
| P0 | Ship → Build 自动返工 | `runner/src/job.ts`：Ship 验收失败保留证据，回到 Build 会话修复，重新代码审查、构建与 QA，最多 2 轮 | 失败原因进入修复提示；修复后重新执行 code review/build/QA；超出轮次如实失败；不新增工作流节点 |
| P0 | 统一实时预算 | `runner/src/visual.ts` + `job.ts`：Visual Reviewer 的每次 `runAgent` 都走同一个 `LiveUsageBudget` 与 `onHarness` 取消句柄 | 视觉审查的模型调用进入 Job usage；超限时中止视觉会话；单测覆盖 |
| P0 | 验收契约强制有效断言 | `packages/app-factory-contracts/src/evidence.ts` + `runner/src/types.ts`：每条 criterion 至少一个 `expect*`；新增 `reload/select/check/expectHidden/expectEqual/expectNumber`，`expectText/expectValue` 支持 contains/exact/regex | schema 拒绝无断言契约；QA 按精确/数值语义执行；Design prompt 与模板同步 |
| P1 | 降低上下文探索成本 | 工作区预生成 `.factory/ENGINEERING.md`、`.factory/component-index.md`、已验证契约示例、统一 `verify` 命令；提示词只读取单一入口 | Design 不再遍历 `node_modules/` 或全量规范；Agent 有一条命令得到结构化验证结果 |
| P1 | 恢复通用 UI 验收矩阵 | `runner/src/qa.ts` 固定系统矩阵：明暗主题、字体缩放、强调色、材质、高对比度、最小窗口、键盘焦点；`validate.ts` 要求多类系统控件且禁止手写原生控件 | Chromium + WebKit 执行固定 SYS-UI 用例；Visual Reviewer 覆盖矩阵截图；UI 门禁确定性判断，不消耗模型 |
| P1 | 上游能力选择性复用与评测 | `docs/app-factory/upstream.md` + A/B 记录；不复制未审计源码 | 明确 BMAD/Superpowers/gstack 的能力映射与 A/B 协议；未实跑不标 PASS |
| P1 | 三类 App 真实交付 | 同一生产流程生成 L1 任务清单、L2 科学计算器、L3 库存管理；在 Local Server 安装并从 Launchpad 启动 | 每个 App 记录成功/失败、耗时、调用、Token、返工、QA/视觉、人工改码、安装启动证据 |
| P1 | 通用 UI 确定性验证 | `validate.ts`：至少 3 类公共控件、禁止原生 `<button>/<input>/<select>/<textarea>/<dialog>` 手写、语义 token/字阶/主题响应 | F-01「仅复用 EmptyState」由静态门禁直接发现 |

## 3. 实施顺序

1. 更新计划、验收规格与进度文档。
2. 扩展 Acceptance Criteria v2（contracts 与 Runner 双份 schema），补 QA 执行器与单测。
3. 实现 Ship → Build 返工，保留 QA/视觉证据；修复 Visual Reviewer 预算旁路。
4. 预生成 Engineering Pack 与统一验证命令，收敛 Design/Build/Ship 提示词。
5. 恢复系统 UI/UX QA 矩阵，并把确定性 UI 规则前移到静态门禁。
6. 跑通 L1 任务清单真实生成 → 发布预览 → 安装 → Launchpad 启动；再推进 L2/L3。
7. 记录 AF-S9 验收证据；未完成项如实标 `BLOCKED` / `NOT RUN`。

## 4. 边界与不可伪造项

- 不改 DSH Core、系统认证、平台 API 无关逻辑、既有业务应用；不引入 Tauri/Rust、独立模型平台、RAG 或应用商城。
- 生成任务的工作区、会话、产物与报告只能位于仓外持久卷；不进入 Git 或生产镜像。
- 不降低动态契约、独立审查、可信门禁、双浏览器和视觉审查要求；不以提高 Token 预算替代上下文优化。
- 真实 DSH/Provider、QA 栈与安装启动证据必须实际执行；未执行不得标 PASS。

## 5. 完成条件

- 本轮 P0 三项有代码、单测与仓库门禁证据。
- 至少一个不同类型的应用经完整 Design → Build → Ship 生成，通过双浏览器 QA 与视觉审查，并在 Local Server 安装、从 Launchpad 启动。
- 其余两个类型应用与上游 A/B 若未跑完，验收记录必须保留真实状态与缺口。
