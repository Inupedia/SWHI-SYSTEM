# AF-S8 · App Factory 通用化、质量门禁与隔离验收记录

> 当前状态：`PARTIAL / BLOCKED`。本轮代码修复和可在本机完成的门禁已经执行；真实负向跨 Job 测试、三个业务 App 的完整生成与系统安装、Preset A/B 仍未完成。所有状态只根据本轮实际证据填写。
>
> 关联[计划](AF-S8-plan.md)、[验收规格](../app-factory/acceptance.md)和[既有部署记录](AF-final-validation.md)。基线提交为 `4488ca0`。

## 环境与证据

| 项 | 值 |
| --- | --- |
| 执行日期 / 时区 | 2026-12-10 · Asia/Shanghai |
| 工作区 | macOS + OrbStack Docker；Runner 镜像 Node `v24.24.0`，API 镜像 Node 22 |
| DSH / Provider | 隔离 QA Compose 项目中的真实 DSH 与 DeepSeek Provider；密钥不记录在仓库 |
| 执行提交 | 本轮整改提交，见 Git 历史 |
| QA 数据与 DSH 会话 | 保存在仓外 Docker 命名卷 `swhi-af-s8_factory_data`，容器内 `/data/app-factory`；未复制进 Git |
| 发布状态 | 本轮未创建 release，未向生产环境发布 |

## 专项验收

| 检查 | 状态 | 证据 / 原因 |
| --- | --- | --- |
| AF8-01 生产路径移除 Calculator 专属约束，CAL 覆盖隔离到 Benchmark | PASS | 通用任务入口不再预填计算器需求；计算器 QA 位于 `services/app-factory/benchmarks/calculator/`，API Dockerfile 未复制 benchmarks。工作区测试和生产构建通过。 |
| AF8-02 Design 生成动态规格、Reviewer 补充审查、可信冻结与 Build 防改 | PASS | 规格、冻结快照与可信 gate 已落地；`pnpm test` 中 App Factory gate 测试通过，`pnpm typecheck` 与生产构建通过。 |
| AF8-03 Reviewer 原始失败结论和可信发布决策分离 | PASS | completion/gate 保留原报告并单独决策；`pnpm test` 内 2 项 gate 测试通过。真实发布流程仍由 AF8-08 覆盖。 |
| AF8-04 React/system-ui 同源开发、移除构建后 CSS 注入、通用 UI 验证 | PASS | `pnpm check:design` 通过；Impeccable 对 RequirementComposer 静态检测返回 0 项；生产构建通过。 |
| AF8-05 构建/测试凭据白名单、Reviewer 只读隔离与 NEG-06 | PARTIAL | Node 24 容器测试验证构建环境不继承模型密钥/Runner Token、Landlock 可读 allowlist 文件并拒绝读取 `/proc`；`tests/app-factory/negative/static-neg.mjs` 通过。NEG-06 要求跨 Job 测试文件访问的真实注入，本轮未执行。 |
| AF8-06 取消、超时、预算与资源上限真实进程验收 | PARTIAL | 真实 DSH job 曾触发预算阻断；代码改为实时累计调用数、含缓存的 provider 总 Token、子代理数，并为并发请求预留安全余量。Node 24 预算单测覆盖调用数、缓存、子代理和余量。最新镜像未再执行完整模型任务；CPU/内存/磁盘限制真实注入尚未完成。 |
| AF8-07 上游 Skill/Reference/Script/Tool 加载、调用和许可证证据 | PARTIAL | 上游来源、许可证、摘要与适配记录已落地；真实 DSH 任务确实进入执行，但因预算阻断未走完全部阶段，完整能力调用证据未闭环。 |
| AF8-08 Calculator、任务清单、库存管理经同一流程生成并在系统安装验收 | BLOCKED | UI 创建任务请求获得 `202`，实际 DSH 任务在预算保护中停止；没有候选 release。任务清单生成未完成，Calculator 与库存管理未按本轮统一流程完成系统安装验收。 |
| AF8-09 General DSH / Engineering Preset 对照实验 | BLOCKED | 没有完成至少三组独立真实任务的同模型 A/B；不能用静态审查替代。 |

## 真实 DSH 预算证据

- 系统 UI 创建记录：`8b3a7dd5-820e-4d4b-b123-2bc4ce0074f1`；Job：`40d8c19e-e632-4dc8-b2b7-1938f8335570`。真实 API 接受请求并启动隔离 Runner/DSH。
- 数据库终态为 `blocked`，没有 release。Runner 旧版 usage snapshot 只暴露 input/output，未报告完整 provider Token 总量。
- 从仓外持久卷中的压缩 DSH 会话重算：37 次模型请求；input `53,424`、output `50,244`、cache read `1,974,272`、provider 总量 `2,077,940`，超过 Job 的 `2,000,000` Token 上限 `77,940`。缓存 Token 纳入总量后解释了此前 snapshot 与 Provider 实际用量不一致。
- 本轮修复了实时预算计数、cache-inclusive `totalTokens` 贯通到 completion/API snapshot、超限即停止，以及基于最近单次用量和并发子代理数的安全余量。单次模型请求的未知实际用量只能在 Provider 返回 usage 后确认，因此 Runner 会在安全余量耗尽时提前停止后续调用。
- 使用最新 API/Runner 镜像复跑同一任务清单请求。QA 临时上限为 4,000,000 tokens、80 次调用、60 分钟；创建记录 `26aca147-bfe2-4244-b1cf-5c194eb0eef7`，Job `7b8a92db-6689-4b94-8c1a-c56896a02626`。Job 在 Design 阶段因安全余量耗尽被阻断，终态 `blocked`，47 次调用、input `73,188`、output `75,100`、cache read `3,708,672`、total `3,856,960`，比临时硬上限低 `143,040`；没有 `acceptance_criteria` 产物或 release。数据库中的 usage 与 DSH 会话计量一致。QA API 已恢复为原配置 2,000,000 tokens / 40 次 / 60 分钟，并健康运行。
- 早期 Job `d31344cd-fa2f-422a-a4b8-77c943810d33` 在模型调用前被 Landlock 拒绝读取 allowlist 文件；已调整文件访问规则并由 Node 24 容器隔离测试覆盖。历史 Job `c7743b55-8aa5-4b0e-88c4-3c9f51e372de` 暴露旧版阶段末预算检查无法及时限制并发请求；本轮实时预算代码已覆盖该路径的单测。

## 仓库门禁

| 命令 | 状态 | 证据 / 原因 |
| --- | --- | --- |
| `pnpm check:boundaries` | PASS | 18 个工作区包边界检查通过。 |
| `pnpm check:design` | PASS | Design tokens、domain components、shell、Files toolbar 与纯文本渲染门禁通过。 |
| `pnpm lint` | PASS | 0 errors；有 1 个既有 warning：`packages/system-ui/src/reui/gantt/gantt-view.tsx:823` 的 `viewConfig` hook dependency。 |
| `pnpm typecheck` | PASS | 27 个任务成功。 |
| `pnpm test` | PASS | Turbo 27 个任务成功；App Factory 本轮服务测试 12 个文件 / 54 项通过，contracts 4 项通过。 |
| `pnpm build` | PASS | 18 个任务成功。Vite 对现有大 chunk 发出体积提示，不影响退出状态。 |
| `pnpm test:e2e` | FAIL | 31 passed、4 failed、1 skipped。Chromium/WebKit 各复现 widget refresh 重叠计数（期望 1、实际 2）和桌面生命周期中 widget-add option 点击时节点 detached；定位于 `tests/e2e/system.e2e.spec.ts:33,69`。 |
| `pnpm test:quality` | PASS | 隔离测试库上 17 passed、1 skipped。 |
| `pnpm test:visual` | PASS | 隔离测试库上 14 passed。 |
| Node 24 Runner 容器测试 | PASS | 最新 Runner 镜像上 `node --test` 执行 11 项，通过 11、失败 0、跳过 0；包含真实 Landlock 子进程检查。镜像 Node `v24.24.0`。 |
| `node tests/app-factory/negative/static-neg.mjs` | PASS | 明确拒绝 `antd` 运行时依赖及违规 UI import。 |
| Impeccable static detect | PASS | `RequirementComposer.tsx` 返回空问题列表。 |
| App Factory migration `0002_job_usage_total_tokens.sql` | PASS | `usage` JSONB 默认值已包含 `totalTokens`；使用最新 API 镜像复核后所有 migration checksum 均匹配，历史 Job usage 可继续解析。 |

## 交接结论

本轮代码整改、仓库构建与可执行静态/单元/隔离检查已完成；AF-S8 不能标记整体完成。剩余硬门槛为真实 NEG-06 跨 Job 攻击注入、最新镜像下完整模型预算验收、三类 App 全链路安装验收和 General/Engineering Preset A/B。另有 4 项系统 E2E 失败需单独修复并复跑。仓外真实 DSH 会话与生成工作区继续保留在隔离命名卷，不进入 Git 或生产镜像。
