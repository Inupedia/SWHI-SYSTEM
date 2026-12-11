# AF-S9 · Harness Engineering 优化与真实交付验收记录

> 状态：**PASS（P0 工程整改与 L1 真实交付）/ PARTIAL（L2/L3 与 A/B 未执行）**。
>
> 关联：[AF-S9 计划](AF-S9-plan.md) · [上一轮源码审查](https://chatgpt.com/s/t_6b1a7ef79e9c8191b6b4f8f90dd63b3f) · [App Factory 验收规格](../app-factory/acceptance.md)

## 1. 环境与真实运行

| 项 | 值 |
| --- | --- |
| 执行日期 / 时区 | 2026-12-10 至 2026-12-11 · Asia/Shanghai |
| 工作区 | macOS + OrbStack；QA Compose 项目 `swhi-af-s8`；Runner Node `v24.24.0` |
| Provider | 隔离 QA Compose 中的真实 DSH 与 DeepSeek Provider；密钥不记录在仓库 |
| 基线提交 | `5f40930`（本轮改动为工作区未提交变更） |
| 数据卷 | 仓外命名卷 `swhi-af-s8_factory_data`，容器内 `/data/app-factory` |
| 本地预算 | Job 19 使用 `20,000,000` tokens / `250` calls / `240` 分钟（仅本地 QA 覆盖；生产默认仍为 2M / 40 / 60） |

## 2. 真实交付结果（Job 19）

| 项 | 值 |
| --- | --- |
| Creation | `5e7d2663-2fc3-40c9-867d-ac9527c5b5ac` |
| Job | `f10d33b6-4ef3-4442-b5c2-652868db2436` |
| App / 版本 | `factory.generated.nkjw8l5dlm` / `0.1.0` |
| 正式 Origin | `http://127.0.0.1:3139/__gw/app/` |
| 终态 | `succeeded`，`preview.ready`，候选版本可安装 |
| QA | Chromium **21/21**，WebKit **21/21**；SYS-01..06、CSP-01、SDK-01 与 13 条动态验收全部通过 |
| 视觉审查 | `pass`；12 张真实 Chromium/WebKit 截图（空态、有数据、400×320、大字号、高对比度、明暗），逐张查看；1 条 minor 非文本对比度发现，不阻断 |
| 返工 | Design 1 次静态门禁返工；Ship→Build 1 轮（修复 2 条计数断言）；代码审查与构建在返工后重跑通过 |
| 资源 | 170 次模型调用；input `285,444`、output `271,283`、总 Token `8,267,447`；总耗时 `2,197,681 ms`（约 36.6 分钟） |
| 人工改码 | **0**：生成应用源码、测试、Manifest、验收产物均由 Agent/Runner 生成；人工只修改平台/Harness 代码与本地 QA 配置 |
| 安装 | Factory 安装 operation `completed`；Launchpad 出现「个人任务清单」 |
| 真机校验 | 系统内 iframe 实机执行：新增「买牛奶」+ 高优先级 → 未完成 1/共 1；勾选完成 → 未完成 0、已完成；切到「已完成」仍显示；iframe 重载后名称/优先级/完成状态/计数全部保留 |

验证截图（仓外，不进入 Git）：`/tmp/app-persisted.png`、`/tmp/app-verified.png`、`/tmp/app-launched.png`。系统入口 `http://127.0.0.1:3080/desktop` → 启动台 →「个人任务清单」。

## 3. 本轮代码整改

| 方向 | 落点 | 结果 |
| --- | --- | --- |
| 验收契约有效断言 | `packages/app-factory-contracts/src/evidence.ts`、`runner/src/types.ts` | schema 强制每条 criterion 至少一个 `expect*`；新增 `select/check/reload/expectHidden/expectEqual/expectNumber`；`expectText/expectValue` 支持 contains/exact/regex；非法正则、超过 2 次 reload、重复 ID 被拒 |
| Ship→Build 自动返工 | `runner/src/job.ts` | QA/视觉失败保留证据，回到同一 Build 会话修复；重跑静态、单测、构建、独立代码审查、双浏览器 QA；最多 2 轮；Job 19 实际执行并通过 |
| 实时预算 | `runner/src/visual.ts`、`job.ts`、`dsh.ts` | Visual Reviewer 的 `runAgent` 接入同一 `LiveUsageBudget`/`onHarness`；新增单请求 6 分钟上限，避免 provider 挂起吞掉整个 phase |
| 上下文工程 | `runner/src/engineering-pack.ts`、`workspace.ts`、`infra/app-factory/template/.factory/*` | 预生成 `ENGINEERING.md`、`component-index.md`、`acceptance-example.json`、`verify.mjs`；Design 使用 `--design`，Build 使用 `--static`；`verify` 输出结构化摘要、日志落盘 |
| 系统 UI/UX 矩阵 | `runner/src/qa.ts` | 固定 SYS-01..06：握手、最小窗口/溢出、明暗主题、字体缩放/强调色/材质/高对比度、键盘焦点、可访问名称；新增 light surface 透明度/亮度断言、12 张矩阵+有数据截图、每 criterion 前清空 app storage |
| 确定性 UI 规则 | `runner/src/validate.ts` | ≥3 个公共 system-ui 组件且含基础控件；禁止手写原生 button/input/select/textarea/dialog/progress/table；Tabs 必须有 TabsContent；主题绑定与语义字阶；manifest 保留 category、`/__gw/app/` entry、`supportedModes` |
| Reviewer 可靠性 | `runner/src/job.ts` | Reviewer 无 JSON 时一次性追问；`not_run` 审查门禁不阻塞；gate id/detail 归一化到服务 schema；补充 criterion 非法时只拒绝该条、不阻塞合法 draft |
| 测试执行 | `runner/src/build.ts` | 可信单测改为直接 Node 调用 `vitest.mjs`（避开 `.bin` shebang/Landlock 限制）；可信命令允许 `/proc`；Agent 侧移除 `.bin/vitest`，只允许 `verify --static` |
| 构建/摘要一致性 | `runner/src/job.ts` | Ship 重新构建后把最终 build report 同步回 Build stage；安装健康检查通过 compose 内部网关并保留正式 Host |
| 工具链 | `runner/Dockerfile` | 将 gcc/apt 工具链层前置，源码改动不再每次重装 apt |
| 服务门禁 | `services/app-factory/src/verification/gates.ts` | design 必需 `AC-02`；ship 必需 `UI-MATRIX` |
| 网关健康检查 | `services/app-factory/src/release/operations.ts`、`config/env.ts`、compose | `FACTORY_GATEWAY_INTERNAL_HOST` 使用 `factory-gateway` 内部地址 + 正式 Host；不再从 API 容器访问 host loopback |
| 模板 | `infra/app-factory/template/src/index.css`、`.factory/ENGINEERING.md` | hosted iframe 不透明语义背景；SelectItem `aria-label` 等于 value；`.bin` 链接重指向 workspace；组件 API/验收覆盖规则 |

## 4. 审查建议逐项状态

| # | 建议 | 状态 | 证据 / 缺口 |
| --- | --- | --- | --- |
| 1 | Ship → Build 自动返工 | **PASS** | Job 19 Ship repair 1 轮：QA 计数失败 → Build 修复 → 代码审查/构建/QA 重跑 → 21/21 |
| 2 | 所有模型调用统一实时预算 | **PASS（机制）** | Visual Reviewer 已接入 LiveUsageBudget 与 onHarness；单请求 6 分钟上限；Job 19 全部 170 calls 计量一致。成本仍高，见 #4 |
| 3 | 验收契约强制有效断言 | **PASS** | schema superRefine + 新 DSL；Job 19 13 条标准均为断言型，QA 双浏览器 21/21 |
| 4 | 降低 Agent 上下文探索成本 | **PARTIAL** | Engineering Pack/统一 verify 已落地；Job 19 仍需 170 calls / 8.27M tokens，未完成 DSH/Engineering Preset 同模型 A/B，不能宣称效率提升 |
| 5 | 恢复通用系统 UI 验收矩阵 | **PASS** | SYS-01..06 + light surface + 12 张截图；Job 19 visual pass |
| 6 | 选择性复用并评测上游 Skills | **PARTIAL / NOT RUN** | 方法与来源映射保留；本轮未执行 BMAD/Superpowers/gstack 的独立 A/B |
| 7 | 三类 App 完整交付 | **PARTIAL** | L1 任务清单已真实生成、安装、Launchpad 启动并人工校验；L2 科学计算器、L3 库存管理未在本轮执行 |

## 5. 仓库门禁

| 命令 | 状态 | 证据 |
| --- | --- | --- |
| `pnpm check:boundaries` | PASS | 18 个 workspace 包，DAG 无环、core/sdk 纯、无禁止依赖 |
| `pnpm lint` | PASS | 0 errors；1 个既有 warning：`packages/system-ui/src/reui/gantt/gantt-view.tsx:823` |
| `pnpm typecheck` | PASS | Turbo 27 tasks successful |
| `pnpm test` | PASS | Turbo 27 tasks successful；`apps/app-factory` 10 项、`services/app-factory` 56 项 |
| `pnpm build` | PASS | 全工作区生产构建成功（详见构建日志） |
| Runner `node --test`（宿主 Node 22） | PASS | 22 项，17 pass / 5 skip（skip 为 macOS 非 Landlock 容器场景）；可信命令允许 `/proc` 以完成 Vitest 退出，DSH Agent 仍禁止 |
| Runner Node 24 容器测试 | NOT RUN | 本轮未在容器内重跑既有 15 项；容器镜像构建、typecheck 与真实 Job 19 已执行 |
| `pnpm test:e2e` | NOT RUN | 本轮以真实 App Factory 生产/安装/系统内 iframe 校验替代；未宣称全量系统 E2E |
| `pnpm check:design` | PASS | tokens、domain components、shell contracts、Files toolbar、纯文本渲染门禁通过 |

## 6. 已知边界与后续

1. **成本**：Job 19 仍消耗 8.27M tokens / 170 calls。Engineering Pack 与 Review 收敛降低了部分无效探索，但尚未证明「相同需求/模型/预算下优于直接 DSH」；必须完成至少三组 A/B。
2. **L2/L3**：科学计算器与库存管理尚未按同一流程生成/安装；`AF-S8` 的 AF8-08 继续保留 `BLOCKED` 直到三类 App 闭环。
3. **视觉 Reviewer 隔离**：为让 DSH profile boot 完成，视觉会话当前对 `/` 只读；它被限制为截图-only，但这是比生成 Agent 更宽的文件读权限，后续应改为专用 profile boot 或 SDK 层修复。
4. **本地 QA 配置**：QA 环境的 publisher credential `appId` 曾为 `factory.workspace`，已对齐为 `factory.publisher`；`FACTORY_REQUIREMENTS_PER_DAY` 仅本地提高到 100；生产默认不变。
5. **本地 vs 生产**：本轮使用 20M/250/240 的本地 QA 预算，生产默认 2M/40/60 未改；不能把本地成功直接等同于生产预算下的成功率。

## 7. 交接结论

P0 三项（Ship→Build 返工、统一预算、有效断言）和 P1 的 UI 矩阵已落地并由真实 Job 19 验证。L1 任务清单应用已通过 Design → Build → Ship、双浏览器 21/21、独立视觉审查、工厂安装与系统 Launchpad 启动，并在真实系统 iframe 中完成新增/优先级/完成/筛选/重载持久化校验。L2/L3 与上游 A/B 尚未执行，保持如实记录。
