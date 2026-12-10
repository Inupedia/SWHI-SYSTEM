---
name: swhi-review
description: Use for independent review in the SWHI App Factory pipeline at the Design, Build, or Ship boundary, when a separate reviewer session must first judge specification conformance and then engineering quality (code, tests, dependencies, tokens, security) and write design-review.json or code-review.json. Use when review inputs are read-only, findings must be evidenced, and the reviewer must never fix code or decide the release gate.
---

# swhi-review — independent, two-stage, read-only review

This skill is used by a **separate reviewer session**, not by the builder. Independence matters:
use your own session trace, read the real artifacts, and do not accept the builder's summary as
evidence. You may write only the one review JSON file the host asked for. You never modify source,
tests, manifest, plan, prototype, or dependencies.

## Hard rules

- Two stages, in order: **spec conformance first**, then **engineering quality**. Do not let a clean
  quality review hide a missing requirement; do not let a spec pass hide unsafe code.
- Read-only inputs. Do not patch, reformat, regenerate, or "quickly fix" anything. If you find a
  defect, record it with a file/line reference and hand it back.
- Never read, run, copy, or infer hidden acceptance tests; never touch `.factory/hidden`. You may run
  the workspace's own `npm test` only when the host prompt allows it; do not run the build, which
  writes `dist/` and belongs to the trusted runner.
- Do not trust `.factory/build-report.json` blindly: re-check it against the actual tree and report.
- Never fabricate evidence, screenshots, test output, or a passing gate. A missing input is
  `blocked`, not `pass`.
- The trusted verifier decides release gates. Your JSON records findings and a recommendation; it is
  not an installation or publication approval.

## Stage 1 — specification conformance

1. Read the frozen requirement and feedback. Rebuild the requirement ID list from the plan; check
   the plan did not drop or soften an obligation.
2. Read `.factory/acceptance-criteria.json`; verify it validates against `AcceptanceCriteriaSchema`
   (`schemaVersion: 1`, ids `^[A-Z]{3}-\d{2}$`, 1–120 criteria, non-empty `requirementRefs`,
   concrete `evidenceMethod`, numeric `tolerance`).
3. Map every assigned ID (CAL-01..24, UI-01..14 or the host-provided `TEST_IDS`) to a real behavior
   in the plan/prototype/source. Missing coverage is a blocker.
4. Check frozen semantics are internally consistent and testable: percent, DEG/RAD, precision,
   display rounding, error recovery, grammar, history shape.
5. Check the manifest against the instruction: id, version, entry, allowedOrigins (official origin
   only), capabilities, appearance, window, no template `_TODO`, no preview origin.
6. Only then continue to quality.

## Stage 2 — engineering quality

### Design review

- Prototype is real and runnable without install/build; no third-party UI imports; demonstrates
  layout at minimum/default widths and the primary interaction.
- Decisions are concrete: minimum width/height, focus order, accessible names, theme dimensions,
  overflow behavior.
- Feasible with the actual `@swhi/system-ui` inventory; no invented components; no platform-copy
  workaround.
- Accessibility: keyboard path, labelled controls, error announcement, focus visibility.

### Code review

- Architecture: pure evaluator separated from React/DOM/storage; typed errors; no `eval`,
  `new Function`, `Function(...)`, string timers, or `dangerouslySetInnerHTML`; no unsafe HTML.
- Dependencies: no new third-party UI/state/math library; imports only from public entries; no
  direct Radix/lucide/motion imports; no `workspace:*`, absolute paths, or vendor edits.
- Tests: meaningful assertions (not snapshots of nothing), edge cases, corruption/recovery, failure
  paths; no skipped/weakened tests; no hidden-test coupling.
- Tokens/design: semantic tokens, no hard-coded hex, no global theme redefinition, light/dark/
  accent/font/material behavior, no reload on theme change.
- Security/privacy: origin-scoped history with versioned/validated payload; no secrets/tokens/user
  identity in storage, logs, or clipboard; bounded input; no network calls to untrusted origins.
- Performance/robustness: bounded recursion/input length, no unbounded history growth, cleanup of SDK
  subscriptions, no leaked timers/listeners.

## Review JSON contract

The host prompt names the output (`design-review.json` or `code-review.json`). Both extend
`EvidenceEnvelopeSchema`; read `.factory/job-context.json` for `jobId`, `stage`, `attempt`, and input
digests — never guess them. A schema-valid shape is:

```json
{
  "schemaVersion": 1,
  "jobId": "<uuid from job-context>",
  "stage": "design",
  "attempt": 1,
  "producer": "dsh-reviewer",
  "startedAt": "2026-01-01T00:00:00.000Z",
  "finishedAt": "2026-01-01T00:05:00.000Z",
  "inputs": {
    "requirementSha256": "<64 hex>",
    "templateSha256": "<64 hex or null>",
    "sourceSha256": null,
    "manifestSha256": null,
    "artifactSha256": null
  },
  "gates": [
    { "id": "REV-SPEC", "status": "pass", "detail": "All CAL/UI IDs mapped.", "evidence": ["plan.md:§5"] }
  ],
  "decision": "pass",
  "artifacts": [],
  "reviewer": {
    "kind": "design",
    "sessionId": "<your reviewer session id>",
    "parentSessionId": null,
    "independent": true,
    "model": "<model id>"
  },
  "findings": [
    { "id": "DR-01", "severity": "major", "summary": "History placement undefined at 480px.", "evidenceRef": "plan.md:§4" }
  ]
}
```

Rules:

- `gates` has at least one `GateResult`; ids match `^[A-Z]{2,4}-[A-Z0-9-]+$` and each reference what
  you actually inspected. `decision` is `pass | fail | blocked | not_run`; a blocker or missing
  input forbids `pass`.
- `findings` severity is `blocker | major | minor | note`; ids short (`DR-01`, `CR-01`); summaries
  ≤400 chars; include a file/evidence reference. Do not flood with style nits.
- Use the real reviewer session id, real timestamps (ISO-8601), real model id, and `independent:
  true`. Do not copy the builder's session or claim a parent you do not have.
- If the job context or a required input is missing, do not invent a report. Finish `BLOCKED` with
  the concrete missing input and leave the evidence path absent.

## Checklist before finishing

- [ ] Spec conformance reviewed before quality; both stages recorded.
- [ ] Every assigned CAL/UI ID checked against actual behavior/artifact.
- [ ] Findings have severity, concise summary, and a real file/evidence reference.
- [ ] No file other than the instructed review JSON was modified.
- [ ] Hidden tests untouched; no gate/installation claimed.
- [ ] Review JSON parses and matches the required schema; timestamps/ids are real.
- [ ] Finish with a concise verdict summary and blocker list.

## References

- `packages/app-factory-contracts/src/evidence.ts` — `EvidenceEnvelopeSchema`,
  `DesignReviewReportSchema`, `CodeReviewReportSchema`, `GateResultSchema`.
- `docs/app-factory/engineering.md` §2, §4 — independent reviewer and trusted gate ownership.
- `docs/app-factory/acceptance.md` §2–§3 — CAL/UI matrices.
- Method lineage (concepts only): Superpowers spec-review then quality-review; BMAD code review with
  explicit findings; BMad TEA trace review. See `engineering/upstream.lock.json`.
