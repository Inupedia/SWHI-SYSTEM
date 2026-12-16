# `@swhi/file-service-core`

Shared enterprise file domain kernel (ResourceRef authority) used by `services/file-api` (`files.workspace`).

## Extract map (from `services/file-api/src`)

| Source | Target in core | Status |
|---|---|---|
| `storage/adapter.ts` path jail helpers | `path-jail.ts` | **wired**: `file-api` `resolveJailedPath` calls `resolveInsideRoot` before realpath |
| archive zip-slip / entry caps | `archive-safety.ts` | **wired**: `archive-reader` uses `assertSafeArchiveEntryPath`, `archive-writer` uses `ARCHIVE_ENTRY_LIMIT` |
| mount health probe | `net-probe.ts` | exported helper |
| search ranking | `frecency.ts` | exported helper |
| `content:` caps | `content-search.ts` | exported helper |
| journal SSE semantics | `journal.ts` | exported helper |

**Rule:** maintain a single `resourceId` authority in `services/file-api`.
