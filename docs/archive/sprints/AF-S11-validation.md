# AF-S11 · App Factory 验证记录

验证日期为 2026-12-11。实施范围见 [AF-S11 计划](AF-S11-plan.md)。

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| `pnpm check:boundaries` | PASS | 18 个工作区包边界通过。 |
| `pnpm check:design` | PASS | 设计系统确定性检查通过。 |
| `pnpm lint` | PASS | 零错误，保留既有 Gantt Hook 依赖警告。 |
| `pnpm typecheck` | PASS | 全工作区类型检查通过。 |
| `pnpm test` | PASS | 27 个任务通过。契约覆盖空白需求拒绝及简短中文需求接受。 |
| `pnpm build` | PASS | 18 个工作区生产构建任务通过。 |
| Runner Node 24 和 Linux Landlock 回归 | PASS | 37 项测试通过，无跳过。覆盖公共 UI、原生控件和共享主题门禁。 |
| `pnpm test:e2e` | FAIL / 定向复测 PASS | 默认测试库初始化遇到 PostgreSQL 语句超时。改用临时隔离库后全量 34 通过、1 跳过、1 失败。Chromium 完整桌面流程在添加工作区小组件时超时，单独复跑通过。 |
| Local Server Factory 部署 | PASS | `pnpm deploy:local:factory` 成功。System、Factory BFF、Runner、Gateway 和 UI 健康检查通过。线上前端 JavaScript 与本地构建逐字节一致。验收报告端点拒绝未登录请求，返回 HTTP 401。 |
| Factory 登录后实测创建、试用、安装和恢复 | NOT RUN | 当前环境没有提供专项验收账户凭据。 |

PR #4 带入的需求示例数组在严格类型检查下将下标解构推导为可空，已改为只读元组。发布恢复读取 PostgreSQL 中最近的发布操作，版本验收报告读取该版本已保存的验收证据。

部署脚本报告分发目录为空及模板依赖 `expect-type/LICENSE` 的 chmod 警告。检查确认 Runner 可以读取该依赖文件和模板校验器。
