---
name: swhi-ship
description: Use in the Ship phase of the SWHI App Factory pipeline when the candidate must be assembled into a release evidence package and checklist: local test/build verification, artifact and digest inventory, review/QA/visual evidence consistency, and a release summary for the trusted publisher. Use when the agent must run local commands and summarize without deploying, installing, or claiming any gate decision.
---

# swhi-ship — assemble release evidence, never decide the gate

This skill closes the **Ship** phase. It verifies that the candidate is internally consistent and
that every required report exists, then writes a release summary for the trusted verifier and
publisher. It does not publish, deploy, install, roll back, or uninstall, and it does not claim
approval.

## Authority boundary

- The trusted verifier runs static checks, builds `dist`, and executes hidden acceptance. The
  trusted publisher decides activation and installation. This skill is a **preflight and evidence
  assembler**.
- A report written by the builder, reviewer, QA, or this skill never becomes the gate decision.
  Do not mark a release "approved", "installed", "live", or "shipped".
- Do not modify business source, tests, manifest, plan, criteria, or another role's report to make
  the package look complete. If evidence is missing or inconsistent, return the work to Build/Design
  or report `BLOCKED`.

## Preflight checks

1. **Inputs exist and parse.** Plan, acceptance criteria, manifest, build report, code review, design
   review (if Design was reviewed), QA report, visual report, screenshots. Validate JSON shape and
   required fields; note absent artifacts instead of inventing them.
2. **Candidate identity.** `app.manifest.json` id/version match the Runner-allocated app id and
   version; `entry` and `allowedOrigins` use the allocated official origin only; no preview origin,
   wildcard, `_TODO`, or placeholder id/version remains.
3. **Source/artifact consistency.** `sourceSha256`, `manifestSha256`, `distSha256`, `artifactSha256`
   in reports agree with the actual tree/manifest/dist where visible. Input digests in review
   evidence match `.factory/job-context.json`. Any mismatch is a blocker, not a warning.
4. **Commands.** Run the workspace's local commands yourself and record exact commands, exit codes,
   and outcome:
   - `npm test` (unit tests),
   - `npm run typecheck` (advisory if the template/vendor type surface is known to be loose; record
     the real result),
   - `npm run build` (must produce `dist/index.html` and assets).
   Do not run `npm install`, `pnpm add`, or hidden tests. Do not fix failures silently; summarize
   them and hand back with the failing command and log excerpt.
5. **Dependency and security audit.** Confirm no dependency was added, no direct Radix/lucide/motion
   import, no `eval`/`Function`/`dangerouslySetInnerHTML`, no secrets/tokens in source or storage,
   and history is origin-scoped and bounded. A failure here is a blocker.
6. **Evidence integrity.** QA report counts match its results; screenshots exist; visual report names
   only screenshots the reviewer actually viewed and has a verdict; review findings have severities
   and references. A visual report that claims no viewed screenshots is invalid.
7. **Gate ownership.** Report status as `NOT RUN` if the trusted verifier has not yet run; never copy
   a reviewer's "pass" into your own decision.

## Release summary output

Write `.factory/release-summary.md` containing:

- Candidate identity: app id, version, official origin, preview origin, timestamp.
- Artifact inventory with SHA-256 (source, manifest, dist, artifact) and where each came from.
- Command results table: command | exit code | duration | key output path.
- Evidence table: artifact | producer | schema valid? | status (`PASS`/`FAIL`/`BLOCKED`/`NOT RUN`) |
  blocking findings.
- Open blockers and exact return route (Design for spec changes, Build for functional/code fixes,
  QA/visual for evidence gaps).
- A one-paragraph verdict statement that explicitly says the trusted verifier/publisher owns the
  decision. Never say installed or approved.

Do **not** write `release-report.json`; the trusted service produces it.

## Checklist before finishing

- [ ] All required reports present, parseable, and internally consistent.
- [ ] Manifest identity/origins exact; template placeholder removed; preview origin absent.
- [ ] Local test/build/typecheck commands run and their real results recorded.
- [ ] No dependency, security, or storage-boundary violation.
- [ ] QA/visual evidence real and matching (viewed screenshots, counts, digests).
- [ ] `.factory/release-summary.md` written with blockers and return route.
- [ ] No deployment/installation/publication action taken; no gate claimed.
- [ ] Hidden tests and `.factory/hidden` untouched.
- [ ] Finish with a concise summary of what passed, what is blocked, and what the verifier must run.

## References

- `docs/app-factory/engineering.md` §2 — Ship evidence, producer, and gate ownership.
- `docs/app-factory/architecture.md` §6 — manifest freeze, publisher, install/rollback boundaries.
- `docs/app-factory/v1-implementation-contract.md` §6–§7 — Runner and artifact layout.
- `packages/app-factory-contracts/src/evidence.ts` — `ReleaseReportSchema`, report schemas.
- `docs/app-factory/acceptance.md` §2–§5 — required evidence and failure injection.
- Method lineage: SWHI-specific release discipline; no upstream release script or publisher is
  copied or executed. See `engineering/upstream.lock.json`.
