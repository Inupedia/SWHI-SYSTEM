# ADR-039：生产管理（PM）三态数据源分级、权威记录源与宿主态演示隔离

- **状态**：已采纳
- **日期**：2026-12-29
- **关联决策**：[ADR-011](ADR-011-cross-app-trusted-identity-and-production-auth.md) · [ADR-023](ADR-023-enterprise-upstream-bff-bridge.md) · [ADR-027](ADR-027-unified-files-platform-and-oss-bridge.md) · [ADR-028](ADR-028-collaboration-foundation-and-consistency.md)

## 1. 背景与问题

`apps/production-management` 在迭代过程中同时演进出三类数据链路：企业上游（`sw-pm` 经 `production-api` ADR-023 受控 BFF 代理）、原生协同后端（`services/production-api` PostgreSQL + `file-api` + `message-api`）以及早期纯前端内存演示服务（读写可变单例 `mockDatabase`）。此前存在三项架构缺陷：

1. **宿主态暴露演示壳页面**：约 6k 行内存演示 service（工时、经营、外协、旧版派工/办理/协同、交付收尾等）随生产包一并发出，且宿主模式（`hosted === true`）下未做路由与导航拦截，导致用户进入空态或写冻结快照异常，演示探针 `security-demo`（`TC039`）亦进入了生产包。
2. **协同与任务办理双轨分裂**：阶段子路由 `execution` / `collaboration` 挂载内存演示页，而 `/collab/:projectId/:stageId` 挂载连接真实 PG、Files 与 Message 的 `HostedCollabWorkflow`。
3. **项目目录双源并存**：企业 BFF 目录与 `HostedCollabProjectsIndex` 本地新建项目入口在宿主态下互不感知。

## 2. 决策

### 2.1 领域模块三态数据源分级

所有 PM 路由与领域模块显式归入以下三态之一，禁止隐式混用：

| 分级 | 权威记录源 | 现役模块与路由 | 宿主态（`hosted`）与生产构建策略 |
|---|---|---|---|
| `enterprise` | 企业上游系统（经 `production-api` `/api/v1/ext/*` 白名单 BFF 访问） | 工作台与日历（`/workbench`）、工程与项目建档及台账（`/projects`）、立项申请（`/applications*`）、项目一张图与空间地图（`/map`、`stages/:stageId/map`）、项目概况（`overview`）、项目团队任命（`team` → `HostedTeam`）、项目策划 WBS（`planning` → `HostedPlanning`） | 生产正式启用；主目录快照经 `Object.freeze` 只读保护 |
| `native` | `services/production-api`（`swhi_production` PG）联动 `file-api` 项目空间与 `message-api` 项目群 | 协同设计项目工作台（`/collab`）、6 步设计校审/跨专业提资/交付归档（`/collab/:projectId/:stageId`），以及宿主态下的阶段子路由 `stages/:stageId/execution` 与 `stages/:stageId/collaboration` | 生产正式启用；阶段内的任务办理与跨专业协同在宿主态统一收口至 `HostedCollabWorkflow` |
| `preview-only` | 纯前端内存 `src/mocks/**`（仅限独立开发预览 `hosted === false && DEV`） | `/hours`、`/hours-review`、`/resources`、`/settings`（本地配置演练）及阶段子路由 `tasks`、`field-service`、`commercial`、`outsourcing`、`closeout`、`forms`、`progress`、`materials` | **双重物理隔离**：① 演示 service 全部迁入 `src/mocks/services/`，生产构建通过 `@pm-preview-stores` 空桩、`import.meta.env.DEV` 裁剪与 `vite-prod-guard` 强制拦截，零字节进入生产包；② 运行期宿主态由 `Shell` / `SystemSdkBridge` 隐藏入口并由 `<DomainGate previewOnly>` 统一拦截 |

### 2.2 核心实体唯一权威源（Single Source of Record）

- **工程与项目主数据、立项、团队任命、策划计划、工作台待办/日历、空间点位**：以 **企业上游系统（Enterprise BFF）** 为唯一权威源。宿主模式下 `HostedCollabProjectsIndex` 直接聚合企业授权项目目录并隐藏本地孤立建项入口，避免双份项目主数据。
- **跨专业设计协同流转（任务三审校审、提资锁定批次、与统一文件中心/即时通讯的会话卡片绑定）**：以 **`services/production-api` 原生协同工作流** 为权威源，按企业项目 ID / 阶段 ID 关联工程文件空间（`files.workspace`）与项目协同群（`system.message`）。
- **彻底移除演示越权探针**：永久删除 `security-demo`（`TC039`）及其 UI 页签，真实权限验证一律由后端契约与集成测试承担。

## 3. 后果与演进约束

- 新增或迁移 PM 业务模块时，必须先接入 `enterprise` BFF 或 `native` `production-api` OpenAPI 契约，方可解除对应路由上的 `previewOnly` 标记并将其移出 `src/mocks/services/`。
- `pnpm build` 期间一旦有任何生产可达模块引用 `src/mocks/**`，`swhi-prod-mock-guard` 立即阻断构建。
