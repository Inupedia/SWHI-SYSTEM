---
name: swhi-qa
description: Use in the Ship phase of the SWHI App Factory pipeline when acceptance must be proven in a real browser against the preview origin, covering CAL-01..24, keyboard and focus, accessible names, themes, and minimum/default/large window sizes. Use when a QA agent must design risk-based tests, run Chromium/WebKit, capture real screenshots and QA evidence, write qa-report.json, and never fabricate results.
---

# swhi-qa — risk-based, real-browser acceptance evidence

This skill is the Ship-phase acceptance producer. It runs the app in a real browser at the actual
preview origin. Unit tests are necessary but not sufficient; a mocked test or a screenshot that was
never taken is not evidence.

## Hard rules

- Use real Chromium/WebKit (Playwright or the host's isolated browser). A debug Vite/HMR URL is not
  the preview origin and cannot stand in for delivery reality.
- Never read, run, or copy hidden acceptance tests; never touch `.factory/hidden`. The trusted
  verifier owns hidden tests.
- Do not fabricate screenshots, browser versions, durations, pass counts, or accessibility results.
  If the browser cannot launch, report `BLOCKED` with the error and do not write a passing report.
- Do not install new test dependencies or modify application source/tests to make a check pass.
  Use the workspace's existing tooling and the trusted runner's browser.
- A skipped test is not a pass. Skips must be visible and explained.

## Risk-based test design

Rank before writing tests:

1. **Functional correctness** — precedence, parentheses, percent, DEG/RAD, scientific functions,
   domain errors, invalid input recovery, `0.1+0.2`. Highest severity: silent wrong result.
2. **Keyboard and focus** — typing does not leak to the host, Enter/Backspace/Escape work, focus is
   visible and ordered, accessible names resolve by role.
3. **Persistence** — history survives close/reopen, clear actually clears, preview vs official
   origin isolation, corrupt storage does not crash.
4. **Theme and window** — light/dark/custom accent/font scale/material/reduced motion/high contrast,
   and min/default/large window sizes without clipping or overlap.
5. **Clipboard** — copy runs on a real user gesture in the iframe; text matches the displayed result.
6. **Regression/robustness** — long expressions, rapid input, repeated evaluate, mode switch with
   state, error after error.

For each risk choose the cheapest observation that can fail: unit test (already done in Build),
browser role/name interaction, storage inspection, screenshot, or static scan. Do not duplicate the
same assertion at four layers.

## Required coverage (unless the host narrows the IDs)

Map the host's assigned test IDs to real steps. At minimum:

- **CAL-01..CAL-24**: `2+3=5`, `10−3=7`, `6×7=42`, `10÷4=2.5`, `2+3×4=14`, `(2+3)×4=20`,
  `0.1+0.2` displays `0.3`, `1÷0` error + recovery, `√144=12`, `2^10=1024`, DEG `sin(30)=0.5`,
  RAD `sin(π/2)=1`, `log(100)=2`, `ln(e)=1`, `√(-1)` domain error, `50%=0.5`, keyboard digits/
  operators/Enter, Backspace/clear, standard↔scientific state, history order/content, reopen
  restore, clear-history persistence, iframe copy, invalid-expression safety (no crash, no
  execution).
- **UI-01..UI-14**: real `system-ui` controls, dependency/manifest consistency, light/dark/custom
  accent/font/material/reduced-motion, window min/default/expanded, lifecycle, keyboard/focus/
  accessible names, control visuals, product clarity, and screenshots for independent visual review.
- **Keyboard**: use `page.keyboard` with the real focus target; assert the host window does not
  receive calculator keystrokes. Test Tab order and a visible focus ring.
- **Accessibility**: role + accessible name selectors, not CSS classes or coordinates. Check the
  result/status region has a name and errors are announced (`role="alert"`). Record the browser's
  accessibility snapshot or `getByRole` resolution where useful.
- **Themes**: switch through the real host/theme harness where available; otherwise the preview
  harness. Assert state survives theme change and the iframe is not reloaded. Capture light and dark
  at minimum, plus custom accent and large font if the harness allows.
- **Window sizes**: manifest minimum, default, and an expanded size; assert no horizontal overflow,
  no clipped buttons, no overlapping history/display, and that all controls remain reachable.
- **Clipboard**: trigger through a user click, read the clipboard with permission in the trusted
  context, compare exact text. Record the gesture path (Chromium and WebKit separately).

## Output: `.factory/qa-report.json`

Must validate against `QaReportSchema`:

```json
{
  "schemaVersion": 1,
  "engine": "chromium",
  "browserVersion": "real version",
  "viewport": { "width": 1280, "height": 800, "deviceScaleFactor": 1 },
  "origin": "https://preview.example.test",
  "version": "1.0.0",
  "artifactSha256": "<64 hex from job-context/artifact>",
  "startedAt": "2026-01-01T00:00:00.000Z",
  "finishedAt": "2026-01-01T00:10:00.000Z",
  "results": [
    {
      "id": "CAL-01",
      "title": "2+3 displays 5",
      "status": "pass",
      "durationMs": 120,
      "detail": "getByRole(button, name 2) + getByRole(button, name 加) + 3 + equals; result 5",
      "screenshot": "screenshots/qa/cal-01.png"
    }
  ],
  "passed": 24,
  "failed": 0,
  "skipped": 0,
  "screenshots": ["screenshots/qa/cal-01.png", "screenshots/qa/theme-dark.png"]
}
```

Rules:

- `origin` is exactly the preview origin, not the dev server; `version` is the allocated version;
  `artifactSha256` comes from job context or the frozen artifact manifest, never invented.
- `results` has 1–120 entries, ids ≤32 chars, status `pass|fail|skip`, duration ≥0. Include a
  screenshot only when the file really exists relative to the evidence root. Keep screenshots ≤60.
- `passed + failed + skipped` must equal `results.length` (mirror the counts, do not hand-wave).
- Capture real screenshots for light, dark, custom accent, large font, and min/default/large window
  layouts, and hand them to `visual-review`; do not claim the visual verdict yourself.
- If a test cannot run, mark it `skip` with the concrete reason and let the trusted verifier fail or
  block. Never convert a skip to pass.

## Checklist before finishing

- [ ] Test plan maps assigned CAL/UI IDs and keyboard/a11y/theme/window risks to real steps.
- [ ] Browser(s) launched against the real preview origin; versions recorded.
- [ ] Every result is observed, timed, and traceable; counts match.
- [ ] Screenshots are real files and are listed; no stock or re-used images.
- [ ] Accessibility checks use roles/names; focus is visible; errors announced.
- [ ] Themes tested without reload; state preserved; window sizes have no overflow.
- [ ] Hidden tests untouched; no source/test change; no installs.
- [ ] `.factory/qa-report.json` written and schema-checked; finish with a concise pass/fail summary.

## References

- `docs/app-factory/acceptance.md` §2–§3 — CAL-01..24 and UI-01..14 acceptance matrices.
- `docs/app-factory/engineering.md` §4 — trusted test/validate/preview expectations.
- `packages/app-factory-contracts/src/evidence.ts` — `QaReportSchema`.
- `docs/app-factory/v1-implementation-contract.md` §6–§7 — Runner/evidence boundaries.
- Method lineage (concepts only): gstack browse/qa-only browser evidence protocol; BMad TEA test
  design, coverage, and trace review. See `engineering/upstream.lock.json`.
