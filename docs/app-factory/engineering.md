# Engineering Preset、三阶段流程与应用工程环境

## 1. Preset 最小组合

| DSH Skill | 使用阶段 | 输入与产出 | 上游来源 |
| --- | --- | --- | --- |
| `swhi-plan` | Design | 要求、产品行为、架构、验收标准、实施计划。交给独立设计审查 | BMAD、Spec Kit 的追踪思想 |
| `swhi-design` | Design | 查实际组件、主题、窗口、必要状态与键盘路径，生成可运行原型 | BMAD UX、gstack Design Review |
| `swhi-build` | Build | 实现业务、按风险选择 TDD/拆分、运行测试、复现缺陷并返工 | Superpowers、BMAD |
| `swhi-review` | Design、Build、Ship | 独立核对需求、规范、源码、证据与修复。先规格符合性，再工程质量 | Superpowers、BMAD |
| `swhi-qa` | Ship | 风险覆盖、真实宿主、浏览器截图、交互、可访问性与视觉审查 | gstack、BMad TEA |
| `swhi-ship` | Ship | 组织报告和发布清单，交给可信 Publisher | SWHI |

DSH Skills 是六个公开入口，内部引用短的 References、Scripts 或 Tools。读取真实 `DESIGN.md`、`AGENTS.md`、组件与 SDK 源码的只读快照。使用原生 Skill Loader、Profile/Preset、Plugin、Hooks、Tool Runtime、Subagents、Workflow。仅允许发布配置选择已审计的扩展。独立 Subagent 由可信工作流启动，使用独套 session trace、审查职责与只读输入。Agent 可以决定要不要增加专业协作或执行额外的测试。必须保留独立 Reviewer 和视觉验收证据。阶段入口、验收策略与写权限均由宿主持有。

## 2. 三阶段转移与返工

| 阶段 | 证据和生产者 | 晋级门禁 | 失败去向 |
| --- | --- | --- | --- |
| Design | Agent 写 `plan.md`、`prototype/`、`acceptance-criteria.json`。独立审查会话写 `design-review.json` | 验收项具 ID、证据方法及关联用户需求。原型真实构建可交互，设计/可行性/可访问性审查通过。可信验证器冻结规格和原型摘要 | 用户需求没丢失且可修复时回 Design。缺少输入或基础设施则阻塞并保留证据 |
| Build | Agent 写 `src/`、`tests/`、`app.manifest.json`。可信 runner 写 `build-report.json`。独立审查写 `code-review.json` | 复核实际代码与需求、验证计划、测试结果、依赖与 Token。Build 前预留 App ID、版本与正式 Origin。可信验证器解析 Agent 声明、构建 `dist`、生成和冻结最终发行 Manifest，将源码、制品和 Manifest 摘要绑定到候选证据 | 一般功能/代码/测试问题回 Build，规格错误回 Design 并标记此前下游证据过期 |
| Ship | 可信构建冻结 `dist/`，QA/多模态 Reviewer 生成 `qa-report.json` 与 `visual-report.json`，可信服务生成 `release-report.json` | CLI、独立隐藏测试、主题/窗口/浏览器、可访问性、客观视觉布局、独立多模态审查、权限与摘要全部过关。产出可安装候选 | 业务或主题失败回 Build，规格错误回 Design。发布健康失败走发布补偿或重试，保留已通过证据。当输入摘要变化时重跑受影响门禁 |

可信工作流只接受有版本的证据结构。报告至少记录 `schemaVersion`、`jobId`、`stage`、`attempt`、开始/结束时间、生产者、规格/源码/制品摘要、关联测试 ID、判定、脱敏证据位置及失败原因。Reviewer 可写审查意见和结构化判定。可信验证器从独立执行结果重算 gate 决策。即使 Reviewer 判定通过，机器门禁失败仍不可激活。Agent 可写自己的 `tests/` 和建议验收项。已冻结的需求、隐藏测试与可信判定没有 Worker 写权限。

优先在 AF-S2 验证宿主持有的 DSH 原生 Workflow 定义。验证项涵盖固定三阶段、独立后代、结构化判定、跨阶段失败回退、kill 后恢复以及模型无法写晋级。原生工具由模型提交的脚本不具授权。原生 Workflow 若不能覆盖生命周期，Engineering Service 只补三个阶段的持久状态、租约与 gate 转移，以官方 SDK 驱动 Agent，继续复用 Subagents 等原生能力。两种设计均使用同一证据契约和验收。AF-S2 记录实测结果及选定路径。

预算在服务端按 Job 管理。启动时固定模型及预算快照，初始并发 Jobs 2、每 Job 活跃 Subagents 上限 3，配置可向下收敛。AF-S1/2 记录绝对截止时间、总 token/调用数、阶段重试上限与取消时限的部署值，未配置可执行预算则不可开启生产任务。重试共享剩余预算。SDK `maxTokens` 只限制单次根请求输出，整体预算由可信计量及模型出站边界约束。仅在可验证剩余预算内返工。功能性失败保留复现与诊断。凭据失效、无视觉 Provider 或隔离不满足时置 `blocked`，防止空转与误报。

## 3. 标准模板和独立构建

`services/app-factory/engineering/templates/app-template/` 提供 `src/{App.tsx,bootstrap.tsx,index.css,features/}`、`tests/`、`app.manifest.json`、`package.json`、`tsconfig.json`、`vite.config.ts`，加可复现锁文件与构建输入说明。使用 React/TS/Vite，接入真实 `@swhi/system-ui`、SDK、主题 Token 与适配器。模板负责 ready、首个主题快照、订阅/断连、窗口与清理。应用通过 `appearance.support: full` 和 `theme:read` 接收主题。所有列表、表单与基础控件从公开入口导入。业务布局可组合组件，主题各维度切换不重载 iframe。

V1 默认由可信构建器从固定 SWHI 提交生成受控的 `pnpm pack` 包及只读分发目录，转换 workspace 依赖为精确发行输入，记录完整 SWHI 依赖 DAG、包摘要和外部工程锁文件。现有 `system-ui` 是 private 包，公开入口指向 TS/TSX/CSS，`build` 只做类型检查。不得假设有可复制的 `dist`。包输入须包含公开 TS 源码/声明、样式、Token 与许可，并在仓外验证真实模块解析、CSS/Tailwind 扫描范围及产物加载。禁止依赖主仓 `workspace:*`、指向生产路径的软链接、隐式全局 pnpm store、未经许可的下载以及任意安装生命周期脚本。应用无需扩展公共组件即可生成。缺新的共享组件走独立平台贡献流程。模板不放任何计算器业务、示例计算引擎、其他预制业务、生产密钥或测试 fixture。以空模板基线和实际生成 diff 证明来源。[现有 UI 包配置](../../packages/system-ui/package.json)

## 4. 通用可信验证器

下列是 AF-S3 新增的根目录命令，统一由受信任 System 侧包装调用。命令应能校验任意独立工程，接受受控的 `--app <app-path>` 参数，拒绝不在批准工作空间内的路径。

```bash
pnpm app-factory:validate --app <app-path>
pnpm app-factory:test --app <app-path>
pnpm app-factory:preview --app <app-path>
```

- **Validate** 解析 package/lock/AST、CSS 和 Manifest，检查直接及包边界、公共控件复用、语义字号、Token、危险浏览器能力、入口与 SDK 契约。扫描允许的源码类型和 CSS，覆盖别名、包导出与动态导入。依据现有 `check:boundaries`、`check:design` 和 ESLint 的规则，同步支持独立工程，继续维护两套调用者的既有行为。
- **Test** 同步校验源码与构建产物摘要，执行隔离业务测试和 runner 自有的验收夹具。Playwright 在真实宿主运行 Chromium、WebKit，检查主题 revision、键盘、焦点、可访问名称、最小/默认/放大窗口、溢出和遮挡。依托 `test:quality`、`test:visual` 的基线确定截图条件。视觉 Reviewer 实际看到截图，写明看过的主题与上下文，程序门禁与独立视觉判定均通过。
- **Preview** 使用验证器生成受控部署描述符，启动或更新真实独立 Origin 预览。客户端传制品 ID，宿主获取受信任描述符。产物只有一套摘要和入口。调试用 Vite/HMR 地址不得充当交付或宿主真实性证明。

验证程序、发布器、工作流与隐藏测试的读写权限独立。只读 Reviewer 输入不含未脱敏密钥、另一个项目的数据或隐藏断言源码。隐测通过可信浏览器运行并仅向 Agent 返回完成返工所需的错误摘要。保留输出、退出码、关联 commit、配置、版本、日志和截图证据。验证本身无法判定的行为按明确的失败或阻塞状态处理。
