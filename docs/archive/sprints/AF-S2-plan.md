# AF-S2 · Engineering Preset 与三阶段流程实施计划

> 状态：计划。[开发总计划](../app-factory/plan.md) · [架构](../app-factory/architecture.md) · [工程](../app-factory/engineering.md) · [安全](../app-factory/security.md) · [上游](../app-factory/upstream.md) · [验收](../app-factory/acceptance.md)

## 目标

六个 SWHI Skills 按原生 DSH 机制加载。真实任务经过 Design → Build → Ship，独立审核、失败回退及预算收敛可追溯。

## 入口条件

AF-S1 的锁及证据就绪。确认允许引入的上游文件与许可，落实视觉 Provider 和工作流技术验证路径。

## 允许改动与复用

- `services/app-factory/engineering/{presets,skills,workflows,hooks,tools,upstream,patches,scripts}/**` 与 `upstream.lock.json`。
- `services/app-factory/src/{dsh,jobs,verification}/**`、`packages/app-factory-contracts/**`、`services/app-factory/tests/**`。
- `THIRD_PARTY_NOTICES.md` 实际引入条目及 [上游维护文档](../app-factory/upstream.md)。

本 Sprint 同步维护 [总验收记录](AF-final-validation.md)、[进度](../progress.md) 和涉及的 App Factory 规格。Files 与 Production Management 保持为只读参考和回归对象。包、协议或环境新增要求由主集成 Agent 审查后落实。新增独立逻辑优先放在职责单一的模块，既有代码文件超过 500 行时不追加可拆分的实现。

## 实施顺序

1. 按固定提交选择性导入或引用上游能力。提供可审计的真实加载 trace，使 Skill 与阶段工件一一对应，不启动完整第三方工作流。
2. 先验证宿主控制的原生 DSH Workflow 是否覆盖只读定义、独立后代、锁定输入、结构化产物、阶段返工、重启恢复、预算。用同形态用例对照必要能力并记录决策。若原生能力不足，按 ADR 使用最小三阶段持久状态控制。
3. 实现可信证据结构、阶段/attempt 绑定、独立审查写入以及摘要校验。以受控不合格产物验证返工，预算耗尽保留证据并终止。
4. 在目标 Provider 上提供真实截图的视觉能力基线验证。无视觉路由时明确阻塞依赖的后续视觉验收。

## 局部快测

运行 Factory 服务 workflow 和 evidence 子集，执行实际 Preset/Skill 装载、独立 Reviewer 与离线失败恢复。最终视觉能力需要真实图片输入证据。

常规迭代使用相关局部测试。每 Sprint 收口运行六项仓库强制门禁及设计门禁，UI 范围另记质量与视觉。先排查失败再复验。修缺陷复用实际失败用例，不更改断言来让门禁通过。

## 完成条件

三阶段关键转移和独立审查实测通过，Workflow 选型与失败恢复结论附在验证文档。
