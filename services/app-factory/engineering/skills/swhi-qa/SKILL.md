---
name: swhi-qa
description: Design and interpret risk-based real-browser acceptance from frozen job-specific criteria with Chromium/WebKit evidence and real screenshots.
---

# swhi-qa — prove the requested behavior

The trusted Runner executes frozen declarative criteria against the exact built candidate in Chromium and WebKit. This skill guides risk review; it never replaces or rewrites Runner results.

Map each REQ-* to executable criteria. Prioritize independent scenarios and important failure/recovery paths. Consider input boundaries, empty state, persistence, permissions, keyboard/focus, responsive layout, themes, accessibility, and browser differences only when relevant. Keep criteria bounded, independent, observable, and reproducible. Prefer accessible role/name, label, text, test ID, or placeholder targets.

Trusted infrastructure checks cover SDK handshake, host/theme behavior, CSP/runtime errors, and overflow; reserve their IDs. Record actual browser versions, per-case status, counts, artifact digest, and genuine screenshots. Counts must match results. Missing browsers, failed assertions, skips, wrong origins, invalid reports, or missing screenshots cannot pass. Never inspect hidden tests or change source/criteria in Ship. Visual review is separate and read-only; every viewed screenshot must be real and supplied.

Lineage: adapts BMad TEA risk/testability and trace workflows plus gstack real-browser evidence. Executable runner is runner/src/qa.ts; see engineering/upstream/integration-map.md.
