# App Factory empty app template

This directory is the **empty** scaffold copied into an out-of-repository App Factory job workspace.
It contains no calculator logic, no business domain code, no sample engine, and no test fixture. Its
only job is to make the SWHI SDK, theme binding, build, and test contract real before the Design and
Build agents write the app.

## Generation contract

The trusted Runner copies this template into a per-job workspace (out-of-repo) for one job. The
prepared copy is read-only input for the Run; only the following paths may be changed by the agent:

| Path | Owner | Rule |
| --- | --- | --- |
| `src/**` | Build agent | Replace/extend to implement the approved design. Keep `src/hooks/useWorkspaceSession.ts` responsibilities. |
| `tests/**` | Build agent | Add real unit/component tests. Keep or replace the smoke test with equally meaningful assertions. |
| `app.manifest.json` | Build agent | Replace every `_TODO` and placeholder value with the allocated id/version/entry/origins. |
| `.factory/**` | Design/Build/Ship roles | Plans, criteria, design decisions, reports and screenshots. Never `.factory/hidden`. |

Everything else is template infrastructure:

- `src/hooks/useWorkspaceSession.ts` owns `createWorkspaceClient`, first theme binding via
  `bindWorkspaceTheme` + `shadcnAdapter`, explicit `app.ready`, window title, navigation route,
  standalone fallback, and cleanup. Do not delete these responsibilities.
- `src/index.css` imports the real theme entry and scans the app sources with Tailwind v4.
- `vite.config.ts` uses `base: './'` so the trusted gateway can serve the immutable artifact from a
  nested path. Do not change it to an absolute base.
- `package.json` already depends on the vendored `@swhi/*` packages and React/Vite/TS/Vitest. Do not
  add third-party UI, math, state, or animation libraries; import controls only from public
  `@swhi/system-ui` entries.

## Preparing the read-only dependency cache (repo maintainer / Runner image build)

`vendor/` and `node_modules/` are generated and never committed. From the monorepo root:

```bash
node scripts/app-factory-prepare-template.mjs            # copy vendored @swhi sources
node scripts/app-factory-prepare-template.mjs --install  # also npm install + report node_modules size
```

The script is idempotent, excludes `dist/`, `node_modules/`, coverage, build caches, and package
`tsconfig*.json` files whose `extends` paths only work inside the monorepo, rewrites sibling
`workspace:*` dependencies to `file:../<sibling>`, and points runtime/types at the vendored
TypeScript source. It fails closed if a source package is missing. Do not hand-edit `vendor/`.

Install happens on a network-enabled cache-preparation host, before jobs run. The job Runner mounts
the prepared template read-only and must not run installs during a job. `npm install` may use
`APP_FACTORY_NPM_CACHE` to isolate its cache.

## Local commands (inside a prepared copy)

```bash
node .factory/verify.mjs            # acceptance + static + typecheck + tests + build (structured summary)
node .factory/verify.mjs --quick    # skip the production build
node .factory/verify.mjs --acceptance-only
```

`.factory/ENGINEERING.md` is the single mandatory engineering entry for the generated app.
`.factory/component-index.md` is generated from the vendored public barrel at job preparation.

The trusted verifier owns the real build, hidden acceptance, and Manifest freeze; these local
commands are development/self-check only.

## Manifest placeholder

`app.manifest.json` intentionally keeps `id: "factory.generated.template"`, `version: "0.0.0"`, and
`entry/allowedOrigins` on `https://template.invalid`. These are **not** valid release values. The
Build agent must:

- replace `id` with the Runner-allocated `factory.generated.<id>`;
- replace `version` with the allocated semver;
- set `entry` to the official gateway entry (`<official-origin>/__gw/app/` unless the Runner supplies
  an exact entry) and `allowedOrigins` to exactly `[<official-origin>]`;
- remove the `_TODO` field and keep `appearance.support: "full"`, `capabilities:
  ["theme:read", "window:title"]`, and `sdkVersion {min:1,max:1}`.

Never add the preview origin, wildcard, host origin, query, or fragment to `entry`/`allowedOrigins`.

## App-owned persistence contract

Generated apps persist only non-sensitive, origin-scoped data. History keys must be namespaced by
the allocated app id (for example `<appId>:history:v1`), versioned, validated on read, capped, and
clearable. Never store launch tickets, session tokens, user identity, or host data; never share
storage across preview and official origins.

## What this template deliberately does not contain

No calculator/evaluator, no sample data, no hidden tests, no credentials, no `eval`/`Function` usage,
no direct Radix/lucide/motion import, no copied platform controls, and no production manifest values.
See `../../README.md` for how the Runner prepares and mounts the preset.
