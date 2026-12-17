# AF-S6 · 科学计算器端到端验收实施计划

> 状态：计划。[开发总计划](../app-factory/plan.md) · [架构](../app-factory/architecture.md) · [工程](../app-factory/engineering.md) · [安全](../app-factory/security.md) · [上游](../app-factory/upstream.md) · [验收](../app-factory/acceptance.md)

## 目标

通过真实 SWHI 窗口提交自然语言需求，由 DSH 生成科学计算器，经完整流程安装到 Launchpad，能够计算、持久化历史及独立启动。

## 入口条件

AF-S1–S5 完成。提供真实模型和视觉 Provider、可信测试库、双浏览器、生成环境和授权发行环境。冻结验收标准与空模板摘要。

## 允许改动与复用

- `tests/app-factory/{scenarios,hidden-tests,rubrics}/**`、`tests/e2e/*factory*` 和证据记录。
- 若发现平台缺陷，回到对应 Sprint 的允许路径按同一用例复现并修复。应用业务代码和制品由任务在独立仓外生成。

本 Sprint 同步维护 [总验收记录](AF-final-validation.md)、[进度](../progress.md) 和涉及的 App Factory 规格。Files 与 Production Management 保持为只读参考和回归对象。包、协议或环境新增要求由主集成 Agent 审查后落实。新增独立逻辑优先放在职责单一的模块，既有代码文件超过 500 行时不追加可拆分的实现。

## 实施顺序

1. 按验收文档提交原始需求，保存真实模型、六个 Skill、各阶段报告与独立审查关系。阻断人工写入计算功能或手工注册冒充流水线。
2. 隐藏测试跑 CAL-01–24，视觉及系统集成跑 UI-01–14。覆盖 DEG/RAD、表达式错误、剪贴板、模式、主题、窗口和历史。保存真实截图及独立视觉报告。
3. 从 UI 试用、安装、关闭 Factory、Launchpad 启动、关闭再打开。提交自然语言升级，确保新制品摘要、真实变化、可回滚性与卸载授权。
4. 用可复核证据串联需求、Session、制品、测试、发行与目录 revision。失败按行记录，补齐后重试受影响链路。

## 局部快测

在真实隔离部署中分别执行 Chromium/WebKit 完整用户旅程。隐藏测试目录独立于工作区和生产镜像。报告包含引擎、设备、窗口尺寸、配置、截图与变更记录。

常规迭代使用相关局部测试。每 Sprint 收口运行六项仓库强制门禁及设计门禁，UI 范围另记质量与视觉。先排查失败再复验。修缺陷复用实际失败用例，不更改断言来让门禁通过。

## 完成条件

持有全部计算功能和真实主题/视觉证据的完整流水线产物，禁止接受手工构造的计算器。
