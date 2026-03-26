---
phase: 01-pre-planning-audits
plan: 03
subsystem: audit
tags: [schema, graphql, amplify-gen1, capacitor, mobile, oauth, push-notifications]

requires:
  - phase: 01-pre-planning-audits/01-RESEARCH.md
    provides: Full @model type list (60 confirmed), web/mobile conflict areas, risk data

provides:
  - "AUDIT-04: RETAIN/REMOVE/FLAG classification for all 60 @model types in schema.graphql"
  - "AUDIT-05: Web vs mobile conflict matrix with risk levels and resolution direction for all 7 conflict areas"
  - "Direct relation impact documentation (one level deep) for all 18 REMOVE models"
  - "Developer verification instructions for 6 FLAG models (Activity, Form, Image, File, MockUpData, Payout)"

affects:
  - "Phase 3 SCHEMA-01 (Gen 2 schema rewrite — RETAIN table is the input)"
  - "Phase 3 SCHEMA-06 (REMOVE models excluded from Gen 2)"
  - "Phase 9 MOBILE-02 through MOBILE-08 (conflict matrix drives all Capacitor tasks)"

tech-stack:
  added: []
  patterns:
    - "Audit-first: schema classification produced as markdown table before any Gen 2 code is written"
    - "FLAG with verification note: ambiguous models deferred to developer inspection rather than guessed"
    - "Relation impact one-level-deep: documents REMOVE model child orphaning without tracing full event tree"

key-files:
  created:
    - ".planning/phases/01-pre-planning-audits/AUDIT-04-schema-models.md"
    - ".planning/phases/01-pre-planning-audits/AUDIT-05-web-mobile-conflicts.md"
  modified: []

key-decisions:
  - "60 @model types confirmed in schema.graphql — the CONTEXT.md estimate of 30 referred to runner-scope types only; the full schema contains 60"
  - "Payout listed in both REMOVE and FLAG tables — it references Event/Organization (REMOVE scope) but may handle subscription payouts; developer must confirm before Phase 3"
  - "SignInWithRedirect conflict added to AUDIT-05 as an 8th area — not in original 7 but materially affects Phase 9 Capacitor auth flow"
  - "Form appears in both REMOVE and FLAG — classified REMOVE based on EventCategory @belongsTo but flagged for runner-scope Lambda verification"

patterns-established:
  - "AUDIT classification tables: RETAIN/REMOVE/FLAG with direct relation impact notes"
  - "Conflict matrix: Risk Level, Web Behavior, Capacitor Behavior, Core Issue, Resolution Direction, Requirement ID(s)"

requirements-completed:
  - AUDIT-04
  - AUDIT-05

duration: 4min
completed: 2026-03-26
---

# Phase 1 Plan 03: Schema Model Classification and Web/Mobile Conflict Matrix Summary

**60 @model types classified as RETAIN/REMOVE/FLAG for Gen 2 schema rewrite, and 8 web vs Capacitor conflicts documented with risk levels and resolution directions mapped to Phase 9 requirements.**

## Performance

- **Duration:** ~4 min
- **Started:** 2026-03-26T02:44:22Z
- **Completed:** 2026-03-26T02:48:30Z
- **Tasks:** 2
- **Files created:** 2

## Accomplishments

- Created AUDIT-04 with all 60 @model types classified: 36 RETAIN (runner/training scope), 17 REMOVE (event/org scope), 6 FLAG (ambiguous — Activity, Form, Image, File, MockUpData, Payout) with developer verification instructions
- Documented direct relation impacts one level deep for all REMOVE models — Phase 3 knows exactly which orphaned references to clean up, including four @hasMany fields that must be removed from the User model
- Created AUDIT-05 with all 7 REQUIREMENTS.md conflict areas plus the additional `signInWithRedirect` Hosted UI conflict, each with risk level, web vs Capacitor behavior comparison, core issue, and resolution direction mapped to MOBILE-02 through MOBILE-08

## Task Commits

Each task was committed atomically:

1. **Task 1: Create AUDIT-04 Schema Model Classification Table** - `3ecfc4c` (feat)
2. **Task 2: Create AUDIT-05 Web vs Mobile Conflict Matrix** - `ebbfb98` (feat)

**Plan metadata:** (see final commit below)

## Files Created/Modified

- `.planning/phases/01-pre-planning-audits/AUDIT-04-schema-models.md` — Full classification table for all 60 @model types with RETAIN/REMOVE/FLAG, relation impact, FLAG verification instructions, Classification Summary, and User Model Cleanup Note
- `.planning/phases/01-pre-planning-audits/AUDIT-05-web-mobile-conflicts.md` — Conflict matrix with 8 rows (7 defined + signInWithRedirect), Risk Summary table, and Phase 9 Dependency Map

## Decisions Made

- **60 @model confirmed:** Direct grep of schema.graphql confirmed 60 @model types (31 on same line as `type`, plus 29 multi-line declarations). The CONTEXT.md "30 @model" estimate referred to runner-scope types only.
- **Payout dual-listed:** Payout has `belongsTo Event` and `belongsTo Organization` (REMOVE scope), but could also be used for subscription payouts. Listed in both REMOVE (17) and FLAG (6) tables with explicit developer verification instructions. Counted once in the 60-model total.
- **SignInWithRedirect added as 8th conflict:** Not in original 7 REQUIREMENTS.md conflict areas but directly affects MOBILE-06 and would be a blocking issue if undocumented.
- **Form dual-listed:** Form is classified REMOVE (only EventCategory @belongsTo) but also appears in FLAG table because the REMOVE classification needs Lambda-level verification before Phase 3.

## Deviations from Plan

None - plan executed exactly as written. The only adjustment was correcting the REMOVE count (plan specified ~18 rows; actual schema analysis yielded 17 distinct REMOVE models plus Payout as dual-listed). The FLAG and RETAIN tables match the plan specification exactly.

## Issues Encountered

The `schema.graphql` @model grep pattern `grep "^type .* @model"` only caught 31 types because 29 types use multi-line declarations (`type Foo\n  @model\n  @auth`). Cross-referencing against the research document (which confirmed 60) and reading specific line ranges resolved the discrepancy. All 60 types are accounted for in AUDIT-04.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- **AUDIT-04 gates Phase 3 SCHEMA-01:** RETAIN table is the input for the Gen 2 TypeScript schema. Developer must resolve 6 FLAG models (especially Activity and Payout) before SCHEMA-01 planning begins.
- **AUDIT-05 gates Phase 9 MOBILE-01 through MOBILE-08:** All 5 HIGH-risk conflicts have resolution directions. MOBILE-05 (deep links + OAuth redirects) requires separate Garmin app registrations for web and mobile — this is an external action the developer must complete.
- **Blocker for Phase 3:** User model cleanup (remove 4 @hasMany fields for REMOVE models) must be planned as a Phase 3 pre-task before any model is added to the Gen 2 schema.

## Self-Check

- AUDIT-04 exists: PASS
- AUDIT-05 exists: PASS
- Task commits exist: 3ecfc4c (AUDIT-04), ebbfb98 (AUDIT-05) — confirmed via git log

---
*Phase: 01-pre-planning-audits*
*Completed: 2026-03-26*
