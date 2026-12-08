# Storage & Virtual File System Architecture（多存储源虚拟文件系统架构）

## 1. 成熟开源方案调研与选型借鉴

| 开源方案 | 核心借鉴点 | 在 InupediaOS 中的落地方式 |
| --- | --- | --- |
| **OpenCloud / REVA (CS3)** | 将 **Storage Spaces（空间）** 与底层存储解耦，元数据与大文件二进制分离，数据流通过独立数据面传输 | 在 PostgreSQL（`swhi_files` 隔离库）管理目录树/ACL/索引/审计，大文件正文零入库，经 `StorageAdapter` + HTTP 流式传输 |
| **Nextcloud External Storage** | 区分「外部挂载存储」与「系统托管存储」，通过适配器抽象 SMB/NFS/S3/WebDAV | `StorageAdapter` 统一端口；首期提供 `ManagedPosixStorageAdapter`（读写）与 `MountedDirectoryAdapter`（模拟/对接企业 NAS 只读挂载），后续可平滑扩展 S3 / SMB / WebDAV Adapter |
| **SFTPGo VFS** | 虚拟目录映射、多后端统一命名空间、路径穿越与符号链接越狱防护 | 统一规范化虚拟路径 + 物理 `realpath` 严格越界拦截（Jail Guard） |
| **PDF.js (`pdfjs-dist`)** | 配合 HTTP `Accept-Ranges: bytes` + `206 Partial Content` + `disableAutoFetch` / `disableStream`，支持百 MB 级 PDF 按页懒加载 | `GET /api/v1/files/:id/content` 完整支持 RFC 9110 `Range` 分段流式响应，前端 Vite 本地 Worker 无外部 CDN |

## 2. 三层架构与物理存储布局

1. **Files App（`apps/files`）**：Finder 风格 UI（常用位置 / 企业空间 / Locations）、视图切换（图标/列表/分栏）、Quick Look（Space）、本地文件夹访问（File System Access API + `webkitdirectory` 降级）。
2. **File Service（`services/file-api`）**：ADR-011 统一认证（Launch Ticket → `HttpOnly` Cookie + `?forceVerify=1`）、目录树与权限、服务端分页、流式上传/下载、外部挂载变化检测、审计日志、ADR-012 桌面 Widget Provider。
3. **Resource & Storage Adapters**：

```text
/data/swhi-files/
├── Enterprise-Shared/     # 外部挂载只读区（对应企业 NAS 共享盘，允许外部修改，按需扫描与失效检测）
│   ├── 工程资料/
│   ├── 技术规范/
│   └── 历史档案/
└── SWHI-Managed/          # 系统托管读写区（内容按 UUID/分片落盘，数据库维护目录树、权限与软删回收站）
    └── objects/
        └── <shard>/<objectId>
```

> **关于对象存储（MinIO/S3）**：不强制提前引入 MinIO。通过 `StorageAdapter` 接口，当前物理落盘在挂载卷/NAS 的 `SWHI-Managed/` 目录，未来接入 S3 兼容存储时仅需新增 `S3StorageAdapter`，上层零改动。

## 3. 外部挂载（NAS）变化与安全约束

- **初期只读**：所有外部挂载（`mode: 'external_ro'`）拒绝写/删/重命名请求（返回 `403 READ_ONLY_MOUNT`）。
- **稳定性与失效处理**：外部文件记录规范化相对路径 + `dev:ino` / `mtime:size` 指纹；扫描时若原文件在 NAS 上被移动或删除，明确标记状态为 `missing` 并在 UI 提示「资源已移动或不存在」，不靠文件名猜测合并。
- **安全红线**：
  - 禁止路径穿越（`..`、空字节、反斜杠），所有物理访问经过 `path.resolve` + `fs.realpath` 前缀强校验。
  - 上传流式写入临时文件并实时计算 SHA-256，校验大小上限后原子 `rename`；下载/预览响应强制附带 `X-Content-Type-Options: nosniff`。
  - 本地电脑文件（F06）完全在用户浏览器内读取与预览，原件不上传服务器。
