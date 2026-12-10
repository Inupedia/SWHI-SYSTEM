# App Factory hidden acceptance assets

The executable hidden acceptance matrix lives in the trusted Runner
(`services/app-factory/runner/src/qa.ts`) so that generated workspaces and the
production image can never read or modify it. This directory is the mount slot
for trusted QA fixtures and is intentionally excluded from production app
images. Public acceptance IDs are defined in `docs/app-factory/acceptance.md`.
