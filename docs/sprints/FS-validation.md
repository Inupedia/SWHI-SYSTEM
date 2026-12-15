# File System Program Validation (FS-S0…S6)

> Living record. Statuses: `PASS / FAIL / BLOCKED / NOT RUN / PARTIAL`.

| Sprint | Status | Evidence |
|---|---|---|
| FS-S0 contracts + packages | **PASS** | [FS-S0-validation.md](FS-S0-validation.md) |
| FS-S1 system-ui min primitives | **PASS** | `fs-primitives.test.tsx` + component-api FS-S1 section |
| FS-S2 file-system-core | **PASS** | DirModel / Shelf / SearchParser / compare Vitest |
| FS-S3 file-service-core + facade | **PARTIAL** | path-jail/zip-slip wired in file-api; filesystem-api demo catalog + journal SSE; PG adapter migrate deferred |
| FS-S4 apps/file-system | **PARTIAL** | 既有 PASS 链 + **FS-arke-assets PASS**：Arke files/icons vendored（AGPL NOTICE）、近直角、无底栏、顶栏/FileGlyph 用 Arke 素材换色（[FS-gap-arke.md](FS-gap-arke.md)）。Still deferred: Ops、Photos scrubber、FSA 写删、收藏 dnd |
| FS-S5 Host Intent + SDK | **PARTIAL** | Host→Picker Intent + `resource.intent.*`; Catalog via `register:filesystem` |
| FS-S6 ship | **PARTIAL** | nginx.filesystem template; compose CSP; deploy-local origins/creds/`--filesystem`; Playwright smoke **skips if down** |

## Red lines (code/docs)

- Business apps receive `ResourceRef` only (no absolute paths / FSA handles)
- No silent local upload; enterprise trash does not delete local disk
- Web: `localDisks` / `nativeRecycleBin` / `openWithNativeApp` → `NOT_SUPPORTED`
- Local originals never auto-enter Office/CAD conversion
- No Arke AGPL source in dependencies
- No Arke brand marketing (arke.svg / ICO / WebP) or `#c2410c` hard-coded orange; **authorized exception**: AGPL-noticed file/chrome SVGs under `packages/system-ui/src/assets/arke-fs/` only

## Ops

```bash
# Catalog + resource:pick grant for sdk-test
DATABASE_URL=... FILESYSTEM_PUBLIC_ORIGIN=http://127.0.0.1:5177 \
  pnpm --filter @swhi/platform-api register:filesystem

# Optional deploy slice
pnpm deploy:local -- --filesystem

# Smoke (skips when services are down)
pnpm exec playwright test tests/e2e/filesystem-smoke.e2e.spec.ts
```
