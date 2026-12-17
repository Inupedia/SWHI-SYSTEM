# Engineering Preset、三阶段流程与应用工程环境

## 1. Preset 最小组合

| DSH Skill | 使用阶段 | 输入与产出 | 上游来源 |
| --- | --- | --- | --- |
| `swhi-plan` | Design | 将本 Job 需求拆成优先场景、REQ 追踪和 schema v2 动态验收标准 | BMAD、Spec Kit、BMad TEA |
| `swhi-design` | Design | 读取真实公共组件和 DESIGN.md，在同一 React 源码实现可运行 UI | BMAD UX、gstack Design Review |
| `swhi-build` | Build | 实现冻结标准、补充行为测试，按根因调试并运行检查 | Superpowers |
| `swhi-review` | Design、Build、视觉 | 独立只读复核需求、实现、QA 或截图；保存原始判定和证据 | BMad TEA、gstack |
| `swhi-qa` | Ship | 为动态标准提供风险覆盖；可信 Runner 在 Chromium/WebKit 实际执行 | gstack、BMad TEA |
| `swhi-ship` | Ship | 只读汇总真实检查结果，不改候选，不作发布决定 | Superpowers、SWHI |

DSH Skills 是六个公开入口，内部引用短的 References、Scripts 或 Tools。读取真实 `DESIGN.md`、`AGENTS.md`、组件与 SDK 源码的只读快照。使用原生 Skill Loader、Profile/Preset、Plugin、Hooks、Tool Runtime、Subagents、Workflow。仅允许发布配置选择已审计的扩展。独立 Subagent 由可信工作流启动，使用独套 session trace、审查职责与只读输入。Agent 可以决定要不要增加专业协作或执行额外的测试。必须保留独立 Reviewer 和视觉验收证据。阶段入口、验收策略与写权限均由宿主持有。

## 2. 三阶段转移与返工

| 阶段 | 证据和生产者 | 晋级门禁 | 失败去向 |
| --- | --- | --- | --- |
| Design | `swhi-plan` 生成 `plan.md`/schema v2 动态标准；`swhi-design` 在 `src/App.tsx`、`src/index.css` 实现第一版真实 UI；独立只读会话写 `design-review.json` | Job ID、需求摘要、REQ 追踪、用户场景、UI 合规和独立审查通过后，由宿主校验 Reviewer 补项并冻结唯一验收清单和摘要 | 需求/界面可修复时回 Design。缺少输入或基础设施则阻塞并保留证据 |
| Build | Agent 更新同一 `src/`、`tests/` 与声明式 Manifest；可信 Runner 写构建/测试报告，独立只读审查写 `code-review.json` | 冻结清单不可变；静态规则、依赖、Manifest、单元测试、生产构建和独立代码审查均通过 | 功能/代码问题回 Build；规格错误回 Design 并使下游证据过期 |
| Ship | 可信 Runner 对最终构建在 Chromium/WebKit 执行每条冻结标准、固定 UI 矩阵并截图；独立会话审图；Ship 只读候选并写 evidence summary；服务生成 release report | 动态标准完整覆盖、两浏览器无失败、UI 矩阵通过、视觉审查确实查看每张截图、静态和所有必需证据通过 | Ship 验收失败时保留 QA/视觉证据，自动回到同一 Build 会话只修复受影响部分，并重新执行独立代码审查、可信构建与双浏览器 QA（最多 2 轮）；规格错误才回 Design。Ship 会话无源代码写权限 |

可信工作流只接受有版本的证据结构。报告至少记录 `schemaVersion`、`jobId`、`stage`、`attempt`、开始/结束时间、生产者、规格/源码/制品摘要、关联测试 ID、判定、脱敏证据位置及失败原因。Design Reviewer 可补充与现有 REQ 关联的 bounded 标准，宿主验证并冻结后交给 Build；Builder 不可写冻结文件。Design 阶段完成后可开放受控隔离原型预览（`stage: 'design'`，仅用于早期交互确认，不可直接安装）。可信验证器从独立执行结果重算 gate 决策。Review FAIL、blocker/major、机器门禁失败、标准缺测和截图未查看均不能激活。隐藏测试与可信判定没有 Worker 写权限。上游来源和本地实现映射见 [integration map](../../services/app-factory/engineering/upstream/integration-map.md)。

优先在 AF-S2 验证宿主持有的 DSH 原生 Workflow 定义。验证项涵盖固定三阶段、独立后代、结构化判定、跨阶段失败回退、kill 后恢复以及模型无法写晋级。原生工具由模型提交的脚本不具授权。原生 Workflow 若不能覆盖生命周期，Engineering Service 只补三个阶段的持久状态、租约与 gate 转移，以官方 SDK 驱动 Agent，继续复用 Subagents 等原生能力。两种设计均使用同一证据契约和验收。AF-S2 记录实测结果及选定路径。

### 2.1 Engineering Pack 与上下文成本

每个 Job 工作区在 Design 前预生成 `.factory/ENGINEERING.md`（唯一强制工程入口）、`.factory/component-index.md`（从 vendored `@swhi/system-ui` 公共 barrel 生成的符号索引）、`.factory/acceptance-example.json`（与 Job 绑定、schema 有效的契约示例）和 `.factory/verify.mjs`（统一验证命令）。Agent 不再遍历 `node_modules/`、反复阅读长规范或手工拼接构建命令；`node .factory/verify.mjs` 一次返回验收契约、静态规则、typecheck、单测和生产构建的结构化摘要，完整日志落盘按需查看。`.factory` 不进入源码快照或安装产物。

### 2.2 实时预算

Visual Reviewer 与 Designer、Builder、Reviewer、子代理共用同一个 `LiveUsageBudget`；每次 provider 请求都通过同一 `onNotification` 入口计数，视觉会话的 `onHarness` 进入 Job 取消句柄。预算耗尽时 Runner 中止根会话与视觉会话，并把 `budget_exhausted` 写入 completion，不能继续悄悄产生未计费调用。

服务端默认不限制单个任务的累计调用数、总 Token 数和总时长，管理员可通过环境变量启用各项上限。单次请求超时、输出长度、并发与活跃子代理仍受限。模型连接和预算在派发时读取，手动继续时按当前配置重新生成预算快照，并保留累计用量。

Runner 将通过的阶段、验收契约哈希和可恢复的 DSH 会话保存在持久卷检查点。遇到短暂的 Provider 故障或 Runner 中断时，系统可自动重试两次。持续失败或验收问题长期没有减少时暂停任务，并在工厂显示继续入口。Design、Build、浏览器 QA、独立 Reviewer 和发布门禁都继续使用各自的证据。

## 3. 标准模板和独立构建

`services/app-factory/engineering/templates/app-template/` 提供 `src/{App.tsx,bootstrap.tsx,index.css,features/}`、`tests/`、`app.manifest.json`、`package.json`、`tsconfig.json`、`vite.config.ts`，加可复现锁文件与构建输入说明。使用 React/TS/Vite，接入真实 `@swhi/system-ui`、SDK、主题 Token 与适配器。模板负责 ready、首个主题快照、订阅/断连、窗口与清理。应用通过 `appearance.support: full` 和 `theme:read` 接收主题。所有列表、表单与基础控件从公开入口导入。业务布局可组合组件，主题各维度切换不重载 iframe。

V1 由根脚本 `pnpm app-factory:prepare-template`（[`scripts/app-factory-prepare-template.mjs`](../../scripts/app-factory-prepare-template.mjs)）配合可信构建器从固定 SWHI 提交生成受控的 `pnpm pack` 包及只读分发目录，转换 workspace 依赖为精确发行输入，记录完整 SWHI 依赖 DAG、包摘要和外部工程锁文件。现有 `system-ui` 是 private 包，公开入口指向 TS/TSX/CSS，`build` 只做类型检查。不得假设有可复制的 `dist`。包输入须包含公开 TS 源码/声明、样式、Token 与许可，并在仓外验证真实模块解析、CSS/Tailwind 扫描范围及产物加载。禁止依赖主仓 `workspace:*`、指向生产路径的软链接、隐式全局 pnpm store、未经许可的下载以及任意安装生命周期脚本。应用无需扩展公共组件即可生成。缺新的共享组件走独立平台贡献流程。模板不放任何计算器业务、示例计算引擎、其他预制业务、生产密钥或测试 fixture。以空模板基线和实际生成 diff 证明来源。[现有 UI 包配置](../../packages/system-ui/package.json)

## 4. 通用可信验证器

### 4.1 验收 DSL v2

每条标准至少包含一个断言。操作为 `click`/`fill`/`press`/`select`/`check`/`reload`；断言为 `expectVisible`/`expectHidden`/`expectText`/`expectValue`/`expectCount`/`expectEqual`/`expectNumber`。`expectText`/`expectValue` 支持 `contains`（默认）、`exact`、`regex`；`expectEqual` 精确比较文本或输入值；`expectNumber` 带容差并解析货币/千分位/科学计数法。schema 拒绝无断言标准、非法正则和超过两次的 `reload`。

### 4.2 固定系统 UI 矩阵

可信 QA 在 Chromium 与 WebKit 固定执行 `SYS-02` 最小窗口/溢出、`SYS-03` 明暗主题、`SYS-04` 字体缩放/强调色/材质/高对比度、`SYS-05` 键盘焦点、`SYS-06` 可访问名称，并生成对应矩阵截图。`UI-MATRIX` 是 Ship 必需门禁；设计与代码审查负责审美和产品判断，确定性控件边界、原生控件、token 与主题响应由静态门禁负责，避免消耗模型 Token 查基础规则。


可信验证、测试与独立 Origin 预览均由隔离的 App Factory Runner 与服务端可信链路统一调度（工作区内可通过 `node .factory/verify.mjs` 执行结构化校验），校验任意受控独立工程并拒绝不在批准工作空间内的路径：

- **Validate** 解析 package/lock/AST、CSS 和 Manifest，检查直接及包边界、公共控件复用、语义字号、Token、危险浏览器能力、入口与 SDK 契约。扫描允许的源码类型和 CSS，覆盖别名、包导出与动态导入。依据现有 `check:boundaries`、`check:design` 和 ESLint 的规则，同步支持独立工程，继续维护两套调用者的既有行为。
- **Test** 同步校验源码与构建产物摘要，执行隔离业务测试和 runner 自有的验收夹具。Playwright 在真实宿主运行 Chromium、WebKit，检查主题 revision、键盘、焦点、可访问名称、最小/默认/放大窗口、溢出和遮挡。依托 `test:quality`、`test:visual` 的基线确定截图条件。视觉 Reviewer 实际看到截图，写明看过的主题与上下文，程序门禁与独立视觉判定均通过。
- **Preview** 使用验证器生成受控部署描述符，启动或更新真实独立 Origin 预览。客户端传制品 ID，宿主获取受信任描述符。产物只有一套摘要和入口。调试用 Vite/HMR 地址不得充当交付或宿主真实性证明。

验证程序、发布器、工作流与隐藏测试的读写权限独立。只读 Reviewer 输入不含未脱敏密钥、另一个项目的数据或隐藏断言源码。隐测通过可信浏览器运行并仅向 Agent 返回完成返工所需的错误摘要。保留输出、退出码、关联 commit、配置、版本、日志和截图证据。验证本身无法判定的行为按明确的失败或阻塞状态处理。
