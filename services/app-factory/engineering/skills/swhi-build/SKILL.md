---
name: swhi-build
description: Use in the Build phase of the SWHI App Factory pipeline when an approved plan, acceptance criteria, and prototype must become the real React/Vite application in src/ with pure TypeScript logic, unit tests in tests/, and a replacement app.manifest.json. Use when implementing the generated app from the empty SWHI template without adding third-party UI libraries and without touching trusted tests.
---

# swhi-build — implement the approved design inside the template

This skill is the whole **Build** phase. Input is a design-gate-ready plan and prototype; output is
the real application under `src/`, tests under `tests/`, and a replacement `app.manifest.json`.
The trusted verifier builds `dist` and runs hidden acceptance separately; this skill never decides a
gate.

## Before writing code

1. Read `.factory/plan.md`, `.factory/acceptance-criteria.json`, `.factory/prototype/index.html`, the
   template README, and the real public entries of `@swhi/system-ui` / `@swhi/system-sdk`.
2. Read `.factory/job-context.json` for the allocated `appId`, `version`, official origin, and any
   template/source digests. Never invent an app id, version, origin, or entry path.
3. Confirm the template's `src/hooks/useWorkspaceSession.ts` already owns SDK connect, first theme
   binding, `app.ready`, window title, navigation route, standalone fallback, and cleanup. Extend or
   consume it; do not remove those responsibilities.
4. Restate the risky behaviors you will test first. If feedback exists, diff the existing behavior
   against the new request before changing anything.

## Implementation rules

### Dependencies and imports

- No new third-party UI, state, math, charting, icon, or animation libraries. Do not modify the
  `dependencies`/`devDependencies` sections of `package.json`, do not run an install, and do not add a
  CDN import.
- Import controls only from the public `@swhi/system-ui` entries (`Button`, `SegmentedControl`,
  `ScrollArea`, `Kbd`, `Tooltip`, `EmptyState`, `Badge`, `Field`, `Label`, `Separator`, etc.). Never
  import `@radix-ui/*`, `lucide-react`, `class-variance-authority`, `motion`, or internal
  `system-ui/src/ui/*` paths directly.
- Use semantic theme classes/tokens. No hard-coded hex colors, no redefined `--swhi-*` scope, no
  copied platform controls.

### Business logic

- Put evaluation in pure TypeScript modules under `src/lib/` or `src/domain/`: tokenizer, parser /
  precedence handling, evaluator, formatter, history record model. They take values, return values,
  never touch React, DOM, storage, clipboard, or `window`.
- Use a real parser or explicit shunting-yard; never `eval`, `new Function`, `Function(...)`, string
  timers, dynamic `import()` of user input, or any interpreter of the entered string. Invalid input
  returns a typed `Result`/error union, not a thrown uncontrolled exception.
- Percent, DEG/RAD, precision, display rounding, and error semantics are exactly the frozen plan.
  Scientific functions use an absolute or relative tolerance of at least `1e-10` in tests.
- Keep units and state transitions explicit; do not let React state become the only source of truth
  for the evaluator.

### UI, keyboard, and accessibility

- Build the layout at the manifest's minimum width first, then the default and expanded sizes. No
  clipped controls, overlap, horizontal overflow, or unreachable history.
- Every control is a real `button` (or `Button`) with an accessible name; digits are named by symbol,
  operators by their spoken name, scientific keys by their full name. Display/result is a labelled
  `output`/`status` region; error text uses `role="alert"` and plain text.
- Keyboard: digits, `+ - * / ( ) . % ^`, Enter/`=` evaluate, Backspace edits the tail, Escape/C
  clears, and scientific functions are reachable. Do not swallow host shortcuts; only handle keys
  while the calculator surface has focus (or a clearly documented global scope inside the iframe).
- Focus: visible `focus-visible` ring, logical order, initial focus, focus restoration after reset,
  and no `tabIndex > 0`. History actions and clear-history are keyboard reachable.
- Theme: light/dark/custom accent/font scale/material/reduced motion/high contrast must not require a
  reload or lose the current expression. Use `data-*` state hooks only for testability, not for
  styling hacks.
- Result copy uses the async Clipboard API on an explicit user gesture with a visible, accessible
  success/failure message. Read nothing from the clipboard; never write history/auth material to the
  clipboard.

### Persistence

- Store history in **origin-scoped** `localStorage` under a key namespaced by the allocated app id
  (for example `factory.generated.<id>:history:v1`). Preview and official origins are separate by
  origin; never share via `BroadcastChannel`, cookies, query strings, or the host.
- Persist only non-sensitive history data (expression, display result, angle mode, timestamp). Never
  persist session tokens, launch tickets, user identity, or arbitrary host data.
- Version the stored payload. On read: parse defensively, validate shape and bounds, cap entries and
  total size, and discard corrupted data without crashing. Clear-history must actually remove the
  key and update the UI. Reopening the app must restore the surviving entries in the specified
  order.

### Manifest

Replace the template placeholder in `app.manifest.json` exactly as instructed:

- `id` = the allocated `factory.generated.<id>`; `version` = the allocated semver.
- `entry` = the official gateway entry derived from the allocated official origin; `allowedOrigins`
  contains **only** that official origin. Never include the preview origin, wildcards, or the host
  origin.
- Keep `schemaVersion: 1`, `trustMode: "trusted_internal"`, `appearance.support: "full"`, minimum/
  default window values that match the design, `capabilities: ["theme:read", "window:title"]`, valid
  icon, category, `defaultRoute: "/"`, and `sdkVersion {min:1,max:1}`.
- Remove every template `_TODO` note. The manifest must parse against `AppManifestSchema` and the
  entry origin must appear in `allowedOrigins`.

### Testing (TDD where it retires risk)

- Write or update unit tests under `tests/` with Vitest. Cover the pure evaluator table (CAL-01..CAL-
  24 where unit-testable), precedence, unary minus, nested parentheses, percent, DEG/RAD, scientific
  domain errors, `0.1+0.2` display, invalid characters, unbalanced parentheses, recovery after error,
  history serialization/corruption/cap, and the storage key namespace.
- Add React/component tests only when they add signal; browser-level behavior (clipboard user
  gesture, focus, themes, window sizes) is proven by QA, not by a mocked test. Do not skip or weaken
  a failing assertion to get green.
- Run `npm test`, `npm run typecheck` (advisory), and `npm run build` inside the workspace. Never run
  hidden acceptance tests and never read `.factory/hidden`.

## TDD and risk splitting

Order work to retire risk early:

1. Frozen semantics → pure tokenizer/parser/evaluator with failing tests first, then implementation.
2. Storage schema + corruption tests before UI wiring.
3. Minimal working UI: display, keypad, keyboard, error state.
4. Mode switch, scientific keys, history, copy.
5. Theme/window/focus polish and accessibility pass.

If a behavior is high-risk and hard to unit test (clipboard in iframe, WebKit key handling, minimum
window overflow), keep it small, make it observable via roles/names/test ids, and hand a precise
verification recipe to `swhi-qa`. Do not simulate a browser in a unit test and call it accepted.

## Build report

Write `.factory/build-report.json` as a self-report, valid against `BuildReportSchema`:
`schemaVersion: 1`, `success`, `toolchain {node,vite,packageManager}`, `sourceSha256` (hex SHA-256
of your declared source input), `distSha256`/`manifestSha256` when known, file/byte counts,
`durationMs`, `commands`, optional `logsRelativePath`, and `error` when failed. The trusted runner's
build report remains authoritative; mark self-reported values and never invent hashes.

## Checklist before finishing

- [ ] Plan/acceptance behavior implemented; feedback addressed without regressions.
- [ ] Pure evaluator + unit tests green; no `eval`/`Function`/`dangerouslySetInnerHTML`.
- [ ] All controls named, keyboard path works, focus visible, error announced.
- [ ] Themes and window sizes handled with semantic tokens; state preserved across theme changes.
- [ ] History origin-scoped, validated, capped, clearable, and restored after reopen.
- [ ] Manifest id/version/entry/origins exact; no preview origin; no `_TODO` left.
- [ ] No dependency or `package.json` dependency change; no template/vendor edit.
- [ ] `npm test` and `npm run build` pass; `.factory/build-report.json` written.
- [ ] Hidden tests and `.factory/hidden` untouched; no gate claimed.
- [ ] Finish with a concise summary: implemented files, commands/results, deviations, risks.

## References

- `AGENTS.md` §2, §4 — package boundaries, no `eval`, no `dangerouslySetInnerHTML`.
- `services/app-factory/engineering/templates/app-template/README.md` — generation contract.
- `packages/system-ui/src/index.ts`, `src/styles/theme.css` — allowed controls and tokens.
- `packages/system-contracts/src/app.ts` — `AppManifestSchema`.
- `packages/app-factory-contracts/src/evidence.ts` — `BuildReportSchema`.
- `docs/app-factory/acceptance.md` §2–§3 — CAL/UI behavior.
- Method lineage (concepts only): Superpowers TDD/systematic debugging/verification-before-
  completion; BMAD implementation discipline. See `engineering/upstream.lock.json`.
