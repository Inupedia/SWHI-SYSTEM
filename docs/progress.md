# SWHI System 实施进度（docs/progress.md）

> **基准计划**：`plan.md` v1.0  
> **最后更新**：2026-12-07  
> **阶段状态**：**Phase 1（S0–S7）全部完成并通过验收**

## 阶段总览

| Sprint | 名称 | 状态 | 计划文档 | 验收文档 | 核心结果 |
|---|---|---|---|---|---|
| S0 | 上游验证与架构基线 | **DONE** | [S0-plan.md](sprints/S0-plan.md) | [S0-validation.md](sprints/S0-validation.md) | T01 PASS；固定 4 个上游 commit，完成许可/资产审计与 6 张基线截图，落盘 ADR-001 与 `THIRD_PARTY_NOTICES.md` |
| S1 | Monorepo 与工程基线 | **DONE** | [S1-plan.md](sprints/S1-plan.md) | [S1-validation.md](sprints/S1-validation.md) | T02/T03 PASS；8 个 workspace 包、边界检查脚本、ESLint 约束与 CI 全部绿灯 |
| S2 | Headless Core 与 React Bindings | **DONE** | [S2-plan.md](sprints/S2-plan.md) | [S2-validation.md](sprints/S2-validation.md) | Core 纯 Node 单测全绿（Stmts 95.56% / Branch 81.58%），完成状态机、服务容器与 React bindings |
| S3 | 真实 Platform API 与 Web Runtime | **DONE** | [S3-plan.md](sprints/S3-plan.md) | [S3-validation.md](sprints/S3-validation.md) | 真实 PG 16 迁移与安全集成测试全绿（T04–T08/T16/T18/T22/T23） |
| S4 | System Shell 产品化 | **DONE** | [S4-plan.md](sprints/S4-plan.md) | [S4-validation.md](sprints/S4-validation.md) | 完成全部桌面 Shell、真实登录/锁屏、偏好同步、Dock/Launchpad/Spotlight/Settings，`pnpm check` 全绿 |
| S5 | SDK + Application Host | **DONE** | [S5-plan.md](sprints/S5-plan.md) | [S5-validation.md](sprints/S5-validation.md) | `@swhi/system-sdk`、`HostRpcBridge` 对抗测试（T14/T15）、`EmbeddedAppHost` 与独立 origin 测试应用全部绿灯 |
| S6 | Widgets / Notifications / AI 占位 | **DONE** | [S6-plan.md](sprints/S6-plan.md) | [S6-validation.md](sprints/S6-validation.md) | WidgetHost 5 种渲染器与增删排序、真实持久化通知中心与系统级 AI 占位全部绿灯 |
| S7 | 系统验收与发布交付 | **DONE** | [S7-plan.md](sprints/S7-plan.md) | [S7-validation.md](sprints/S7-validation.md) | T01–T25 全量 PASS；Chromium + WebKit E2E、0 高危依赖审计、50 并发压测与隔离库恢复演练、生产配置与完整交付文档齐备 |

## Phase 1 交付摘要

- **核心工程**：5 个共享核心包（`@swhi/system-contracts`、`@swhi/system-core`、`@swhi/system-sdk`、`@swhi/system-runtime`、`@swhi/system-ui`）、桌面应用 `apps/system`、真实 PostgreSQL 平台服务 `services/platform-api` 与独立 Origin SDK 验证应用 `examples/sdk-test-app`。
- **关键文档**：[`README.md`](../README.md)、[`AGENTS.md`](../AGENTS.md)、[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)、[`docs/architecture/overview.md`](architecture/overview.md)、[`docs/design/design-system.md`](design/design-system.md)、[`docs/sdk/integration-guide.md`](sdk/integration-guide.md)、[`docs/security/threat-model.md`](security/threat-model.md)、[`docs/operations/deployment-and-recovery.md`](operations/deployment-and-recovery.md) 及 ADR-001 至 ADR-010。

## 下一阶段交接（Phase 2，本阶段不实施）

- System 已具备稳定版本化 SDK 与独立 Origin Application Host；后续迁入 **S01** 业务系统时，先通过 `@swhi/system-sdk` 以独立应用形式接入并注册 Manifest，再将 S01 工作台摘要/待办/项目节点转换为受授权的标准化 Widget/Notification 数据源，保持 S01 后端独立权限体系，不将 S01 Store 或 Mock 代码复制到 System。
