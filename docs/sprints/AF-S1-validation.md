# AF-S1 · DSH SDK 集成验收记录

> 当前状态：`NOT RUN`。关联 [计划](AF-S1-plan.md) 与 [完整验收规格](../app-factory/acceptance.md)。

## 环境与证据

执行时记录 commit、时间、运行环境、测试数据库、浏览器、DSH/SDK/Preset 锁、配置与产物摘要。敏感配置仅记引用。每项附证据链接，标记 `PASS / FAIL / BLOCKED / NOT RUN`，注明阻塞或失败原因。

## 本 Sprint 专项

| 检查 | 状态 | 证据 / 原因 |
| --- | --- | --- |
| S1-01 固定版本、摘要、独立 Node、无 Web/Desktop、无外部监听（AF-03/04） | NOT RUN | — |
| S1-02 真实模型与主/子 Session，可对照 Provider 计量（AF-02/08） | NOT RUN | — |
| S1-03 同一 DSH home 恢复、断线故障、退出回收与取消（AF-11/12，NEG-07/08） | NOT RUN | — |
| S1-04 工作区、凭据、资源与出站边界（AF-19，NEG-06） | NOT RUN | — |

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
