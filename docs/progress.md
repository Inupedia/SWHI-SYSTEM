# SWHI System 实施进度（docs/progress.md）

> **基准计划**：`plan.md` v1.0 + Phase 1.1 架构审阅整改（基于提交 `829572c`）  
> **最后更新**：2026-12-07  
> **阶段状态**：**Phase 1.1（S0–S8 硬化与接入就绪基线）完成并通过实测验收**（注：代表可进入 Phase 2 接入 S01 的工程基线，不宣称已完成企业生产级正式安全认证）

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
| S7 | 系统验收与初始发布交付 | **DONE** | [S7-plan.md](sprints/S7-plan.md) | [S7-validation.md](sprints/S7-validation.md) | 完成初始 Chromium + WebKit E2E、50 并发压测与隔离库恢复演练 |
| **S8** | **Phase 1.1 系统硬化与业务接入就绪** | **DONE** | 架构审阅整改项（P0-01~P2） | [S8-hardening-validation.md](sprints/S8-hardening-validation.md) | 修复 CI 假绿与测试库隔离（P0-01）、新增 Launch Assertion Ticket 与 ADR-011（P0-02）、显式 `trustMode`（P0-03）、`sessionEpoch`/`windowGeneration` 重载重握手与锁屏冻结（P0-04）、Core 按域拆分（P1-01）、动态受控 Widget Registry 与统一 Todo 契约 ADR-012（P1-02/P1-03）、动态 CSP 与私有配置解耦（P1-04）、Dock Tooltip 修复与真机 Chromium+WebKit E2E 全量 PASS |
| **P2-R1** | **Phase 2：S01 全量无损迁移与 SDK 接入** | **DONE** | [s01-architecture.md](app-design/s01-architecture.md) | [s01-prd-migration-matrix.md](migration/s01-prd-migration-matrix.md) | 按用户确认的方案 A 将原版 `swhi-production-management` 全部 P01–P21 功能与原版 macOS 26 白色界面无损迁入独立 Origin 应用 `apps/production-management`；仅新增非侵入式 `@swhi/system-sdk` 桥接（`SystemSdkBridge.tsx`，同步动态窗口标题、深链路由、只读上下文、减弱动效与 `已接入 SWHI` 指示），修复跨源 iframe（OOPIF）下 React 19 `<ViewTransition>` 触发的 Chromium 崩溃；原版 12 套件 / 72 用例全绿，已部署至远程测试机并完成 SWHI System 窗口内全链路 Chromium 实机验证与截图 |

## Phase 1.1 交付摘要

- **核心工程**：5 个共享核心包（`@swhi/system-contracts`、`@swhi/system-core`、`@swhi/system-sdk`、`@swhi/system-runtime`、`@swhi/system-ui`）、桌面应用 `apps/system`、真实 PostgreSQL 平台服务 `services/platform-api`（含 `0002_launch_tickets.sql` 迁移、动态 Widget Provider 与 TodoAggregatorService）与独立 Origin SDK 验证应用 `examples/sdk-test-app`。
- **关键文档**：[`README.md`](../README.md)、[`AGENTS.md`](../AGENTS.md)、[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)、[`docs/architecture/overview.md`](architecture/overview.md)、[`docs/design/design-system.md`](design/design-system.md)、[`docs/sdk/integration-guide.md`](sdk/integration-guide.md)、[`docs/security/threat-model.md`](security/threat-model.md)、[`docs/operations/deployment-and-recovery.md`](operations/deployment-and-recovery.md) 及 ADR-001 至 **ADR-012**。

## S8 第二轮评审整改

- [整改计划](sprints/S8-plan.md) · [验收结果](sprints/S8-validation.md)
- 跨 App 核销按独立服务凭据和 Origin 限制，业务会话绑定使用平台会话族。Widget 按 App 命名空间和数据源归属隔离，受控 HTTP Provider 与 Todo 共享请求治理，刷新失败时显示旧数据时间。

## 下一阶段交接（Phase 2）

- **S01** 业务接入时按 ADR-011 完成 Host 向已握手 iframe 交付票据、S01 BFF 签发业务 Cookie 及逐请求核验平台会话状态，或接入企业 OIDC。按 ADR-012 配置 S01 的 Widget 与 Todo Provider，验证真实业务数据与独立权限体系。
