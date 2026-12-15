# `@swhi/file-service-core`

Shared enterprise file domain kernel (ResourceRef authority). Thin Facades:

- `services/file-api` (`files.workspace`)
- `services/filesystem-api` (`filesystem.workspace`)

## Extract map (from `services/file-api/src`)

| Source | Target in core | Status |
|---|---|---|
| `storage/adapter.ts` path jail helpers | `path-jail.ts` | **wired**: `file-api` `resolveJailedPath` calls `resolveInsideRoot` before realpath |
| archive zip-slip / entry caps | `archive-safety.ts` | **wired**: `archive-reader` uses `assertSafeArchiveEntryPath` |
| mount health probe | `net-probe.ts` | S3 helpers exported; facade health routes adopt incrementally |
| search ranking | `frecency.ts` | S3 helpers exported |
| `content:` caps | `content-search.ts` | S3 helpers + filesystem-api capabilities |
| journal SSE semantics | `journal.ts` | S3 helpers exported |
| `storage/*` adapters, ACL, upload, versions | progressive move in FS-S3+ | **deferred** (PG-coupled; keep facade-local) |

**Rule:** do not create a second `resourceId` authority. Facades only wire auth/HTTP.
