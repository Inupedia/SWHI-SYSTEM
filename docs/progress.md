# SWHI System 实施进度（docs/progress.md）

> **基准计划**：`plan.md` v1.0（Phase 1 历史基线）+ ADR-001 ~ ADR-026  
> **最后更新**：2026-12-18  
> **阶段状态**：System 核心、企业账号登录与上游 BFF（ADR-022/023）、Widget System V2（ADR-024）、Files M1–M4 与工程协作生命周期升级（ADR-025）、独立第一方「网关与联调诊断」应用（ADR-026）、Docker 基础设施封板（`swhi-web` 统一静态网关 + 5 份 Compose + 原子发布回滚）、App Factory V1（AF-S1~S15）、UX2.1/UX2.2 以及全仓清理 Wave 0–3 已完成交付。历史 Sprint 计划与验收证据已归档至 [`docs/archive/sprints/`](archive/sprints/)。

## 独立第一方「网关与联调诊断」应用（ADR-026，2026-12-18）

- **零新容器 / 零新表诊断控制面（`services/platform-api`、`services/production-api`）**：在 `production-api` 新增 300 条内存脱敏代理追踪环缓冲（`EnterpriseProxyTraceBuffer`）与只读白名单探针执行器（`/api/v1/internal/diagnostics/{traces,probe,public-docs-check}`），在 `platform-api` 新增受 `DIAGNOSTICS_ENABLED=true` 双闸门保护的 `/api/v1/diagnostics/*` 7 个公开 OpenAPI 3.1 接口（复用 ADR-011 Launch Ticket 与 `business_session_bindings`，支持 6 级分层链路自检、按用户隔离的脱敏追踪流、白名单只读试调与审计记录），并同步再生 `contracts/openapi/platform-api.json` 与 `@swhi/api-client`。
- **第一方诊断工作台与按需运维接入（`apps/dev-diagnostics`、`infra/`、`scripts/deploy/`）**：基于 `@swhi/system-ui`、`@swhi/system-sdk` 与 `@swhi/api-client` 构建 4 面板诊断工作台（分层链路自检、实时转发追踪流与一键复制跨团队排查摘要、白名单契约试调、权限与上游配置核对），接入 `infra/apps.catalog.json`（`:5178` / `:3086`）、严格隔离 Nginx 模板 `infra/web/conf.d/diagnostics.conf.template`、`pnpm dev:web:diagnostics` 与 `pnpm deploy:local:diagnostics-web`，默认关闭（`DIAGNOSTICS_ENABLED=false`）且默认仅授予 `platform_admin`。参见 [ADR-026](adr/ADR-026-dev-diagnostics-app.md)。

## Files 工程协作生命周期与架构深化（ADR-025，2026-12-18）

- **P0 提资与版本一致性闭环**：修复正式提资版本（`pinned_submission` / `archived`）在文件或父目录进入回收站后的受控可读与实时鉴权边界（`checkVersionReadAccess`，未授权恒返回 `FORBIDDEN`，普通/未确认版本保持 `NOT_FOUND`）；落地 Picker 显式 `versionId` + `expectedEtag` 提交与 `409 VERSION_CONFLICT` 刷新复核流；将提资保留锁拆分为 `pending_submission` 暂挂（`fs_submission_holds`）→ `/internal/links` 确认升级 `pinned_submission` → 取消/失败释放与定时过期回收三阶段生命周期（`0014_engineering_collab_lifecycle.sql`）。
- **P1/P2 工程协同底座与模块化重构**：将 `services/file-api/src/routes/files.ts`（2,007 行）与 `apps/files/src/App.tsx`（1,894 行）拆分为职责清晰的模块化结构；落地目录级 ACL 继承与 `deny > allow` 规则（`fs_node_acls`）、CAD/WPS 协作独占编辑锁 Checkout/Checkin 协议（`fs_edit_locks` + `createFilesEditLockClient` + 持锁强制 `If-Match`）、零额外中间件的 PostgreSQL 事务型 Outbox 与 SSE `Last-Event-ID` 补发（`fs_event_outbox` / `fs_event_consumer_cursors`），以及跨专业版本依赖与上游改版自动 `review_needed` 影响分析（`fs_version_dependencies`）。参见 [ADR-025](adr/ADR-025-files-engineering-collaboration-lifecycle.md)。

## Widget System V2 · 桌面小组件三尺寸、二维引擎与 SDK 重构（2026-12-18）

- **统一三尺寸与二维网格引擎（W01–W03）**：在 `@swhi/system-contracts` 固化 `sm (164×164)` / `md (344×164)` / `lg (344×344)`（`16px` 格距）与扩展标准模板协议；在 `@swhi/system-core/widgets` 落地无头二维定位与最小扰动碰撞引擎，支持历史 `order` 布局无损迁移与桌面自由留白；重构 `WidgetBoard` 拖拽与取消路径（`pointercancel` / `Escape` / `window blur` 严格回滚不提交）。
- **解耦数据缓存、多实例配置与全新组件库（W04–W06）**：新增 `WidgetDataCacheStore` 将数据拉取与轮询解耦出 React 生命周期（拖拽与尺寸切换零重复请求、零闪烁，并保留后台标签页暂停与 `401/403/404/423` 止轮询保护）；升级 `WidgetGalleryDrawer` 支持应用分类筛选、小/中/大分段尺寸实时预览与拖拽放置；支持右键切换尺寸、编辑实例配置（`WidgetConfigDialog`）与多实例放置。
- **Widget SDK 与真实场景闭环（W05 / W07）**：提供 `@swhi/system-sdk/widgets`（`defineWidget` / `defineAppWidgets`）与 `@swhi/system-ui/widgets` 三尺寸差异化渲染器；打通系统日历三尺寸、`file-api` 最近文件（`files.workspace.recent`）与 `production-api` 多实例项目进度（`production.management.project-progress`）受控数据源。参见 [ADR-024](adr/ADR-024-desktop-widget-system-v2.md)。

## 服务器与生产管理专项稳定性修复（2026-12-18）

- **生产管理前端宿主态与错误处理闭环（`apps/production-management`）**：修复合并回归导致的 `DataGate` 跳过门控与 `/workbench` 首次挂载空引用崩溃（`Workbench.tsx` / `ProjectSpace.tsx` / `ProjectPlanningView.tsx`），同步 `SystemSdkBridge` 票据兑换期间 `businessAuth` 等待态、隔离 `standard-forms` 与二级领域 Store 的 `snapshotVersion` 同步以杜绝 `mockDatabase` 泄漏；为工作台项目目录、日历与空间一张图补齐 `AbortController` 取消与显式错误横幅，并补齐 `/favicon.svg` 与防回归单测（`hosted-mock-leak-guard.test.tsx`）。
- **后端代理可观测性、真实客户端 IP 与企业模式防污染（`services/*`、`infra/`、`scripts/deploy/`）**：为 `production-api` `/api/v1/ext/*` 代理补齐脱敏结构化失败日志（定位外部企业上游 `sw-pm` 返回 `code=500`「服务器内部错误，请联系管理员。」）；`platform-api` / `production-api` / `file-api` / `app-factory` 统一配置单跳私有代理 `trustProxy`（附 `trust-proxy.test.ts`），恢复审计与限流按真实客户端 IP 隔离；`production-api` Provider 与 `scripts/deploy/lib/migrate.sh` 在企业模式下跳过并屏蔽 `DEMO-2026-*` 演示数据；`services/file-preview` 新增 Unix Socket `GET /health/live` 与 Compose 健康检查；Nginx `common.conf` 为 `/favicon.ico` 返回 `204`；`apps/system` 桌面小组件轮询在后台标签页或 `401/403/423` 时自动暂停。
- **远端实机部署与卫生清理**：完成全栈实机部署与健康核验（9 个 SWHI 容器全部 `healthy`）；清理远端 `swhi_system.apps` / `swhi_files.fs_locations` 历史 `S01` / `P01-P21` 标签、禁用并移除测试容器 `sdk-test-app`、清除 `swhi_production` 演示行、删除遗留测试库 `swhi_files_test` / `swhi_production_test` 与 56 个 `filesqa_*` 测试账号、清除 777 遗留文件与废弃 `S01_*` 环境变量，并安全回收 25+ GB 过期构建缓存。
## Wave 0–3 · 全仓架构治理、PM 宿主硬化与文档门禁（2026-12-17）

- **Docker 基础设施封板与零 Docker 本地开发**：收敛为统一 `swhi-web` 多端口静态网关 + 5 份模块化 Compose（`infra/compose.yml`、`compose.production.yml`、`compose.files.yml`、`compose.factory.yml`、`compose.sdk-demo.yml`）与 4 个锁定持久卷；建立 `infra/apps.catalog.json` 唯一前端清单、本地纯 Node 构建 + 原子发布/秒级回滚（`pnpm deploy:local:rollback`）及零 Docker 本地热更新工具 `pnpm dev:web`。
- **Legacy OpenAPI 自动化同步**：落地 `pnpm openapi:sync:legacy`（`scripts/sync-legacy-openapi.mjs` + `docs/guides/legacy-openapi-sdk-sync.md`），固化企业外部旧接口到 `@swhi/api-client/legacy` 的自动生成流程，杜绝手写分叉。
- **Wave 1–2 运维、CI 与核心清理**：清理僵尸脚本/死配置与历史技术债，收敛 CI 与 `pnpm check`（含 `test:scripts`），消除硬编码内网 IP 与不当导入路径。
- **Wave 3 PM 专项净化与全仓文档归档**：原子移除未授权 `icons.svg` 并联动切换 `web-release.sh` 断言至 `favicon.svg`；清理 PM 死代码/重复 `sec-team` Spotlight 命令/旧包装；封堵宿主态（`hosted === true`）下 `mockDatabase`、`/settings` 演示页、Spotlight 与工作台回退名泄漏并补齐防回归单测；修复 `EnterpriseReferences.tsx` 裸 `<details>` 使 `check:design` 全仓含 PM 0 报错；完成全仓现役文档更新、历史资料迁入 `docs/archive/`、运维手册统一归口 `docs/ops/`，并新增零外部依赖静态门禁 `scripts/check-docs.mjs`（接入 `pnpm check` 与 CI）。

## Files M1–M4 · 统一文件底座全面封板

- **M1–M2**：完成 `packages/file-service-core`（路径越狱与归档安全）、`services/file-api` 托管 POSIX 与外部 NAS/SMB/WebDAV 挂载、大文件并发分片续传（`0013_parallel_multipart_uploads.sql`）、历史版本与 `pinned_submission` 提资不可变锁定，以及 `services/file-preview` 无网只读 Office 预览沙箱（`network_mode: none` + Unix Socket IPC）。
- **M3**：落地 `S3StorageAdapter`（支持内网 MinIO/S3 托管存储与 fail-closed 启动校验）及一致性备份/隔离恢复核验工具（`scripts/files-backup.sh`、`scripts/files-restore-verify.sh`、`docs/ops/files-backup-and-rollback.md`）。
- **M4**：完成 `@swhi/system-sdk` `client.files.{pick,open,preview,reveal}` 跨应用文件协议（Host 路由至 `files.workspace` 结算意图，零二进制经过 `MessagePort`），打通业务应用与 Files 的安全协作闭环。

## AUTH-01 · 企业账号登录、菜单权限同步与上游 BFF（ADR-022 / ADR-023）

Platform API 已接入企业账号密码登录、可信身份建档、锁屏解锁，以及基于企业独立应用菜单树（`GET /system/menu/getRouters`）的 SWHI App 授权与 App 内细粒度权限（`app_grants.granted_permissions`，`0007_app_grant_permissions.sql`）同步；`@swhi/system-sdk` 扩展 `session.getPermissions()` 与 `hasPermission()`，Launch Ticket 兑换同步透出 `grantedPermissions`；同步落地 ADR-023 服务端受控上游 Token 桥接与 `services/production-api` `/api/v1/ext/*` 白名单 BFF 代理。参见 [计划](archive/sprints/AUTH-01-plan.md)、[验证记录](archive/sprints/AUTH-01-validation.md)、[ADR-022](adr/ADR-022-enterprise-login.md) 与 [ADR-023](adr/ADR-023-enterprise-upstream-bff-bridge.md)。

## UX2.1 / UX2.2 · Desktop UX 2.1 精细化重构与细节修复

在 UX 2.0（`639cb44`）基础上完成 5 层窗口隔离、零常态 `clip-path`、`useWindowMotion`、Scale/Genie 最小化、Dock 3.0 集中式几何缓存、真窗口 Mission Control、`Alt+\`` 应用切换器，以及 UX2.2 的最小化材质、统一 `SegmentedControl`、`Empty fill` 与 `transition-all` 清零。参见 [ADR-021](adr/ADR-021-system-motion-and-desktop-ux-2.md)、[UX2.1 计划](archive/sprints/UX2.1-plan.md)、[UX2.1 验收](archive/sprints/UX2.1-validation.md)、[UX2.2 计划](archive/sprints/UX2.2-plan.md)、[UX2.2 验收](archive/sprints/UX2.2-validation.md)。

## AF-S15 · App Factory 可靠性收敛、多轮回归与设计原型预览

围绕架构与代码审查 P0/P1 整改项完成交付：修复任务完成/取消行锁竞争与原子提交、落地跨库发布补偿与启动/周期对账、升级 Gateway 深度资源健康检查、补齐多轮修改累计产品规格与独立审查/回归校验、开放 Design 阶段隔离原型预览、新增管理员持久化预算策略与创作工作台优化（[ADR-020](adr/ADR-020-factory-consistency-and-prototype-preview.md)、[计划](archive/sprints/AF-S15-plan.md)、[验证记录](archive/sprints/AF-S15-validation.md)）。全仓门禁、PostgreSQL 16 迁移与 Node 24 Runner 隔离测试全绿，并完成真实 DeepSeek 模型端到端闭环实测。

## 历史阶段总览（已归档）

| Sprint | 名称 | 状态 | 计划文档 | 验收文档 | 核心结果 |
|---|---|---|---|---|---|
| S0 | 上游验证与架构基线 | **DONE** | [S0-plan.md](archive/sprints/S0-plan.md) | [S0-validation.md](archive/sprints/S0-validation.md) | T01 PASS；固定 4 个上游 commit，完成许可/资产审计与 6 张基线截图，落盘 ADR-001 与 `THIRD_PARTY_NOTICES.md` |
| S1 | Monorepo 与工程基线 | **DONE** | [S1-plan.md](archive/sprints/S1-plan.md) | [S1-validation.md](archive/sprints/S1-validation.md) | T02/T03 PASS；workspace 包结构、边界检查脚本、ESLint 约束与 CI 绿灯 |
| S2 | Headless Core 与 React Bindings | **DONE** | [S2-plan.md](archive/sprints/S2-plan.md) | [S2-validation.md](archive/sprints/S2-validation.md) | Core 纯 Node 单测全绿，完成状态机、服务容器与 React bindings |
| S3 | 真实 Platform API 与 Web Runtime | **DONE** | [S3-plan.md](archive/sprints/S3-plan.md) | [S3-validation.md](archive/sprints/S3-validation.md) | 真实 PG 16 迁移与安全集成测试全绿（T04–T08/T16/T18/T22/T23） |
| S4 | System Shell 产品化 | **DONE** | [S4-plan.md](archive/sprints/S4-plan.md) | [S4-validation.md](archive/sprints/S4-validation.md) | 完成全部桌面 Shell、真实登录/锁屏、偏好同步、Dock/Launchpad/Spotlight/Settings |
| S5 | SDK + Application Host | **DONE** | [S5-plan.md](archive/sprints/S5-plan.md) | [S5-validation.md](archive/sprints/S5-validation.md) | `@swhi/system-sdk`、`HostRpcBridge` 对抗测试（T14/T15）、`EmbeddedAppHost` 与独立 origin 测试应用全绿 |
| S6 | Widgets / Notifications / AI 占位 | **DONE** | [S6-plan.md](archive/sprints/S6-plan.md) | [S6-validation.md](archive/sprints/S6-validation.md) | WidgetHost 5 种渲染器与增删排序、真实持久化通知中心与系统级 AI 占位全绿 |
| S7 | 系统验收与初始发布交付 | **DONE** | [S7-plan.md](archive/sprints/S7-plan.md) | [S7-validation.md](archive/sprints/S7-validation.md) | 完成初始 Chromium + WebKit E2E、50 并发压测与隔离库恢复演练 |
| **S8** | **Phase 1.1 系统硬化与业务接入就绪** | **DONE** | [S8-plan.md](archive/sprints/S8-plan.md) | [S8-hardening-validation.md](archive/sprints/S8-hardening-validation.md) / [S8-validation.md](archive/sprints/S8-validation.md) | CI 测试库隔离、Launch Assertion Ticket（ADR-011）、显式 `trustMode`、`sessionEpoch`/`windowGeneration` 重握手与锁屏冻结、Widget/Todo 契约（ADR-012）、动态 CSP 与私有配置解耦 |
| **P2-R1 / P2.1** | **Phase 2：Production Management 无损迁移与纵向后端** | **DONE** | [production-management-architecture.md](app-design/production-management-architecture.md) | [migration-matrix](archive/migration/production-management-prd-migration-matrix.md) / [baseline](archive/perf/phase2-1-baseline.md) | 全量迁入 `apps/production-management` 与独立后端 `services/production-api`（`swhi_production`）、ADR-011 统一认证、ADR-012 远程 Provider、3 态资源生命周期与双轨宿主隔离 |
| **P3-F01~F07 / P3.1** | **Phase 3：统一资源与文件底座及一致性加固** | **DONE** | [files-plan.md](archive/sprints/files-plan.md) / [files-hardening-plan.md](archive/sprints/files-hardening-plan.md) | [ADR-013](adr/ADR-013-resource-and-vfs-architecture.md) / [files-hardening-validation.md](archive/sprints/files-hardening-validation.md) | `ResourceRef` 契约、`services/file-api` + `apps/files`、托管 POSIX 与企业 NAS 挂载、Range `206`、共享授权、逐请求会话核验与回收站隔离 |
| **P3.2-T01~T07** | **平台级 Theme System 重构与外观设置升级** | **DONE** | [ADR-015](adr/ADR-015-platform-theme-system.md) | [DESIGN.md](../DESIGN.md) | 无头主题引擎 `@swhi/system-theme` 与跨框架适配器 `@swhi/system-theme-adapters`、外观预设与三场景实时预览 |
| **P3.3-DS** | **平台设计系统收敛与视觉回归** | **DONE** | [design-refinement-plan.md](archive/sprints/design-refinement-plan.md) | [design-refinement-validation.md](archive/sprints/design-refinement-validation.md) | 唯一 `@swhi/system-ui` 入口与自动化门禁、三材质与统一控件定高、领域组件沉淀与视觉基线 |
| **Files 专项** | **Files 功能修正与 M1–M4 收敛** | **DONE** | [files-manager-plan.md](archive/sprints/files-manager-plan.md) | [files-manager-validation.md](archive/sprints/files-manager-validation.md) | 并发续传、S3 适配、无网 `file-preview` 沙箱、跨应用 `client.files.*` 协议与备份恢复核验脚本 |
| **UX2 / UX2.1 / UX2.2** | **系统级动效重构与 Desktop UX 2.x** | **DONE** | [UX2-plan.md](archive/sprints/UX2-plan.md) / [UX2.1-plan.md](archive/sprints/UX2.1-plan.md) / [UX2.2-plan.md](archive/sprints/UX2.2-plan.md) | [UX2-validation.md](archive/sprints/UX2-validation.md) / [UX2.1-validation.md](archive/sprints/UX2.1-validation.md) / [UX2.2-validation.md](archive/sprints/UX2.2-validation.md) | Motion Token、5 层窗口隔离、Dock 3.0、真窗口 Mission Control、统一 `SegmentedControl` 与 `transition-all` 清零 |
| **AF-S1~S15** | **App Factory V1 基础设施与可靠性收敛** | **DONE / V1** | [App Factory 总计划](app-factory/plan.md) / [AF-S15-plan.md](archive/sprints/AF-S15-plan.md) | [AF-final-validation.md](archive/sprints/AF-final-validation.md) / [AF-S15-validation.md](archive/sprints/AF-S15-validation.md) | 隔离 Node 24 DSH Runner、三阶段工作流、动态验收契约、Design 原型预览、多模型配置、检查点恢复、跨库发布补偿与实机闭环 |

## 权威现役文档索引

- **工程与产品**：[`README.md`](../README.md)、[`AGENTS.md`](../AGENTS.md)、[`PRODUCT.md`](../PRODUCT.md)、[`DESIGN.md`](../DESIGN.md)、[`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)
- **架构与设计**：[`docs/architecture/overview.md`](architecture/overview.md)、[`docs/architecture/resource-architecture.md`](architecture/resource-architecture.md)、[`docs/architecture/storage-architecture.md`](architecture/storage-architecture.md)、[`docs/design/design-system.md`](design/design-system.md)、[`docs/design/component-api.md`](design/component-api.md)
- **SDK、契约与安全**：[`docs/sdk/integration-guide.md`](sdk/integration-guide.md)、[`docs/guides/legacy-openapi-sdk-sync.md`](guides/legacy-openapi-sdk-sync.md)、[`docs/security/threat-model.md`](security/threat-model.md)
- **部署与运维**：[`docs/ops/deployment-and-recovery.md`](ops/deployment-and-recovery.md)、[`docs/ops/files-backup-and-rollback.md`](ops/files-backup-and-rollback.md)
- **架构决策记录**：ADR-001 至 **ADR-026**（[`docs/adr/`](adr/)）
