# DSH、上游 Skills 与升级维护

## 1. DSH 候选版本与可用接口

首轮集成候选为 npm 的 `@deepseek-ai/dsh@0.2.2-rc.5` 和精确同版本的 `@deepseek-ai/dsh-sdk-client@0.2.2-rc.5`，均 MIT，在 npm 于 2026-11-18 UTC 发布。已下载公开 tarball 并对照 registry integrity，检查了客户端和协议包的声明及 README。此候选是 AF-S1 的试验输入。真实运行、兼容与资源限制通过后才进入生产锁。npm 的 SDK `latest` 当时指向 `0.0.1-rc.1`，运行包的 `latest` 指向 `0.2.2-rc.5`。两者都不能按 tag 独立安装。[SDK registry 元数据](https://registry.npmjs.org/@deepseek-ai%2fdsh-sdk-client/0.2.2-rc.5) · [DSH registry 元数据](https://registry.npmjs.org/@deepseek-ai%2fdsh/0.2.2-rc.5)

| Factory 适配点 | 候选包已核对的能力与接法 |
| --- | --- |
| `initialize()` | `new DeepSeekHarness(options)` 与 `start()`，或者 `HarnessClient.initialize(...)`。官方客户端定位同版本 CLI，使用当前 Node 启动 `sdk` profile。注入独立 `dshHome`、受控 `processCwd`、固定 profile patches、环境 allowlist、超时及 Provider/model |
| `createSession(input)` | `harness.session(id?)` 返回句柄，通常懒创建，不能把拿到句柄当作持久 Session 成功。以第一次 `prompt` 的原生接纳回执和存储证据关联 Job |
| `resumeSession(id)` | `harness.resumeSession(id)` 或 `client.resumeSession(id)`，沿用原 DSH home 与目录。失败显式返回且不会替建新会话。不会恢复外部进程 |
| `execute(input)` | 对用户文字使用 `client.prompt(sessionId, blocks)`，先订阅 `subscribeSessionTree(id)`，使用 `request('session/wait', { sessionId })` 等官方协议观察持久回执和受管理后代，排空通知后由可信阶段门禁做判断。高层 `run` 也可用在受控路径，其首个空闲和原生命令解析语义需注意 |
| Subagents | 通过原生 Preset/Workflow 或受控工具编排，保留 `subagent.started`、`subagent.finished` 的父子标识与审查输出。候选 SDK 未提供通用顶层 `createSubagent()` |
| `cancel(id)` | 这是 Factory 契约。候选协议请求表无 session cancel RPC，超时也不发送取消。V1 默认一 Job 一 Runner，以 SDK `close()`（`shutdown` 与终止回收）和任务容器有界退出确认实际停止。只有验证过的公开原生能力才能替代这条路径 |
| `dispose()` | 关闭订阅、SDK 和任务外部资源，确认容器退出。时间超限走 Runner 清理，并记录失败或阻塞 |
| 视觉输入 | 候选客户端支持编码图像内容块。须在目标视觉 Provider 与模型路由实测真正消费图片并审查截图。SDK 接受图片类型本身无法证明模型完成视觉验收 |

官方请求表、初始化选项、异常名及事件结构，以精确 npm tarball 内 `README.md`、`lib/types/*.d.ts` 为准。官方 GitHub 源码参照固定 commit `da0d9842537f4ce472691d53ad9467eaa5a0b0a8`，它用于理解 Workflow、Skill、Subagent，未核实与 npm 候选包一一对应。registry 中两个候选包未提供 `gitHead`，本次对候选 GitHub tag 的 API 查询返回 404。版本锁用已验证 tarball integrity 与独立依赖锁。可追溯的源码提交与对应关系后续有一手证据时补录。[SDK 源码参考](https://github.com/deepseek-ai/deepseek-harness/tree/da0d9842537f4ce472691d53ad9467eaa5a0b0a8/packages/sdk) · [Workflow 机制](https://github.com/deepseek-ai/deepseek-harness/blob/da0d9842537f4ce472691d53ad9467eaa5a0b0a8/docs/subsystems/workflow.md) · [Skills](https://github.com/deepseek-ai/deepseek-harness/blob/da0d9842537f4ce472691d53ad9467eaa5a0b0a8/docs/subsystems/skills.md) · [Subagent](https://github.com/deepseek-ai/deepseek-harness/blob/da0d9842537f4ce472691d53ad9467eaa5a0b0a8/docs/subsystems/subagent.md)

| npm 包 `0.2.2-rc.5` | 已验证 sha512 integrity |
| --- | --- |
| `dsh` | `sha512-cNbp12tLYLUTXaVli7zwwMjzmmEVCD1PRldg4oKtXM4+lFYckcaliMS2PU/FoThB4iAN/fKOSID0nrtRZU4Gjw==` |
| `dsh-sdk-client` | `sha512-mVgnx31VhkZ23TiaNlRLxrCtSiAtRUs1zAlJMQlbST8FcTS/uKlG9dEtnvIAXY3+gEF/bAIdHFI1s5MRrZTY3w==` |
| `dsh-sdk-protocol` | `sha512-cTpUbYEfKJJoPd31nQD6uP48j+JzlK/TbhtXuVa0y5zHKnXO7DjiP+zkf6tZYHwy6dAM1pIvI90fZXYCZMO9jQ==` |
| `dsh-sdk-app` | `sha512-XgBY30DFVNWdLyAzN9Y3XvEh+xw/5KrRU23MNoCqaA+IzSo8jR1ZbgK/FNtAgsE8UDjIT8/1lhynYiwfd+7jQQ==` |

## 2. 上游能力、源码与引入边界

以下为 2026-12-10 的固定来源研究。已读取锁定 Skills/workflow 文件并核对 commit 和许可证信息；五个上游的工作流均已映射到真实 SWHI Skill、schema、Runner 和 service 门禁。没有复制上游文件、CLI、installer 或 asset。具体路径、适配点和本地执行位置见 [`integration-map.md`](../../services/app-factory/engineering/upstream/integration-map.md)。BMAD 与 BMad TEA 根 LICENSE 含商标声明。gstack 树内有额外第三方许可证；本次未导入其文件。

| 上游 | 版本与固定源码 | 引入办法 |
| --- | --- | --- |
| BMAD-METHOD | `v7.2.1` · 2026-12-07 · `5b9138e610fb5f9d16e302b4be3f5f031f440864` | 实读 Analyst、PM、Architect、UX Designer 固定 Skill。提取按需求规模选文档层级、把 settled requirements 当合同、显式约束/非目标、UI 状态与可访问性盘点；剔除交互人格、脚本初始化、ticket tree 和 `uv` engine。适配到 SWHI 的 REQ 计划与真实组件清单。[固定源码](https://github.com/bmad-code-org/BMAD-METHOD/tree/5b9138e610fb5f9d16e302b4be3f5f031f440864/skills/method) |
| Superpowers | `v7.0.2` · 2026-11-03 · `22f0b463e7a5e579904dd6211a520321035526f7` | 实读 `systematic-debugging` 与 `verification-before-completion`。先复现、追根因、做单假设最小验证；声明通过前运行完整新检查并读结果。以这些步骤约束 `swhi-build` 和仓库验证流程。[固定源码](https://github.com/obra/superpowers/tree/22f0b463e7a5e579904dd6211a520321035526f7/skills) |
| gstack | `v1.109.2.0` · 2026-12-08 · `746976e1d44a2f2c7ed774b7753bb05a03fc55d0` | 实读 `design-review` 与 report-only `qa-only` workflow。移植设计层级/可读性 review 和只报告可复现问题的纪律到只读视觉审查；不引入 Aside、交互式修复、自动 commit、cookie 导入和 installer。浏览器由受控 Playwright 执行。[固定源码](https://github.com/garrytan/gstack/tree/746976e1d44a2f2c7ed774b7753bb05a03fc55d0) |
| BMad TEA | `v4.10.3` · 2026-12-04 · `c54253c304c812c7e6ac8a313378a526b019c73d` | 实读 `bmad-tea-test-design`、risk/testability 与 coverage-plan 步骤。用证据支撑风险，不把功能目标误算成风险，按优先级规划覆盖和需求到测试追踪；SWHI 将其缩成有界 Job 标准和验证结果。[固定源码](https://github.com/bmad-code-org/bmad-method-test-architecture-enterprise/tree/c54253c304c812c7e6ac8a313378a526b019c73d/skills) |
| GitHub Spec Kit | `v1.4.9` · 2026-12-08 · `37ab63b4bd3040d66dbdabfe212007500bf34b9d` | 参考 `templates/spec-template.md` 的用户场景、需求、验收追踪。沿用 SWHI 权威规范和三个阶段，独立 Constitution、工作流与 CLI 不引入。[固定源码](https://github.com/github/spec-kit/blob/37ab63b4bd3040d66dbdabfe212007500bf34b9d/templates/spec-template.md) |

## 3. 锁定、验证与升级手续

1. `engineering/upstream.lock.json` 记录每项 repo、tag、完整 commit、实际引入或仅参考路径、对应文件摘要、许可证路径、适配 patch 与检测结果。npm 另记录精确 package/version/source URL/integrity 和运行要求。所有兼容结果附可复查证据，未经验证的候选维持候选状态。
2. `engineering/upstream/integration-map.md` 列出当前被实际应用的方法及对应 SWHI 源码位置。当前没有 `engineering/upstream/{bmad,superpowers,gstack}/` 导入目录，也没有复制上游 Skill。若未来要 vendoring，先登记每个源文件 SHA-256、许可证和适配差异，再更新仓根 `THIRD_PARTY_NOTICES.md`。规则沿用 [ADR-001](../adr/ADR-001-upstream-selection-and-sync.md)。
3. 上游版本锁由 `services/app-factory/engineering/upstream.lock.json` 与 `services/app-factory/engineering/upstream/integration-map.md` 人工审查登记维护；若未来需要自动化同步，须经完整 SHA 校验与人工评审后再合入。不得执行上游安装器、自动下载到生产 DSH home、自动采用分支 HEAD 或携带无明确许可素材。
4. 更新单个上游先在独立环境验证打包、加载、工具 allowlist 和具体 workflow/Skill 调用，并检查 license diff。升级 DSH 时锁定同版 SDK/Runtime，实测服务启动、stdio、真实模型、Session 恢复、后代、整体限额、取消、视觉模型和隔离。备份原 Session home 和制品元数据，恢复历史兼容需要用已脱敏的实际格式验证。
5. 执行真实计算器生成与 [A/B 对照](acceptance.md#6-preset-对照实验) 的既定口径，记录成功率、质量、成本、耗时、资源峰值。升级通过后才替换生产锁。运行失败保留既有镜像、锁、Profile、存储快照，将接单和新版本部署退回上一个合格环境。已有合格 App 按稳定制品与目录机制继续提供服务。
