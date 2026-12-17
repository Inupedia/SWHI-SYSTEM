# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

首轮 UI 评审优先从设总／专业负责人的日常工作出发，帮助其组织工程项目、协调专业分工并跟踪进度。该优先级由用户于 2026-11-10 确认，不改变 PRD 中其他岗位的业务范围。

其他使用者包括生产管理及获授权 PMO、设计人员、校核与审查人员，以及经营、采购、财务、成果资料和档案接收岗位。不同人员依据具体项目、阶段、工作包及任务任命办理事项。

## Product Purpose

生产项目管理系统（Production Management）服务工程勘测设计业务，以统一工程项目组织立项、策划、人员安排、设计校审、专业协同、成果交付和收尾。

目标是让项目责任、期限、当前环节、下一步动作及办理依据可追溯，让执行人员从待办接续工作，让负责人在项目内发现偏差并协调处理。同一业务记录在工作台、项目空间、列表、看板、甘特图和地图之间共用。

当前产品采用**双轨运行架构**：
- **宿主企业真实模式（`hosted === true`，生产与企业联调默认）**：运行在 SWHI System 桌面宿主 iframe 内，经 ADR-011 Launch Ticket、ADR-022 企业登录与 ADR-023 白名单 BFF 代理（`services/production-api` + `@swhi/api-client/legacy`）访问真实企业后端，严格隔离 Mock 数据源（宿主态禁止加载 `mockDatabase`、禁止回落演示数据、`/settings` 走宿主门控关闭演示演练页）。
- **离线演示对照模式（`!hosted`，独立直接访问保留）**：完整保留 P01–P21 离线界面、`src/mocks/` 演示数据、`securityDemoService` 与 `ComponentShowcase`，专供外协开发团队进行 UI 与交互对照参考；任何离线演示交互不得作为真实审批、权限或生产验收依据。

## Operating Context

- 首期面向桌面浏览器，PRD 要求覆盖 1366 × 768 与 1920 × 1080；部署认可的 Windows Edge 和 Chrome 为正式兼容基准。
- 工作语言为中文，业务时间按北京时间处理。可研、初设、施工图是同一工程下的不同阶段，共用工程编码并分别保留阶段内部 ID。
- 主线为合同引用与立项、团队组建、策划计划编审发布、专业任务分解、负荷核对、正式派工、设计校审、签署交付归档及关闭。
- 策划会议、线下交底签到、正式签署和接收凭据是实际业务依据；界面不能把演示操作当作真实批准或接收。
- 产品与业务约束以 PRD 正文及附录为基线，旧 HTML 原型仅供布局与交互参考。资料冲突需记录核对，不自行补充公司制度。

## Capabilities and Constraints

### 当前实现方式

- 前端基于 React 19 + TypeScript + Vite 8，统一复用 `@swhi/system-ui` 公共组件与 `@swhi/system-theme-adapters` 主题令牌（设计真相见根目录 [`DESIGN.md`](../../DESIGN.md)），并接入 `@swhi/system-sdk` 完成窗口标题、深链、主题与 Spotlight 协同。
- **宿主企业真实模式（`hosted === true`）**：通过 `src/integration/enterprise-api.ts`、`src/integration/production-api.ts` 与 `@swhi/api-client/legacy` 调用 `services/production-api` 真实业务与企业上游 BFF 接口；`App.tsx`、`DataGate.tsx`、`SystemSdkBridge.tsx` 与 `Workbench.tsx` 均设置严格宿主隔离防线，避免泄漏离线 Mock。
- **离线演示对照模式（`!hosted`）**：保留 React Router + Zustand + `src/mocks/`（`mockDatabase` 与 `standard-forms`）完整演示路径，仅在独立离线访问时按需加载，便于外协团队核对 PRD 页面布局与表单结构。
- 生产部署不再维护独立容器，由根仓 `swhi-web` 多端口静态网关统一托管（`pnpm deploy:local:pm`），详见 [`docs/app-design/production-management-architecture.md`](../../docs/app-design/production-management-architecture.md) 与 [`docs/ops/deployment-and-recovery.md`](../../docs/ops/deployment-and-recovery.md)。

### 业务约束

- 项目、阶段、计划、工作包、任务、任命、成果及版本使用稳定 ID；同一记录不因入口或岗位不同而复制。
- 团队名单提供候选人，实际操作权限取决于有效任命、资格、数据范围、业务状态及文件授权。
- 策划计划同次编审；批准基线不能通过普通编辑或甘特拖动直接改写。
- 正式派工必须先经过生产管理负荷核对，关键安排变化使原核对失效。首期支持基于依据的人工核对，不虚构自动负荷率。
- 校核修改后直接送审查；审查退回后的修改交审查复审。
- 任务完成、签署、交付、归档和关闭各有独立依据与状态。历史成果版本、意见和接收证据不得被新版覆盖。
- 预计工日、计划日期、实际小时及确认金额分别保存和展示，不相互冒充。
- 首期包含工时、产值成本依据及确认结果、外协、交付收尾、回访评价和地图。独立移动端、离线和智能功能等为后续范围。
- 生产项目管理系统不另建合同主账、会计账、供方主档或档案馆；外部系统未接入时按 PRD 由授权岗位登记来源、凭据和核对结果。
- Mock 交互不构成正式鉴权、审批、文件存储或生产验收；真实上线仍需后端、数据库、受控文件服务、审计及恢复能力。

### 未决事项

审批人及层级、人员资格兼岗、工日参数、经营折算规则、现行表单和签署效力、各外部接入方式、部署与性能指标按 PRD 第 12.4 节由业务归口签认。当前不得把示例配置当作已批准制度。

产品正式品牌名称及 Logo 规范尚未由用户确认；不从仓库缩写推断企业名称或品牌资产。

## Brand Commitments

2026-11-10 用户明确指定 macOS 26 风格，白色、干净。以标准 Web 控件近似其轻盈层次，内容面保持实色，不添加假窗口按钮或 Dock。

## Evidence on Hand

- 全平台共享产品与设计规范：根目录 [PRODUCT.md](../../PRODUCT.md)、[DESIGN.md](../../DESIGN.md)、[docs/design/component-api.md](../../docs/design/component-api.md)。
- 架构与企业上游 BFF 规范：[production-management-architecture.md](../../docs/app-design/production-management-architecture.md)、[ADR-023](../../docs/adr/ADR-023-enterprise-upstream-bff-bridge.md)、[Legacy OpenAPI 同步指南](../../docs/guides/legacy-openapi-sdk-sync.md)。
- 历史迁移核对与离线 PRD 基线记录：[production-management-prd-migration-matrix.md](../../docs/archive/migration/production-management-prd-migration-matrix.md)（原独立仓 `prd/` 资料已按基线完成迁入核对，不在本 monorepo 内重复保存）。
- 实机视觉对照截图：[工作台](../../docs/app-design/screenshots/production-management-lossless-workbench.png)、[项目列表](../../docs/app-design/screenshots/production-management-lossless-projects.png)、[策划甘特图](../../docs/app-design/screenshots/production-management-lossless-planning-gantt.png)。
- 离线演示资产（`src/mocks/`、`securityDemoService`、`ComponentShowcase.tsx`）仅作为外协团队 UI 对照参考，不构成真实业务数据、权限或生产性能验收证据。

## Product Principles

1. 项目与阶段上下文清楚，负责人始终能辨认范围、责任和下一步动作。
2. 多入口复用同一业务实体与规则，避免重复录入和状态分叉。
3. 以具体版本和办理证据表达结果，清楚区分草稿、演示、待核对与正式确认。
4. 先完成可操作的全量界面与 Mock 流程，确保数据访问经 Store/Service 隔离；真实服务接入作为后续独立范围。
5. 保留归口系统边界和人员责任，不用界面便利替代审批制度或正式接收。
