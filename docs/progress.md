# SWHI System 实施进度（docs/progress.md）

> **基准计划**：`plan.md` v1.0  
> **最后更新**：2026-12-07

## 阶段总览

| Sprint | 名称 | 状态 | 计划文档 | 验收文档 | 核心结果 |
|---|---|---|---|---|---|
| S0 | 上游验证与架构基线 | **DONE** | [S0-plan.md](sprints/S0-plan.md) | [S0-validation.md](sprints/S0-validation.md) | T01 PASS；固定 4 个上游 commit，完成许可/资产审计与 6 张基线截图，落盘 ADR-001 与 `THIRD_PARTY_NOTICES.md` |
| S1 | Monorepo 与工程基线 | **DONE** | [S1-plan.md](sprints/S1-plan.md) | [S1-validation.md](sprints/S1-validation.md) | T02/T03 PASS；8 个 workspace 包、边界检查脚本、ESLint 约束与 CI 全部绿灯 |
| S2 | Headless Core 与 React Bindings | **DONE** | [S2-plan.md](sprints/S2-plan.md) | [S2-validation.md](sprints/S2-validation.md) | Core 纯 Node 单测全绿（Branch 81.58%），完成状态机、服务容器与 React bindings |
| S3 | 真实 Platform API 与 Web Runtime | **DONE** | [S3-plan.md](sprints/S3-plan.md) | [S3-validation.md](sprints/S3-validation.md) | 真实 PG 16 迁移与安全集成测试全绿（T04–T08/T16/T18/T22/T23） |
| S4 | System Shell 产品化 | **DONE** | [S4-plan.md](sprints/S4-plan.md) | [S4-validation.md](sprints/S4-validation.md) | 完成全部桌面 Shell、真实登录/锁屏、偏好同步、Dock/Launchpad/Spotlight/Settings，`pnpm check` 全绿 |
| S5 | SDK + Application Host | **DONE** | [S5-plan.md](sprints/S5-plan.md) | [S5-validation.md](sprints/S5-validation.md) | `@swhi/system-sdk`、`HostRpcBridge` 对抗测试（T14/T15）、`EmbeddedAppHost` 与独立 origin 测试应用全部绿灯 |
| S6 | Widgets / Notifications / AI 占位 | **DONE** | [S6-plan.md](sprints/S6-plan.md) | [S6-validation.md](sprints/S6-validation.md) | WidgetHost 5 种渲染器与增删排序、真实持久化通知中心与系统级 AI 占位全部绿灯 |
| S7 | 系统验收与发布交付 | **IN PROGRESS** | [S7-plan.md](sprints/S7-plan.md) | — | T01–T25 真实浏览器 E2E（Chromium+WebKit）、性能与生命周期回收、部署/备份恢复与完整交付文档 |

## 下一步

进入 **Sprint 7**：搭建 Playwright 端到端全栈验收测试（启动真实 Platform API + System Shell + 独立 Origin SDK Test App + PostgreSQL）、验证 Chromium 与 WebKit 多视窗视觉与安全回归、实测性能基线与 PostgreSQL 备份恢复演练、补齐部署配置与运维/架构/安全/README 文档并形成最终 `S7-validation.md`（T01–T25 全量状态表）。
