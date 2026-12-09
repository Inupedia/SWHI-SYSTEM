# AF-S3 · 标准 App 模板、隔离环境与通用验证验收记录

> 当前状态：`NOT RUN`。关联 [计划](AF-S3-plan.md) 与 [完整验收规格](../app-factory/acceptance.md)。

## 环境与证据

执行时记录 commit、时间、运行环境、测试数据库、浏览器、DSH/SDK/Preset 锁、配置与产物摘要。敏感配置仅记引用。每项附证据链接，标记 `PASS / FAIL / BLOCKED / NOT RUN`，注明阻塞或失败原因。

## 本 Sprint 专项

| 检查 | 状态 | 证据 / 原因 |
| --- | --- | --- |
| S3-01 独立空模板安装、编译、主题和宿主窗口（AF-13，UI-01–12 机制） | NOT RUN | — |
| S3-02 校验器对已知违规静态与运行行为正确失败（NEG-01/02/05） | NOT RUN | — |
| S3-03 私有预览授权、过期、双边 CSP 与跨浏览器剪贴板（AF-13，CAL-23 前置） | NOT RUN | — |
| S3-04 测试资产与生产构建隔离（NEG-12） | NOT RUN | — |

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
