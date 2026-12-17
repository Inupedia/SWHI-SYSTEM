# AF-S1 · DSH SDK 集成实施计划

> 状态：计划。[开发总计划](../app-factory/plan.md) · [架构](../app-factory/architecture.md) · [工程](../app-factory/engineering.md) · [安全](../app-factory/security.md) · [上游](../app-factory/upstream.md) · [验收](../app-factory/acceptance.md)

## 目标

同版官方 SDK 和 Runtime 在独立 Node 24 Runner 启动。能完成一次真实模型任务，持久恢复 Session，捕获原生 Subagent 事件并可真实取消。

## 入口条件

明确 App Factory 阶段授权并按总计划处理现行 `AGENTS.md`。准备隔离 Linux Runner、测试 Provider 凭据、测试工作目录与授权出站。没有供应真实凭据时仍可验证锁定与初始化，真实模型检查标为 `BLOCKED`。

## 允许改动与复用

- `services/app-factory/src/{dsh,jobs,workspace}/**`、服务包与测试配置、`packages/app-factory-contracts/**`。
- `infra/app-factory/**` 内独立 Runner、锁定文件和隔离镜像。
- `scripts/check-boundaries.mjs`、`eslint.config.js` 和根工具配置的 Factory 包登记。主仓 Node 版本和现有包依赖边界保持有效。

本 Sprint 同步维护 [总验收记录](AF-final-validation.md)、[进度](../progress.md) 和涉及的 App Factory 规格。Files 与 Production Management 保持为只读参考和回归对象。包、协议或环境新增要求由主集成 Agent 审查后落实。新增独立逻辑优先放在职责单一的模块，既有代码文件超过 500 行时不追加可拆分的实现。

## 实施顺序

1. 验证并记录 DSH、SDK、协议及 Runner 基础镜像的精确候选。先跑无模型的 initialize/shutdown，确认没有 DSH Web/Desktop UI 和对外监听。记录节点版本、profile、包摘要、启动时间和资源峰值。
2. 实现 Adapter 的 initialize、session、resume、execute、cancel、dispose，以及事件白名单。按 SDK 请求回执与原生 `session/wait` 捕获有界、可关联的主会话与子会话事件。禁止把用户输入直接走原生命令解析。
3. 存储 Job、租约/epoch、原生 Session 引用与事件。分别验证在关闭 Runner 后恢复历史、外部 Shell 重新启动、断线不重复接纳和任务级取消。
4. 验证每任务单独 CWD/home、受限的 CWD 变更、模型预算与实际进程退出。外层资源/网络/凭据隔离不由 DSH Tool 结果代替。真实模型只用授权测试输入。

## 局部快测

新增服务脚本后运行 `pnpm --filter @swhi/app-factory-service test` 的 SDK/租约局部套件。阶段收口使用隔离 Linux Runner 实际运行初始化、真模型、后代事件、恢复和取消，留脱敏时间线及资源记录。

常规迭代使用相关局部测试。每 Sprint 收口运行六项仓库强制门禁及设计门禁，UI 范围另记质量与视觉。先排查失败再复验。修缺陷复用实际失败用例，不更改断言来让门禁通过。

## 完成条件

真实模型与后代、恢复及隔离通过后以锁定运行环境交给 S2。声明、命令示例及 CI 编译不能替代实测。
