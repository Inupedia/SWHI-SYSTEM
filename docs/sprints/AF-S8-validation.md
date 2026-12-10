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
| AF8-05 构建/测试凭据白名单、Reviewer 只读隔离与 NEG-06 | PASS | Node 24 容器测试（15/15 PASS）实测验证：构建环境不继承模型密钥/Runner Token、Landlock 拒绝读取 `/proc/self/environ`、**NEG-06 跨 Job 读写隔离**（拒绝读取/写入同级 Job 的 workspace/artifacts/dsh-home）及只读冻结契约/Reviewer 保护（写入冻结契约返回 `EACCES`）；`tests/app-factory/negative/static-neg.mjs` 通过。 |
| AF8-06 取消、超时、预算与资源上限真实进程验收 | PARTIAL | Node 24 容器测试新增真实子进程 `AbortSignal` 取消与 `timeoutMs` 超时强杀验收并全部通过；实时预算计数（含缓存 token 与并发子代理安全余量）在单测与真实 DSH 任务（`9f28c280` / `dc5bb216`）中均按设计触发阻断。容器级 CPU/内存/磁盘限制压力注入尚未单独执行。 |
| AF8-07 上游 Skill/Reference/Script/Tool 加载、调用和许可证证据 | PARTIAL | 上游来源、许可证、摘要与适配记录已落地；修复 QA 运行时挂载缺失（同步 `infra/app-factory/template` 与 `infra/app-factory/skills`）后，真实 DSH 任务已确认在 Design 与独立 Design Review 中实际加载并调用 `swhi-plan`/`swhi-design`/`swhi-review`。完整三阶段调用证据待端到端生成闭环补齐。 |
| AF8-08 Calculator、任务清单、库存管理经同一流程生成并在系统安装验收 | BLOCKED | 在真实 SWHI-SYSTEM QA 栈验证任务清单生成链路：修复运行时模板/Skill 挂载、Design/Review/Build/Ship 提示词收敛与 Design 会话续接后，Job `9c5e7995-240d-41e7-9086-8fc6237fd0f2` 通过全部 4 项静态设计门禁并进入独立 Design Review，独立 Reviewer 真实检出 Major 缺陷（`F-01` 仅复用 `EmptyState`、`F-02` dialog `autoFocus` 时序）并提出补充标准 `AC-21`，按真实否决权阻断未晋级；Job `7171ba62-677d-42f4-81a1-07f1d9dc07c2` 第 3 次独立审查因模型空返回按 `not_run` 诚实失败。三类 App 完整生成、安装与 Launchpad 验收尚未闭环。 |
| AF8-09 General DSH / Engineering Preset 对照实验 | NOT RUN | 尚未完成至少三组独立真实任务的同模型 A/B 对照；不以静态审查替代。 |

## 真实 DSH 预算证据

- 系统 UI 创建记录：`8b3a7dd5-820e-4d4b-b123-2bc4ce0074f1`；Job：`40d8c19e-e632-4dc8-b2b7-1938f8335570`。真实 API 接受请求并启动隔离 Runner/DSH。
- 数据库终态为 `blocked`，没有 release。Runner 旧版 usage snapshot 只暴露 input/output，未报告完整 provider Token 总量。
- 从仓外持久卷中的压缩 DSH 会话重算：37 次模型请求；input `53,424`、output `50,244`、cache read `1,974,272`、provider 总量 `2,077,940`，超过 Job 的 `2,000,000` Token 上限 `77,940`。缓存 Token 纳入总量后解释了此前 snapshot 与 Provider 实际用量不一致。
- 本轮修复了实时预算计数、cache-inclusive `totalTokens` 贯通到 completion/API snapshot、超限即停止，以及基于最近单次用量和并发子代理数的安全余量。单次模型请求的未知实际用量只能在 Provider 返回 usage 后确认，因此 Runner 会在安全余量耗尽时提前停止后续调用。
- 使用最新 API/Runner 镜像复跑同一任务清单请求。QA 临时上限为 4,000,000 tokens、80 次调用、60 分钟；创建记录 `26aca147-bfe2-4244-b1cf-5c194eb0eef7`，Job `7b8a92db-6689-4b94-8c1a-c56896a02626`。Job 在 Design 阶段因安全余量耗尽被阻断，终态 `blocked`，47 次调用、input `73,188`、output `75,100`、cache read `3,708,672`、total `3,856,960`，比临时硬上限低 `143,040`；没有 `acceptance_criteria` 产物或 release。数据库中的 usage 与 DSH 会话计量一致。QA API 已恢复为原配置 2,000,000 tokens / 40 次 / 60 分钟，并健康运行。
- 早期 Job `d31344cd-fa2f-422a-a4b8-77c943810d33` 在模型调用前被 Landlock 拒绝读取 allowlist 文件；已调整文件访问规则并由 Node 24 容器隔离测试覆盖。历史 Job `c7743b55-8aa5-4b0e-88c4-3c9f51e372de` 暴露旧版阶段末预算检查无法及时限制并发请求；本轮实时预算代码已覆盖该路径的单测。
- Design 上下文复核：4,000,000-token QA 上限下，最新 Job 在 Design 内发出 47 次模型请求、66 次 Bash 调用，累计 Provider 用量 `3,856,960` tokens 后按安全余量正确阻断；没有验收契约或 release。DSH 会话统计显示工具相关内容累计约 212K 字符。该证据说明预算守卫按设计生效，也暴露阶段提示与跨阶段会话复用需要降低上下文成本；没有证据支持将该 Job 标记为成功。
- 后续真机 QA 复验：定位并修复了 QA 宿主运行时挂载缺失（`infra/app-factory/template` 缺少源码入口、`infra/app-factory/skills` 为空），补充了 `design.md`/`review-design.md`/`review-code.md`/`build.md`/`ship.md` 的有界读写与 Schema v2 约束，并在 `job.ts` 中保持 Design 内部返工复用 `designSessionId`、Design→Build 与 Build→Ship 之间切断上下文。复验 Job `9c5e7995-240d-41e7-9086-8fc6237fd0f2` 与 `7171ba62-677d-42f4-81a1-07f1d9dc07c2` 证实：Design 首次探索与独立 Design Review 均大幅压缩步数（Review 降至 2 次工具调用 / 85 秒），且独立 Reviewer 在发现 Major 规范缺陷或模型空返回时严格行使否决权（终态 `failed`，不改写为通过）。

## 仓库门禁

| 命令 | 状态 | 证据 / 原因 |
| --- | --- | --- |
| `pnpm check:boundaries` | PASS | 18 个工作区包边界检查通过。 |
| `pnpm check:design` | PASS | Design tokens、domain components、shell、Files toolbar 与纯文本渲染门禁通过。 |
| `pnpm lint` | PASS | 0 errors；有 1 个既有 warning：`packages/system-ui/src/reui/gantt/gantt-view.tsx:823` 的 `viewConfig` hook dependency。 |
| `pnpm typecheck` | PASS | 27 个任务成功。 |
| `pnpm test` | PASS | Turbo 27 个任务成功；App Factory 本轮服务测试 12 个文件 / 54 项通过，contracts 4 项通过。 |
| `pnpm build` | PASS | 18 个任务成功。Vite 对现有大 chunk 发出体积提示，不影响退出状态。 |
| `pnpm test:e2e` | PASS | 修复 `ProviderBackedWidgetView` 预览轮询、`WidgetGalleryDrawer` 添加后收起与 `system.e2e.spec.ts:334` 握手超时断言后，全量 Chromium + WebKit E2E 复跑通过（无失败项）。 |
| `pnpm test:quality` | PASS | 隔离测试库上 17 passed、1 skipped。 |
| `pnpm test:visual` | PASS | 隔离测试库上 14 passed。 |
| Node 24 Runner 容器测试 | PASS | 最新 Runner 镜像上 `node --test` 执行 15 项，通过 15、失败 0、跳过 0；包含真实 Landlock `/proc` 阻断、NEG-06 跨 Job 与只读冻结契约隔离、子进程取消/超时与实时预算单测。镜像 Node `v24.24.0`。 |
| `node tests/app-factory/negative/static-neg.mjs` | PASS | 明确拒绝 `antd` 运行时依赖及违规 UI import。 |
| Impeccable static detect | PASS | `RequirementComposer.tsx` 返回空问题列表。 |
| App Factory migration `0002_job_usage_total_tokens.sql` | PASS | `usage` JSONB 默认值已包含 `totalTokens`；使用最新 API 镜像复核后所有 migration checksum 均匹配，历史 Job usage 可继续解析。 |

## 交接结论

本轮代码整改、NEG-06 跨 Job 与只读隔离、子进程取消/超时、全部仓库门禁及全量系统 E2E 均已通过；真机 QA 已验证独立 Reviewer 真实否决权与提示词收敛。AF-S8 剩余未闭环的端到端交付项为三类 App（科学计算器、任务清单、库存管理）全链路生成/安装验收与 General/Engineering Preset 同模型 A/B 对照，已如实标记状态，不覆盖原始失败证据。仓外真实 DSH 会话与生成工作区继续保留在隔离命名卷，不进入 Git 或生产镜像。
