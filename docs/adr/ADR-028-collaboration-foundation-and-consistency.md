# ADR-028: 协同设计基础设施底座（P0）与文件提资一致性治理

- **状态**：已采纳（P0 已落地，P1–P4 渐进演进）
- **日期**：2026-12-20
- **关联文档**：`ADR-002`、`ADR-006`、`ADR-011`、`ADR-013`、`ADR-025`、`ADR-027`

## 1. 背景与问题

SWHI System 的桌面内核（`@swhi/system-core`）、iframe 微前端宿主、统一设计体系与文件系统（`file-api`）已趋于成熟，但在面向水利勘测设计企业协同设计（Message、任务协作、AI Agent、CAD/WPS 插件等）演进前，存在四个 P0 基础缺口：

1. **缺少统一业务资源引用层**：现有 `ResourceRef` 主要面向文件/目录，尚未覆盖人员、部门、项目、专业、工程对象、任务、图纸、模型、消息、会话、提资与校审等跨应用对象。
2. **用户 / 组织 / 项目身份映射缺少统一契约**：各服务需要在 `SWHI UUID` 与 `enterprise:ruoyi` 等企业上游标识之间保持一致的权威主键约定。
3. **缺少统一跨应用业务事件协议**：已有 `fs_event_outbox`、Core Event Bus、SSE 等机制，但尚未抽象跨服务通用的 `BusinessEvent` 协议。
4. **生产管理与文件系统附件关联存在部分失败静默成功风险**：`production-api` 在 `commit-links` 时若 `file-api` 建链或删链失败，仍可能写入或删除 `pm_business_attachments` 并返回 HTTP 200。

## 2. 核心决策

### 2.1 统一业务资源引用协议（不建超级数据库）

- 在 `@swhi/system-contracts` 新增 [`business-resource.ts`](../../packages/system-contracts/src/business-resource.ts)：
  - 保留现有 `ResourceRef` 与 `FileRef` 完全向后兼容。
  - 定义 `BusinessResourceRef`（`v`、`type`、`id`、`provider`、`projectId?`、`versionId?`、`label?`、`route?`）、`ResolvedBusinessResource` 与 `BusinessResourceProvider` 纯契约接口。
  - 业务数据仍归各领域服务自治管理，平台仅统一引用、解析、权限判断与动作入口。

### 2.2 权威身份映射规范

- 在 `@swhi/system-contracts` 新增 [`identity-mapping.ts`](../../packages/system-contracts/src/identity-mapping.ts)：
  - 定义 `UserIdentityRef`、`DepartmentIdentityRef`、`ProjectIdentityRef` 及 `IdentityRealm`（`local` | `enterprise:<slug>`）。
  - 明确下游 ACL、所有权与审计必须绑定不可变 `userId`（SWHI UUID）或命名空间化 `login`，严禁绑定可变的企业上游 `externalLogin`。

### 2.3 跨应用业务事件协议（复用 PostgreSQL Outbox，零新增中间件）

- 在 `@swhi/system-contracts` 新增 [`business-event.ts`](../../packages/system-contracts/src/business-event.ts)：
  - 定义标准 `BusinessEvent` 信封（`id`、`type`、`source`、`occurredAt`、`actorId`、`projectId?`、`resource`、`payload`、`correlationId?`、`seq?`）及消费游标契约。
- 在 `services/file-api/src/events/outbox.ts` 提供 `outboxRowToBusinessEvent()` 投影函数，直接复用现有 PostgreSQL Transactional Outbox，现阶段不引入 Kafka / RabbitMQ。

### 2.4 文件提资与附件关联一致性修复

- `services/production-api/migrations/0005_attachment_commit_consistency.sql` 为 `pm_business_attachments` 增加 `commit_status`（`pending` | `committed` | `failed` | `deleting`）、`idempotency_key`、`hold_id`、`last_error`、`retry_count`、`committed_at`、`updated_at` 与对账索引。
- `services/production-api/src/files-bridge/commit-links.ts`：
  - 创建关联前先写 `pending`，仅在 `file-api` 确认返回 `link.id` 后更新为 `committed`；失败则标记 `failed` 并记录 `last_error`。
  - 移除关联时先标记 `deleting`，仅在远端返回成功或 `404`（幂等已删）后删除本地记录；失败则保留 `deleting` 状态待重试。
  - 任一创建或删除失败均抛出 `AttachmentLinkCommitError`，由 `POST /api/v1/files-bridge/commit-links` 返回 HTTP `502`（`ATTACHMENT_LINK_COMMIT_FAILED`）及失败明细，杜绝静默 HTTP 200。
  - 提供 `reconcilePendingAttachmentLinks()` 供定时任务或运维触发重试对账。

### 2.5 渐进演进边界（P1–P4）

- **System Core / iframe + MessagePort / System UI / Docker 模块化部署**：继续保留。
- **System SDK**：后续按能力域（`resource` / `files` / `message` / `task` / `agent`）逐步完成内部模块解耦，保持对外兼容。
- **Platform API**：逻辑上区分 `Platform API`、`Collaboration`、`Domain Services` 三层职责，物理部署继续保持克制；待建设 Message 时独立引入 `message-api`。
- **AI 公共服务**：现阶段继续遵循 `AGENTS.md`（DSH 限定在 App Factory 及其隔离 Runner），待 P3 阶段再抽象独立共享 AI 服务并保持代码执行沙箱隔离。
