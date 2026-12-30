# ADR-034 · Files 内容寻址 Blob 层、双层指针生命周期、多后端注册表与提交后 GC

- **状态**：已采纳
- **日期**：2026-12-30
- **关联**：[ADR-013](ADR-013-resource-and-vfs-architecture.md)、[ADR-014](ADR-014-files-access-and-lifecycle.md)、[ADR-025](ADR-025-files-engineering-collaboration-lifecycle.md)、[ADR-027](ADR-027-unified-files-platform-and-oss-bridge.md)、[ADR-032](ADR-032-files-rebac-and-unified-grants.md)

## 1. 背景与要解决的问题

在 [ADR-032](ADR-032-files-rebac-and-unified-grants.md) 确立物理对象、逻辑资源与访问授权解耦后，物理存储层仍存在以下工程缺口：

1. **事务内提前删除物理对象（数据丢失隐患）**：原永久删除在数据库事务尚未提交前调用 `adapter.deleteObject()`；若后续 SQL 失败回滚，会出现元数据仍存在而物理文件已被删除的不一致。
2. **单把全局咨询锁与锁内网络 I/O**：`pg_advisory_xact_lock(701928413)` 令全院上传发布、复制、跨空间移动与永久删除串行排队，且锁内执行对象存储 `HEAD`/`DELETE` 网络请求。
3. **缺少物理后端身份与独立 Blob 表**：POSIX 与 S3 共用 `objects/<aa>/<uuid>` 键空间，在线修改 S3 Bucket 会原地覆盖单行配置导致旧桶历史文件 404，删除回退逻辑还可能误删另一后端的同名对象。
4. **S3 并行分片哈希失真与 wg-oss 外部引用保护缺失**：S3 并行分片上传原先记录分段组合伪哈希，导致去重与 SHA-256 备份核验失真；`wg-oss/<ossId>` 缺少外部引用表与服务凭证删除语义；所有者永久删除已发往 IM/共享的文件时会级联撤销收件人有效授权。

## 2. 决策

### 2.1 双层指针模型与脱离态节点（`0019_blob_layer.sql`）

确立**逻辑指针（`FileRef → fs_file_versions → fs_nodes`）**与**物理指针（`fs_file_versions.blob_id → fs_blobs → fs_storage_backends`）**两层独立引用关系：

- **节点脱离态（`status = 'detached'`）与指针级版本/撤权清理**：所有者对回收站文件或目录执行永久删除时，若子树内文件不存在提资/业务引用锁（`isSubtreeRetentionProtected` 仍返回 `409 CONFLICT`），但仍存在未过期、未撤回的 `fs_grants`（如即时通讯附件或共享链接），默认转入 `detached`（`parent_id = NULL`，从原所有者目录树、回收站、收藏与编辑锁移除，原所有者访问返回 `404`；持有效授权的收件人继续只读预览/下载/转存）。后端接口 `DELETE /api/v1/nodes/:id?permanent=1&revokeGrants=1` 额外支持仅限所有者或空间管理员通过 API 显式断连子树有效 `fs_grants` 指针并直接删除节点记录（不向 `apps/files` 前端暴露）；非当前且未被保留锁、有效授权、业务单据或专业依赖引用的历史版本可通过 `DELETE /api/v1/nodes/:id/versions/:version` 单独移除版本指针，底层物理块均交由数据库触发器标记 `orphaned` 后由后台 GC 回收。当最后一条授权因消息撤回、手动撤销或到期消失时，`purgeDetachedNodeIfUnreferenced` / `sweepUnreferencedDetachedNodes` 自动删除 `detached` 节点并级联释放版本引用。
- **多活跃域后端注册表与空间/子树分桶配额（`fs_storage_backends` + `0023_multi_bucket_routing_and_subfolder_acls.sql` + `0024_datahub_peer_space.sql`）**：以唯一 `identity_key`（`posix:default`、`wg_oss:default`、`s3:<endpoint>/<bucket>`）登记存储后端（`active | readonly | retired`），由单活跃写后端升级为**多业务域后端同时 `active` + 单一全局默认写后端（`idx_fs_storage_backends_single_default`）**，每个 S3 后端独立加密保存凭证并支持在线幂等建桶与 `AbortIncompleteMultipartUpload` 生命周期下发。通过 `fs_nodes.storage_backend_id`（任意目录子树专属分桶）→ `fs_locations.storage_backend_id`（空间级分桶，如并列「数据中台」空间 `space.datahub` 自动直绑 `swhi-datahub`、个人/聊天空间 → `swhi-workspace`）→ `is_default = true`（核心项目空间与知识库 → `swhi-core`）三级优先级统一路由单文件上传、分片续传（持久化 `fs_resumable_uploads.storage_backend_id`）、在线归档、ZIP 解压与内部桥接写入，同时按 `fs_locations.quota_bytes`（如 `space.datahub` 默认 `500 GiB`）与祖先链 `fs_nodes.quota_bytes` 强制校验空间与受控目录子树配额（`413 QUOTA_EXCEEDED`），并显式阻断跨物理存储桶的原地移动与零拷贝复制（`409`）。
- **内容寻址对象表（`fs_blobs`）与外部引用表（`fs_blob_external_refs`）**：记录 `(backend_id, storage_key, sha256, size_bytes, canonical, state)`，状态机为 `active ↔ orphaned → deleting → deleted` 及不可逆 `destroyed`。所有历史与桥接暴露的 `wg-oss/<ossId>` 自动登记 `fs_blob_external_refs`，含外部引用的 Blob 永不进入自动 GC。

### 2.2 按 Blob 唯一约束去重与并发安全的提交后两阶段 GC

- **移除全局咨询锁**：删除 `lockStorageReferences`，上传发布通过 `acquireOrCreateManagedBlob` 在当前活跃后端上以 `ON CONFLICT (backend_id, sha256, size_bytes) WHERE canonical AND state = 'active'` + Blob 行锁完成无回滚并发去重，事务内零网络 I/O；`wg-oss` 本地暂存阶段在上传上游前按 `fs_blobs` 命中复用既有 `wg-oss/<ossId>`。
- **版本触发器与两阶段标记-清扫 GC（`services/file-api/src/storage/blob-gc.ts`）**：
  - `fs_file_versions` 与 `fs_blob_external_refs` 写入触发器仅在目标 `fs_blobs` 行已处于 `state = 'active'` 时加 `FOR SHARE`（使热门模板并发复制、转发与秒传零行锁串行化且永不发生 `FOR SHARE → FOR UPDATE` 锁升级死锁），未命中活跃行时直接一步加 `FOR UPDATE`：拒绝非 `active/orphaned` 终态并在宽限期内安全将 `orphaned` 复活为 `active`；删除/改绑触发器先锁 `fs_blobs` 行再以独立快照复核版本与外部引用，零引用时标为 `orphaned`（配周期兜底扫描 `sweepActiveUnreferencedBlobs`）。
  - 物理删除与暂存清理全部移出数据库事务：版本对象回收唯一收口至事务外 `runBlobGcCycle`（默认 24 小时宽限期 `FILE_BLOB_GC_GRACE_MS`，支持 `FILE_BLOB_GC_DRY_RUN=1`），跳过 `backend_id IS NULL` 的未定位历史对象，仅在目标 `backend_id` 单一适配器上执行删除，失败按指数退避写入 `next_retry_at` 与审计日志；`WgOssStorageAdapter.deleteObject` 支持服务凭证（`ENTERPRISE_SERVICE_TOKEN` / `ENTERPRISE_SERVICE_USER_ID`）并禁止无凭证或上游报错时静默返回成功。

### 2.3 统一读取闸门、受限零流量秒传、合规物理销毁与 S3 真实哈希

- **统一读取闸门（`services/file-api/src/storage/resolve-readable.ts`）**：收口全部内容流、历史版本流、预览转换、下载建任务、ZIP 打包/解压与引用解析入口，并在长连接 `watchFileStream` 周期复核中同步检查物理存活态以在 5 秒内中断已销毁对象的传输流。命中 `blob.state = 'destroyed'` 统一返回 `410 BLOB_DESTROYED`（跨应用批量解析显式标记 `BLOB_DESTROYED`，前端预览器、下载队列与即时通讯附件卡片呈现一致的合规销毁提示）；已知 `backend_id` 时直达对应后端适配器，消除盲 `HEAD` 探测。历史未定位对象支持通过 CLI（`pnpm --filter @swhi/file-api blobs:locate`）或系统管理后台（`POST /api/v1/admin/storage/blobs/locate`）按键集游标批量归位。
- **受限秒传（`POST /api/v1/uploads/instant`）**：先校验目标目录写权限，再校验调用方在当前活跃后端同一 `(sha256, size_bytes)` 的任一存活版本上具备**无水印 `full` 访问档位**且满足 MAC `no_external_share` 边界；新节点强制继承源资源的 `sensitivity_level`、`no_external_share` 与 `max_access_tier`。未命中、无权限或仅具 `download_watermarked` / `preview_only*` 档位均经恒定时延下限返回相同 `{ instant: false }`，杜绝跨空间哈希探测与去水印洗白。浏览器端 `apps/files` 对全部非空文件开启秒传预检（`<= 16 MiB` 优先走 WebCrypto 快速摘要，大文件通过 Web Worker 分块流式计算并实时反馈指纹校验进度与“秒传完成”状态）。
- **管理员合规销毁（`POST /api/v1/admin/storage/blobs/:blobId/destroy`）**：仅 `platform_admin` 可调用（配检索接口 `GET /api/v1/admin/storage/blobs/lookup`），必填销毁依据与二次确认；默认拦截关联 `pinned_submission` / `archived` 版本的对象（须显式 `overrideRetention: true` 覆盖），事务内将 Blob 置为 `destroyed` 并撤销关联授权，事务外立即删除物理对象（离线时保留 `destroyed` 状态排入 GC 重试队列）并写入审计。
- **S3 真实哈希与孤儿对账**：移除 S3 多分片组合伪哈希，多分片完成时先以 `sha256 = NULL` 入库，由后台 `blob-hasher.ts` 流式回读计算真实整文件 SHA-256 回填并归并重复对象；提供默认 dry-run 的 CLI（`pnpm --filter @swhi/file-api blobs:reconcile`）与系统管理后台接口（`POST /api/v1/admin/storage/blobs/reconcile`，排除 `fs_blobs`、`fs_pending_uploads`、`fs_resumable_uploads` 与未满宽限期新对象）、S3 Bucket `AbortIncompleteMultipartUpload` 生命周期模板及支持 S3 镜像与 Blob 注册表校验的 `scripts/files-backup.sh` / `scripts/files-restore-verify.sh`。
