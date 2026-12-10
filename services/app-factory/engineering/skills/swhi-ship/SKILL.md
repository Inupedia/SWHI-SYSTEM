---
name: swhi-ship
description: Cross-check immutable App Factory release evidence and write a factual candidate summary without changing source or deciding publication.
---

# swhi-ship — report the candidate, do not change it

Ship is read-only. Runner already built the candidate and produced deterministic unit, static, browser, and visual evidence. The service owns approval and publication.

Read only the assigned candidate/evidence and write only the requested Markdown summary to the isolated Ship output path. Never modify source, tests, manifest, criteria, screenshots, reports, dependencies, or artifacts. Never inspect hidden tests, deploy, publish, install, or claim approval.

Cross-check Job/app/version/origin/hash bindings; plan and frozen criteria trace; design/code reviews; build report; per-engine QA counts and digest; visual findings and viewed screenshot IDs; screenshot files; manifest identity/origins; dependencies and shared UI rules. Mark missing evidence NOT RUN, BLOCKED, or FAIL. Report exact commands and exit statuses only when present in Runner logs; do not rebuild or mutate the candidate.

Summary includes candidate identity, source/manifest/dist/report hashes and provenance, real command results, evidence producer/schema/status/blockers, exact return route, and a statement that the trusted service owns the release decision. Never say approved, installed, live, or published.

Lineage: adapts Superpowers verification-before-completion; gate remains services/app-factory/src/verification/gates.ts. See engineering/upstream/integration-map.md.
