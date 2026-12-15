# FS Preview / Latency / Sidebar IA

> Clean-room vs Arke screenshots. No AGPL source/orange copy. No `import apps/files`.

## Scope

| Phase | Deliverable | Status |
|---|---|---|
| P0 | `GET /api/v1/nodes/:id/content` (+ Range) · local blob preview · `DirListCache` SWR · light FSA list + enrich · load generation / delayed skeleton 150ms | **PASS** |
| P0b | Sidebar IA（初版五段）→ 已由 [FS-sidebar-swhi.md](FS-sidebar-swhi.md) 收束为 SWHI 四段（快捷/位置/暂存/标签） | **SUPERSEDED** |
| P1 | `resolveFsPreviewHandler` · `useFsPreview` · Inspector = PreviewViewport + meta (image / MD / text / AV / pdf.js) | **PASS** |
| P2 | Space QuickLook adjacent (N/M + ←/→) · same renderers · zoom for image/PDF | **PASS** |
| P3 | `FsEntryTable` + list/grid `@tanstack/react-virtual` | **PASS** |
| P4 | This doc · gap matrix update · typecheck / vitest | **PASS** (gates recorded below) |

## Architecture notes

- Dual preview: Inspector inline (compact) vs QuickLook modal; selection drives both; QuickLook adjacent walks previewable rows in the current list.
- Enterprise content URL from runtime → filesystem-api demo content (Range-friendly). Local `local:…` uses FSA/`webkitdirectory` blob URLs; revoke on change.
- Local list: name/kind first (`light: true`), then bounded meta enrich; cache key `section|parentId`.
- 此电脑: authorized mounts only; badge「已授权」/「本次」; capacity bars remain **DEFER** (FS-N2 / C/S).

## Explicit out of scope

- Office/CAD/BIM conversion preview (FS-S5 / preview-service)
- Real volume capacity / OS drive enumeration
- Importing EngineeringViewer from `apps/files`

## Validation

| Check | Result |
|---|---|
| `pnpm --filter @swhi/file-system typecheck` | **PASS** |
| `pnpm --filter @swhi/system-ui typecheck` | **PASS** |
| `pnpm --filter @swhi/file-system test` | **PASS** (30 tests; handlers / DirListCache / adjacent) |
| Manual: select image/PDF/MD/AV · Space · N/M · large local dir scroll | Manual matrix |

## Manual matrix

| Case | Expect |
|---|---|
| Enterprise PDF / image / md | Inspector + QuickLook render; PDF page 1+ |
| Local authorized file | Blob preview; no enterprise conversion |
| Adjacent QuickLook | N/M and arrows skip non-previewable |
| Sidebar 此电脑 + | Opens / adds mount; no fake GB bar |
| 1000+ local rows | Details/list/grid scroll without full DOM |
