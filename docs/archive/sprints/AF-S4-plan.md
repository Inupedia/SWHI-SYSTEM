# AF-S4 · App Factory 界面与任务交互实施计划

> 状态：计划。[开发总计划](../app-factory/plan.md) · [架构](../app-factory/architecture.md) · [工程](../app-factory/engineering.md) · [安全](../app-factory/security.md) · [上游](../app-factory/upstream.md) · [验收](../app-factory/acceptance.md)

## 目标

员工使用真实 Launchpad 中的 App Factory 创建应用、查看进度、关闭后续看、取消、试用及给出反馈。

## 入口条件

AF-S3 真实预览和 SDK 接入可用。提供经批准的 Factory Origin、launch ticket 核销服务身份、测试账号和数据库。

## 允许改动与复用

- `apps/app-factory/**` 与 `services/app-factory/src/{jobs,preview}/**`、Factory 会话与 API 路由及测试。
- `packages/app-factory-contracts/**`、Factory 包登记、`tests/e2e/*factory*` 与必要的 Factory 测试部署配置。
- 平台应用目录测试准备与 ADR-011 的 Factory 服务配置。经授权的管理员使用既有 Catalog 和 grants 管理入口注册第一方 `factory.workspace`。AF-S5 的专用 Publisher 只处理生成应用。

本 Sprint 同步维护 [总验收记录](AF-final-validation.md)、[进度](../progress.md) 和涉及的 App Factory 规格。Files 与 Production Management 保持为只读参考和回归对象。包、协议或环境新增要求由主集成 Agent 审查后落实。新增独立逻辑优先放在职责单一的模块，既有代码文件超过 500 行时不追加可拆分的实现。

## 实施顺序

1. 注册实际第一方 `factory.workspace` 并加入授权用户目录。Manifest、授权和专属 appId/Origin 核销凭据匹配。Factory 具备 Host 核销所需 `session:summary`，生成应用与试用预览不继承该能力。验证锁屏、过期、撤权及不同 owner。
2. 用真实共享组件实现创建、最近创建/我的应用、阶段状态、候选预览、反馈和版本管理视图。禁用重复提交。使关闭窗口、重开和掉线时能从持久状态及游标恢复。
3. Job 在服务端继续运行，取消走实际执行。展示空、排队、失败、预算阻塞、取消中和完成状态。保留键盘、焦点与小窗口可用性。
4. 安装/升级/回滚管理入口按真实 API 与证据条件启用。S5 完成前入口正确显示不可用。诊断视图隔离管理员及输出脱敏。

## 局部快测

运行 Factory UI 与服务的目标套件，使用真实 SWHI 和 BFF 完成登录、创建、断线续看、取消、反馈与预览。管理能力按 S5 证据启用。

常规迭代使用相关局部测试。每 Sprint 收口运行六项仓库强制门禁及设计门禁，UI 范围另记质量与视觉。先排查失败再复验。修缺陷复用实际失败用例，不更改断言来让门禁通过。

## 完成条件

普通员工可从 Launchpad 完成创建、试用与反馈。进入 S5 后启用实际安装事务。
