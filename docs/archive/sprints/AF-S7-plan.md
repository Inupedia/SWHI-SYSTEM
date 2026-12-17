# AF-S7 · 稳定性、系统回归和 Preset 对照实施计划

> 状态：计划。[开发总计划](../app-factory/plan.md) · [架构](../app-factory/architecture.md) · [工程](../app-factory/engineering.md) · [安全](../app-factory/security.md) · [上游](../app-factory/upstream.md) · [验收](../app-factory/acceptance.md)

## 目标

证明错误产物无法发布、任务可恢复或可靠失败、现有三个应用无回归。完成真实 A/B 与现场演示。

## 入口条件

AF-S6 完整验收已交付。冻结生成预算、测试矩阵、源码/模板版本、上游及临时测试账号。对照各组至少三次真实执行。

## 允许改动与复用

- `tests/app-factory/**`、`tests/e2e/*factory*` 与专项运行配置。
- Factory 实际故障的最小修复留在对应 Sprint 许可路径。仅修改 [运维与验收规格](../app-factory/acceptance.md) 和阶段记录所需内容。

本 Sprint 同步维护 [总验收记录](AF-final-validation.md)、[进度](../progress.md) 和涉及的 App Factory 规格。Files 与 Production Management 保持为只读参考和回归对象。包、协议或环境新增要求由主集成 Agent 审查后落实。新增独立逻辑优先放在职责单一的模块，既有代码文件超过 500 行时不追加可拆分的实现。

## 实施顺序

1. 执行 NEG-01–12，记录失败时平台 DB、目录、Runner、日志和浏览器可见结果。验证超时、撤权、取消和重启不会留下可用的错误版本。
2. 系统回归跑 System、Files、Production Management 的实机流程，与现有边界、设计、视觉和质量门禁一起保存实际结果。当前默认 Playwright 启动列表不能代表全系统通过。
3. A/B 各至少三个独立任务，输入、上下文、模板、预算与模型设置一致。记录每次的硬门禁、权重得分、token、耗时、返工、人工介入及失败原因。
4. 按现场清单走完 16 项，归档十项真实交付物和维护升级手册。未达到 Preset 的质量/稳定性目标按真实状态记录。

## 局部快测

在隔离的真实环境一次运行全 Sprint 门禁并分别归档真实 PG、视觉基线、失败注入、全系统回归和 A/B 原始数据。

常规迭代使用相关局部测试。每 Sprint 收口运行六项仓库强制门禁及设计门禁，UI 范围另记质量与视觉。先排查失败再复验。修缺陷复用实际失败用例，不更改断言来让门禁通过。

## 完成条件

可现场演示计算器创建到回滚，并以真实证据给出 V1 结论。
