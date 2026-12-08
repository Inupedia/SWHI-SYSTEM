# ADR-013: Resource-Centric Virtual File System & Pluggable Storage Adapters

- **Status**: Accepted
- **Date**: 2026-12-07

## Context
InupediaOS / SWHI System requires an enterprise file and resource foundation before building Message and Knowledge applications. Enterprise files live across heterogeneous sources (existing company NAS shares, system-managed uploads, and user local drives), and large engineering files (100MB+ PDFs, future BIM/CAD assets) must never stall the browser or pass binary bytes over System SDK `MessagePort`.

## Decision
1. Adopt a **3-layer VFS architecture**: `apps/files` (Finder-style independent origin `:3083`) -> `services/file-api` (Fastify + isolated PostgreSQL `swhi_files` DB `:3003`, ADR-011 Launch Ticket auth) -> pluggable `StorageAdapter` backends (`ManagedPosixStorageAdapter` for `SWHI-Managed/` read-write, `MountedDirectoryAdapter` for `Enterprise-Shared/` NAS read-only mounts; S3/SMB/WebDAV adapters pluggable without schema changes).
2. Standardize `ResourceRef`, `StorageLocation`, `FileNode`, and `FileHandler` in `@swhi/system-contracts`. Large binary transfers happen strictly over authorized HTTP streaming endpoints supporting RFC 9110 `Range` (`206 Partial Content`), never over `MessagePort`.
3. Support browser local directory access via the File System Access API (`showDirectoryPicker`) with honest fallback (`webkitdirectory`) for non-HTTPS LAN/Safari contexts, keeping local originals client-side without server upload.
4. Defer Office conversion workers, ONLYOFFICE, CAD/BIM/GIS viewers, CUPS Print Service, and Native Desktop Agent to subsequent phases while exposing clean `FileHandler` and `RuntimePort` extension boundaries now.

文件访问、共享授权和存储一致性的补充决策记录于 [ADR-014](ADR-014-files-access-and-lifecycle.md)。
