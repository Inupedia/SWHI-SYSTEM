---
name: swhi-plan
description: Use in the Design phase of the SWHI App Factory pipeline when a frozen application requirement must become a traceable implementation plan, frozen product semantics, and machine-checkable acceptance criteria before any prototype or source code is written. Use when a generated app needs requirement traceability, CAL/UI acceptance IDs, or a design-gate-ready plan.md plus acceptance-criteria.json.
---

# swhi-plan — frozen requirement → traceable plan

This skill belongs to the **Design** phase of the SWHI Design → Build → Ship pipeline. It turns the
host-frozen requirement into two contracts that downstream phases must obey: `plan.md` (human
review) and `acceptance-criteria.json` (machine-readable). It writes no application source code and
no prototype; `swhi-design` owns those.

## Inputs

- The **frozen requirement** and optional refinement feedback. They are host-owned: never rewrite,
  paraphrase away, or "improve" them. Quote the requirement in the plan verbatim.
- `.factory/job-context.json` if present: job id, stage, attempt, app id, version, origins, and the
  input digests the review evidence must bind to.
- The real template inventory under the workspace (`package.json`, `tsconfig.json`, `vite.config.ts`,
  `src/`, `tests/`, `app.manifest.json`) and the public exports of `@swhi/system-ui`.
- `docs/app-factory/acceptance.md` (CAL-01..24, UI-01..14), `docs/app-factory/engineering.md`, and
  `packages/app-factory-contracts/src/evidence.ts` (schemas), when a read-only preset snapshot is
  mounted.

## Outputs (exact paths)

1. `.factory/plan.md`
2. `.factory/acceptance-criteria.json`

Write only inside `.factory/`. Never edit `src/`, `tests/`, `app.manifest.json`, `package.json`, the
template, or anything under `.factory/hidden`.

## plan.md required structure

Use these headings in order. Keep it dense and testable; no marketing prose.

1. **Requirement traceability**
   - Verbatim requirement block and feedback block (or "none").
   - Requirement IDs (`REQ-01`, `REQ-02`, …) assigned to each distinct user-visible obligation,
     including theme, keyboard, history, copy, and window behavior.
   - Non-goals and explicit assumptions. Assumptions are allowed; unanswered questions to the user
     are not. Pick the conservative interpretation and record it.
2. **Product behavior**
   - User flows: first launch, calculate, error, mode switch (standard/scientific), history,
     copy result, clear history, reopen, resize, theme change.
   - States and transitions: idle → editing → evaluated → error; what survives each transition.
   - Empty, loading, error, and disabled behavior. No dead ends.
3. **Frozen semantics**
   - Percent: `50%` evaluates to `0.5`; `%` is a unary /100 operator; define precedence, behavior in
     `100+10%`, nested percent, and repeated percent explicitly.
   - Angle mode: DEG vs RAD storage, conversion point, display of the active mode, and switch
     behavior without losing the current expression.
   - Numeric model: round only for display, never for stored results; absolute or relative tolerance
     of at least `1e-10` for scientific assertions; decimal display/format rules; `0.1+0.2` must
     display `0.3`.
   - Errors: divide by zero, `sqrt` of negative, `log`/`ln` non-positive, missing/extra closing
     parenthesis, unknown characters, expression too long, and post-error recovery. Each error is
     bounded, plain text, non-crashing, and never evaluated as code.
   - Operator grammar: unary minus, implicit multiplication policy, exponent associativity, and what
     Enter/`=` does to the current expression. One unambiguous grammar.
   - History: what is stored (expression, display result, angle mode, timestamp), order (newest
     first or last), cap/eviction, and the origin-scoped storage key.
4. **Architecture**
   - Pure TypeScript evaluation pipeline separate from React (`tokenize → parse/shunting-yard →
     evaluate → format`); no DOM or storage access in the core.
   - UI composition from `@swhi/system-ui` public entries only; list the concrete components to use
     and the semantic tokens/classes for layout, surfaces, text, focus, and state colors.
   - Layout: minimum supported window (px), standard/scientific arrangement, history placement at
     minimum width, overflow behavior, and focus order. Use the real template/`AppWindowConfig`
     limits; minimum width must be at least 320 and is expected to be ~480 or above.
   - Persistence: origin-scoped `localStorage`, schema version, validation on read, corrupted-data
     recovery, and no authentication/session material.
   - SDK/theme bootstrap owned by the template: `createWorkspaceClient`, `bindWorkspaceTheme` +
     `shadcnAdapter`, `app.ready`, window title, navigation route, cleanup. Plan only; do not edit.
5. **Acceptance criteria mapping**
   - A table with one row per acceptance ID: ID | statement | evidence method | requirement refs |
     tolerance. Cover **CAL-01..CAL-24** and **UI-01..UI-14**; if the frozen requirement genuinely
     excludes an item, write the row with a defensible "not applicable" statement instead of
     silently dropping it.
   - Evidence methods must name what will actually be observed (role + accessible name, key events,
     displayed text, persisted storage after reopen, screenshot matrix, static scan). "Test it" is
     not an evidence method.
6. **Implementation plan**
   - Ordered, small build steps with the risk each retires. Put pure evaluator + unit tests first,
     then UI wiring, then persistence/clipboard/keyboard, then theme/window polish.
   - TDD/risk split: which tests are written before which implementation, and which risks need a
     browser check instead of a unit test.
   - Dependencies: none added. If a proposed behavior seems to need a new library or a new
     `@swhi/system-ui` component, mark it as a platform-contribution dependency, not a build step.
7. **Risks and open verification**
   - Top risks, owner (Build or QA), and the check that retires each. Include clipboard user-gesture,
     WebKit differences, focus trapping, theme revision changes, minimum-window overflow, and
     origin-scoped history isolation.

## acceptance-criteria.json contract

Must validate against `AcceptanceCriteriaSchema`:

```json
{
  "schemaVersion": 1,
  "criteria": [
    {
      "id": "CAL-01",
      "statement": "Entering 2+3 and pressing Enter displays 5.",
      "evidenceMethod": "Browser test: press buttons by accessible name 2, +, 3, =; read result region.",
      "requirementRefs": ["REQ-01", "CAL-01"],
      "tolerance": "exact display text"
    }
  ]
}
```

Rules:

- `id` must match `^[A-Z]{3}-\d{2}$`; use the host acceptance IDs (`CAL-01`, `UI-01`) not new
  prefixes. If the host supplies extra IDs, keep their exact spelling.
- `statement` ≤ 400 chars, single observable assertion.
- `evidenceMethod` ≤ 200 chars and names the observation technique (browser role/name, keypress,
  storage read, static scan, screenshot).
- `requirementRefs` has at least one entry; reference the requirement IDs from `plan.md`.
- `criteria` has 1–120 entries. Do not generate fake passing results; this file is a plan, not
  evidence.
- The file must parse as strict JSON (no comments, no trailing commas).

## Checklist before finishing

- [ ] Requirement text and feedback appear verbatim; no obligation was dropped.
- [ ] Every CAL/UI ID is mapped, with a real evidence method and tolerance where numeric.
- [ ] Percent, DEG/RAD, errors, precision/display, operator grammar, and history are frozen.
- [ ] Minimum window width and history placement are concrete numbers, not "responsive".
- [ ] Architecture keeps evaluation pure and uses only public `@swhi/system-ui` entries.
- [ ] Acceptance JSON parses and obeys the schema; no hidden-test assumptions.
- [ ] No application source, dependency, or manifest change was made.
- [ ] Finish with a concise summary listing output paths and decisions/assumptions.

## References

- `docs/app-factory/acceptance.md` §2–§3 — CAL/UI matrices and tolerances.
- `docs/app-factory/engineering.md` §1–§2 — phase ownership and gate evidence.
- `packages/app-factory-contracts/src/evidence.ts` — `AcceptanceCriteriaSchema`.
- `packages/system-contracts/src/app.ts` — `AppManifestSchema`, `AppWindowConfigSchema`.
- Method lineage (concepts only, no upstream files copied): BMAD analyst/PM/architect traceability,
  GitHub Spec Kit requirement-to-acceptance tracking. See `engineering/upstream.lock.json`.
