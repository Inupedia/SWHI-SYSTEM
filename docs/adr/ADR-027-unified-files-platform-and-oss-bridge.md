# ADR-027 · 统一文件平台化、项目独立空间、企业 OSS 双向兼容与存储运维治理

- **状态**：已采纳
- **日期**：2026-12-18
- **关联**：[ADR-011](ADR-011-cross-app-trusted-identity-and-production-auth.md)、[ADR-013](ADR-013-resource-and-vfs-architecture.md)、[ADR-023](ADR-023-enterprise-upstream-bff-bridge.md)、[ADR-025](ADR-025-files-engineering-collaboration-lifecycle.md)

## 背景

尽管 Files（`apps/files` + `services/file-api`）已具备多存储适配、分片断点续传、UUID 版本追踪、目录级 ACL、三阶段提资保留锁（`fs_submission_holds`）与业务引用关联表（`fs_resource_links`），但在首个重度业务应用 `apps/production-management` 落地附件上传时暴露了以下平台化断层：

1. **双套上传链路割裂**：生产管理原 `EnterpriseAttachmentField` 直传企业网关 `POST /api/v1/ext/resource/oss/upload` 并仅保存 RuoYi Snowflake `ossIds: string[]`，上传文件无法进入 Files，Files 已有设计成果也无法在生产管理中免重传复用、Quick Look 预览或目录定位。
2. **跨应用 SDK 缺少同源数据面封装与精确 `holdId` 回传**：`client.files.*` 原先仅覆盖窗口控制意图（`pick/open/preview/reveal`），缺少面向业务应用的上传、批量解析、项目空间与版本查询封装；同时 Picker 创建的 `holdId` 未随 `client.files.pick({ purpose: 'submission' })` 返回给调用方。
3. **项目独立文件空间未真正绑定项目 ID**：`apps/files/src/app/useFilesWorkspace.ts` 原先仅定位到首个 `space.project` 根目录，未按 `projectId` 与业务分类（如 `approval` 项目批复、`submission` 专业提资）建立独立目录树映射。
4. **对象存储选型与运维可见性缺口**：`S3StorageAdapter` 已实现但缺少无厂商绑定的标准部署叠加模板（鉴于上游 `minio/minio` 社区仓库于 2026 年 4 月归档，需避免绑定单一归档镜像），且系统设置缺少仅管理员可见的统一存储健康与容量控制台。

## 决策

### 1. 控制面与数据面分离的 Files SDK 扩充及公共附件组件（`@swhi/system-sdk` + `@swhi/system-ui`）

```mermaid
flowchart LR
  PM["Production Management (或任意业务 App)"] -->|"MessagePort: pick / preview / reveal (仅传 FileRef + holdId)"| Host["System Host (FilesIntentRouter)"]
  Host -->|"受控路由 (?projectId&category)"| FilesApp["Files App (Quick Look & Picker)"]
  PM -->|"同源 HTTP (/api/v1/files-bridge/*, Cookie + CSRF)"| PMBFF["production-api (业务 BFF)"]
  PMBFF -->|"内部 Bearer PROVIDER_TOKEN"| FileAPI["file-api (:3003)"]
  PMBFF -->|"按需服务端单次流式同步 (ossId <-> FileRef)"| RuoYiOSS["企业上游 RuoYi OSS"]
  FileAPI --> Storage["Managed Storage (POSIX 卷 / S3 协议对象存储)"]
```

- **传输边界严守**：`packages/system-sdk/src/client.ts` 保持 `MessagePort` 仅传递 `FileRef`、`holds` 与窗口控制意图；新增 `packages/system-sdk/src/transport/http-files-transport.ts`（`createFilesBridgeClient`）封装同源 BFF HTTP 数据面（`upload` 含进度回调与取消信号、`download`、`getDownloadUrl`、`resolve`、`getProjectSpace`、`ensureProjectSpace`、`getVersions`、`getLinks`、`commitBusinessLinks`、`importEnterpriseOss`），严格兼容各应用独立 Origin `connect-src 'self'` CSP，浏览器零持有内部服务凭证。
- **公共组件下沉**：在 `@swhi/system-ui` 新增无业务传输依赖的公共组件 `packages/system-ui/src/components/FileAttachmentField.tsx`（通过 `@swhi/system-contracts` 的 `FileAttachmentController` 注入能力），统一提供本地上传、拖拽上传、进度与失败重试、「从 Files 选择」、点击文件名唤起系统 Quick Look、「在 Files 中定位」、版本模式切换（`latest` / `pinned V{n}`）、解除关联不删源文件及历史企业 OSS 一键归入 Files。
- **平台能力授权**：新增幂等迁移 `services/platform-api/migrations/0010_grant_pm_files_capabilities.sql`，为 `production.management` 应用清单与现役授权补齐 `files:pick`、`files:open`、`files:preview`、`files:reveal`。

### 2. 项目独立文件空间自动初始化与目录级权限联动（`0015_project_spaces_and_platform_files.sql`）

- 在 `swhi_files` 库新增 `fs_project_spaces` 表，将业务 `project_id` 精确映射至 `space.project` 下的项目根目录 `root_node_id` 与 9 类标准水利工程子目录字典 `category_nodes`（`01 项目管理/{项目批复,委托合同,项目策划}`、`02 基础资料/{水文,地质,测绘}`、`03 专业设计/{水工,施工,机电}`、`04 专业提资`、`05 校审成果`、`06 正式交付`、`07 归档资料`）。
- 提供公开接口 `GET /api/v1/project-spaces/:projectId` 与内部接口 `POST /api/v1/internal/project-spaces/ensure`；生产管理新建/更新项目时自动初始化对应项目目录并同步空间成员与目录级 ACL（支持成员显式隔离 `acl_inherit = false` 及项目归档态写冻结），修复 `apps/files/src/app/useFilesWorkspace.ts` 使跨应用选文按 `projectId` + `category` 直达目标子目录。

### 3. 提资锁定凭据 `holdId` 端到端精确关联

- 扩展 `@swhi/system-contracts/src/files-intent.ts` 的 `FilesIntentResolvePayloadSchema` 与 `FilesPickSubmissionResultSchema`，在保持 `refs: PinnedFileRef[]` 向后兼容的同时携带精确 `holds: Array<{ ref, holdId, holdExpiresAt }>`，并由 `apps/system/src/application-host/files-intent-router.ts` 强校验 `hold.ref` 与已选 `PinnedFileRef` 一一对应。
- 加固 `services/file-api/src/storage/retention.ts` 的 `confirmSubmissionHold`：未显式传入 `holdId` 的旧调用仅确认当前用户在该版本上最新一条未过期 `pending` 暂挂（`ORDER BY created_at DESC LIMIT 1 FOR UPDATE`），杜绝跨会话批量误确认。

### 4. 企业 RuoYi `ossId` 与 `FileRef` 双向兼容桥接（`0004_files_bridge_and_oss_bindings.sql`）

- 在 `swhi_production` 库新增 `pm_enterprise_file_bindings`（`UNIQUE (resource_id, version_id)`）与 `pm_business_attachments`。
- 前端仅向 `production-api` `/api/v1/files-bridge/upload` 上传一次（流式直通 `file-api` 落入对应项目分类目录）；当需要兼容旧企业表单 `ossId` 时，由 `production-api` 在服务端按 `(resource_id, version_id)` 幂等同步至上游 RuoYi `/resource/oss/upload`（无上游网关时生成 `local_only` 映射），避免前端双传与重复副本；同时支持 `POST /api/v1/files-bridge/import-oss` 将历史纯 `ossId` 附件服务端流式归入 Files。

### 5. 对象存储无厂商绑定部署、系统设置存储管理与预览引擎演进策略

- **S3 协议解耦部署**：开发环境默认保持 `FILE_MANAGED_BACKEND=posix`（零本机 Docker 依赖）；集成与生产环境仅依赖 AWS S3 Signature V4 协议（提供 `infra/compose.s3.example.yml` 叠加模板），可无缝对接院内既有 MinIO 实例、SeaweedFS S3、Garage、Ceph RGW 或企业云对象存储，不绑定已归档的社区版 MinIO 镜像。
- **管理员存储管理控制台**：在 `file-api` 新增内部统计路由 `GET /api/v1/internal/storage/overview`，由 `platform-api` 暴露管理员专属路由 `GET /api/v1/admin/storage/overview`，并在 `apps/system/src/settings/StorageSettingsTab.tsx`（`adminOnly: true`）展示托管后端模式、空间容量健康度、项目空间数、业务关联数与提资保留版本分布；普通用户仍统一通过 Files 操作文件。
- **预览引擎演进边界**：保留 SWHI 统一的 macOS Quick Look 交互壳（前端 `pdfjs-dist` Range 206 按页懒加载 + `dxf-viewer` + 原生媒体）以及 `services/file-preview` 的无网络（`network_mode: none`）、只读根文件系统、`cap_drop: [ALL]` 与 Unix Socket 沙箱边界，保护设计院涉密工程资料；`Gotenberg` / `kkFileView` 仅作为后续基于真实水工复杂 DWG/SHX 字体样本专项验证后的底层无头转换器候选，绝不直接替换前端统一 Quick Look 或放开预览容器外网权限。
