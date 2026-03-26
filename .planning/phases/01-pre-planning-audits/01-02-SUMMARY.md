---
phase: 01-pre-planning-audits
plan: "02"
subsystem: pre-planning-audits
tags: [audit, infrastructure, sqs, sns, cognito, lambda, cloudformation]
dependency_graph:
  requires: []
  provides:
    - AUDIT-02-custom-services.md (custom services inventory with Gen 2 equivalents)
    - AUDIT-03-sqs-sns-inventory.md (SQS/SNS inventory with DLQ gap analysis)
  affects:
    - Phase 2 INFRA-01 through INFRA-06 (gated by resource inventory)
    - Phase 2 INFRA-03 (SQS/DLQ provisioning gated by AUDIT-03)
    - Phase 2 INFRA-06 (SNS topic provisioning gated by AUDIT-03)
    - Phase 3 SCHEMA-04/SEC-07 (Cognito password policy delta flagged in AUDIT-02)
tech_stack:
  added: []
  patterns:
    - Structured markdown audit tables with prose summary (D-01/D-02/D-03 format)
key_files:
  created:
    - .planning/phases/01-pre-planning-audits/AUDIT-02-custom-services.md
    - .planning/phases/01-pre-planning-audits/AUDIT-03-sqs-sns-inventory.md
  modified: []
decisions:
  - "AUDIT-02: All 16 in-scope Lambda names documented with pickpacer-{name}-{env} convention per LAMBDA-14"
  - "AUDIT-02: Cognito password policy delta flagged — source has no character requirements; SCHEMA-04/SEC-07 require strong policy; existing users unaffected until password reset"
  - "AUDIT-02: EventBridge schedule expressions are CloudFormation parameters — must be read from AWS console before INFRA-05"
  - "AUDIT-03: DLQ gap documented — 0 of 6 source queues have DLQs; recommended config: maxReceiveCount=3, DLQ retention=14 days"
  - "AUDIT-03: 3 new queues (trainingPlan, scheduledTasks, wearableSync) documented with DLQ required per INFRA-03"
  - "AUDIT-03: pickpacer-trainingPlan recommended as FIFO for per-user ordering; scheduledTasks/wearableSync recommended as Standard"
metrics:
  duration_minutes: 3
  completed_date: "2026-03-26"
  tasks_completed: 2
  tasks_total: 2
  files_created: 2
  files_modified: 0
---

# Phase 01 Plan 02: Custom Services and SQS/SNS Audit Summary

**One-liner:** AUDIT-02 inventories all 12 `/amplify/backend/` resource directories with Gen 2 equivalents; AUDIT-03 maps all 6 source SQS queues and 5 SNS topics with a critical DLQ gap analysis requiring 16 new SQS queues in Phase 2.

---

## Tasks Completed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Create AUDIT-02 Custom Services Inventory | fec7b91 | `.planning/phases/01-pre-planning-audits/AUDIT-02-custom-services.md` |
| 2 | Create AUDIT-03 SQS/SNS Inventory | c713817 | `.planning/phases/01-pre-planning-audits/AUDIT-03-sqs-sns-inventory.md` |

---

## What Was Produced

### AUDIT-02: Custom Services Inventory

Documents every resource directory under `/amplify/backend/` (12 directories total):

- **AppSync API (`api/paxers/`):** No custom VTL resolvers found (resolvers/ dir has README only). No pipeline functions. Gen 2 requires full TypeScript schema rewrite.
- **Cognito Auth (`auth/paxers105a79ad/`):** Weak password policy flagged — source has `defaultPasswordPolicy: false` (no character requirements); SCHEMA-04/SEC-07 require strong policy. MFA is OFF. User pool groups: Admin, Organizers, Users.
- **Custom CloudFormation stacks:** 3 stacks for SNS topics — `emailSNS` (in scope), `notification` (in scope), `runnersActivitySNS` (out of scope, consumer Lambda excluded).
- **Lambda functions:** 16 in-scope documented with Pickpacer naming convention; 9 excluded documented with reasons. All use `defineFunction()` in Gen 2.
- **EventBridge rules:** Embedded in Lambda CloudFormation templates (not under `custom/`). Schedule expressions are CloudFormation parameters — must be retrieved from AWS console before INFRA-05.
- **Lambda Layer:** Engine pinned to `"node": "14.x"`, `sharp` install script targets `--target=10.15.0` — both blockers addressed in AUDIT-01/LAYER-02/LAYER-04.
- **Pinpoint (`messaging/notificationsService/`):** Empty directory, effectively unused. Flag for developer confirmation.
- **Storage (`storage/profile/`):** Amplify-managed S3 bucket; maps to `amplify/storage/resource.ts` with `defineStorage()`.

### AUDIT-03: SQS/SNS Inventory

- **6 source SQS queues** fully documented (all FIFO) with producers, consumers, visibility timeouts, and polling configs.
- **Critical DLQ gap:** 0 of 6 source queues have DLQs. INFRA-03 requires DLQs for all queues. Phase 2 CDK must create 8 source queues + 8 DLQs = 16 SQS queues total.
- **3 new queues** documented from REQUIREMENTS.md: `pickpacer-trainingPlan-{env}` (FIFO recommended), `pickpacer-scheduledTasks-{env}` (Standard recommended), `pickpacer-wearableSync-{env}` (Standard recommended).
- **Special config preserved:** `ai-queue` has 600s visibility timeout (Bedrock processing) and 20s long polling — both must be carried into `pickpacer-aiBatch-{env}.fifo`.
- **5 SNS topics** documented across 3 CloudFormation stacks. 3 in scope, 1 out of scope (`runners-activity-topic` — consumer excluded).

---

## Decisions Made

1. **Cognito password policy:** Source pool has no character requirements (`defaultPasswordPolicy: false`). Target must enforce strong policy per SCHEMA-04/SEC-07. This is a security hardening action, not a logic change. Developer confirmation needed before Phase 2 to communicate impact to existing users (new signups affected immediately; existing users affected at next password reset).

2. **EventBridge schedule values:** Must be read from the deployed AWS CloudFormation stack (console) before INFRA-05 provisioning — they are parameters, not hardcoded values.

3. **DLQ configuration:** Recommended `maxReceiveCount: 3`, 14-day DLQ retention for all queues. CloudWatch alarms on DLQs planned for SEC-08 (Phase 10).

4. **New queue types:** `pickpacer-trainingPlan-{env}` recommended as FIFO for per-user plan ordering. `pickpacer-scheduledTasks-{env}` and `pickpacer-wearableSync-{env}` recommended as Standard queues.

5. **`runnersActivitySNS` not migrated:** The `runners-activity-topic` SNS stack and `racebib-queue` are both out of scope — must not be created in Phase 2 CDK stack.

---

## Deviations from Plan

None — plan executed exactly as written.

---

## Known Stubs

None — both audit files are complete inventories with no placeholder data. All rows are populated from direct source file inspection documented in 01-RESEARCH.md.

---

## Self-Check: PASSED

- `fec7b91`: `feat(01-02): create AUDIT-02 custom services inventory` — verified in git log
- `c713817`: `feat(01-02): create AUDIT-03 SQS/SNS inventory` — verified in git log
- `.planning/phases/01-pre-planning-audits/AUDIT-02-custom-services.md` — exists
- `.planning/phases/01-pre-planning-audits/AUDIT-03-sqs-sns-inventory.md` — exists
