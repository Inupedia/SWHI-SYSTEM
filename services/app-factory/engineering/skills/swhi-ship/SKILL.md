---
name: swhi-ship
description: Review immutable App Factory release evidence and report missing or failed checks without modifying files or deciding publication.
---

# swhi-ship — report the candidate, do not change it

Ship is read-only. The Runner has already recorded the build, unit tests, static checks, browser QA, and visual review. The trusted service owns approval and publication.

Read the build, two browser QA, and visual review reports listed in the Ship prompt. Report missing reports, mismatched artifact digests, and failed checks in a brief final message. Use the exact failing criterion IDs when available.

The Runner renders the release summary from recorded evidence. Do not write files, rerun commands, inspect hidden tests, deploy, install, or claim a release decision.

Lineage: adapts Superpowers verification-before-completion; gate remains services/app-factory/src/verification/gates.ts. See engineering/upstream/integration-map.md.
