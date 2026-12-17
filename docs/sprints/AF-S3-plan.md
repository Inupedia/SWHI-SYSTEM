# AF-S3 · 标准 App 模板、隔离环境与通用验证实施计划

> 状态：计划。[开发总计划](../app-factory/plan.md) · [架构](../app-factory/architecture.md) · [工程](../app-factory/engineering.md) · [安全](../app-factory/security.md) · [上游](../app-factory/upstream.md) · [验收](../app-factory/acceptance.md)

## 目标

从业务空模板创建仓外工程，可用真实 SWHI 包独立构建，通过平台通用验证器，并在授权 System 窗口试用。

## 入口条件

AF-S2 接口与产物结构已通过。预览 Origin/TLS、隔离数据库和双浏览器测试环境就绪。利用围绕合约的中性测试 App，生产排除测试资产。

## 允许改动与复用

- `services/app-factory/engineering/templates/**`、`services/app-factory/src/{workspace,preview,verification}/**`、`packages/app-factory-contracts/**`。
- `infra/app-factory/**`、`tests/app-factory/**`、`tests/e2e/*factory*` 与 Playwright 测试配置。
- `apps/system/src/{application-host,services}/**`、`packages/system-{contracts,sdk}/src/**`、`services/platform-api/src/{config,middleware}/**` 的授权预览接入所需最小改动。
- 根 `package.json`、`scripts/check-{design-gates,boundaries}.mjs` 与 ESLint 的通用验证入口。

本 Sprint 同步维护 [总验收记录](AF-final-validation.md)、[进度](../progress.md) 和涉及的 App Factory 规格。Files 与 Production Management 保持为只读参考和回归对象。包、协议或环境新增要求由主集成 Agent 审查后落实。新增独立逻辑优先放在职责单一的模块，既有代码文件超过 500 行时不追加可拆分的实现。

## 实施顺序

1. 提供空模板和固定的包分发方式，隔离生产包和 fixture。验证仓外锁定安装、构建、首次主题与最新主题 revision。
2. 实现 validate/test/preview 三个可信入口，分别提供静态、构建与外部运行证据。复用设计约束，覆盖仓外目标与复用的测试配置。隔离打包与测试执行。
3. Host 通过可信授权拿预览描述符，采用专用 Origin、资源访问换票、CSP 与窗口生命周期。S3 使用中性的测试启动器走相同宿主授权契约，fixture 只在隔离测试环境。拒绝过期预览和其他账号，验证无正式目录可见项。S4 把测试入口对应的能力接到 `factory.workspace` 的真实 BFF。
4. 在 Chromium/WebKit 的实际沙箱和 origin 下实测用户手势复制、Window 最小尺寸、材质/字体/强调色变化以及锁屏/撤权。将结论提供给 S5/S6。

## 局部快测

局部运行新增 `pnpm app-factory:validate --app <app-path>` 和 `pnpm app-factory:test --app <app-path>`，然后用隔离真实双浏览器运行预览、授权、主题、复制与生命周期。

常规迭代使用相关局部测试。每 Sprint 收口运行六项仓库强制门禁及设计门禁，UI 范围另记质量与视觉。先排查失败再复验。修缺陷复用实际失败用例，不更改断言来让门禁通过。

## 完成条件

独立真实预览、验证器及 clipboard 路径经双浏览器通过后交给 UI 和正式发布。
