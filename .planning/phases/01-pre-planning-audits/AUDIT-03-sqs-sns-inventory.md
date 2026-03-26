# AUDIT-03: SQS/SNS Inventory

**Source:** `/home/lenovo/paxers_amplify_4/amplify/backend/queue/` and `amplify/backend/custom/`
**Produced:** 2026-03-26
**Gates:** Phase 2 INFRA-03, INFRA-06

---

## Summary

The source app has 6 SQS queues (all FIFO), of which 5 are in scope and 1 (`racebib-queue`) is out of scope. **Critical gap: none of the 6 source queues have DLQs configured.** REQUIREMENTS.md INFRA-03 mandates DLQs for all queues in the new system — this is a new requirement for the migration, not a bug fix. REQUIREMENTS.md also defines 3 additional queues that do not exist in the source app: `pickpacer-trainingPlan-{env}`, `pickpacer-scheduledTasks-{env}`, and `pickpacer-wearableSync-{env}` — all three must be provisioned from scratch with DLQs in Phase 2. On the SNS side, the source has 5 topics across 3 CloudFormation stacks (`custom/emailSNS/`, `custom/notification/`, `custom/runnersActivitySNS/`). One topic (`runners-activity-topic`) is out of scope because its sole consumer (`garminWorkoutPushResolver`) is excluded from the migration. The remaining 3 topics (email notifications, training plan notifications, SMS) are in scope and map to INFRA-06. All queue and topic configurations were extracted directly from CloudFormation templates.

---

## SQS Queues — Source (from `/amplify/backend/queue/`)

| Source Queue Name Pattern | Type | DLQ | Retention | Visibility Timeout | Wait Time | Producer(s) | Consumer(s) | In/Out Scope | Pickpacer Name |
|--------------------------|------|-----|-----------|-------------------|-----------|------------|------------|-------------|---------------|
| `ai-queue-{env}.fifo` | FIFO | **None** | Default (4 days) | 600s (10 min) | 20s (long poll) | `generateTrainingPlan` Lambda | `aiProcessorHandler` Lambda | In scope | `pickpacer-aiBatch-{env}.fifo` |
| `emails-queue-{env}.fifo` | FIFO | **None** | Default (4 days) | Default (30s) | 20s (long poll) | `aiBatchResultProcessor`, `scheduledTasksRunner` | `emailProcessorFunction` Lambda | In scope | `pickpacer-notifications-{env}.fifo` |
| `payment-chargeable-queue-{env}.fifo` | FIFO | **None** | Default (4 days) | Default (30s) | 20s (long poll) | `paymentHooksProcessorFunction` Lambda | `processSubscription` Lambda | In scope | `pickpacer-paymentWebhook-{env}.fifo` |
| `payment-fail-queue-{env}.fifo` | FIFO | **None** | Default (4 days) | Default (30s) | 20s (long poll) | `paymentHooksProcessorFunction` Lambda | `paymentFailHookFunction` Lambda | In scope | `pickpacer-paymentFail-{env}.fifo` |
| `payment-success-queue-{env}.fifo` | FIFO | **None** | Default (4 days) | Default (30s) | 20s (long poll) | `paymentHooksProcessorFunction` Lambda | `paymentSuccessHookFunction` Lambda | In scope | `pickpacer-paymentSuccess-{env}.fifo` |
| `racebib-queue-{env}.fifo` | FIFO | **None** | Default (4 days) | Default (10s) | Default (short poll) | `registrationFunction` Lambda | `racebibManipulatorFunction` Lambda | **Out of scope** (race bib — excluded) | N/A |

**Notes:**
- `ai-queue` has a 600s visibility timeout to accommodate Bedrock processing time — this extended timeout must be preserved in the new `pickpacer-aiBatch-{env}.fifo` queue.
- `ai-queue` and `emails-queue` both use 20s long polling (`ReceiveMessageWaitTimeSeconds: 20`) — preserve in Phase 2 CDK.
- `racebib-queue` uses short polling (default 0s wait time) and a shorter 10s visibility timeout — not relevant for Phase 2 (out of scope).

---

## SQS Queues — New (from REQUIREMENTS.md, do not exist in source)

| Pickpacer Queue Name | Type | Purpose | Producer(s) | Consumer(s) | DLQ Required |
|---------------------|------|---------|------------|------------|-------------|
| `pickpacer-trainingPlan-{env}` | TBD (recommend FIFO for ordering) | Feeds AI processor pipeline — receives training plan generation requests | `pickpacer-generateTrainingPlan-{env}` Lambda (AppSync mutation) | `pickpacer-aiProcessorHandler-{env}` Lambda | Yes (INFRA-03) |
| `pickpacer-scheduledTasks-{env}` | TBD (recommend Standard — EventBridge is already idempotent) | Feeds scheduled task runner — buffers tasks triggered by EventBridge rule | EventBridge rule (`INFRA-05`) | `pickpacer-scheduledTasksRunner-{env}` Lambda | Yes (INFRA-03) |
| `pickpacer-wearableSync-{env}` | TBD (recommend Standard) | Feeds Garmin sync resolver — buffers wearable sync requests | Garmin webhook handler / manual sync trigger | `pickpacer-garminSyncResolver-{env}` Lambda | Yes (INFRA-03) |

**Note:** Queue type (FIFO vs Standard) is not specified in REQUIREMENTS.md. The recommendations above are based on the pipeline semantics: `pickpacer-trainingPlan` should be FIFO to preserve per-user ordering; the others can be Standard queues unless ordering requirements emerge during Phase 2 planning.

---

## DLQ Gap Analysis

**Current state (source):** 0 of 6 queues have Dead Letter Queues configured. Messages that fail processing are silently discarded or cause Lambda retries until the visibility timeout expires and the message becomes visible again — with no safety net.

**Target requirement (INFRA-03):** DLQs are required for ALL queues in the Pickpacer system — both migrated queues (5 in-scope source queues renamed) and new queues (3 new from REQUIREMENTS.md).

**Scope:** 8 total queues require DLQs in Phase 2: 5 migrated + 3 new. Each DLQ is a separate SQS queue.

**Recommended DLQ configuration for all queues:**

| Parameter | Value | Rationale |
|-----------|-------|-----------|
| `maxReceiveCount` | 3 | After 3 failed delivery attempts, message moves to DLQ |
| DLQ retention | 14 days | 2-week window for investigation and replay |
| DLQ type | Same as source queue (FIFO DLQ for FIFO source; Standard DLQ for Standard source) | AWS requirement — FIFO queues can only use FIFO DLQs |

**CloudWatch alarm requirement (SEC-08):** A CloudWatch alarm must be placed on each DLQ's `ApproximateNumberOfMessagesVisible` metric. Alert when any DLQ receives a message. This is a separate action in SEC-08 but must be planned alongside DLQ provisioning in INFRA-03.

**Action for Phase 2 CDK stack:**
```
For each queue (migrated + new):
  1. Create the DLQ as a separate SQS queue (naming: {queue-name}-dlq-{env})
  2. Set the source queue's RedrivePolicy to reference the DLQ ARN with maxReceiveCount: 3
  3. Set DLQ message retention to 14 days (1209600 seconds)
  4. Create a CloudWatch alarm on the DLQ (SEC-08, deferred to Phase 10)
```

---

## SNS Topics

| Topic Name Pattern | CloudFormation Stack | Purpose | Subscriber(s) | Producer(s) | In/Out Scope | Pickpacer Name |
|-------------------|---------------------|---------|--------------|------------|-------------|---------------|
| `email-notification-topic-{env}` | `custom/emailSNS/` | Email notifications — triggers email delivery Lambda | `emailProcessorFunction` Lambda (subscribed via Lambda subscription in CloudFormation) | `aiBatchResultProcessor`, other in-scope Lambdas | **In scope** | `pickpacer-emailNotification-{env}` |
| `training-plan-notifications-{env}` | `custom/notification/` | Training plan update broadcast — notifies subscribers when a plan is generated/updated | AppSync + Lambda consumers | `aiBatchResultProcessor` Lambda | **In scope** | `pickpacer-trainingPlanNotifications-{env}` |
| `sms-notification-topic-{env}` | `custom/notification/` | SMS delivery — routes SMS messages via SNS-to-SMS routing | `processSendingSMS` Lambda | `aiBatchResultProcessor`, `scheduledTasksRunner` | **In scope** | `pickpacer-smsNotification-{env}` |
| `runners-activity-topic-{env}` | `custom/runnersActivitySNS/` | Garmin activity push notifications | `garminWorkoutPushResolver` Lambda (**EXCLUDED**) | Garmin webhook events | **Out of scope** | N/A |
| (implicit SNS-to-SMS routing) | `custom/notification/` | Routes SMS messages to end-user phone numbers directly | End-user phone numbers | `processSendingSMS` logic routing through SNS | **In scope** | Covered by `pickpacer-smsNotification-{env}` SNS configuration (INFRA-06) |

**Notes:**
- `training-plan-notifications-{env}` may be replaced by a direct Lambda-to-DynamoDB pattern or SQS in Gen 2 if the AppSync subscription model changes. Confirm during Phase 2 schema design.
- `runners-activity-topic-{env}` must **not** be recreated in the Phase 2 CDK stack — its consumer Lambda is excluded.
- `email-notification-topic-{env}` subscription wiring (SNS → Lambda) must be recreated in the Phase 2 CDK `createStack()` definition alongside the topic itself.

---

## Scope Summary

### SQS

| Category | Count | Names |
|----------|-------|-------|
| In-scope source queues (to be migrated + renamed) | 5 | `pickpacer-aiBatch`, `pickpacer-notifications`, `pickpacer-paymentWebhook`, `pickpacer-paymentFail`, `pickpacer-paymentSuccess` |
| New queues (not in source) | 3 | `pickpacer-trainingPlan`, `pickpacer-scheduledTasks`, `pickpacer-wearableSync` |
| **Total queues to provision in Phase 2** | **8** | + 8 DLQs = 16 SQS queues total |
| Out-of-scope source queues | 1 | `racebib-queue` |

### SNS

| Category | Count | Names |
|----------|-------|-------|
| In-scope source topics (to be migrated + renamed) | 3 | `pickpacer-emailNotification`, `pickpacer-trainingPlanNotifications`, `pickpacer-smsNotification` |
| **Total topics to provision in Phase 2** | **3** | Maps to INFRA-06 |
| Out-of-scope source topics | 1 | `runners-activity-topic` |

---

## Phase 2 CDK Action Items (INFRA-03 + INFRA-06)

| Action | Requirement | Notes |
|--------|-------------|-------|
| Create 5 migrated FIFO queues with new `pickpacer-*` names | INFRA-03 | Preserve visibility timeouts and polling settings from source |
| Create 3 new queues (`trainingPlan`, `scheduledTasks`, `wearableSync`) | INFRA-03 | Type TBD — see recommendations above |
| Create 1 DLQ per queue (8 DLQs total) | INFRA-03 | FIFO DLQs for FIFO queues; Standard for Standard |
| Create 3 in-scope SNS topics | INFRA-06 | Include `email-notification-topic`, `training-plan-notifications`, `sms-notification-topic` |
| Wire SNS → Lambda subscriptions in CDK | INFRA-06 | Recreate the subscription from `emailSNS` to `emailProcessorFunction` |
| Configure SNS-to-SMS routing | INFRA-06 | For `sms-notification-topic` delivery to phone numbers |
| **Do NOT create** `runnersActivitySNS` topic or `racebib-queue` | — | These are out of scope |

---

*Phase: 01-pre-planning-audits*
*Produced: 2026-03-26*
*Gates: Phase 2 INFRA-03, INFRA-06*
