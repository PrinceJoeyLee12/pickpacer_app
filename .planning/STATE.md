---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: Phase complete — ready for verification
stopped_at: Completed 01-04-PLAN.md (Frontend Pages, Redux State, Shared-Code & Package Audit)
last_updated: "2026-03-26T02:55:31.847Z"
progress:
  total_phases: 10
  completed_phases: 0
  total_plans: 4
  completed_plans: 3
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-25)

**Core value:** A runner can generate an AI-powered training plan and view it on their calendar — this flow must work end-to-end before anything else ships.
**Current focus:** Phase 01 — pre-planning-audits

## Current Position

Phase: 01 (pre-planning-audits) — EXECUTING
Plan: 4 of 4

## Performance Metrics

**Velocity:**

- Total plans completed: 0
- Average duration: — min
- Total execution time: 0.0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| - | - | - | - |

**Recent Trend:**

- Last 5 plans: —
- Trend: —

*Updated after each plan completion*
| Phase 01 P02 | 3 | 2 tasks | 2 files |
| Phase 01-pre-planning-audits P01 | 4 | 2 tasks | 2 files |
| Phase 01 P03 | 4 | 2 tasks | 2 files |
| Phase 01 P04 | 9 | 4 tasks | 4 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Init]: Migration only — zero business logic changes; frozen logic means no simplifications without explicit confirmation
- [Init]: Capacitor 7 (not 8) required — Node 20 Lambda runtime parity; Capacitor 8 needs Node 22+
- [Init]: All 16 Lambdas defined as CDK constructs — `defineFunction` does not support custom layer attachment
- [Init]: Cognito migration via Lambda Migration Trigger — NOT CSV import; preserves existing passwords
- [Init]: Bedrock quota increase must be requested 24–48h before first production call (tracked in DATAMIG-07)
- [Phase 01]: AUDIT-02: EventBridge schedule expressions are CloudFormation parameters — must be read from AWS console before INFRA-05
- [Phase 01]: AUDIT-03: DLQ gap documented — 0 of 6 source queues have DLQs; recommended config: maxReceiveCount=3, DLQ retention=14 days; Phase 2 CDK provisions 8 queues + 8 DLQs
- [Phase 01]: AUDIT-02: Cognito password policy delta — source has no character requirements; SCHEMA-04/SEC-07 require strong policy; confirm with developer before Phase 2
- [Phase 01-pre-planning-audits]: sharp install script --target=10.15.0 targets Node 14 binary — must update to Node 20 LTS target before layer rebuild (LAYER-02)
- [Phase 01-pre-planning-audits]: odoo-await flagged for developer confirmation — actively used in emailProcessorFunction invoicingSending.js, cannot drop without explicit confirmation
- [Phase 01-pre-planning-audits]: 15 of 16 in-scope Lambdas have aws-sdk v2 import — universal first migration step for every Lambda
- [Phase 01-pre-planning-audits]: S3Trigger4e8e3618 doubly blocked: sdk v2 import AND sharp must be rebuilt for Node 20 before it can be tested
- [Phase 01]: 60 @model types confirmed in schema.graphql — CONTEXT.md estimate of 30 referred to runner-scope types only; full schema contains 60
- [Phase 01]: Payout @model listed in both REMOVE and FLAG tables — references Event/Organization (REMOVE scope) but may handle subscription payouts; developer must confirm before Phase 3
- [Phase 01]: SignInWithRedirect added as 8th web/mobile conflict area in AUDIT-05 — not in original 7 REQUIREMENTS.md areas but gates MOBILE-06 and is a blocking Capacitor auth issue
- [Phase 01]: Preserve classic Redux for v1 — redux-actions/handleActions/reselect pattern frozen per logic-freeze; RTK migration is v2
- [Phase 01]: @pickpacer/shared TypeScript workspace package replaces babel-sync — esbuild bundles into Lambda ZIPs; no manual sync step
- [Phase 01]: Babel-sync stale layer confirmed as formatting-only drift — all exports and values identical between source and compiled trainingPlan.js

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 4]: Bedrock global inference profile ARN for `ap-southeast-1` must be confirmed in AWS console before Phase 4 — the exact ARN for CDK IAM `Resource` field is not confirmed by research
- [Phase 6]: Existing Cognito pool MFA settings and attribute schema must be read from AWS console before starting data migration — new pool must match exactly
- [Phase 8]: Garmin OAuth 1 retires 12/31/2026 — flagged for next milestone (v2), not this migration

## Session Continuity

Last session: 2026-03-26T02:55:31.832Z
Stopped at: Completed 01-04-PLAN.md (Frontend Pages, Redux State, Shared-Code & Package Audit)
Resume file: None
