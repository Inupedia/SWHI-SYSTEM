# App Factory Engineering Preset

This directory is the read-only engineering preset that the isolated SDK Runner mounts for every
DSH job. It contains the six SWHI skills, the host-controlled phase prompts, and the empty app
template. Generated app source, preview artifacts, sessions, and reports stay **outside Git** in the
Runner's job workspace.

## Layout

| Path | Purpose |
| --- | --- |
| `skills/<name>/SKILL.md` | Six DSH skills: `swhi-plan`, `swhi-design`, `swhi-build`, `swhi-review`, `swhi-qa`, `swhi-ship`. |
| `prompts/design.md`, `build.md`, `ship.md` | Host-controlled phase prompts sent by the Runner to DSH. |
| `prompts/review-design.md`, `review-code.md`, `review-qa.md`, `visual-review.md` | Independent reviewer prompts (spec/code/QA/visual). |
| `templates/app-template/` | Empty React/Vite template. No calculator or business code. |
| `upstream.lock.json` | Fixed upstream versions/commits, DSH npm integrities, adapted-workflow provenance. |
| `upstream/integration-map.md` | Concrete workflow changes and local executable integration points for pinned sources. |
| `NOTICE.md` | Source/license provenance and no-upstream-files-copied statement. |
| `../../../scripts/app-factory-prepare-template.mjs` | Builds the template vendor cache and can install dependencies. |

Nothing here is generated app output and nothing here may be written by a model at job time. The
Runner treats this tree as read-only except for the prepared-template copy it makes into the job
workspace.

## Preparing the template cache

Run from the monorepo root on the cache-preparation host (network enabled), before jobs:

```bash
node scripts/app-factory-prepare-template.mjs
node scripts/app-factory-prepare-template.mjs --install
```

The script:

1. Validates the template and all five source packages (`system-contracts`, `system-sdk`,
   `system-theme`, `system-theme-adapters`, `system-ui`) before touching the cache; a missing package
   fails closed and leaves the previous vendor cache intact.
2. Copies only the source trees into
   `services/app-factory/engineering/templates/app-template/vendor/@swhi/<pkg>`, excluding
   `node_modules/`, `dist/`, coverage, caches, `*.tsbuildinfo`, package `tsconfig*.json` files whose
   `extends` paths only resolve inside the monorepo, and package lockfiles.
3. Rewrites each vendored `package.json`: `main`/`types`/root export point at `./src/index.ts`;
   sibling `@swhi/*` dependencies become `file:../<sibling>`; external dependencies are kept; the
   `workspace:` protocol is rejected if any survives; build/test scripts are removed so nothing can
   run a monorepo build inside the template.
4. Copies a package-level `LICENSE*`/`COPYING*` when one exists (the current first-party packages do
   not ship one, so none is invented).
5. With `--install`, runs `npm install --no-audit --no-fund` in the template using npm on `PATH`, then
   prints the `node_modules` size, file count, and symlink count.

The operation is idempotent. It stages a complete new vendor tree and swaps it in only after all
packages are valid. `vendor/`, `node_modules/`, `dist/`, `package-lock.json`, and the isolated npm
cache are gitignored inside the template.

`APP_FACTORY_NPM_CACHE` optionally points npm at a cache directory. By default the script uses
`<os-temp>/swhi-app-factory-npm-cache`, kept outside the template so a sandboxed preparation host
does not need a writable or healthy `~/.npm` and job workspaces do not copy the cache.
The prepared cache should be baked into the Runner image or mounted read-only; jobs must not run
install commands and generated apps must not add dependencies.

## How the Runner consumes the preset

Recommended job flow (host-controlled; the model never edits this):

1. Copy the prepared template into the job workspace (`{{WORKSPACE}}` in prompts), e.g.
   `workspaces/<jobId>/app/`. Keep the copy writable for the agent; keep the preset root read-only.
   Copy `vendor/` and `node_modules/` together and preserve relative symlinks (the npm `file:`
   dependencies point at `../../vendor/@swhi/*`). Do not run install in the job.
2. Mount `skills/` as the DSH custom skill directory (`customSkillDirs`/skills root, exact option
   name per the installed DSH version) so the `skill` tool can load all six names. Do not rename the
   directories; they must equal the `name` frontmatter.
3. Load the prompt for the current stage from `prompts/`, substitute the placeholders below, and send
   the result to a fresh DSH session for that stage.
4. Start the independent reviewer sessions with the review prompts. Their only write is the review
   JSON named in the prompt. Keep each review in its own session trace.
5. After each stage, copy accepted artifacts to the host artifact root and record their digests. Do
   not let the agent write to the artifact root directly.
6. The trusted verifier, not the agent, runs hidden acceptance, builds `dist`, freezes the release
   Manifest, and records the gate decision.

### Prompt placeholders

| Placeholder | Value the Runner substitutes |
| --- | --- |
| `{{REQUIREMENT}}` | Frozen requirement text (verbatim, never model-edited). |
| `{{FEEDBACK}}` | Refinement feedback for this attempt, or an empty string. |
| `{{WORKSPACE}}` | Writable per-job app workspace path (template copy), outside the repo. |
| `{{APP_ID}}` | Allocated `factory.generated.<id>`. |
| `{{VERSION}}` | Allocated semver. |
| `{{OFFICIAL_ORIGIN}}` | Allocated stable official origin (no trailing slash/path). |
| `{{PREVIEW_ORIGIN}}` | Allocated preview origin for this job. |
| `{{ARTIFACT_DIR}}` | Host artifact root for this job (read-only to the agent). |
| `{{TEST_IDS}}` | The IDs from this Job's frozen schema v2 criteria; there is no fixed business-ID list. |
| `{{JOB_ID}}` | UUID assigned by the trusted service. |
| `{{RELEASE_SUMMARY_PATH}}` | Isolated Ship output path; candidate and Runner evidence remain read-only. |

Prompt outputs (all relative to `{{WORKSPACE}}`):

| Artifact | Producer |
| --- | --- |
| `.factory/plan.md` | Design agent (`swhi-plan`) |
| `.factory/acceptance-criteria.json` | Design agent (`swhi-plan`) |
| `src/App.tsx`, `src/index.css` | Design UI, continued by Build in the same app source |
| `.factory/design-decisions.md` | Design agent (`swhi-design`) |
| `.factory/design-review.json` | Independent design reviewer (`swhi-review`) |
| `src/**`, `tests/**`, `app.manifest.json` | Build agent (`swhi-build`) |
| `.factory/build-report.json` | Build agent self-report; trusted runner report is authoritative |
| `.factory/code-review.json` | Independent code reviewer (`swhi-review`) |
| `qa-report-chromium.json`, `qa-report-webkit.json` + screenshots | Trusted Playwright Runner executing frozen criteria |
| `visual-report.json` | Separate read-only visual reviewer (`swhi-review`) |
| `ship/release-summary.md` | Ship agent writes in isolated DSH home; Runner copies the summary as evidence |

`.factory/hidden` and the hidden test root are outside the workspace and must never be mounted into
an agent session. Do not substitute `{{ARTIFACT_DIR}}` for an agent-writable path.

### Job context required by review evidence

The Runner gives each independent review a read-only input directory containing
`.factory/job-context.json`. Before starting a review session, it writes at least:

```json
{
  "jobId": "<uuid>",
  "stage": "design",
  "attempt": 1,
  "appId": "factory.generated.<id>",
  "version": "1.0.0",
  "officialOrigin": "https://...",
  "previewOrigin": "https://...",
  "inputs": {
    "requirementSha256": "<64 hex>",
    "templateSha256": "<64 hex or null>",
    "sourceSha256": "<64 hex or null>",
    "manifestSha256": "<64 hex or null>",
    "artifactSha256": "<64 hex or null>"
  }
}
```

The evidence schemas in `packages/app-factory-contracts/src/evidence.ts` require real `jobId`,
`stage`, `attempt`, and input digests; the prompts forbid fabricating them. If the context is missing,
the reviewer must finish `BLOCKED` without writing a passing report.

### Environment expectations

- Root monorepo / preset preparation: Node 22 (`>=22.12.0` for Vite 8) and npm on `PATH`.
- SDK Runner: Node 24 as pinned by `infra/app-factory/`; the DSH preset is loaded read-only.
- Generated app workspace: the prepared template's `node_modules` is already present; no network or
  install at job time. `npm test`, `npm run typecheck`, and `npm run build` must work offline.
- Template build contract: Vite `base: './'`, output `dist/index.html` + `dist/assets/*`.
- The generated manifest is a declaration; the trusted publisher freezes the final release Manifest,
  binds its digest, and writes the Catalog. Agents must never publish or install.

## Local verification

From the repository root:

```bash
node scripts/app-factory-prepare-template.mjs --install
cd services/app-factory/engineering/templates/app-template
npm test
npm run build
```

`dist/index.html` must exist after the build. The vendor tree, `node_modules`, and `dist` are not
committed. Ship reads the candidate and evidence after QA and does not execute commands or mutate
the candidate. See [`NOTICE.md`](NOTICE.md), [`upstream/integration-map.md`](upstream/integration-map.md),
and [`upstream.lock.json`](upstream.lock.json) for provenance.
