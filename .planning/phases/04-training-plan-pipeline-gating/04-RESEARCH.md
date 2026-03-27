# Phase 4: Training Plan Pipeline (Gating) - Research

**Researched:** 2026-03-27
**Domain:** AWS Amplify Gen 2 Lambda pipeline + Amazon Bedrock AI + SQS/SNS async messaging
**Confidence:** HIGH (source code confirmed, AWS docs verified)

## Summary

Phase 4 migrates 5 Lambdas forming the gating end-to-end AI training plan pipeline: `generateTrainingPlan` (AppSync trigger) -> `pickpacer-trainingPlan-{env}` SQS -> `aiProcessorHandler` (Bedrock AI) -> `aiBatchResultProcessor` -> `processSendingSMS` + `emailProcessorFunction` (SNS-triggered). All Lambdas migrate to Node 24 TypeScript with AWS SDK v3, attach `pickpacer-generalLayer-{env}`, and must preserve zero business logic changes.

The architecture is SQS-first for async durability: `generateTrainingPlan` writes to a FIFO queue (per-user ordering), `aiProcessorHandler` is SQS-triggered, processes via Bedrock non-batching mode, writes results to DynamoDB, then enqueues to `pickpacer-aiBatch-{env}` FIFO. `aiBatchResultProcessor` is SQS-triggered, creates master/slave activities via AppSync mutations, and publishes to SNS topics to trigger SMS and email notification Lambdas.

Key technical challenges: (1) Amplify Gen 2 `defineFunction` does not natively support SQS event source mapping -- requires CDK custom resource in `backend.ts`; (2) Season plan recursion prevention via 3-layer circuit breaker (race-date check, generationWeekCount counter, DynamoDB idempotency); (3) Bedrock global inference profile ARNs must be confirmed in AWS console before Phase 4 (pre-existing blocker per STATE.md); (4) `aiBatchResultProcessor` has two invocation paths (SQS-triggered via `processAllBatches` action, and EventBridge-scheduled via `source === 'aws.events'`).

## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-32:** Each Lambda defined as separate `defineFunction` in `amplify/functions/{lambdaName}/resource.ts`
- **D-33:** All 5 Lambdas attach `pickpacer-generalLayer-{env}` via `layers: [layerArn]`
- **D-34:** SQS queues already provisioned in Phase 2. Lambda event source = SQS trigger via `addEventSource` in defineFunction
- **D-35:** `generateTrainingPlan` -> SQS `pickpacer-trainingPlan-{env}` -> `aiProcessorHandler`
- **D-36:** `aiProcessorHandler` -> Bedrock -> DynamoDB SeasonPlanGeneration/WeekPlanGeneration -> SQS `pickpacer-aiBatch-{env}`
- **D-37:** `aiBatchResultProcessor` -> creates master/slave activities in DynamoDB via AppSync mutations
- **D-38:** `aiBatchResultProcessor` publishes to SNS topic -> `processSendingSMS` triggered
- **D-39:** `aiBatchResultProcessor` publishes to SES -> `emailProcessorFunction` triggered
- **D-40:** Push notifications: same SNS topic -> mobile push via SNS platform endpoints
- **D-41:** Layer 1 circuit breaker: `aiBatchResultProcessor` reads `TrainingPlan.targetRaceDate`. If race date passed, skip next-week generation
- **D-42:** Layer 2 circuit breaker: SQS message body carries `generationWeekCount`. If `generationWeekCount >= totalWeeks`, stop
- **D-43:** Layer 3 circuit breaker: `WeekPlanGeneration` record checked before processing. If `generationStatus = 'completed'`, skip
- **D-44:** Exponential backoff: `baseDelay = 1000ms`, `maxDelay = 32000ms`, `exponentialFactor = 2`, `jitter = random(0, baseDelay)`. Max 5 retries
- **D-45:** `ThrottlingException` -> retry with backoff. `ModelTimeoutException` -> queue message back to SQS with extended visibilityTimeout
- **D-46:** Fallback chain: `global.anthropic.claude-sonnet-4-6` -> `global.anthropic.claude-sonnet-4-5-20250929-v1:0` -> throw error

### Claude's Discretion

- Folder structure under `amplify/functions/` -- use source folder names as Lambda names
- Exact `max_tokens` value -- set per-call based on plan complexity (season plan = larger)
- `defineFunction` memory/size settings -- match source Lambda configuration

### Deferred Ideas (OUT OF SCOPE)

- Bedrock quota increase: PIPELINE-07 note -- "Bedrock service quota increase has been requested at least 24 hours before any production Bedrock call." This is a manual AWS console action -- flag as pre-requisite for production deployment only.

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| PIPELINE-01 | `generateTrainingPlan` Lambda (Node 24 TS) sends SQS message to `pickpacer-trainingPlan-{env}` | SQS FIFO send pattern confirmed from source `generateAiInstructionForSeasonPlan.js` line 131-166 |
| PIPELINE-02 | Lambda distinguishes season vs week plan and builds correct prompt | Source resolvers.js maps `generateInitialTrainingPlan` and `generateWeekTrainingPlan` to separate logic files |
| PIPELINE-03 | `aiProcessorHandler` (Node 24 TS) calls Bedrock with explicit `max_tokens`, writes to DynamoDB | `bedrockHelper.js` confirms `InvokeModelCommand` pattern with `max_tokens` field |
| PIPELINE-04 | Bedrock handles `ThrottlingException` with exponential backoff, `ModelTimeoutException` queues for retry | `bedrockHelper.js` source confirms `ThrottlingException` handling; D-44/D-45 define backoff params |
| PIPELINE-05 | `aiBatchResultProcessor` creates master + slave activities, sends SMS + email + push | `upsertRunnerActivity.js` confirms `isPartOfTrainingPlan` flag; `snsHelper.js` confirms 3 SNS publish patterns |
| PIPELINE-06 | Season plan recursion: 3-layer circuit breaker | `batchingProcessor.js` lines 126-188 confirm season -> week generation flow; D-41/D-42/D-43 define the 3 layers |
| PIPELINE-07 | End-to-end verification | Full pipeline flow documented in ROADMAP.md success criteria |
| NOTIF-01 | SMS via `processSendingSMS` after plan generation | Source `processSendingSMS/src/index.js` confirms SNS-triggered pattern |
| NOTIF-02 | Email via SES + `emailProcessorFunction` after plan generation | Source `emailProcessorFunction/src/index.js` confirms SNS-triggered pattern |
| NOTIF-03 | Capacitor push via SNS platform endpoints | D-40 + `snsHelper.js` confirm same SNS topic for mobile push |

## Standard Stack

### Core Lambda Dependencies (from Layer + project constraints)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@aws-sdk/client-bedrock-runtime` | `^3.x` | Bedrock `InvokeModelCommand` | SDK v3 required for Node 24 (v2 not bundled) |
| `@aws-sdk/client-sqs` | `^3.x` | SQS send/receive | SDK v3 required for Node 24 |
| `@aws-sdk/client-sns` | `^3.x` | SNS publish | SDK v3 required for Node 24 |
| `@aws-sdk/client-ses` | `^3.x` | SES email send | SDK v3 required for Node 24 |
| `@aws-sdk/client-dynamodb` | `^3.x` | DynamoDB direct access | SDK v3 required for Node 24 |
| `@aws-sdk/lib-dynamodb` | `^3.x` | DynamoDB DocumentClient | Layer helper `dynamodbhelper.ts` uses this |
| `@aws-sdk/client-secrets-manager` | `^3.x` | Secrets Manager access | Phase 3 layer helper `secretsCache.ts` uses this |
| `@aws-amplify/data` | `~6.16.3` | AppSync client from Lambda | Required for mutations from `aiBatchResultProcessor` |
| `dayjs` | `~1.11.13` | Date handling | In layer already, used by `generateTrainingPlan` |

**Installation (per Lambda, not in layer):**
```bash
npm install @aws-sdk/client-bedrock-runtime @aws-sdk/client-sqs @aws-sdk/client-sns \
  @aws-sdk/client-ses @aws-sdk/client-dynamodb @aws-sdk/lib-dynamodb \
  @aws-amplify/data
```

### Amplify Gen 2 CDK (backend.ts)

| API | Purpose |
|-----|---------|
| `defineFunction` | Lambda function definition with `runtime: 24` |
| `lambda.LayerVersion` | Already provisioned in Phase 3 backend.ts |
| `lambda.EventSourceMapping` (CDK) | SQS event source for `aiProcessorHandler` and `aiBatchResultProcessor` |
| `sns.Subscription` | SNS -> Lambda subscriptions for notification Lambdas |
| CDK `SqsEventSource` | SQS queue to Lambda binding (used via CDK `EventSourceMapping`) |

**Note:** Amplify Gen 2 `defineFunction` does not expose `addEventSource` for SQS in its TypeScript API. The SQS event source mapping must be created via a CDK `EventSourceMapping` construct in `backend.ts` after the Amplify-generated Lambda is created. This requires using `backend.resources.lambda.getATTRIBUTE` or a CDK custom resource approach.

## Architecture Patterns

### Recommended Project Structure

```
amplify/
├── functions/
│   ├── generateTrainingPlan/
│   │   ├── resource.ts          # defineFunction + CDK SQS trigger
│   │   ├── handler.ts           # Node 24 TS entry point
│   │   └── src/                 # All source files migrated from paxers_amplify_4
│   │       ├── resolvers.ts     # Maps AppSync field -> handler
│   │       ├── logic/
│   │       │   ├── generateAiInstructionForSeasonPlan.ts
│   │       │   ├── generateAiInstructionForWeeklyTrainingPlan.ts
│   │       │   ├── initializeTrainingPlanData.ts
│   │       │   └── buildSeasonPlanPrompt.ts
│   │       └── helper/          # GraphQL helpers, mutation helpers
│   ├── aiProcessorHandler/
│   │   ├── resource.ts          # defineFunction + CDK SQS trigger
│   │   ├── handler.ts           # Node 24 TS entry point
│   │   └── src/
│   │       ├── resolver.ts      # Action dispatcher (generateSeasonPlan/generateWeeklyTrainingPlan)
│   │       ├── bedrockHelper.ts # invokeBedrockWithFallback
│   │       └── logic/
│   ├── aiBatchResultProcessor/
│   │   ├── resource.ts          # defineFunction + CDK SQS trigger
│   │   ├── handler.ts           # Node 24 TS entry point
│   │   └── src/
│   │       ├── resolver.ts      # processAllBatches action dispatcher
│   │       ├── logic/
│   │       │   ├── processAllBatches.ts
│   │       │   ├── seasonPlan/batchingProcessor.ts
│   │       │   └── weekPlan/batchingProcessor.ts
│   │       └── helper/
│   │           ├── snsHelper.ts  # publishToSNS, publishSeasonPlanCompleted
│   │           └── mutationHelper/
│   ├── processSendingSMS/
│   │   ├── resource.ts          # defineFunction + SNS subscription
│   │   └── handler.ts           # SNS event handler
│   └── emailProcessorFunction/
│       ├── resource.ts          # defineFunction + SNS subscription
│       └── handler.ts           # SNS event handler
```

### Pattern 1: SQS Event Source Mapping via CDK (Amplify Gen 2)

**Problem:** `defineFunction` does not expose SQS trigger configuration in its TypeScript API.
**Solution:** Use CDK `EventSourceMapping` in `backend.ts` after Amplify creates the Lambda.

```typescript
// amplify/backend.ts
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import { EventSourceMapping } from 'aws-cdk-lib/aws-lambda';

// After defineBackend() creates resources:
const aiProcessorFn = backend.resources.lambda.get('AiProcessorHandler');
const trainingPlanQueue = sqs.Queue.fromQueueArn(
  infraStack, 'TrainingPlanQueue',
  cdk.Fn.importValue('trainingPlanQueueArn')
);

new EventSourceMapping(infraStack, 'AiProcessorHandlerSqsTrigger', {
  target: aiProcessorFn,
  batchSize: 1,  // FIFO queue = batch size 1 for per-user ordering
  eventSourceArn: trainingPlanQueue.queueArn,
  reportBatchItemFailures: true, // Enable partial batch failures
});
```

**Key insight:** The Lambda `arn` is needed at synth time for the EventSourceMapping. In Amplify Gen 2, the Lambda is created by `defineFunction` which returns a CDK `lambda.Function`. The CDK `EventSourceMapping` construct requires `target: lambda.IFunction` (the CDK function object), not a string ARN.

**Verification:** Source `aiProcessorHandler/src/index.js` lines 91-250 show it handles `event.Records` (SQS event) and groups by `seasonPlanRecords` vs `weekPlanRecords`.

### Pattern 2: SNS-to-Lambda Trigger via CDK (Amplify Gen 2)

**Problem:** `defineFunction` does not natively support SNS subscriptions.
**Solution:** Use `sns.Subscription` in `backend.ts` after the Lambda is created.

```typescript
// amplify/backend.ts
const smsFn = backend.resources.lambda.get('ProcessSendingSMS');
const emailFn = backend.resources.lambda.get('EmailProcessorFunction');

new sns.Subscription(infraStack, 'SmsNotificationSubscription', {
  topic: sns.Topic.fromTopicArn(infraStack, 'SmsTopic',
    cdk.Fn.importValue('smsNotificationTopicArn')),
  endpoint: smsFn.functionArn,
  protocol: sns.SubscriptionProtocol.LAMBDA,
});

new sns.Subscription(infraStack, 'EmailNotificationSubscription', {
  topic: sns.Topic.fromTopicArn(infraStack, 'EmailTopic',
    cdk.Fn.importValue('emailNotificationTopicArn')),
  endpoint: emailFn.functionArn,
  protocol: sns.SubscriptionProtocol.LAMBDA,
});
```

### Pattern 3: Bedrock Non-Batching InvokeModelCommand

**What:** `aiProcessorHandler` calls Bedrock using `@aws-sdk/client-bedrock-runtime` `InvokeModelCommand`.
**When to use:** Every AI plan generation call in `aiProcessorHandler`.
**Example:**

```typescript
// amplify/functions/aiProcessorHandler/src/bedrockHelper.ts
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';

export async function callBedrockWithFallback(
  systemMessage: string,
  prompt: string,
  maxTokens: number,
  temperature: number,
  primaryModelId: string,
  fallbackModelId: string,
  ctx: any
): Promise<any> {
  const client = new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION ?? 'ap-southeast-1' });

  const requestBody = {
    anthropic_version: 'bedrock-2023-05-31',
    max_tokens: maxTokens,
    messages: [{ role: 'user', content: prompt }],
    system: systemMessage,
    temperature,
    top_k: 250,
  };

  const command = new InvokeModelCommand({
    modelId: primaryModelId,
    contentType: 'application/json',
    accept: 'application/json',
    body: Buffer.from(JSON.stringify(requestBody)),
  });

  try {
    const response = await client.send(command);
    return JSON.parse(Buffer.from(response.body).toString('utf-8'));
  } catch (primaryError: any) {
    const isThrottled =
      primaryError.name === 'ThrottlingException' ||
      (primaryError.$metadata?.httpStatusCode === 429);

    if (!isThrottled) throw primaryError;

    // Exponential backoff then fallback
    await sleep(randomBetween(0, 1000)); // jitter
    const fallbackCmd = new InvokeModelCommand({ ...command.input, modelId: fallbackModelId });
    const fallbackResponse = await client.send(fallbackCmd);
    return JSON.parse(Buffer.from(fallbackResponse.body).toString('utf-8'));
  }
}
```

**Source confirmed:** `paxers_amplify_4/amplify/backend/function/aiProcessorHandler/src/utils/bedrockHelper.js` lines 1-108 confirm exact pattern. D-44 defines backoff params: `baseDelay=1000ms, maxDelay=32000ms, exponentialFactor=2, jitter=random(0,baseDelay), maxRetries=5`.

### Pattern 4: AppSync Mutations from Lambda via generateClient

**What:** `aiBatchResultProcessor` calls AppSync mutations using `generateClient` from `@aws-amplify/data`.
**When to use:** All DynamoDB writes from `aiBatchResultProcessor` (master/slave activity creation).

```typescript
// amplify/functions/aiBatchResultProcessor/src/helper/graphqlRequestHelper.ts
import { generateClient } from '@aws-amplify/data';
import type { Schema } from '../../../data/resource';

const client = generateClient<Schema>({ authMode: 'iam' });

// Then in handler:
const response = await client.models.RunnerActivity.create({
  userId: userId,
  date: activityDate,
  title: activityTitle,
  type: 'activity',
  isPartOfTrainingPlan: true,  // master activity
  trainingPlanId: trainingPlanId,
  plannedSourceActivityId: undefined,  // master has no source
});
```

**Key insight:** Lambda execution role must have `appsync:GraphQL` IAM permissions. Auth mode must be `'iam'` (not `'userPool'`) since Lambda has no Cognito session. The `generateClient` from `@aws-amplify/data` (not `@aws-amplify/datastore`) auto-generates TypeScript types from the schema.

**Source confirmed:** `upsertRunnerActivity.js` lines 11-50 use `createUpdateDynamoData` which calls `Mutations.createRunnerActivity` -- this is the Gen 1 AppSync pattern. In Gen 2, replace with `generateClient` approach above.

### Pattern 5: Season Plan Recursion Circuit Breaker

**What:** 3 independent circuit breaker layers prevent infinite recursion when season plans trigger week plans which trigger next week season plans.
**When to use:** Every time `aiBatchResultProcessor` considers calling `generateTrainingPlan` for the next week.

```typescript
// Layer 1: Season-end check (targetRaceDate)
async function checkSeasonEnd(trainingPlanId: string, ctx: any): Promise<boolean> {
  const plan = await getItem<TrainingPlan>('TrainingPlan', { id: trainingPlanId });
  if (!plan?.targetRaceDate) return true; // no race date = allow
  const now = new Date();
  const raceDate = new Date(plan.targetRaceDate);
  return now <= raceDate; // allow only if race hasn't passed
}

// Layer 2: Generation depth counter (generationWeekCount in SQS message)
function checkGenerationDepth(generationWeekCount: number, totalWeeks: number): boolean {
  return generationWeekCount < totalWeeks;
}

// Layer 3: DynamoDB idempotency (completed WeekPlanGeneration)
async function checkIdempotency(weekPlanGenerationId: string): Promise<boolean> {
  const gen = await getItem<WeekPlanGeneration>('WeekPlanGeneration', { id: weekPlanGenerationId });
  return gen?.generationStatus !== 'completed';
}

// Usage in aiBatchResultProcessor after week plan completion:
if (await checkSeasonEnd(trainingPlanId, ctx) &&
    checkGenerationDepth(generationWeekCount, totalWeeks) &&
    await checkIdempotency(nextWeekGenId)) {
  // Recurse: call generateTrainingPlan for next week
}
```

**Source confirmed:** `batchingProcessor.js` lines 126-188 show season plan calls `generateWeekTrainingPlan` -> `generateTrainingPlan` recursively. D-41/D-42/D-43 define the 3 layers.

### Pattern 6: SNS Publish from Lambda (SDK v3)

**What:** `aiBatchResultProcessor` publishes completion notifications to SNS topics.
**When to use:** After master/slave activities are created in DynamoDB.

```typescript
// amplify/functions/aiBatchResultProcessor/src/helper/snsHelper.ts
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';

const snsClient = new SNSClient({ region: process.env.AWS_REGION ?? 'ap-southeast-1' });

export async function publishSeasonPlanCompleted(
  topicArn: string,
  ctx: any,
  data: { trainingPlanId: string; seasonPlanId: string; userEmail: string; runnerOverview: any }
): Promise<void> {
  const command = new PublishCommand({
    TopicArn: topicArn,
    Message: JSON.stringify({
      ctx,
      type: 'SEASON_PLAN_GENERATED',
      data,
      timestamp: new Date().toISOString(),
    }),
    Subject: 'SEASON_PLAN_GENERATED',
  });
  await snsClient.send(command);
}
```

**Source confirmed:** `snsHelper.js` lines 68-70 confirm `publishSeasonPlanCompleted` pattern. `emailProcessorFunction/src/index.js` lines 55-74 show SNS records are parsed from `record.Sns.Message`.

### Pattern 7: DynamoDB Conditional Write Idempotency

**What:** Use DynamoDB conditional writes to prevent duplicate processing when messages are retried.
**When to use:** Before writing a `WeekPlanGeneration` or `SeasonPlanGeneration` record that should only be processed once.

```typescript
// In aiBatchResultProcessor - check before processing
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { MarshallingOption } from '@aws-sdk/lib-dynamodb';

async function checkAndSetProcessing(weekPlanGenId: string): Promise<boolean> {
  // Try conditional put: fails if already exists with non-pending status
  try {
    await docClient.send(new PutCommand({
      TableName: 'WeekPlanGeneration',
      Item: { id: weekPlanGenId, generationStatus: 'processing' },
      ConditionExpression: 'attribute_not_exists(generationStatus) OR generationStatus = :pending',
      ExpressionAttributeValues: { ':pending': 'pending' },
    }));
    return true; // Successfully claimed
  } catch (err: any) {
    if (err.name === 'ConditionalCheckFailedException') {
      return false; // Already processing or completed
    }
    throw err;
  }
}
```

**Note:** The layer's `putItem` helper does not support conditional writes. The Lambda-specific code must use the DocumentClient directly with `ConditionExpression`.

### Pattern 8: SQS Partial Batch Failures

**What:** Lambda returns `batchItemFailures` array to tell SQS which messages should be retried.
**When to use:** `aiProcessorHandler` processes SQS batches where some messages fail while others succeed.

```typescript
// In aiProcessorHandler handler (SQS triggered)
export const handler = async (event: SQSEvent): Promise<SQSHandlerResult> => {
  const failedIds: string[] = [];

  for (const record of event.Records) {
    try {
      await processRecord(record);
    } catch (err) {
      failedIds.push(record.messageId);
    }
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ processed: event.Records.length - failedIds.length }),
    // SQS reads batchItemFailures for partial retry decisions
    batchItemFailures: failedIds.map(id => ({ itemIdentifier: id })),
  };
};
```

**Key insight:** `aiProcessorHandler` returns `batchItemFailures` to SQS (lines 236-250 of source `index.js`). The SQS queue must have `reportBatchItemFailures: true` in its EventSourceMapping config (CDK `reportBatchItemFailures: true`).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|------------|------------|-----|
| SQS event source mapping | `defineFunction` eventSource config (not exposed) | CDK `EventSourceMapping` in `backend.ts` | Gen 2 TypeScript API gap; CDK construct is the correct approach |
| SNS Lambda subscription | `defineFunction` sns config (not exposed) | CDK `sns.Subscription` in `backend.ts` | Same Gen 2 API gap |
| Bedrock invocation | Raw HTTP to Bedrock endpoint | `@aws-sdk/client-bedrock-runtime` `InvokeModelCommand` | Handles serialization, error types, streaming; source code uses it |
| AppSync from Lambda | Raw HTTP to AppSync | `generateClient` from `@aws-amplify/data` with `authMode: 'iam'` | Auto-generated TypeScript types from schema; IAM auth for Lambda |
| Exponential backoff | Custom sleep loop | D-44 params: `baseDelay=1000ms, maxDelay=32000ms, jitter` | Zero business logic change mandate -- exact params locked in D-44 |
| DynamoDB conditional write | blind `putItem` | `PutCommand` with `ConditionExpression` | Prevents duplicate processing from SQS retries |
| Secrets fetching | SSM Parameter Store | Layer's `getSecret()` from `secretsCache.ts` | TTL-based cache, single SM call per secret per Lambda invocation |

## Common Pitfalls

### Pitfall 1: CDK EventSourceMapping Requires Lambda CDK Object (Not String ARN)

**What goes wrong:** Attempting to create `EventSourceMapping` with `target: lambdaFunctionArn` string fails at synth time because `EventSourceMapping` expects `lambda.IFunction` (CDK object interface).
**Why it happens:** Amplify Gen 2 `defineFunction` returns a CDK `lambda.Function` object, not a string. The CDK `EventSourceMapping` construct requires this CDK object.
**How to avoid:** Use `backend.resources.lambda.get('FunctionName')` to get the CDK `lambda.Function` object, then pass it as `target`.
**Warning signs:** CDK synth error about `target` not accepting `string`.

### Pitfall 2: Bedrock Global Inference Profile ARN Not Confirmed

**What goes wrong:** Phase 4 code uses `arn:aws:bedrock:ap-southeast-1:865210472758:inference-profile/global.anthropic.claude-sonnet-4-6` from source constants, but STATE.md (line 104) flags this as unconfirmed.
**Why it happens:** The exact ARN for the `global.` prefix inference profile in `ap-southeast-1` must be verified in the AWS console before any Bedrock call.
**How to avoid:** Before Phase 4 implementation, confirm the ARN via AWS CLI: `aws bedrock get-inference-profile --region ap-southeast-1 --profile-id global.anthropic.claude-sonnet-4-6`. If ARN differs, update `BEDROCK_CONFIG.PRIMARY_MODEL_ID` in constants.
**Warning signs:** `ValidationException` or `AccessDeniedException` on first Bedrock call.

### Pitfall 3: SQS FIFO Visibility Timeout Too Short for Bedrock Call

**What goes wrong:** `aiProcessorHandler` Lambda times out while waiting for Bedrock response, causing SQS to redeliver the message. If the Bedrock call actually succeeded but the response write failed, the same generation runs twice.
**Why it happens:** Default SQS visibility timeout is 30s. Bedrock calls can take 30-60s. Source uses 600s (10 min) for `aiBatchQueue` (line 48 of `backend.ts`).
**How to avoid:** Ensure `aiProcessorHandler` Lambda timeout >= `pickpacer-trainingPlan-{env}` visibility timeout. The queue visibility timeout (600s) was set in Phase 2. Lambda timeout must be less than or equal to this.
**Warning signs:** Duplicate `SeasonPlanGeneration` records with `generationStatus = 'completed'` appearing.

### Pitfall 4: Season Plan Infinite Recursion

**What goes wrong:** Season plan completion triggers next week generation which triggers next season plan generation, creating an infinite loop.
**Why it happens:** The season -> week -> season -> week chain without circuit breakers.
**How to avoid:** All 3 layers (D-41 race-date check, D-42 generationWeekCount, D-43 idempotency guard) must be implemented together. No single layer is sufficient.
**Warning signs:** `WeekPlanGeneration` records with incrementing `generationWeekCount` values approaching `totalWeeks`; DLQ messages accumulating.

### Pitfall 5: Notification Lambda SNS Parsing Error

**What goes wrong:** `emailProcessorFunction` and `processSendingSMS` expect SNS records but receive different record structure.
**Why it happens:** `processSendingSMS` receives SNS records (lines 77-78 of source `index.js`: `record.EventSource === 'aws:sns'`). `emailProcessorFunction` also receives SNS records (lines 56-64). Both must handle the SNS envelope format `{ ctx, type, data, timestamp }`.
**How to avoid:** Confirm both Lambdas use the same `snsHelper.publishToSNS` envelope format. The `parseRecord` function in `emailProcessorFunction/src/index.js` handles both `aws:sns` (capital E) and `aws:sqs` (lower e) -- the SNS path must match `snsHelper.ts` exactly.
**Warning signs:** `emailType` is `undefined` in notification Lambda logs.

### Pitfall 6: Lambda Layer ARN Reference Timing

**What goes wrong:** `layers: [generalLayer.layerVersionArn]` in `defineFunction` uses a CDK token that is only resolved at synth time. If the layer hasn't been deployed yet, `ampx sandbox` fails.
**Why it happens:** Amplify Gen 2 layers are CDK resources. The ARN reference is a CloudFormation token.
**How to avoid:** Run `ampx sandbox` in Phase 3 before Phase 4 starts. Ensure layer is deployed and ARN is stable before referencing it. The layer ARN is stored in `amplify_outputs.json` via `backend.addOutput({ custom: { generalLayerArn } })` -- use the CDK token approach for reliable cross-reference.
**Warning signs:** `ResourceNotFoundException` for layer ARN during sandbox deploy.

## Runtime State Inventory

> This is a new-greensfield phase -- no rename/refactor/migration of existing named resources. The 5 Lambdas being created are new Amplify Gen 2 definitions. However, they replace Lambda functions that exist in paxers_amplify_4. Runtime state below refers to the paxers_amplify_4 production stack.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | None in Phase 4 scope -- `generateTrainingPlan` writes to `SeasonPlanGeneration`/`WeekPlanGeneration` DynamoDB tables which are NEW Gen 2 tables in the new stack, not the source tables | None -- fresh tables |
| Live service config | paxers_amplify_4 SQS queues (`paxers-trainingPlan-dev.fifo`, `paxers-aiBatch-dev.fifo`) have existing messages in production | None in Phase 4 -- Phase 6 data migration handles cutover |
| OS-registered state | None | None |
| Secrets/env vars | `ANTHROPIC_API_KEY` in SSM Parameter Store (prod) -- used by source Lambdas | Phase 4 reads from Secrets Manager via layer `getSecret()` per D-44 notes. Must create `pickpacer/bedrock/anthropic-api-key` secret in AWS Secrets Manager before Phase 4 |
| Build artifacts | None | None |

**Pre-deployment prerequisites for Phase 4:**
- `ANTHROPIC_API_KEY` stored in AWS Secrets Manager (not SSM) per SEC-03
- `MOVIDER_API_KEY` + `MOVIDER_API_SECRET` stored in AWS Secrets Manager
- `ODOO_*` secrets in AWS Secrets Manager (for `emailProcessorFunction` invoicing)
- Bedrock global inference profile ARN confirmed via AWS console

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node 24 | All 5 Lambdas | Host: 24.x | Host: 24.2.0 | None -- project constraint |
| AWS SDK v3 | All Lambdas | Layer: `^3.x` | Layer: ~3.1018.0 | None -- Node 24 requirement |
| `pickpacer-generalLayer-{env}` | All 5 Lambdas | Undeployed | Phase 3 output | None -- Phase 3 must complete first |
| Bedrock (`global.anthropic.claude-sonnet-4-6`) | `aiProcessorHandler` | Unverified | ARN not confirmed per STATE.md | Fallback to `global.anthropic.claude-sonnet-4-5-20250929-v1:0` |
| `pickpacer-trainingPlan-{env}` SQS | `generateTrainingPlan` send, `aiProcessorHandler` trigger | Provisioned (Phase 2) | FIFO, 600s visibility | None |
| `pickpacer-aiBatch-{env}` SQS | `aiProcessorHandler` send, `aiBatchResultProcessor` trigger | Provisioned (Phase 2) | FIFO, 600s visibility | None |
| SNS topics (3x) | `aiBatchResultProcessor` publish, SMS/email Lambda triggers | Provisioned (Phase 2) | 3 topics ready | None |
| Amplify Gen 2 `defineFunction` | Lambda definitions | Available | `@aws-amplify/backend`: `^1.21.1` | None |
| CDK `EventSourceMapping` | SQS event source wiring | Available | `aws-cdk-lib`: `^2.x` | None |
| `@aws-amplify/data` | AppSync client from Lambda | Available | `~6.16.3` | None |

**Missing dependencies with no fallback:**
- **Bedrock global inference profile ARN** -- must be confirmed in AWS console before Phase 4 implementation starts. STATE.md line 104 is explicit: "Bedrock global inference profile ARN for `ap-southeast-1` must be confirmed in AWS console before Phase 4"

**Missing dependencies with fallback:**
- **Secrets in AWS Secrets Manager** -- must be created before Phase 4. Secrets Manager is already in the layer (`secretsCache.ts`) but the actual secrets don't exist yet.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest (per Phase 3 layer testing pattern) |
| Config file | None yet -- per Lambda unit tests |
| Quick run command | `vitest run` (per Lambda directory) |
| Full suite command | `npm test` from root (when all Lambdas have tests) |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| PIPELINE-01 | `generateTrainingPlan` sends SQS message to correct queue with correct body shape | Unit | `vitest run src/logic/__tests__/generateAiInstructionForSeasonPlan.test.ts` | No -- need to create |
| PIPELINE-02 | Season vs week plan detection from AppSync event | Unit | `vitest run src/resolvers.test.ts` | No -- need to create |
| PIPELINE-03 | `aiProcessorHandler` calls Bedrock with correct model + max_tokens | Unit | `vitest run src/bedrockHelper.test.ts` | No -- need to create |
| PIPELINE-04 | Exponential backoff + fallback chain on ThrottlingException | Unit | `vitest run src/bedrockHelper.test.ts` | No -- need to create |
| PIPELINE-05 | Master + slave activities created with correct `isPartOfTrainingPlan` flag | Unit | `vitest run src/helper/mutationHelper/upsertRunnerActivity.test.ts` | No -- need to create |
| PIPELINE-06 | All 3 circuit breaker layers trigger correctly | Unit | `vitest run src/logic/__tests__/circuitBreaker.test.ts` | No -- need to create |
| NOTIF-01 | SMS Lambda triggered via SNS, calls Movider API | Integration | Manual: trigger from SNS topic, verify SMS received | Manual only |
| NOTIF-02 | Email Lambda triggered via SNS, calls SES | Integration | Manual: trigger from SNS topic, verify email received | Manual only |
| NOTIF-03 | Push notification via SNS platform endpoints | Integration | Manual: trigger from SNS topic, verify push received | Manual only |

### Sampling Rate
- **Per task commit:** `vitest run` per changed Lambda
- **Per wave merge:** All Lambda tests via `npm test`
- **Phase gate:** All unit tests green + manual notification integration verified

### Wave 0 Gaps
- [ ] `amplify/functions/generateTrainingPlan/src/__tests__/` -- test files for SQS send, resolver dispatch
- [ ] `amplify/functions/aiProcessorHandler/src/__tests__/` -- test files for Bedrock call, fallback, SQS record grouping
- [ ] `amplify/functions/aiProcessorHandler/src/bedrockHelper.test.ts` -- exponential backoff + fallback chain
- [ ] `amplify/functions/aiBatchResultProcessor/src/__tests__/` -- test files for master/slave creation, circuit breaker
- [ ] `amplify/functions/processSendingSMS/src/__tests__/` -- SNS record parsing, Movider API call
- [ ] `amplify/functions/emailProcessorFunction/src/__tests__/` -- SNS record parsing, SES send
- [ ] Framework install: `vitest` (if not already in root package.json)

## Sources

### Primary (HIGH confidence)
- [paxers_amplify_4 generateTrainingPlan/src/index.js](file:///home/lenovo/paxers_amplify_4/amplify/backend/function/generateTrainingPlan/src/index.js) -- SQS send pattern, AppSync resolver entry point
- [paxers_amplify_4 aiProcessorHandler/src/index.js](file:///home/lenovo/paxers_amplify_4/amplify/backend/function/aiProcessorHandler/src/index.js) -- SQS record handling, Bedrock invocation entry
- [paxers_amplify_4 aiProcessorHandler/src/utils/bedrockHelper.js](file:///home/lenovo/paxers_amplify_4/amplify/backend/function/aiProcessorHandler/src/utils/bedrockHelper.js) -- `InvokeModelCommand` pattern, ThrottlingException handling
- [paxers_amplify_4 aiBatchResultProcessor/src/index.js](file:///home/lenovo/paxers_amplify_4/amplify/backend/function/aiBatchResultProcessor/src/index.js) -- EventBridge + SQS handling
- [paxers_amplify_4 aiBatchResultProcessor/src/logic/processAllBatches.js](file:///home/lenovo/paxers_amplify_4/amplify/backend/function/aiBatchResultProcessor/src/logic/processAllBatches.js) -- batch processing flow
- [paxers_amplify_4 aiBatchResultProcessor/src/logic/seasonPlan/batchingProcessor.js](file:///home/lenovo/paxers_amplify_4/amplify/backend/function/aiBatchResultProcessor/src/logic/seasonPlan/batchingProcessor.js) -- season plan recursion, circuit breaker layer 1
- [paxers_amplify_4 aiBatchResultProcessor/src/helper/snsHelper.js](file:///home/lenovo/paxers_amplify_4/amplify/backend/function/aiBatchResultProcessor/src/helper/snsHelper.js) -- SNS publish pattern
- [paxers_amplify_4 processSendingSMS/src/index.js](file:///home/lenovo/paxers_amplify_4/amplify/backend/function/processSendingSMS/src/index.js) -- SNS-triggered Lambda pattern
- [paxers_amplify_4 emailProcessorFunction/src/index.js](file:///home/lenovo/paxers_amplify_4/amplify/backend/function/emailProcessorFunction/src/index.js) -- SNS record parsing, SES
- [paxers_amplify_4 aiProcessorHandler/src/constants.js](file:///home/lenovo/paxers_amplify_4/amplify/backend/function/aiProcessorHandler/src/constants.js) -- Bedrock model IDs, region, max_tokens
- [AWS Lambda SQS Event Source Mapping docs](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html) -- SQS partial batch failures, visibility timeout
- [AWS CDK Lambda Event Sources](https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_lambda_event_sources-readme.html) -- `SqsEventSource` pattern
- [AWS SDK v3 Bedrock Runtime InvokeModelCommand examples](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_bedrock-runtime_code_examples.html) -- InvokeModelCommand code pattern, error types

### Secondary (MEDIUM confidence)
- [Amplify Gen 2 Functions configure](https://docs.amplify.aws/react/build-a-backend/functions/configure-functions/) -- `defineFunction` API surface (limited SQS/SNS support documented)
- [04-CONTEXT.md decisions](file:///home/lenovo/pickpacer_app/.planning/phases/04-training-plan-pipeline-gating/04-CONTEXT.md) -- D-32 through D-46 locked decisions
- [Phase 3 context](file:///home/lenovo/pickpacer_app/.planning/phases/03-lambda-layer-data-schema/03-CONTEXT.md) -- Layer helper modules, secretsCache pattern

### Tertiary (LOW confidence)
- AppSync `generateClient` Lambda usage with `authMode: 'iam'` -- not explicitly documented for Gen 2 Lambda context; inferred from Gen 1 pattern and Amplify Data docs

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all libraries confirmed in CLAUDE.md, AWS SDK v3 docs verified
- Architecture: HIGH -- source code is definitive; CDK patterns verified via AWS docs
- Pitfalls: HIGH -- all pitfalls derived from source code analysis and AWS documentation
- Bedrock ARN confirmation: LOW -- not verified in AWS console; flagged as blocker

**Research date:** 2026-03-27
**Valid until:** 2026-04-26 (30 days -- AWS Amplify Gen 2 API surface is stable)
