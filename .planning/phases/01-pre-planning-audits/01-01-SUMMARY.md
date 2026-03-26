---
phase: 01-pre-planning-audits
plan: 01
subsystem: infra
tags: [lambda, node20, audit, layer, sdk-v2, sharp, odoo-await]

# Dependency graph
requires: []
provides:
  - Lambda layer package Node 20 compatibility table (AUDIT-01) with verdicts for all 20 packages
  - Per-Lambda quality assessment (AUDIT-06) with risk ratings for all 16 in-scope Lambdas
affects:
  - Phase 3 LAYER-01/LAYER-02 — sharp install script blocker and odoo-await confirmation gates layer rebuild
  - Phase 3-5 Lambda migration — risk ratings inform migration order (HIGH first)

# Tech tracking
tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/phases/01-pre-planning-audits/AUDIT-01-layer-packages.md
    - .planning/phases/01-pre-planning-audits/AUDIT-06-lambda-quality.md
  modified: []

key-decisions:
  - "sharp install script blocker: --target=10.15.0 targets Node 14 binary — must update to Node 20 LTS target before layer rebuild"
  - "odoo-await flagged for developer confirmation: actively used in emailProcessorFunction invoicingSending.js path"
  - "aws-serverless-express and @nlbridge/express flagged for developer confirmation before drop — only used by excluded aiChatSupportResolver"
  - "abort-controller confirmed dead weight on Node 20 — safe to remove, no in-scope Lambda imports it directly"
  - "moment and moment-timezone retained for v1 per D-09 — migrating to dayjs would violate logic freeze"
  - "15 of 16 Lambdas have aws-sdk v2 import — universal first step for every Lambda migration"
  - "S3Trigger4e8e3618 is doubly blocked: sdk v2 AND sharp must be rebuilt for Node 20 before it can be tested"

patterns-established:
  - "Audit format: summary paragraph highlighting riskiest items + structured tables with text-only issue descriptions (no code snippets)"

requirements-completed: [AUDIT-01, AUDIT-06]

# Metrics
duration: 4min
completed: 2026-03-26
---

# Phase 01 Plan 01: Lambda Layer and Quality Audit Summary

**Node 20 compatibility table for all 20 layer packages and risk-rated quality assessment for all 16 in-scope Lambdas, with sharp install script blocker and universal SDK v2 import blocker both identified**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-26T02:43:15Z
- **Completed:** 2026-03-26T02:47:10Z
- **Tasks:** 2
- **Files modified:** 2 (both created)

## Accomplishments

- Produced AUDIT-01 with a verdict for all 20 layer packages (16 dependencies + 1 devDependency + 3 AWS SDK v3 packages already confirmed compatible) — identified 2 hard blockers (sharp install script, engine field), 3 FLAGs requiring developer confirmation (odoo-await, aws-serverless-express, @nlbridge/express), 1 safe removal (abort-controller), and 2 deprecated-but-retained packages (moment, moment-timezone)
- Produced AUDIT-06 with risk ratings for all 16 in-scope Lambdas — 4 HIGH, 7 MEDIUM, 5 LOW — and confirmed the universal blocker: 15 of 16 Lambdas import aws-sdk v2
- Cross-referenced the sharp blocker in both documents: AUDIT-01 documents the layer install script issue and AUDIT-06 flags S3Trigger4e8e3618 as doubly blocked (sdk v2 + sharp rebuild dependency)

## Task Commits

Each task was committed atomically:

1. **Task 1: Create AUDIT-01 Lambda Layer Package Compatibility Table** - `90e4e9d` (feat)
2. **Task 2: Create AUDIT-06 Per-Lambda Quality Assessment** - `b2b9998` (feat)

## Files Created/Modified

- `.planning/phases/01-pre-planning-audits/AUDIT-01-layer-packages.md` — Lambda layer package Node 20 compatibility table: 20 packages assessed with verdicts (Compatible, Verify, FLAG, Replace), layer configuration blockers section, status summary counts
- `.planning/phases/01-pre-planning-audits/AUDIT-06-lambda-quality.md` — Per-Lambda quality assessment: 16 Lambda rows with AWS SDK v2 import status, SSM pattern, special packages, migration blockers (text-only), risk rating; risk summary table; universal migration actions; migration order recommendation

## Decisions Made

- sharp install script must be updated to Node 20 LTS target (`--target=20.11.0` or latest 20.x LTS) before the layer can be rebuilt — this is a hard Phase 3 dependency
- odoo-await cannot be dropped without developer confirmation because it is actively imported in `emailProcessorFunction/src/logic/invoicingSending.js`
- aws-serverless-express and @nlbridge/express are safe candidates for removal (only used by excluded Lambda), but developer must confirm before dropping
- abort-controller is safe to remove — native since Node 18, no in-scope Lambda imports it directly
- Migration order should front-load HIGH-risk Lambdas, with S3Trigger4e8e3618 last among HIGH because it requires the sharp rebuild to complete first

## Deviations from Plan

None — plan executed exactly as written. Both audit files follow D-01/D-02/D-03 format (separate files, phase directory, structured tables with summary paragraph, text-only issue descriptions per D-05).

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required. These are analysis documents only.

## Known Stubs

None — these are audit documents, not code. No placeholder data or wired components.

## Next Phase Readiness

- AUDIT-01 gates Phase 3 LAYER-01/LAYER-02: all 20 packages have verdicts; developer must confirm 3 FLAGs before layer rebuild begins
- AUDIT-06 gates Phase 3-5 Lambda migration: risk ratings are established; migration order recommendation is provided
- The two blocking questions for Phase 3: (1) Is odoo-await needed? (2) Can aws-serverless-express and @nlbridge/express be dropped?

---
*Phase: 01-pre-planning-audits*
*Completed: 2026-03-26*
