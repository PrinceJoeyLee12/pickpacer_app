---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: Ready to execute
stopped_at: Completed 04-02-PLAN.md
last_updated: "2026-03-27T07:57:54.211Z"
progress:
  total_phases: 10
  completed_phases: 3
  total_plans: 12
  completed_plans: 11
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-25)

**Core value:** A runner can generate an AI-powered training plan and view it on their calendar — this flow must work end-to-end before anything else ships.
**Current focus:** Phase 04 — training-plan-pipeline-gating

## Current Position

Phase: 04 (training-plan-pipeline-gating) — EXECUTING
Plan: 3 of 3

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
| Phase 02 P01 | 28 | 2 tasks | 23 files |
| Phase 02 P02 | 219 | 3 tasks | 1 files |
| Phase 02 P03 | 20 | 3 tasks | 3 files |
| Phase 03-lambda-layer-data-schema P03-02 | 619 | 4 tasks | 2 files |
| Phase 03-lambda-layer-data-schema P03-01 | 45 | 7 tasks | 12 files |
| Phase 04-training-plan-pipeline-gating P04-03 | 6 min | 1 tasks | 1 files |
| Phase 04 P04-02 | 12 | 2 tasks | 8 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Init]: Migration only — zero business logic changes; frozen logic means no simplifications without explicit confirmation
- [Init → Revised 2026-03-26]: Capacitor 8 adopted — Node 24 Lambda runtime (LTS since Oct 2025) satisfies Cap 8's Node 22+ requirement; iOS 16+ minimum deployment target; SPM default for iOS
- [Init]: All 16 Lambdas defined as CDK constructs — `defineFunction` does not support custom layer attachment
- [Init]: Cognito migration via Lambda Migration Trigger — NOT CSV import; preserves existing passwords
- [Init]: Bedrock quota increase must be requested 24–48h before first production call (tracked in DATAMIG-07)
- [Phase 01]: AUDIT-02: EventBridge schedule expressions are CloudFormation parameters — must be read from AWS console before INFRA-05
- [Phase 01]: AUDIT-03: DLQ gap documented — 0 of 6 source queues have DLQs; recommended config: maxReceiveCount=3, DLQ retention=14 days; Phase 2 CDK provisions 8 queues + 8 DLQs
- [Phase 01]: AUDIT-02: Cognito password policy delta — source has no character requirements; SCHEMA-04/SEC-07 require strong policy; confirm with developer before Phase 2
- [Phase 01-pre-planning-audits]: sharp install script --target=10.15.0 targets Node 14 binary — must upgrade sharp to ^0.33.x and update target to Node 24 LTS before layer rebuild (LAYER-02)
- [Phase 01-pre-planning-audits]: odoo-await flagged for developer confirmation — actively used in emailProcessorFunction invoicingSending.js, cannot drop without explicit confirmation
- [Phase 01-pre-planning-audits]: 15 of 16 in-scope Lambdas have aws-sdk v2 import — universal first migration step for every Lambda
- [Phase 01-pre-planning-audits]: S3Trigger4e8e3618 doubly blocked: sdk v2 import AND sharp must be rebuilt for Node 24 before it can be tested
- [Phase 01]: 60 @model types confirmed in schema.graphql — CONTEXT.md estimate of 30 referred to runner-scope types only; full schema contains 60
- [Phase 01]: Payout @model listed in both REMOVE and FLAG tables — references Event/Organization (REMOVE scope) but may handle subscription payouts; developer must confirm before Phase 3
- [Phase 01]: SignInWithRedirect added as 8th web/mobile conflict area in AUDIT-05 — not in original 7 REQUIREMENTS.md areas but gates MOBILE-06 and is a blocking Capacitor auth issue
- [Phase 01]: Preserve classic Redux for v1 — redux-actions/handleActions/reselect pattern frozen per logic-freeze; Redux Toolkit (RTK) migration confirmed for Phase 7 frontend build
- [Phase 01]: @pickpacer/shared TypeScript workspace package replaces babel-sync — esbuild bundles into Lambda ZIPs; no manual sync step
- [Phase 01]: Babel-sync stale layer confirmed as formatting-only drift — all exports and values identical between source and compiled trainingPlan.js
- [Phase 02]: D-01: Minimal skeleton only - no Minimal UI template in Phase 2, deferred to Phase 7
- [Phase 02]: D-03: Password policy mirrors source (min 8, no character requirements) - strong policy deferred to Phase 10
- [Phase 02]: D-05: MFA OFF, unauthenticated identities allowed - matching source Cognito pool
- [Phase 02]: D-06: 3 groups preserved (Admin, Organizers, Users) - matching source pool
- [Phase 02]: Email-only auth in initial sandbox - Google OAuth added in Plan 02-03 after Cognito domain known (Pitfall 2)
- [Phase 02]: D-09: trainingPlan queue is FIFO (per-user ordering for AI pipeline)
- [Phase 02]: D-10: scheduledTasks queue is Standard (EventBridge is idempotent)
- [Phase 02]: D-11: wearableSync queue is Standard (sync events are idempotent)
- [Phase 02]: S3 bucket names auto-generated by CDK (avoids global namespace conflict per Pitfall 4)
- [Phase 02]: Phase 02 complete: Cognito dual-provider (email + Google OAuth), 8 SQS queues with DLQs, 3 SNS topics, 4 S3 buckets, EventBridge 30-min schedule, Amplify Hosting with dev/prod branches, zero paxers references
- [Phase 03-lambda-layer-data-schema]: D-31: Zero custom VTL files in source — all 37 RETAIN models use Amplify Gen 2 auto-generated CRUDL resolvers; no JS resolver replacements needed (SCHEMA-05)
- [Phase 03-lambda-layer-data-schema]: Package versions corrected: ^3.700.0 not available for @aws-sdk/* packages — used ^3.1018.0 for most, ^3.374.0 for signature-v4, ^3.972.26 for credential-provider-node
- [Phase 03-lambda-layer-data-schema]: vitest installed as devDependency in layer package.json — layer is standalone deployable unit, tests live with the code they test
- [Phase 04]: X-Movider-APIKey header used for Movider auth (plan spec) vs form-urlencoded api_key in source — plan takes precedence
- [Phase 04]: SES SendEmailCommand (SDK v3) used instead of source sendRawEmail — simpler HTML email flow
- [Phase 04]: invoicingSending.ts converted from require() CommonJS to import ESM — no logic changes, preserved exactly per D-21
- [Phase 04]: Layer package.json extended with @aws-sdk/client-ses, @aws-sdk/client-sns, @aws-sdk/client-sqs at ^3.1018.0 — Rule 3 auto-fix (blocking issue)

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 4]: Bedrock global inference profile ARN for `ap-southeast-1` must be confirmed in AWS console before Phase 4 — the exact ARN for CDK IAM `Resource` field is not confirmed by research
- [Phase 6]: Existing Cognito pool MFA settings and attribute schema must be read from AWS console before starting data migration — new pool must match exactly
- [Phase 8]: Garmin OAuth 1 retires 12/31/2026 — flagged for next milestone (v2), not this migration

## Session Continuity

Last session: 2026-03-27T07:57:54.208Z
Stopped at: Completed 04-02-PLAN.md
Resume file: None
