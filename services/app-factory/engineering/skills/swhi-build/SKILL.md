---
name: swhi-build
description: Implement the frozen App Factory specification and browser criteria in the existing React app, add useful tests, and verify the candidate.
---

# swhi-build — implement the frozen product

Read host requirement/feedback, job context, plan, design decisions, and the host-mounted frozen criteria. Confirm Job ID and requirement hash. Never inspect .factory/hidden.

Implement criteria in the existing src/ tree. Preserve SystemUIProvider and the platform SDK bootstrap, and use only public @swhi/system-ui exports and semantic tokens for UI chrome (zero hardcoded colours in CSS/UI JSX or raw Tailwind palette classes; pure `.ts` Canvas 2D / SVG game palettes are allowed; use AlertDialog for destructive actions, ToneBadge for status, and notify instead of raw sonner). No second prototype, new dependencies, direct UI-library imports, private paths, identity changes, unsafe HTML, eval, secret persistence, or unbounded state. Add focused Node-compatible Vitest assertions in tests/ for logic, transitions, malformed input, and recovery. Do not weaken tests to match a defect.

Use a reproduce → trace → hypothesis → smallest fix → rerun debugging loop. Capture a failing test or observation before fixing; change one cause at a time; verify the fix and nearby regressions. Before finishing, run `node .factory/verify.mjs --static` once and report exact commands and exit statuses. The trusted Runner runs isolated Vitest tests, Vite production build, and Chromium/WebKit acceptance; local success alone is not release approval.

The frozen criteria are read-only. Do not inspect hidden tests, fabricate results, or claim checks not run. Write only within the assigned job workspace.

Lineage: Superpowers systematic-debugging and verification-before-completion; see engineering/upstream/integration-map.md.
