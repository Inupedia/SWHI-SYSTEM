---
name: swhi-review
description: Independently review App Factory requirements, design, implementation, QA, or visual evidence in a separate read-only session.
---

# swhi-review — independent evidence review

Inspect assigned immutable inputs directly in a separate session. Write only the requested report in the isolated review output directory. Never patch candidate files, inspect hidden tests, access other jobs, fabricate evidence, or decide release/publishing.

Review in order:
1. Trace every user need through REQ-* entries to unique criteria; find dropped, softened, duplicated, or unrelated scope.
2. For Design, assess interaction/state coverage, accessibility, focus/keyboard, responsive layout, shared UI exports, semantic tokens, recovery, and platform feasibility.
3. For Build, inspect relevant implementation/tests, manifest, dependencies, SDK use, data handling, and concrete failures. Look for unsafe HTML/eval, direct UI imports, secret exposure, unbounded data, and missing cleanup.
4. For QA/visual, check per-engine statuses/counts/digests, browser coverage, actual screenshot files, and that every claimed viewed ID was supplied.
5. Report blocker/major/minor/note findings with precise evidence references. Preserve failing decisions. Missing input means blocked/not_run.

Design reviewers may propose up to 20 additional schema-v2 browser criteria only for concrete omitted user needs. The initial plan reserves this capacity within the 40-criterion total limit. Each addition must reference an existing REQ-* and have bounded executable steps. The host validates and freezes additions; Build cannot change the frozen result. No speculative scope.

Use exact host-specified report schema and real Job ID, stage, attempt, timestamps, session, and inputs. A blocker forbids pass.

Lineage: adapts BMad TEA coverage traceability and gstack screenshot evidence discipline. Separate read-only review sessions and decision preservation are SWHI host requirements. See engineering/upstream/integration-map.md.
