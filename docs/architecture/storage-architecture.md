# Storage & Virtual File System Architecture（多存储源虚拟文件系统架构）

## 1. 成熟开源方案调研与选型借鉴

| 开源方案 | 核心借鉴点 | 在 InupediaOS 中的落地方式 |
| --- | --- | --- |
| **OpenCloud / REVA (CS3)** | 将 **Storage Spaces（空间）** 与底层存储解耦，元数据与大文件二进制分离，数据流通过独立数据面传输 | 在 PostgreSQL（`swhi_files` 隔离库）管理目录树/ACL/版本/引用/审计，大文件正文零入库，经 `StorageAdapter` + HTTP 流式传输 |
| **Nextcloud External Storage** | 区分「外部挂载存储」与「系统托管存储」，通过适配器抽象 POSIX / S3 / SMB / WebDAV | `StorageAdapter` 统一端口；已落地 `ManagedPosixStorageAdapter`、`S3StorageAdapter`（M3，内网 MinIO/S3）、`MountedDirectoryAdapter`（企业 NAS 只读挂载）及远端 SMB/WebDAV 适配器 |
| **SFTPGo VFS** | 虚拟目录映射、多后端统一命名空间、路径穿越与符号链接越狱防护 | 独立抽离 `@swhi/file-service-core`（`path-jail.ts` + `archive-safety.ts`）强制规范化虚拟路径与物理 `realpath` 越界拦截 |
| **PDF.js (`pdfjs-dist`)** | 配合 HTTP `Accept-Ranges: bytes` + `206 Partial Content` + `disableAutoFetch` / `disableStream`，支持百 MB 级 PDF 按页懒加载 | `GET /api/v1/files/:id/content` 完整支持 RFC 9110 `Range` 分段流式响应，前端 Vite 本地 Worker 无外部 CDN |

## 2. 四层架构与物理存储布局（Files M1–M4）

1. **Files App（`apps/files`）**：Finder 风格 UI（常用位置 / 企业空间 / Locations）、视图切换（图标/列表/分栏）、Quick Look（Space）、并发分片续传、历史版本管理、本地文件夹访问（File System Access API + `webkitdirectory` 降级）以及响应宿主 `client.files.*` 跨应用选文/预览意图。
2. **File Service（`services/file-api`）**：ADR-011 统一认证（Launch Ticket → `HttpOnly` Cookie + 逐请求核验）、目录树与共享权限、服务端分页、并发分片续传（`0013_parallel_multipart_uploads.sql`）、历史版本与 `pinned_submission` 不可变提资锁定、外部挂载变化检测、审计日志、ADR-012 桌面 Widget Provider。
3. **无网 Office 预览沙箱（`services/file-preview`）**：独立容器以 `network_mode: none`、只读根文件系统、内存/PID 限额与 `cap_drop: [ALL]` 运行 LibreOffice 与表格解析，经共享 Unix Socket 卷（`swhi-system_swhi_preview_socket`）接收 `file-api` 转换请求，不接触主库或外部网络。
4. **Resource & Storage Adapters（POSIX / S3 / 外部挂载）**：

```text
# FILE_MANAGED_BACKEND=posix（默认，挂载锁定卷 swhi-system_swhi_files_data_local）
/data/swhi-files/
├── Enterprise-Shared/     # 外部挂载只读区（对应企业 NAS 共享盘，按需扫描与失效检测）
│   ├── 工程资料/
│   ├── 技术规范/
│   └── 历史档案/
└── SWHI-Managed/          # 系统托管读写区（不可变分片落盘，数据库维护目录树、版本与软删回收站）
    └── objects/
        └── <shard>/<objectId>

# FILE_MANAGED_BACKEND=s3（内网 MinIO / S3 多业务域分桶架构，通过 S3StorageAdapter + DynamicManagedStorageAdapter 接入）
s3://<core-bucket>/objects/<shard>/<objectId>       # 核心项目空间（space.project）、部门空间与院级知识库（默认写后端 is_default=true）
s3://<workspace-bucket>/objects/<shard>/<objectId>  # 个人云盘（space.personal）与即时通讯受控附件（space.chat）
s3://<datahub-bucket>/objects/<shard>/<objectId>    # 数据中台并列空间（space.datahub）及任意独立分桶业务子树（+ 空间/目录配额）
```

> **关于托管存储在线热切换、多活跃域存储桶分流路由、提交后 GC 与外部 NAS 动态管理（ADR-027 / ADR-034）**：配置 `ENTERPRISE_BASE_URL` 的企业环境支持 `WgOssStorageAdapter`（`FILE_MANAGED_BACKEND=wg_oss`）或内网 MinIO 多业务域 S3 分桶（`FILE_MANAGED_BACKEND=s3`）；无上游网关的本地开发环境回退至 `posix`。平台管理员可在系统设置「存储管理」（`/api/v1/admin/storage/*`）**无需重启容器在线切换默认引擎、一键在主 MinIO 集群新建/激活业务域存储桶（自动幂等创建 Bucket 并下发 2 天未完成分片清理生命周期）**，并按三级优先级路由每次写入、分片续传、解压与归档：`显式目录子树分桶（fs_nodes.storage_backend_id） > 虚拟空间分桶（fs_locations.storage_backend_id，如数据中台 space.datahub → swhi-datahub、个人/聊天 → swhi-workspace） > 全局默认写后端（fs_storage_backends.is_default = true，如项目/知识库 → swhi-core）`，同时支持按空间或任意受控文件夹子树设置独立容量配额（`quota_bytes`，超限返回 `413 QUOTA_EXCEEDED`）并拦截跨物理存储桶的原地移动/零拷贝引用复制（`409`）。所有物理后端持久化于 `fs_storage_backends`（支持多桶同时 `active` + 唯一 `is_default`），内容寻址对象由 `fs_blobs` 按 `(backend_id, sha256, size_bytes)` 严格分桶隔离维护真实整文件 SHA-256、同桶受限零流量秒传（`/api/v1/uploads/instant`）、脱离态收件人指针保留（`detached`）、24 小时宽限期事务外 `blob-gc` 与合规物理销毁（`410 BLOB_DESTROYED`），所有读取入口经 `resolveReadableTarget` 按 `backend_id` 精确直达且浏览器零直连 S3；同时可在界面动态增删改查与连通测试群晖 DSM（`SynologyConnector`）和通用 SMB（`SmbConnector`）外部 NAS（持久化于 `fs_remote_locations`），员工在「文件」中心左侧导航栏使用各自 NAS 账号登录只读访问。S3 容器叠加与 `AbortIncompleteMultipartUpload` 生命周期示例见 [`infra/compose.s3.example.yml`](../../infra/compose.s3.example.yml)，一致性备份与恢复核验流程见 [`docs/ops/files-backup-and-rollback.md`](../ops/files-backup-and-rollback.md)。

## 3. 外部挂载（NAS）变化与安全约束

- **只读挂载保护**：所有只读外部挂载（`mode: 'external_ro'`）拒绝写/删/重命名请求（返回 `403 READ_ONLY_MOUNT`）。
- **稳定性与失效处理**：外部文件记录规范化相对路径 + `dev:ino` / `mtime:size` 指纹；扫描时若原文件在 NAS 上被移动或删除，明确标记状态为 `missing` 并在 UI 提示「资源已移动或不存在」，不靠文件名猜测合并。
- **安全红线**：
  - 禁止路径穿越（`..`、空字节、反斜杠），所有物理访问经过 `@swhi/file-service-core` 的 `path.resolve` + `fs.realpath` 前缀强校验与 Zip Slip 归档安全校验。
  - 上传流式写入临时区并实时计算 SHA-256，校验大小上限后原子发布为不可变对象；下载/预览响应强制附带 `X-Content-Type-Options: nosniff`。
  - 本地电脑文件完全在用户浏览器内读取与预览，原件不上传服务器。
