---
phase: 1
plan: 4
subsystem: pre-planning-audits
tags: [audit, frontend, redux, shared-code, packages, migration]
depends_on: []
provides:
  - AUDIT-07-frontend-pages.md
  - AUDIT-08-redux-state.md
  - AUDIT-09-shared-code.md
  - AUDIT-10-packages-modules.md
affects:
  - Phase 3 (Lambda layer rebuild) — shared-code packages/shared design
  - Phase 7 (Calendar + profile migration) — frontend page complexity + risk flags
  - Phase 9 (Mobile build) — Capacitor risk flags from all 3 pages
tech-stack:
  added: []
  patterns:
    - packages/shared TypeScript workspace package (@pickpacer/shared) — replaces babel-sync
    - generateClient<Schema>() — Amplify v6 replacement for API.graphql()
    - HashRouter at app root — Capacitor mobile routing fix
key-files:
  created:
    - .planning/phases/01-pre-planning-audits/AUDIT-07-frontend-pages.md
    - .planning/phases/01-pre-planning-audits/AUDIT-08-redux-state.md
    - .planning/phases/01-pre-planning-audits/AUDIT-09-shared-code.md
    - .planning/phases/01-pre-planning-audits/AUDIT-10-packages-modules.md
  modified: []
decisions:
  - "Preserve classic Redux (not RTK) for v1 — redux-actions/handleActions/reselect/redux-thunk-fsa pattern frozen per logic-freeze constraint"
  - "packages/shared TypeScript workspace package replaces babel-sync — esbuild bundles it into Lambda ZIPs automatically"
  - "Babel-sync compiled layer is NOT functionally stale — exports and values identical between source and compiled trainingPlan.js"
  - "react-beautiful-dnd kept as-is for v1 — archived but functional; replacement with @dnd-kit is a v2 task"
  - "moment-timezone preserved exactly in dateHelper.ts — Asia/Manila hardcoding is frozen business logic"
metrics:
  duration: 9
  completed_date: 2026-03-26
  tasks_completed: 4
  files_created: 4
  files_modified: 0
---

# Phase 1 Plan 4: Frontend Pages, Redux State, Shared-Code & Package Audit Summary

## One-Liner

Four frontend audit documents produced: page component trees + Redux selectors/actions for CustomCalendarPage (11 selectors, 10 actions, 8 modals, HIGH Capacitor risk); full store shape with localStorage bridge pattern; babel-sync stale-layer reconciliation (formatting-only drift confirmed); REUSE/REPLACE/DROP table for all ~90 packages with react-router-dom v5→v7 checklist and generateClient migration pattern.

## What Was Built

Four planning audit documents that eliminate frontend blind spots before Phase 3 (layer rebuild) and Phase 7 (calendar + profile migration) begin:

**AUDIT-07-frontend-pages.md** — Per-page component trees, Redux selectors/actions consumed, GraphQL operations, key imports from utils/constants, data load patterns, notable patterns (optimistic drag-drop, isMountedRef, toCalendarUTCDate), and Capacitor risk flags for all 3 in-scope pages. CustomCalendarPage identified as highest migration complexity target (~1,700 lines, 8 modals, payment-redirect re-entry).

**AUDIT-08-redux-state.md** — Full store shape (14 slices, 7 in scope), middleware chain (`routerMiddleware` to be dropped, `reduxThunkFsa` and `redux-promise` kept), per-slice state shape and selectors/actions for all in-scope slices. Documents the localStorage bridge pattern in `trainingPlan` selectors — critical for wizard step persistence. Migration decision: preserve classic Redux for v1.

**AUDIT-09-shared-code.md** — Complete inventory of `src/utils/common/` (16 files) and `src/constants/common/` (4 files). Stale layer reconciliation result: 707 vs 940 line difference is purely Babel CommonJS compilation overhead — no missing or changed constants. 5 Lambda functions cross-referenced against their layer imports. Packages/shared TypeScript workspace package (`@pickpacer/shared`) design documented for Gen 2 migration.

**AUDIT-10-packages-modules.md** — REUSE (~37 packages including full Redux stack), REPLACE (6 packages: aws-amplify v4→v6, connected-react-router, history, react-router-dom v5→v7, react-scripts→Vite), DROP (~40+ packages including @mui/styles, aws-sdk v2, bcryptjs). 13-item react-router-dom v5→v7 checklist. All 14 modules inventoried (7 in-scope, 6 out-of-scope, 1 minor). API fetch pattern migration documented: `API.graphql()` → `generateClient<Schema>().graphql()` with preserved CTX injection.

## Tasks Completed

| Task | Description | Commit | Files |
|------|-------------|--------|-------|
| 01-04-T1 | Audit 3 frontend pages | ab1cb2c | AUDIT-07-frontend-pages.md |
| 01-04-T2 | Map Redux store architecture | a9a20a6 | AUDIT-08-redux-state.md |
| 01-04-T3 | Audit shared utils/constants + babel-sync | dd25249 | AUDIT-09-shared-code.md |
| 01-04-T4 | Package reuse analysis + API modules map | 5c9322b | AUDIT-10-packages-modules.md |

## Key Findings

1. **CustomCalendarPage is the highest-risk migration target** — ~1,700 lines, 11 Redux selectors, 15+ useState hooks, 8 modal types, payment-redirect re-entry, drag-drop, and 2 HIGH-severity Capacitor flags (`useHistory` and `BrowserRouter`). Must be first in Phase 7.

2. **Redux stack is frozen for v1** — `redux-actions`, `redux-thunk-fsa`, `redux-promise`, `reselect` are all kept. Only change inside thunk actions: replace `API.graphql()` with `generateClient().graphql()`.

3. **Babel-sync stale layer was a false alarm** — The 233-line difference between source (707) and compiled (940) `trainingPlan.js` is purely Babel CommonJS boilerplate. All exported constant names and values are identical. No Lambda function references a removed constant.

4. **activitySummaryHelper.js is gating-feature critical** — It formats user activity history into the Bedrock AI prompt. Any migration error here breaks the AI training plan generation flow end-to-end.

5. **packages/shared replaces babel-sync** — TypeScript workspace package `@pickpacer/shared` is bundled by esbuild at deploy time. No manual sync step needed. Tree-shaking means each Lambda only bundles what it imports.

6. **react-router-dom v5→v7 is the most impactful frontend breaking change** — 13 breaking changes documented. `BrowserRouter` → `HashRouter` is a one-time app root change that unblocks Capacitor mobile routing for all pages.

## Decisions Made

| Decision | Rationale |
|----------|-----------|
| Preserve classic Redux for v1 | Logic-freeze constraint — RTK migration would change `handleActions`, `createAction` from redux-actions, and thunk dispatch pattern |
| `@pickpacer/shared` TypeScript workspace package | Replaces babel-sync; esbuild bundles it automatically; end-to-end type safety; tree-shaking |
| Babel-sync layer not re-run before Phase 3 | Stale layer confirmed as formatting-only — no content drift; no risk |
| `react-beautiful-dnd` kept for v1 | Archived but functional; replacing with `@dnd-kit` is a logic change; flag for v2 |
| `moment-timezone` + `'Asia/Manila'` preserved exactly | Frozen business logic in `dateHelper.ts`; Manila-time-aware week boundaries are intentional |

## Deviations from Plan

None — plan executed exactly as written.

**One correction to prior research:** The `01-RESEARCH-FRONTEND.md` stated the compiled layer was "stale" with ~64 constants removed from source but still in the compiled layer. Direct diff analysis found this was incorrect — all exported names and values are identical between source and compiled versions. The 233-line difference is entirely due to Babel's CommonJS transformation adding boilerplate (exports initialization, `exports.X = X` assignments, optional chaining downcompilation). This is documented accurately in AUDIT-09.

## Known Stubs

None. All four audit documents are fully populated with findings from direct source code analysis.

## Self-Check: PASSED

Files verified:
- `.planning/phases/01-pre-planning-audits/AUDIT-07-frontend-pages.md` — FOUND (14,050 bytes)
- `.planning/phases/01-pre-planning-audits/AUDIT-08-redux-state.md` — FOUND (15,879 bytes)
- `.planning/phases/01-pre-planning-audits/AUDIT-09-shared-code.md` — FOUND (18,101 bytes)
- `.planning/phases/01-pre-planning-audits/AUDIT-10-packages-modules.md` — FOUND (21,502 bytes)

Commits verified:
- `ab1cb2c` — feat(01-04): audit frontend pages
- `a9a20a6` — feat(01-04): audit Redux store architecture
- `dd25249` — feat(01-04): audit shared code
- `5c9322b` — feat(01-04): package reuse analysis and API modules migration map
