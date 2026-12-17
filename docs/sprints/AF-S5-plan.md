# AF-S5 · 可信构建、部署、安装与目录实施计划

> 状态：计划。[开发总计划](../app-factory/plan.md) · [架构](../app-factory/architecture.md) · [工程](../app-factory/engineering.md) · [安全](../app-factory/security.md) · [上游](../app-factory/upstream.md) · [验收](../app-factory/acceptance.md)

## 目标

合格候选经用户显式安装成为真实 Launchpad 应用。升级、回滚、卸载和健康失败恢复均经可信发布服务。

## 入口条件

AF-S1–S4 记录齐全。明确目标测试环境 Origin、TLS、精确 CSP、部署角色、独立 Catalog 测试库及回滚验证权限。当前 admin 路由不适合机器发布。

## 允许改动与复用

- `services/app-factory/src/{release,verification,preview}/**`、Factory 发行迁移与测试。
- `services/platform-api/src/{catalog,auth,config,middleware}/**`、平台 Catalog 所需迁移、`packages/system-contracts/src/**` 的最小公共契约。
- `apps/system/src/{application-host,services}/**` 与 `apps/app-factory/src/features/releases/**`、`infra/app-factory/**`、必要的现有 Origin/反代配置与 Factory E2E。

本 Sprint 同步维护 [总验收记录](AF-final-validation.md)、[进度](../progress.md) 和涉及的 App Factory 规格。Files 与 Production Management 保持为只读参考和回归对象。包、协议或环境新增要求由主集成 Agent 审查后落实。新增独立逻辑优先放在职责单一的模块，既有代码文件超过 500 行时不追加可拆分的实现。

## 实施顺序

1. 可信侧验证冻结的正式 Manifest、摘要、发布资格、用户批准、版本和配额。保存不可变制品。由专用验收身份经私有 Host 路径检查真实正式 Origin、精确双边 CSP、资源健康和 SDK 握手。普通用户在激活事务前不获得目录项和制品权限。
2. 从现有 Catalog 路由抽出可复用校验/写入，新增受限 Publisher 入口。原子写 Manifest、grant、审计与幂等/预期 revision。验证非 Factory App 与非目标 owner 无法由该通道更改。
3. 实现两阶段健康与激活/补偿。对重复请求、跨库部分失败、进程死后恢复，使用操作记录和 revision 对账，确保不会出现无证据可用应用。
4. 连接 System 可信目录刷新。试用和正式版本分离，当前窗口读取授权 Manifest。真实展示安装、升级、回滚与卸载后矩阵，核实同 App 稳定 Origin 和历史持久数据兼容。

## 局部快测

用真实 PG 跑 Factory release 和 `pnpm --filter @swhi/platform-api test` 相关子集，再跑独立 Origin 的真实浏览器安装与回滚。已有 Catalog 及管理接口需无回归。

常规迭代使用相关局部测试。每 Sprint 收口运行六项仓库强制门禁及设计门禁，UI 范围另记质量与视觉。先排查失败再复验。修缺陷复用实际失败用例，不更改断言来让门禁通过。

## 完成条件

注册、健康、启动、回滚和卸载真链路通过，且失败条件无法正式激活，才能进入计算器最终验收。
