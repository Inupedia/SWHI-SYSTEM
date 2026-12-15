# ADR-013: Resource-Centric Virtual File System & Pluggable Storage Adapters

- **Status**: Accepted
- **Date**: 2026-12-07

## Context
InupediaOS / SWHI System requires an enterprise file and resource foundation before building Message and Knowledge applications. Enterprise files live across heterogeneous sources (existing company NAS shares, system-managed uploads, and user local drives), and large engineering files (100MB+ PDFs, future BIM/CAD assets) must never stall the browser or pass binary bytes over System SDK `MessagePort`.

## Decision
1. Adopt a **3-layer VFS architecture**: `apps/files` (Finder-style independent origin `:3083`) -> `services/file-api` (Fastify + isolated PostgreSQL `swhi_files` DB `:3003`, ADR-011 Launch Ticket auth) -> pluggable `StorageAdapter` backends (`ManagedPosixStorageAdapter` for `SWHI-Managed/` read-write, `MountedDirectoryAdapter` for `Enterprise-Shared/` NAS read-only mounts; S3/SMB/WebDAV adapters pluggable without schema changes).
2. Standardize `ResourceRef`, `StorageLocation`, `FileNode`, and `FileHandler` in `@swhi/system-contracts`. Large binary transfers happen strictly over authorized HTTP streaming endpoints supporting RFC 9110 `Range` (`206 Partial Content`), never over `MessagePort`.
3. Support browser local directory access via the File System Access API (`showDirectoryPicker`) with honest fallback (`webkitdirectory`) for non-HTTPS LAN/Safari contexts, keeping local originals client-side without server upload.
4. `FileHandler` and `RuntimePort` define the extension boundaries for document viewers and native integrations. Files includes read-only CAD/BIM viewers. ONLYOFFICE editing, GIS viewers, CUPS Print Service, and a Native Desktop Agent remain future work.

文件访问、共享授权和存储一致性的补充决策记录于 [ADR-014](ADR-014-files-access-and-lifecycle.md)。

## Files 专项评审增补

- Office 只读预览由独立 LibreOffice 容器转换成 PDF。容器以非特权身份运行，关闭网络，使用临时配置和文件，仅经 Unix socket 从 Files API 接收经授权的文档。应用读取本地文件时不会自动将原件送入转换服务。
- 工作簿通过同一转换服务生成保留行列位置与显示值的工作表数据。DWG 通过隔离容器中的 LibreDWG 转为 DXF。经授权的 DXF 和 IFC 原件通过 HTTP 读取，浏览器按需加载 Worker 解析和渲染，IFC 所需的 WebAssembly 执行权限限于 Files Origin。CAD 和 BIM 网格缩略图来自打开预览后捕获的画面，保存在本次会话的内存中。
- 图片前后浏览沿用当前列表的授权、筛选和稳定排序，由 File API 定位最近的可内联图片。查看「最近使用」中的图片时，预览请求保持原有访问排序。大型 PDF 通过 HTTP Range 渲染页面，超过 32 MiB 时由用户按需打开缩略图。
- Files 下载与打印依赖 `sandbox.allowFileActions`。该字段仅允许受信任、严格跨源的 `files.workspace` 使用，宿主据此添加 `allow-downloads` 和 `allow-modals`。现有生产注册清单由 Platform API 迁移更新。
- 断点续传服务用短事务维护上传位置、分片偏移和发布租约。分片校验权限后写入暂存区，合并和计算哈希脱离数据库事务，最终事务同时提交文件元数据和完成状态。
- 下载直接交给浏览器保存。Files API 以会话和资源为边界跟踪发送字节，支持从传输中心终止服务端流。普通文件继续支持基于 ETag 校验的 HTTP Range；ZIP 流按实际发送字节报告进度。下载状态属于当前服务实例，服务重启后可重新发起任务。
- 新建 ZIP 和解压均先以服务器生成的对象 ID 暂存数据。解压校验目录、字节数、CRC 和条目类型，使用随机范围读取 ZIP 文件。仅在复核当前会话、源文件和目标目录权限后，以一个事务发布文件层级。

## 后续演进（不修改本 ADR 已接受决策）

独立「文件系统」应用、共享 `file-service-core`、Intent Session、本地↔企业分层生命周期与 `allowFileActions` 双点白名单见 [ADR-022](ADR-022-file-system-app-and-independent-vfs.md)。本 ADR 关于 `ResourceRef`、HTTP Range、`local_browser` 原件不自动上传、本地不自动进入转换服务的约束继续有效，并由 ADR-022 在新 App / Facade 路径上延续。
