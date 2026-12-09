# AF-S6 · 科学计算器端到端验收验收记录

> 当前状态：`NOT RUN`。关联 [计划](AF-S6-plan.md) 与 [完整验收规格](../app-factory/acceptance.md)。

## 环境与证据

执行时记录 commit、时间、运行环境、测试数据库、浏览器、DSH/SDK/Preset 锁、配置与产物摘要。敏感配置仅记引用。每项附证据链接，标记 `PASS / FAIL / BLOCKED / NOT RUN`，注明阻塞或失败原因。

## 本 Sprint 专项

| 检查 | 状态 | 证据 / 原因 |
| --- | --- | --- |
| S6-01 真实需求到真实 DSH 生成、产物与审查追踪（AF-01–10） | NOT RUN | — |
| S6-02 计算功能 CAL-01–24 全部通过 | NOT RUN | — |
| S6-03 UI-01–14 逐项通过，独立视觉 Reviewer 附证据 | NOT RUN | — |
| S6-04 通过真实 UI 完成试用、安装、独立启动、升级、回滚与卸载（AF-13–18） | NOT RUN | — |

## 仓库门禁

| 命令 | 状态 | 证据 / 原因 |
| --- | --- | --- |
| `pnpm check:boundaries` | NOT RUN | — |
| `pnpm check:design` | NOT RUN | — |
| `pnpm lint` | NOT RUN | — |
| `pnpm typecheck` | NOT RUN | — |
| `pnpm test` | NOT RUN | — |
| `pnpm build` | NOT RUN | — |
| `pnpm test:e2e` | NOT RUN | — |

## UI 门禁

| 命令 | 状态 | 证据 / 原因 |
| --- | --- | --- |
| `pnpm test:quality` | NOT RUN | 若本 Sprint 涉及 UI，提交运行证据 |
| `pnpm test:visual` | NOT RUN | 如涉及 UI，记录浏览器和基线平台，skip 需如实记录 |

## 交接结论

待实施。记录通过项、仍阻塞的下游工作和能继续的独立事项。
