# ADR-025 · Files 工程协作生命周期、版本一致性与事件底座升级

- **状态**：已采纳
- **日期**：2026-12-18
- **关联**：[ADR-013](ADR-013-resource-and-vfs-architecture.md)、[ADR-014](ADR-014-files-access-and-lifecycle.md)

## 背景

在水利水电设计院多专业协同场景下（如地质专业提资给水工专业、CAD/WPS 大图纸签出修订、上游成果改版后下游专业复核），原 Files 底座存在以下核心架构风险与演进瓶颈：

1. **正式提资与回收站语义冲突（P0-1）**：已固化为 `pinned_submission` / `archived` 的正式提资版本在工作区文件或其父目录被移入回收站后，因 `checkNodeAccess(..., { allowTrash: false })` 拦截导致下游 `resolve` / `versions/:versionId/content` / `preview` 无法访问；若简单开放 `allowTrash: true` 又会破坏授权边界或令普通未提资版本越权可见。
2. **选定版本与真实提资版本竞态偏移（P0-2）**：Picker 提交 `POST /api/v1/references` 时未显式传递 `versionId` 与 `expectedEtag`，后端按当前最新 version 固化，若选定与确认之间有并发新版本上传，用户可能静默提资了未经核对的新版本。
3. **提资保留锁过早永久固化（P0-3）**：原逻辑在 Picker 调用 `POST /api/v1/references` 时即直接将版本写入永久 `pinned_submission`，一旦用户取消弹窗或业务侧提交失败，版本将被永久锁死且缺乏释放/过期回收机制。
4. **单文件维护膨胀与工程协同能力缺口（P1 / P2）**：后端 `services/file-api/src/routes/files.ts`（2,007 行）与前端 `apps/files/src/App.tsx`（1,894 行）高度耦合；缺少目录级 ACL 继承、CAD/WPS 协作签出独占锁、PostgreSQL 事务型 Outbox 持久事件，以及跨专业版本依赖与上游变更影响追踪。

## 决策

### 1. P0-1 · 正式提资跨回收站受控可读（`checkVersionReadAccess`）

- 引入独立版本级读鉴权入口 `services/file-api/src/auth/version-access.ts`（纯决策函数 `evaluateTrashedVersionPolicy` + 数据库校验 `checkVersionReadAccess`），统一服务于 `POST /api/v1/references/resolve`、`GET /api/v1/files/:id/versions/:versionId/content` 与版本预览/复检路由。
- 当节点自身或任意祖先目录处于回收站（`status = 'trashed'` 或 `hidden_by_parent = true`）且未进入永久清理（`purge_started_at IS NULL`）时：
  - **仅允许** `retention_state IN ('pinned_submission', 'archived')` 的版本保持可读，响应标记 `accessibleViaRetention: true` 并移除 `reveal` 动作。
  - **严格执行实时授权**：请求者仍须满足实时空间/目录 ACL 读权限、个人文件所有权、有效直接共享，或正式提资记录 `fs_resource_links` 中的显式 `authorized_user_ids` / `authorized_roles`；未授权用户恒返回 `FORBIDDEN`，绝不越权放行。
  - 普通版本（`standard`）、未确认暂挂版本（`pending_submission`）与 `mode: 'latest'` 引用在回收站中恒返回 `NOT_FOUND`。

### 2. P0-2 · 显式版本锁定与并发偏移检测（`409 VERSION_CONFLICT`）

- `FileNodeSchema` 新增可选字段 `currentVersionId`（UUID），列表与单节点接口直接透出当前活跃版本 UUID。
- `POST /api/v1/references` 在 `purpose: 'submission'` 时强制要求显式 `versionId`（缺失返回 `400 VALIDATION_ERROR`），并校验 `versionId` 是否与当前最新版本一致（除非显式 `allowHistoricalVersion: true`）以及 `expectedEtag` 是否匹配；发生并发上传版本漂移时返回 `409 VERSION_CONFLICT`。
- 前端 Picker（`apps/files/src/features/intents/useFilesPicker.ts`、`FilesPickerBar.tsx`）在已选条目上展示显式 `V{version}` 标签并提交 `{ nodeId, versionId, expectedEtag, intentSessionId }`；遇到 `409 VERSION_CONFLICT` 时释放已暂挂批次、展示冲突横幅并引导用户刷新最新节点重新核对后再确认。

### 3. P0-3 · 提资保留锁三阶段生命周期（`0014_engineering_collab_lifecycle.sql`）

- 扩展 `fs_file_versions.retention_state` 为四态：`standard` → `pending_submission` → `pinned_submission` → `archived`。
- **Stage 1（暂挂）**：`POST /api/v1/references`（`purpose: 'submission'`）在 `fs_submission_holds` 写入带 TTL 的 `pending` 暂挂记录并将 `standard` 版本提升为 `pending_submission`，返回 `holdId` 与 `holdExpiresAt`。
- **Stage 2（业务提交确认）**：业务服务通过 `POST /api/v1/internal/links`（`purpose: 'submission'`，支持 `holdId`、`authorizedUserIds`、`authorizedRoles`）在同一事务内将暂挂确认为 `confirmed`、原子升级版本至 `pinned_submission`，并写入 `submission.confirmed` Outbox 事件。
- **Stage 3（取消 / 失败补偿与过期回收）**：新增 `POST /api/v1/references/holds/:holdId/release`、`POST /api/v1/internal/submissions/release`、`DELETE /api/v1/internal/links/:id?releaseRetention=1` 及周期/惰性 `expirePendingSubmissionHolds` 清理器，释放或过期后通过纯状态机 `deriveRetentionState` 自动回退无有效引用的版本至 `standard`。

### 4. P1-1 · 前后端超大单文件模块化拆分

- 后端将原 2,007 行 `services/file-api/src/routes/files.ts` 拆分为 41 行路由装配门面 + `routes/files/{shared,locations,browse,mutations,content,trash}.ts` 六个职责模块。
- 前端将原 1,894 行 `apps/files/src/App.tsx` 拆分为声明式装配页（671 行）+ `app/useFilesWorkspace.ts`、`features/intents/{useFilesPicker,useReferenceIntent}.ts` 及 `features/workspace/{FilesHeaderActions,FilesSelectionActions,FilesReferenceStage,FilesModalsHost,FilesPreviewHost}.tsx`。

### 5. P1-2 · 目录级 ACL 与继承规则

- 在 `fs_nodes` 新增 `acl_inherit` 布尔列，并新增 `fs_node_acls` 表支持主体（`user` / `role`）、效果（`allow` / `deny`）与 10 项工程细粒度动作（`browse`、`preview`、`download`、`upload`、`edit`、`delete`、`share`、`submit`、`archive`、`manage`）。
- 权限求值器 `computeEffectiveAclActions` 遵循向后兼容（无显式规则时继承空间基线）、中断继承（`acl_inherit = false` 清空上级权限，同时保留个人所有者与空间管理员 `manage` 防孤立）、同层 `deny > allow` 优先与只读挂载剥离写动作。
- 提供 `GET /api/v1/nodes/:id/acl` 与 `PUT /api/v1/nodes/:id/acl`。

### 6. P1-3 · CAD / WPS 协作独占编辑锁（Checkout / Checkin 协议）

- 新增 `fs_edit_locks` 表与 `GET/POST /api/v1/nodes/:id/lock{,/checkout,/renew,/checkin,/release}` 协议，并在 `@swhi/api-client` 导出类型化门面 `createFilesEditLockClient`（`checkout`、`renewLock`、`checkin`、`releaseLock`、`getLockStatus`）。
- 所有文件写路由（上传替换、分片提交、重命名、属性修改、移动、版本回退、移入回收站）统一接入 `assertEditLockAllowsMutation`：非持锁者返回 `409 EDIT_LOCKED`；持锁者缺失/不匹配 `X-Edit-Lock-Token` 返回 `409 EDIT_LOCK_TOKEN_REQUIRED`；锁定时强制要求匹配 `If-Match`（`matchesIfMatch(..., { required: true })`，缺失返回 `409 CONFLICT`）；保留 `423` 专用于系统锁屏（`SESSION_LOCKED`）。
- 空间管理员可通过 `{ force: true }` 强制解锁并写入审计与 Outbox 事件。

### 7. P1-4 · PostgreSQL 事务型 Outbox 事件底座（零额外中间件）

- 新增 `fs_event_outbox` 与 `fs_event_consumer_cursors` 表，以 `PostgresOutboxEventBus` 替代内存事件总线，所有关键业务变更在 PostgreSQL 同一事务内原子落盘 Outbox 事件。
- SSE 端点（`GET /api/v1/events`）透出单调 `id:` 序号并支持 `Last-Event-ID` 断线补发；内部接口 `GET /api/v1/internal/outbox/events` 与 `POST /api/v1/internal/outbox/ack`（仅对 `PROVIDER_TOKEN` 开放，不暴露至公网 OpenAPI）供消息、生产管理、知识检索与 DSH Agent 按可靠游标消费。

### 8. P2-1 · 工程版本依赖图与上游变更影响分析

- 新增 `fs_version_dependencies` 表与路由 `POST/GET /api/v1/nodes/:id/dependencies`、`GET /api/v1/nodes/:id/impact`、`PATCH /api/v1/dependencies/:dependencyId`。
- 上游文件发布新版本时，事务内自动调用 `propagateUpstreamVersionChange`，将引用旧版本的下游依赖标记为 `review_needed` 并写入 `dependency.upstream_changed` Outbox 事件；同时通过 `isSubtreeRetentionProtected` 保护历史依据版本不被永久清理，实现“历史依据不变 + 新版影响可追踪”的工程协同闭环。

## 影响与迁移说明

- 新增单一增量 SQL 迁移 `services/file-api/migrations/0014_engineering_collab_lifecycle.sql`（不修改历史 `0001..0013` 迁移文件，保持 SHA-256 checksum 校验完整）。
- 公网 OpenAPI 契约（`contracts/openapi/file-api.json`）同步更新为 60 个公开操作 / 49 条路径，内部 `/api/v1/internal/*` 路由保持 `hide: true` 零泄漏，`@swhi/api-client` 生成类型与契约保持零漂移。
- 无需新增任何 Docker 容器、消息队列或独立存储中间件，完全复用现有 PostgreSQL 16 与 Files 运行时部署架构。
