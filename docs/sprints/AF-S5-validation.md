# AF-S5 · 可信构建、部署、安装与目录验收记录

> 当前状态：`NOT RUN`。关联 [计划](AF-S5-plan.md) 与 [完整验收规格](../app-factory/acceptance.md)。

## 环境与证据

执行时记录 commit、时间、运行环境、测试数据库、浏览器、DSH/SDK/Preset 锁、配置与产物摘要。敏感配置仅记引用。每项附证据链接，标记 `PASS / FAIL / BLOCKED / NOT RUN`，注明阻塞或失败原因。

## 本 Sprint 专项

| 检查 | 状态 | 证据 / 原因 |
| --- | --- | --- |
| S5-01 独立部署、网关撤权、精确 Origin 与实际健康检查（AF-14） | NOT RUN | — |
| S5-02 可信安装、Manifest 与 grant 原子性、权限及目录即时刷新（AF-10/15/16） | NOT RUN | — |
| S5-03 版本更新、回滚、卸载和浏览器重启（AF-17/18） | NOT RUN | — |
| S5-04 部分失败对账、并发重试、健康失败补偿与隔离（NEG-04/09/10/11） | NOT RUN | — |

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
