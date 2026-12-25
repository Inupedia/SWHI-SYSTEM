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

# FILE_MANAGED_BACKEND=s3（M3 可选内网 MinIO / S3，通过 S3StorageAdapter 接入）
s3://<S3_BUCKET>/objects/<shard>/<objectId>
```

> **关于托管存储在线热切换、多后端 Blob 注册表、提交后 GC 与外部 NAS 动态管理（ADR-027 / ADR-034）**：配置 `ENTERPRISE_BASE_URL` 的企业环境默认启用 `WgOssStorageAdapter`（`FILE_MANAGED_BACKEND=wg_oss`，对象键 `wg-oss/<ossId>`，直接写入院内 `wg-api` `/resource/oss/*` 并通过 `fs_blob_external_refs` 保护跨系统共享 `ossId`）；无上游网关的本地开发环境回退至 `posix`。平台管理员可在系统设置「存储管理」（`/api/v1/admin/storage/*`）**无需重启容器在线切换** `wg_oss`、`s3` 与 `posix`，并实时查看当前存储引擎的物理总容量、已用/剩余可用空间、使用率进度条及磁盘健康指标（`s3` 引擎支持通过 AWS SigV4 探测 MinIO `/minio/admin/v3/info` 并在普通 S3 存储桶上自动无感降级，`posix` 通过 `statfs` 采集）：所有物理后端持久化于 `fs_storage_backends`（切换 S3 Bucket 时历史桶保留为 `readonly`），内容寻址对象由 `fs_blobs` 统一维护真实整文件 SHA-256、受限零流量秒传（`/api/v1/uploads/instant`）、脱离态收件人指针保留（`detached`）、24 小时宽限期事务外 `blob-gc` 与合规物理销毁（`410 BLOB_DESTROYED`），所有读取入口经 `resolveReadableTarget` 按 `backend_id` 精确直达；同时可在界面动态增删改查与连通测试群晖 DSM（`SynologyConnector`）和通用 SMB（`SmbConnector`）外部 NAS（持久化于 `fs_remote_locations`），员工在「文件」中心左侧导航栏使用各自 NAS 账号登录只读访问。S3 容器叠加与 `AbortIncompleteMultipartUpload` 生命周期示例见 [`infra/compose.s3.example.yml`](../../infra/compose.s3.example.yml)，一致性备份与恢复核验流程见 [`docs/ops/files-backup-and-rollback.md`](../ops/files-backup-and-rollback.md)。

## 3. 外部挂载（NAS）变化与安全约束

- **只读挂载保护**：所有只读外部挂载（`mode: 'external_ro'`）拒绝写/删/重命名请求（返回 `403 READ_ONLY_MOUNT`）。
- **稳定性与失效处理**：外部文件记录规范化相对路径 + `dev:ino` / `mtime:size` 指纹；扫描时若原文件在 NAS 上被移动或删除，明确标记状态为 `missing` 并在 UI 提示「资源已移动或不存在」，不靠文件名猜测合并。
- **安全红线**：
  - 禁止路径穿越（`..`、空字节、反斜杠），所有物理访问经过 `@swhi/file-service-core` 的 `path.resolve` + `fs.realpath` 前缀强校验与 Zip Slip 归档安全校验。
  - 上传流式写入临时区并实时计算 SHA-256，校验大小上限后原子发布为不可变对象；下载/预览响应强制附带 `X-Content-Type-Options: nosniff`。
  - 本地电脑文件完全在用户浏览器内读取与预览，原件不上传服务器。
