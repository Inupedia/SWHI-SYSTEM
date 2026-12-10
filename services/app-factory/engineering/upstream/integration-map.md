# App Factory workflow lineage and integration map

Fixed upstream revisions and their concrete effect on SWHI. No upstream files, templates, CLIs, scripts, or code are copied; copiedFiles remains empty. Methods are adapted to SWHI contracts and security boundaries.

| Pinned method | Local adaptation | Executable integration |
| --- | --- | --- |
| BMAD-METHOD 5b9138e610fb5f9d16e302b4be3f5f031f440864 | Analyst/PM decomposition, architecture constraints, UX state inventory | swhi-plan creates prioritized scenarios, explicit scope and REQ trace; swhi-design inventories states and checks actual public system-ui exports. |
| Superpowers 22f0b463e7a5e579904dd6211a520321035526f7 | Reproduce/trace/hypothesis/minimal fix; verify before claiming | swhi-build enforces the debugging loop and records exact verification commands; swhi-ship is read-only and summarizes trusted results. |
| gstack 746976e1d44a2f2c7ed774b7753bb05a03fc55d0 | Design craft framing and real-browser evidence | qa.ts runs frozen criteria in Chromium/WebKit and captures screenshots; visual.ts passes real images and request context to a separate read-only DSH session. |
| BMad TEA c54253c304c812c7e6ac8a313378a526b019c73d | Risk-based coverage, testability, coverage planning | swhi-plan records risk and REQ-to-test mapping; schema v2 bounds execution; QA records cases/counts; service validates coverage. |
| GitHub Spec Kit 37ab63b4bd3040d66dbdabfe212007500bf34b9d | Prioritized independent scenarios, assumptions, scope | swhi-plan creates P1/P2/P3 scenarios consumed by Reviewer, Builder, and QA. |

## End-to-end integration

1. Design authors request-specific browser criteria bound to Job ID and requirement SHA-256.
2. An independent Design Reviewer may add bounded criteria tied to existing REQ IDs.
3. Host validates, freezes, and hashes one canonical list. Build reads it read-only; Runner checks for mutation before and after model work.
4. Independent code review blocks release. Findings remain evidence and failures are never rewritten to pass.
5. Trusted QA executes every frozen criterion in Chromium and WebKit. Visual review has a separate read-only DSH home, must load swhi-review, and must view every real screenshot.
6. Ship reads the candidate; no source-changing rework runs after QA. A failure returns to Build and requires a fresh verification run.
7. Completion service verifies criteria digest/Job/requirement binding, every criterion against the exact built dist in both engines, and review/visual reports.
8. Child build/test processes receive a minimal allowlisted environment; Landlock fails closed when write roots are missing.

Pinned source links/licenses are in upstream.lock.json. These are workflow adaptations, not bundled upstream artifacts.
