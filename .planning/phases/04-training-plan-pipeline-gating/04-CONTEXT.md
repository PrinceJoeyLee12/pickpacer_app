# Phase 4: Training Plan Pipeline (Gating) - Context

**Gathered:** 2026-03-27
**Status:** Ready for planning

<domain>
## Phase Boundary

End-to-end AI training plan generation pipeline: user triggers from app → SQS → Bedrock AI → DynamoDB → calendar activities + notifications. All three AI pipeline Lambdas + notification Lambdas migrated to Node 24 TypeScript with zero business logic changes.

**In scope:** 5 Lambdas — `generateTrainingPlan`, `aiProcessorHandler`, `aiBatchResultProcessor`, `processSendingSMS`, `emailProcessorFunction`

**Not in this phase:** Garmin/COROS sync Lambdas (Phase 5), data migration (Phase 6), frontend calendar UI (Phase 7).
</domain>

<decisions>
## Implementation Decisions

### Lambda Architecture (Amplify Gen 2)
- **D-32:** Each Lambda defined as separate `defineFunction` in `amplify/functions/{lambdaName}/resource.ts`
- **D-33:** All 5 Lambdas attach `pickpacer-generalLayer-{env}` via `layers: [layerArn]`
- **D-34:** SQS queues already provisioned in Phase 2 (`PickpacerInfraStack`). Lambda event source = SQS trigger via `addEventSource` in defineFunction

### Pipeline Flow (Zero Business Logic Changes)
- **D-35:** `generateTrainingPlan` → SQS `pickpacer-trainingPlan-{env}` → `aiProcessorHandler` (SQS trigger)
- **D-36:** `aiProcessorHandler` → Bedrock (`global.anthropic.claude-sonnet-4-6`) → writes to DynamoDB `SeasonPlanGeneration`/`WeekPlanGeneration` tables → SQS `pickpacer-aiBatch-{env}`
- **D-37:** `aiBatchResultProcessor` (SQS trigger) → creates master/slave activities in DynamoDB via AppSync mutations

### Notification Pattern
- **D-38:** `aiBatchResultProcessor` publishes to SNS topic on completion → `processSendingSMS` Lambda triggered by SNS → sends SMS via provider
- **D-39:** `aiBatchResultProcessor` publishes to SES → `emailProcessorFunction` triggered → sends email
- **D-40:** Push notifications: same SNS topic → mobile push via SNS platform endpoints (NOTIF-03)

### Season Plan Recursion — 3-Layer Circuit Breaker (PIPELINE-06)
- **D-41:** Layer 1 — Season-end check: `aiBatchResultProcessor` reads `TrainingPlan.targetRaceDate`. If race date passed or current date > race date, skip next-week generation
- **D-42:** Layer 2 — Generation depth counter: SQS message body carries `generationWeekCount` (integer). If `generationWeekCount >= totalWeeks`, stop. Increment on each recursive call
- **D-43:** Layer 3 — DynamoDB idempotency guard: `WeekPlanGeneration` record checked before processing. If `generationStatus = 'completed'`, skip duplicate processing

### Bedrock Error Handling (PIPELINE-04)
- **D-44:** Exponential backoff: `baseDelay = 1000ms`, `maxDelay = 32000ms`, `exponentialFactor = 2`, `jitter = random(0, baseDelay)`. Max 5 retries
- **D-45:** `ThrottlingException` → retry with backoff. `ModelTimeoutException` → queue message back to SQS with `visibilityTimeout` extended
- **D-46:** Fallback chain: `global.anthropic.claude-sonnet-4-6` → `global.anthropic.claude-sonnet-4-5-20250929-v1:0` → throw error (no further fallback)

### Claude's Discretion
- Folder structure under `amplify/functions/` — use source folder names as Lambda names
- Exact `max_tokens` value — set per-call based on plan complexity (season plan = larger)
- `defineFunction` memory/size settings — match source Lambda configuration
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase 3 Context (Layer + Schema)
- `.planning/phases/03-lambda-layer-data-schema/03-CONTEXT.md` — LAYER-01 through LAYER-05, SCHEMA-01 through SCHEMA-06 decisions. Layer ARN reference, helper modules
- `amplify/layer/lib/` — s3helper, dynamodbhelper, errorFactory, secretsCache source files
- `amplify/data/resource.ts` — Schema with 37 RETAIN models (D-36 needs model names/relations)

### Phase 2 Infrastructure
- `.planning/phases/02-amplify-gen-2-scaffold-infrastructure/02-CONTEXT.md` — PickpacerInfraStack, CDK resources, SQS queue names
- `amplify/backend.ts` — PickpacerInfraStack with existing SQS/SNS resources

### Requirements
- `.planning/REQUIREMENTS.md` — PIPELINE-01 through PIPELINE-07, NOTIF-01 through NOTIF-03

### Source App Lambda Code (zero business logic change = read-only reference)
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/generateTrainingPlan/src/index.js` — SQS send logic
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/aiProcessorHandler/src/index.js` — Bedrock call, SQS receive
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/aiBatchResultProcessor/src/index.js` — Main processor
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/aiBatchResultProcessor/src/logic/processAllBatches.js` — Batch processing
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/aiBatchResultProcessor/src/logic/seasonPlan/batchingProcessor.js` — Season plan recursion logic
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/processSendingSMS/src/index.js` — SMS trigger
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/emailProcessorFunction/src/index.js` — Email trigger

### Project Constraints
- `.planning/PROJECT.md` — Node 24, ap-southeast-1, no public S3, presigned URLs only, Bedrock global model IDs
- `.planning/ROADMAP.md` — Phase 4 goal, success criteria, rollback plan

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets (from Phase 3)
- `amplify/layer/lib/secretsCache.ts` — Use for ANTHROPIC_API_KEY retrieval (SSM → Secrets Manager per SEC-03)
- `amplify/layer/lib/dynamodbhelper.ts` — Use for all DynamoDB reads/writes within Lambdas
- `amplify/layer/lib/errorFactory.ts` — Error codes: BEDROCK_INVOKE_FAILED, BEDROCK_THROTTLING, BEDROCK_TIMEOUT

### Integration Points
- SQS queues: `pickpacer-trainingPlan-{env}` (trigger aiProcessor), `pickpacer-aiBatch-{env}` (trigger aiBatchResultProcessor) — already provisioned in Phase 2
- SNS topics: `pickpacer-notifications-{env}` — publish to trigger SMS/email Lambdas
- AppSync: `generateClient()` from `@aws-amplify/data` for DynamoDB mutations from Lambdas
- `amplify/data/resource.ts` — Schema models used: SeasonPlanGeneration, WeekPlanGeneration, TrainingPlan, TrainingPlanWeek, RunnerActivity

</code_context>

<deferred>
## Deferred Ideas

### Bedrock Quota Increase
- PIPELINE-07 note: "Bedrock service quota increase has been requested at least 24 hours before any production Bedrock call." This is a manual AWS console action outside the scope of code implementation — flag as pre-requisite for production deployment.
</deferred>

---
*Phase: 04-training-plan-pipeline-gating*
*Context gathered: 2026-03-27*
*[auto] Selected all gray areas: Lambda architecture, notification pattern, recursion circuit breaker, Bedrock error handling*
