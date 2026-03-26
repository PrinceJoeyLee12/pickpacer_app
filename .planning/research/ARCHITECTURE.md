# Architecture Patterns

**Project:** Pickpacer — Amplify Gen 2 + SQS async AI pipeline + Capacitor mobile
**Researched:** 2026-03-25
**Overall confidence:** HIGH (all patterns verified against official AWS documentation)

---

## System Overview

Pickpacer is a React + Amplify Gen 2 web app wrapped in Capacitor for iOS/Android. The core
async pipeline chains three Lambda functions through two SQS queues to call Amazon Bedrock and
write training activities to DynamoDB. All AWS resources are created manually — Amplify
auto-provisioning is used only for Cognito, AppSync, and DynamoDB schema.

```
Client (React/Capacitor)
  │
  ├── AppSync (GraphQL) ──────────────────────────────────────────────────────┐
  │       │                                                                    │
  │       ├── Amplify-managed DynamoDB tables (via schema)                    │
  │       └── Custom JS resolvers (replaces all Gen 1 VTL)                   │
  │                                                                            │
  └── REST / direct Lambda invocations                                         │
                                                                               │
                                                                               ▼
generateTrainingPlan Lambda
  │ sends message
  ▼
pickpacer-trainingPlan-{env} SQS (Standard)
  │ triggers
  ▼
aiProcessorHandler Lambda ──── Amazon Bedrock (claude-sonnet-4-6 → 4-5 fallback)
  │ sends message
  ▼
pickpacer-aiBatch-{env} SQS (Standard)
  │ triggers
  ▼
aiBatchResultProcessor Lambda
  ├── writes master + slave Activity records to DynamoDB
  ├── sends to pickpacer-notifications-{env} SNS (SES + SMS subscribers)
  └── [season plan only] calls generateTrainingPlan again for next week
           │
           └── back to pickpacer-trainingPlan-{env} SQS (loop, not recursion)

Side queues (independent flows):
  pickpacer-paymentWebhook-{env}   : PayMongo webhook → paymentHooksProcessor Lambda
  pickpacer-scheduledTasks-{env}   : EventBridge rule → scheduledTasksRunner Lambda
  pickpacer-wearableSync-{env}     : OAuth callback → per-wearable Lambda
```

---

## 1. Amplify Gen 2 Custom Resource Wiring (SQS, SNS, CDK Override)

### The Three-Layer Resource Model

Amplify Gen 2 organizes infrastructure in three layers:

| Layer | What It Is | How You Modify It |
|-------|------------|-------------------|
| Amplify-managed | Auth, Data, Storage auto-provisioned | `defineAuth`, `defineData`, schema |
| CDK overrides | Modify Amplify-generated CFN resources | `backend.auth.resources.cfnResources` |
| Custom stacks | Fully custom resources (SQS, SNS, etc.) | `backend.createStack('name')` |

### Pattern: Custom Stack for SQS and SNS

All SQS queues and SNS topics for Pickpacer are NOT auto-provisioned. They live in a custom
CDK stack inside `amplify/backend.ts`:

```typescript
// amplify/backend.ts
import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaEventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Duration } from 'aws-cdk-lib';

const backend = defineBackend({ auth, data });

const env = process.env.AMPLIFY_APP_ENV ?? 'dev';

const asyncStack = backend.createStack('PickpacerAsyncPipeline');

// --- DLQs first (required before source queues) ---
const trainingPlanDLQ = new sqs.Queue(asyncStack, 'TrainingPlanDLQ', {
  queueName: `pickpacer-trainingPlan-dlq-${env}`,
  retentionPeriod: Duration.days(14),
});

const aiBatchDLQ = new sqs.Queue(asyncStack, 'AiBatchDLQ', {
  queueName: `pickpacer-aiBatch-dlq-${env}`,
  retentionPeriod: Duration.days(14),
});

// --- Source queues (Standard, not FIFO — see decision below) ---
const trainingPlanQueue = new sqs.Queue(asyncStack, 'TrainingPlanQueue', {
  queueName: `pickpacer-trainingPlan-${env}`,
  visibilityTimeout: Duration.seconds(900), // 6x Lambda timeout (150s)
  retentionPeriod: Duration.days(4),
  deadLetterQueue: { queue: trainingPlanDLQ, maxReceiveCount: 5 },
});

const aiBatchQueue = new sqs.Queue(asyncStack, 'AiBatchQueue', {
  queueName: `pickpacer-aiBatch-${env}`,
  visibilityTimeout: Duration.seconds(900),
  retentionPeriod: Duration.days(4),
  deadLetterQueue: { queue: aiBatchDLQ, maxReceiveCount: 5 },
});

// --- Notifications SNS topic ---
const notificationsTopic = new sns.Topic(asyncStack, 'NotificationsTopic', {
  topicName: `pickpacer-notifications-${env}`,
  displayName: 'Pickpacer Notifications',
});
// SES + SMS subscribers added here via subscriptions.EmailSubscription / SmsSubscription

// --- Payment webhook queue ---
const paymentWebhookDLQ = new sqs.Queue(asyncStack, 'PaymentWebhookDLQ', {
  queueName: `pickpacer-paymentWebhook-dlq-${env}`,
  retentionPeriod: Duration.days(14),
});
const paymentWebhookQueue = new sqs.Queue(asyncStack, 'PaymentWebhookQueue', {
  queueName: `pickpacer-paymentWebhook-${env}`,
  visibilityTimeout: Duration.seconds(180),
  deadLetterQueue: { queue: paymentWebhookDLQ, maxReceiveCount: 3 },
});

// Scheduled tasks and wearable sync queues follow same pattern...
```

### Pattern: Wiring Lambdas to Queues via Event Source Mapping

```typescript
// After Lambda functions are defined (see section 2), wire them to queues:
const aiProcessorFn = lambda.Function.fromFunctionName(
  asyncStack, 'AiProcessorHandler', `aiProcessorHandler-${env}`
);

aiProcessorFn.addEventSource(new lambdaEventSources.SqsEventSource(trainingPlanQueue, {
  batchSize: 1,          // Process one training plan message at a time
  maxConcurrency: 5,     // Allow up to 5 concurrent Bedrock calls
  reportBatchItemFailures: true,  // Partial batch failure support
}));
```

### Pattern: Accessing Amplify-Generated Resources from Custom Stacks

To pass the Amplify-managed DynamoDB table ARN into a custom Lambda's environment:

```typescript
// In backend.ts, after defineBackend:
const activityTableArn = backend.data.resources.tables['Activity'].tableArn;
const activityTableName = backend.data.resources.tables['Activity'].tableName;

// Then grant access on the Lambda execution role (see section 2)
```

### Pattern: CDK Override of Amplify-Generated Resources

When you need to modify an Amplify-managed resource (e.g., add Cognito callback URLs):

```typescript
// L2 override (higher-level construct):
const userPool = backend.auth.resources.userPool;
userPool.addClient('CapacitorMobileClient', { /* ... */ });

// L1 override (raw CloudFormation property):
const { cfnUserPool } = backend.auth.resources.cfnResources;
cfnUserPool.addPropertyOverride('Policies.PasswordPolicy.MinimumLength', 8);
```

Sources: [Custom resources](https://docs.amplify.aws/react/build-a-backend/add-aws-services/custom-resources/), [Overriding resources](https://docs.amplify.aws/react/build-a-backend/add-aws-services/overriding-resources/)

---

## 2. Custom Lambda Functions: IAM Permissions Pattern

### Two Function Categories in Pickpacer

| Category | Definition | Who Manages IAM |
|----------|------------|-----------------|
| Amplify-defined functions | `defineFunction()` in `amplify/functions/` | Amplify + CDK extension |
| Custom CDK functions | `new lambda.Function()` in custom stack | CDK directly |

For Pickpacer, all 16 in-scope Lambdas are provisioned outside Amplify's defineFunction because
they predate Amplify Gen 2 and use shared Lambda layers. Use the **custom CDK function** pattern.

### Pattern: Custom Lambda with Full IAM Configuration

```typescript
// amplify/backend.ts (inside the asyncStack)
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';

const aiProcessorHandler = new lambda.Function(asyncStack, 'AiProcessorHandler', {
  functionName: `aiProcessorHandler-${env}`,
  runtime: lambda.Runtime.NODEJS_20_X,
  handler: 'index.handler',
  code: lambda.Code.fromAsset('../lambdas/aiProcessorHandler/dist'),
  timeout: Duration.seconds(150),  // Bedrock calls can be slow
  memorySize: 512,
  layers: [pickpacerLayer],        // shared helpers layer
  environment: {
    ACTIVITY_TABLE_NAME: activityTableName,
    AI_BATCH_QUEUE_URL: aiBatchQueue.queueUrl,
    NOTIFICATION_TOPIC_ARN: notificationsTopic.topicArn,
    SECRETS_ARN: `arn:aws:secretsmanager:ap-southeast-1:${accountId}:secret:pickpacer/${env}/config`,
    ENV: env,
  },
});
```

### IAM Permission Grants by Service

**DynamoDB (via Amplify-managed table):**

```typescript
// Grant method (preferred — uses least privilege automatically):
backend.data.resources.tables['Activity'].grantReadWriteData(aiProcessorHandler);
backend.data.resources.tables['Activity'].grantReadWriteData(aiBatchResultProcessor);

// Or manual policy statement:
aiBatchResultProcessor.addToRolePolicy(new iam.PolicyStatement({
  sid: 'DynamoDBActivityAccess',
  actions: ['dynamodb:PutItem', 'dynamodb:GetItem', 'dynamodb:UpdateItem', 'dynamodb:Query'],
  resources: [
    activityTableArn,
    `${activityTableArn}/index/*`,  // Must include index ARNs for GSI queries
  ],
}));
```

**Amazon Bedrock:**

```typescript
aiProcessorHandler.addToRolePolicy(new iam.PolicyStatement({
  sid: 'BedrockInvoke',
  actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
  resources: [
    'arn:aws:bedrock:ap-southeast-1::foundation-model/anthropic.claude-sonnet-4-6',
    'arn:aws:bedrock:ap-southeast-1::foundation-model/anthropic.claude-sonnet-4-5',
  ],
}));
```

**SQS (send messages to downstream queues):**

```typescript
// Grant method:
aiBatchQueue.grantSendMessages(aiProcessorHandler);
trainingPlanQueue.grantSendMessages(aiBatchResultProcessor);  // for season plan recursion

// Manual:
aiProcessorHandler.addToRolePolicy(new iam.PolicyStatement({
  sid: 'SQSSendToAiBatch',
  actions: ['sqs:SendMessage'],
  resources: [aiBatchQueue.queueArn],
}));
```

**SNS (publish notifications):**

```typescript
notificationsTopic.grantPublish(aiBatchResultProcessor);
```

**Secrets Manager (read credentials):**

```typescript
aiBatchResultProcessor.addToRolePolicy(new iam.PolicyStatement({
  sid: 'SecretsManagerRead',
  actions: ['secretsmanager:GetSecretValue'],
  resources: [
    `arn:aws:secretsmanager:ap-southeast-1:${accountId}:secret:pickpacer/${env}/config-*`,
  ],
}));
```

**S3 presigned URL generation (no public access):**

```typescript
s3Bucket.grantReadWrite(aiProcessorHandler);
// The s3:GetObject + s3:PutObject permissions enable presigned URL generation.
// No bucket policy grants public access — presigned URLs only.
```

### Principle of Least Privilege Checklist

- Never use `*` resource for Bedrock, DynamoDB, or Secrets Manager
- Scope DynamoDB ARNs to include `/index/*` suffix when Lambda queries GSIs
- Scope Secrets Manager ARNs with a wildcard suffix for the version suffix (`-*`), not the full path
- The event source mapping (SQS trigger) requires `sqs:ReceiveMessage`, `sqs:DeleteMessage`,
  `sqs:GetQueueAttributes` — the CDK `SqsEventSource` construct grants these automatically

Sources: [Grant access to other resources](https://docs.amplify.aws/react/build-a-backend/functions/grant-access-to-other-resources/), [Connect to Bedrock](https://docs.amplify.aws/react/build-a-backend/data/custom-business-logic/connect-bedrock/)

---

## 3. Amplify Gen 2 AppSync: Custom Resolvers (VTL → JS)

### VTL is Dead in Gen 2

Amplify Gen 2 drops VTL entirely. All Gen 1 custom VTL resolvers must be rewritten as either:

1. **AppSync JS resolvers** (`a.handler.custom()`) — preferred for data mapping logic, no cold
   starts, no Lambda cost, runs directly in AppSync runtime
2. **Lambda function resolvers** (`a.handler.function()`) — for complex business logic requiring
   full Node.js environment

### Pattern: AppSync JS Resolver (replaces VTL)

Define in schema:

```typescript
// amplify/data/resource.ts
const schema = a.schema({
  Activity: a.model({ /* fields */ }),

  getActivitiesForCalendar: a
    .query()
    .arguments({ userId: a.string(), startDate: a.string(), endDate: a.string() })
    .returns(a.ref('Activity').array())
    .authorization(allow => [allow.owner()])
    .handler(a.handler.custom({
      dataSource: a.ref('Activity'),
      entry: './resolvers/getActivitiesForCalendar.js',
    })),
});
```

Create `amplify/data/resolvers/getActivitiesForCalendar.js`:

```javascript
import { util } from '@aws-appsync/utils';

export function request(ctx) {
  return {
    operation: 'Query',
    index: 'byOwnerAndDate',  // GSI name
    query: {
      expression: '#owner = :owner AND #activityDate BETWEEN :start AND :end',
      expressionNames: {
        '#owner': 'owner',
        '#activityDate': 'activityDate',
      },
      expressionValues: {
        ':owner': util.dynamodb.toDynamoDB(ctx.args.userId),
        ':start': util.dynamodb.toDynamoDB(ctx.args.startDate),
        ':end': util.dynamodb.toDynamoDB(ctx.args.endDate),
      },
    },
    limit: ctx.args.limit ?? 100,
    nextToken: ctx.args.nextToken,
  };
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type);
  return ctx.result.items;
}
```

### Pattern: Lambda Resolver (for complex logic)

```typescript
// schema definition:
generatePlan: a
  .mutation()
  .arguments({ userId: a.string(), planType: a.string() })
  .returns(a.customType({ jobId: a.string() }))
  .authorization(allow => [allow.authenticated()])
  .handler(a.handler.function(generateTrainingPlanFn))
```

### Handler Mixing Rule

**Critical constraint:** All handlers for a single operation must be the same type. You cannot
mix `a.handler.custom()` and `a.handler.function()` on the same query/mutation. If you need
both data mapping AND Lambda logic, use Lambda for the whole operation.

### Migration Mapping: Gen 1 VTL → Gen 2 JS

| Gen 1 VTL Pattern | Gen 2 Equivalent |
|-------------------|-----------------|
| `$util.dynamodb.toDynamoDB()` | `util.dynamodb.toDynamoDB()` |
| `$util.error()` | `util.error()` |
| `$ctx.args` | `ctx.args` |
| `$ctx.identity.username` | `ctx.identity.username` |
| Pipeline resolvers | Multiple handlers in array: `.handler([h1, h2])` |
| `#set($pk = $util.defaultIfNull($ctx.args.id, $util.autoId()))` | `const pk = ctx.args.id ?? util.autoId()` |

Sources: [Add custom queries and mutations](https://docs.amplify.aws/react/build-a-backend/data/custom-business-logic/)

---

## 4. Capacitor + Amplify Gen 2 Cognito Auth Flow

### OAuth Redirect URI Architecture

The critical challenge: Cognito's Hosted UI redirects after authentication. In a web browser,
this is a plain HTTPS URL. In Capacitor on mobile, the app must intercept the redirect using a
custom URL scheme or Universal Links.

```
Mobile Auth Flow:
  User taps "Sign In"
      │
      ▼
  Amplify.signInWithRedirect()
      │ opens
      ▼
  ASWebAuthenticationSession (iOS) / Chrome Custom Tab (Android)
      │ user authenticates on Cognito Hosted UI
      ▼
  Cognito redirects to: pickpacer://callback?code=...
      │ OS intercepts custom scheme
      ▼
  Capacitor App Handler receives code
      │
      ▼
  Amplify exchanges code for tokens (PKCE)
      │
      ▼
  Tokens stored in custom secure storage
```

### Cognito Configuration Required

In the Cognito App Client (via CDK override or console):

```typescript
const userPoolClient = backend.auth.resources.userPool.addClient('CapacitorClient', {
  oAuth: {
    flows: { authorizationCodeGrant: true },  // PKCE required for mobile
    scopes: [/* openid, email, profile */],
    callbackUrls: [
      'https://pickpacer.app/callback',        // web
      'pickpacer://callback',                   // iOS custom scheme
      'pickpacer://callback',                   // Android custom scheme (same)
    ],
    logoutUrls: [
      'https://pickpacer.app',
      'pickpacer://logout',
    ],
  },
  generateSecret: false,  // Public client — no secret for mobile/SPA
});
```

### Amplify JS Configuration for Capacitor

```typescript
// src/main.tsx or amplify configuration
import { Amplify } from 'aws-amplify';

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: '...',
      userPoolClientId: '...',
      loginWith: {
        oauth: {
          domain: 'pickpacer.auth.ap-southeast-1.amazoncognito.com',
          scopes: ['openid', 'email', 'profile'],
          redirectSignIn: [
            'https://pickpacer.app/callback',
            'pickpacer://callback',
          ],
          redirectSignOut: [
            'https://pickpacer.app',
            'pickpacer://logout',
          ],
          responseType: 'code',  // Authorization Code with PKCE
        },
      },
    },
  },
});
```

### iOS Setup (capacitor.config.ts + Info.plist)

```typescript
// capacitor.config.ts
const config: CapacitorConfig = {
  appId: 'app.pickpacer',
  appName: 'Pickpacer',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    App: {
      launchUrl: 'pickpacer://callback',
    },
  },
};
```

In `ios/App/App/Info.plist`, add a URL scheme entry:
```xml
<key>CFBundleURLTypes</key>
<array>
  <dict>
    <key>CFBundleURLSchemes</key>
    <array>
      <string>pickpacer</string>
    </array>
  </dict>
</array>
```

In `android/app/src/main/AndroidManifest.xml`:
```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data android:scheme="pickpacer" android:host="callback" />
</intent-filter>
```

### Token Storage: Custom Secure Storage for Capacitor

The default `localStorage` is NOT appropriate for mobile. Implement the Amplify
`KeyValueStorageInterface` using Capacitor Preferences (backed by Keychain on iOS,
SharedPreferences + Keystore on Android):

```typescript
import { Preferences } from '@capacitor/preferences';

const secureStorage = {
  async setItem(key: string, value: string) {
    await Preferences.set({ key, value });
  },
  async getItem(key: string): Promise<string | null> {
    const { value } = await Preferences.get({ key });
    return value;
  },
  async removeItem(key: string) {
    await Preferences.remove({ key });
  },
  async clear() {
    await Preferences.clear();
  },
};

Amplify.configure({
  Auth: {
    Cognito: {
      // ... same config as above
      tokenProvider: {
        getTokens: ...,
      },
    },
  },
  Storage: { storage: secureStorage },  // Applied globally to Amplify token storage
});
```

### Refresh Token Handling

Amplify JS v6+ handles refresh token rotation automatically. The SDK:
1. Checks access token expiry before each API call
2. Uses the refresh token to silently obtain a new access token
3. Calls Cognito's `/oauth2/token` endpoint with `grant_type=refresh_token`
4. Stores the new tokens via the configured storage backend

Refresh tokens in Cognito default to 30 days. Set to match business requirements in Cognito
App Client settings. On mobile, if the refresh token expires, the user must re-authenticate.

### Wearable OAuth Deep Links

The wearable OAuth flows (Garmin, COROS, Strava) use the same custom scheme pattern but
with distinct paths to avoid conflicts:

```
pickpacer://oauth/garmin/callback
pickpacer://oauth/strava/callback
pickpacer://oauth/coros/callback
```

These are handled by Capacitor's App plugin `appUrlOpen` listener and routed to the
appropriate wearable sync Lambda.

Sources: [Tokens and credentials](https://docs.amplify.aws/react/build-a-backend/auth/concepts/tokens-and-credentials/), [External identity providers](https://docs.amplify.aws/react/build-a-backend/auth/concepts/external-identity-providers/)

---

## 5. Recursive Season Plan Generation: Circuit Breaker Pattern

### The Problem

The season plan flow is intentionally "recursive" from a user-perspective:

```
aiBatchResultProcessor processes week N
  └── if season plan mode: sends message to trainingPlanQueue for week N+1
        └── aiProcessorHandler picks it up
              └── aiBatchResultProcessor processes week N+1
                    └── sends message for week N+2 ... (until season end)
```

This is NOT a bug — it is the design. However, AWS Lambda's built-in recursive loop detection
treats this as an infinite loop and will terminate invocations after ~16 cycles (enough for a
~16-week season if each week = one SQS round-trip, but NOT enough for seasons longer than that).

**Critical finding:** AWS Lambda recursive loop detection fires at ~16 invocations in the same
"lineage chain." A 20-week season plan will be terminated at week 16 by default.

### Solution: Disable Recursive Loop Detection on aiBatchResultProcessor

Because the season plan is intentional multi-step recursion with a bounded termination
condition (season end week), configure the Lambda to allow recursive loops:

```bash
# Apply during infrastructure provisioning, not at runtime:
aws lambda put-function-recursion-config \
  --function-name aiBatchResultProcessor-${ENV} \
  --recursive-loop Allow \
  --region ap-southeast-1
```

Via CDK (preferred — applied declaratively):

```typescript
// In custom stack:
const cfnFn = aiBatchResultProcessor.node.defaultChild as lambda.CfnFunction;
// Note: recursionConfig is set via CfnFunction, not L2 API
cfnFn.addPropertyOverride('RecursionConfig.RecursiveLoop', 'Allow');
```

### Application-Level Circuit Breaker (required when Allow is set)

Since disabling Lambda's built-in protection removes the safety net, implement a hard
application-level circuit breaker in `aiBatchResultProcessor`:

**Step 1: Include generation metadata in every SQS message:**

```typescript
// Message schema for pickpacer-trainingPlan-{env}:
interface TrainingPlanMessage {
  userId: string;
  planType: 'week' | 'season';
  targetWeek: number;       // ISO week number
  seasonEndWeek: number;    // week to stop at
  generationDepth: number;  // incremented each recursive call
  generationId: string;     // UUID created at user-initiated generation
  totalWeeksRequested: number;
}
```

**Step 2: Guard clause at the top of `aiBatchResultProcessor`:**

```typescript
const MAX_SEASON_WEEKS = 52;      // hard absolute limit
const MAX_GENERATION_DEPTH = 60;  // safety valve (> any real season)

export const handler = async (event: SQSEvent) => {
  for (const record of event.Records) {
    const msg: TrainingPlanMessage = JSON.parse(record.body);

    // Circuit breaker 1: season completion check
    if (msg.planType === 'season' && msg.targetWeek >= msg.seasonEndWeek) {
      console.log(`Season plan complete at week ${msg.targetWeek}. Stopping.`);
      continue;  // ACK message, do not recurse
    }

    // Circuit breaker 2: depth guard
    if (msg.generationDepth > MAX_GENERATION_DEPTH) {
      console.error(`Generation depth exceeded for generationId ${msg.generationId}. Aborting.`);
      // Send to alert SNS or CloudWatch custom metric
      await publishCircuitBreakerAlert(msg);
      continue;  // ACK so message doesn't go to DLQ — this is an error state
    }

    // Circuit breaker 3: DynamoDB idempotency check
    const alreadyProcessed = await checkIdempotencyKey(msg.generationId, msg.targetWeek);
    if (alreadyProcessed) {
      console.warn(`Week ${msg.targetWeek} for ${msg.generationId} already processed. Skipping.`);
      continue;
    }

    // Normal processing...
    await processWeek(msg);

    // Recurse for season: only if not at end
    if (msg.planType === 'season' && msg.targetWeek < msg.seasonEndWeek) {
      await sendNextWeekMessage({
        ...msg,
        targetWeek: msg.targetWeek + 1,
        generationDepth: msg.generationDepth + 1,
      });
    }
  }
};
```

**Step 3: DynamoDB idempotency table:**

```
Table: PickpacerGenerationLog
  PK: generationId#weekNumber  (e.g., "uuid-abc#2024-W12")
  TTL: 7 days
  status: 'processing' | 'complete' | 'failed'
```

Write with `ConditionExpression: 'attribute_not_exists(pk)'` to prevent duplicate processing
on SQS at-least-once delivery.

### CloudWatch Alarm as External Circuit Breaker

```typescript
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';

const deepDepthAlarm = new cloudwatch.Alarm(asyncStack, 'GenerationDepthAlarm', {
  metric: new cloudwatch.Metric({
    namespace: 'Pickpacer',
    metricName: 'CircuitBreakerTripped',
    dimensionsMap: { Function: 'aiBatchResultProcessor' },
  }),
  threshold: 1,
  evaluationPeriods: 1,
  comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
  alarmDescription: 'Season plan generation circuit breaker triggered',
});
// Connect alarm to SNS notification for developer alerting
```

Sources: [Lambda recursive loop detection](https://docs.aws.amazon.com/lambda/latest/dg/invocation-recursion.html), [Detecting and stopping recursive loops](https://aws.amazon.com/blogs/compute/detecting-and-stopping-recursive-loops-in-aws-lambda-functions/)

---

## 6. Lambda Layer Management in Amplify Gen 2

### How Amplify Gen 2 Handles Layers

Amplify Gen 2 does NOT build or version Lambda layers for you. The workflow is:

1. Build and publish the layer manually (or via CI) to AWS Lambda
2. Reference the layer ARN (or shorthand `layerName:version`) in `defineFunction`
3. For custom CDK Lambdas (Pickpacer's case): reference via full ARN in `layers` array

```
amplify/
  backend.ts          ← custom CDK Lambdas reference layer ARN directly
  functions/
    someAmplifFn/
      resource.ts     ← uses defineFunction({ layers: ['pickpacerLayer:3'] })
```

### Layer Build and Publish Workflow

For the shared `pickpacerLayer` (Node 20, contains shared helpers for all 16 Lambdas):

```
scripts/
  publish-layer.sh    ← builds node_modules + helpers, zips, publishes to Lambda
```

```bash
#!/bin/bash
# scripts/publish-layer.sh
ENV=${1:-dev}
LAYER_NAME="pickpacerLayer-${ENV}"

cd layers/pickpacerLayer
npm ci --omit=dev
zip -r ../../layer.zip nodejs/

aws lambda publish-layer-version \
  --layer-name "${LAYER_NAME}" \
  --description "Pickpacer shared helpers - $(date +%Y%m%d)" \
  --compatible-runtimes nodejs20.x \
  --zip-file fileb://../../layer.zip \
  --region ap-southeast-1

# Output: LayerVersionArn — update backend.ts with new version number
```

### Layer Versioning Strategy

Layer versions are immutable. The recommended strategy:

1. Layer version bumps are explicit — no auto-upgrade
2. Update the ARN/version in `backend.ts` intentionally
3. Keep the previous version active until all Lambda functions are redeployed
4. Delete old versions after full deployment validation

### Referencing Layer in CDK Lambda

```typescript
const layerArn = `arn:aws:lambda:ap-southeast-1:${accountId}:layer:pickpacerLayer-${env}:${LAYER_VERSION}`;

const pickpacerLayer = lambda.LayerVersion.fromLayerVersionArn(
  asyncStack,
  'PickpacerLayer',
  layerArn
);

// Then attach to each Lambda:
new lambda.Function(asyncStack, 'AiProcessorHandler', {
  // ...
  layers: [pickpacerLayer],
});
```

### Layer Content Structure

```
layers/
  pickpacerLayer/
    nodejs/
      node_modules/      ← npm packages shared across Lambdas
        aws-sdk/
        dayjs/
        axios/
        ...
      helpers/           ← project-specific shared utilities
        db.ts            ← DynamoDB client factory
        secrets.ts       ← Secrets Manager fetch with caching
        sqs.ts           ← SQS send helper
        bedrock.ts       ← Bedrock client factory with fallback
```

Layer content at runtime is available at `/opt/nodejs/` in Lambda. Lambdas import via:
`import { getSecret } from '/opt/nodejs/helpers/secrets'`

Sources: [Lambda Layers in Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/functions/add-lambda-layers/)

---

## 7. DynamoDB Table Design

### Activity Table Design

The most performance-critical table. Supports: per-user calendar view (date range), master/slave
relationship, activity status tracking, pagination.

**Primary Key:**
- PK: `userId` (String) — partition by user for isolation and even distribution
- SK: `activityDate#activityId` (String) — enables range queries by date AND uniqueness

**Required Attributes:**
- `activityId`: String (UUID)
- `userId`: String (Cognito sub)
- `activityDate`: String (ISO 8601: `YYYY-MM-DD`)
- `activityType`: String ('run' | 'rest' | 'cross-train' | ...)
- `activityRole`: String ('master' | 'slave') — the locked/editable distinction
- `masterActivityId`: String (for slave: references the master; for master: own ID)
- `planId`: String (groups all activities in a single generated plan)
- `generationId`: String (links to idempotency log)
- `status`: String ('pending' | 'complete' | 'swapped' | 'deleted')
- `createdAt`: String (ISO 8601 timestamp)
- `updatedAt`: String (ISO 8601 timestamp)
- `ttl`: Number (DynamoDB TTL for expired plan cleanup)

### GSI Design

**GSI 1: byOwnerAndDate** (calendar view — the most common query)
- PK: `userId`
- SK: `activityDate`
- Projection: ALL
- Query pattern: `userId = :user AND activityDate BETWEEN :start AND :end`
- Note: This duplicates the table's PK+SK pattern but enables the BETWEEN range query
  without scanning. The table's SK is `activityDate#activityId` which won't sort by date
  alone across multiple activities on the same day.

**GSI 2: byPlanId** (for bulk operations: cancel plan, view all activities in a season plan)
- PK: `planId`
- SK: `activityDate`
- Projection: KEYS_ONLY + essential fields
- Query pattern: `planId = :plan` (get all activities in a plan)

**GSI 3: byMasterActivity** (slave lookup: find slave for a master activity)
- PK: `masterActivityId`
- SK: `activityRole`
- Projection: KEYS_ONLY
- Query pattern: `masterActivityId = :masterId AND activityRole = 'slave'`

### Access Patterns and GSI Mapping

| Access Pattern | Table/GSI | Key Expression |
|----------------|-----------|----------------|
| Calendar view (week/month) | GSI1 byOwnerAndDate | `userId = :u AND activityDate BETWEEN :s AND :e` |
| Get single activity | Table | `userId = :u AND SK begins_with activityDate#activityId` |
| Cancel all activities in plan | GSI2 byPlanId | `planId = :p` → batch delete |
| Find slave for a master | GSI3 byMasterActivity | `masterActivityId = :m AND activityRole = 'slave'` |
| Get all activities for export | Table scan (admin only) | Full scan with FilterExpression |

### Pagination for Calendar View

```typescript
// AppSync JS resolver pattern for paginated calendar query:
export function request(ctx) {
  return {
    operation: 'Query',
    index: 'byOwnerAndDate',
    query: {
      expression: 'userId = :uid AND activityDate BETWEEN :start AND :end',
      expressionValues: {
        ':uid': util.dynamodb.toDynamoDB(ctx.args.userId),
        ':start': util.dynamodb.toDynamoDB(ctx.args.startDate),   // 'YYYY-MM-DD'
        ':end': util.dynamodb.toDynamoDB(ctx.args.endDate),
      },
    },
    limit: ctx.args.limit ?? 100,
    nextToken: ctx.args.nextToken ?? null,  // cursor-based pagination
    scanIndexForward: true,                  // chronological order
  };
}

export function response(ctx) {
  if (ctx.error) util.error(ctx.error.message, ctx.error.type);
  return {
    items: ctx.result.items,
    nextToken: ctx.result.nextToken,
  };
}
```

A calendar month (31 days, ~31 activities) fits in a single 1 MB DynamoDB read.
Pagination is needed for season plan exports (20+ weeks = 140+ activities).

### Master/Slave Write Pattern

`aiBatchResultProcessor` is the ONLY writer of Activity records. It writes master and slave
in a DynamoDB TransactWriteItems call to guarantee atomic creation:

```typescript
await dynamodb.transactWrite({
  TransactItems: [
    {
      Put: {
        TableName: ACTIVITY_TABLE,
        Item: masterActivity,
        ConditionExpression: 'attribute_not_exists(pk)',  // Idempotency guard
      },
    },
    {
      Put: {
        TableName: ACTIVITY_TABLE,
        Item: slaveActivity,
        ConditionExpression: 'attribute_not_exists(pk)',
      },
    },
  ],
});
```

If the condition fails (already exists), the transaction is a no-op — safe for SQS
at-least-once delivery retries.

### Hot Partition Warning

With 100–1,000 users, `userId` as PK is safe — partitions are per-user, no hot key.
If user count grows to 100K+, consider composite PK like `userId#yearMonth` to spread
partitions, but this is not needed for current scale.

---

## 8. SQS Configuration: FIFO vs Standard Decisions

### Decision Matrix

| Queue | Type | Rationale |
|-------|------|-----------|
| pickpacer-trainingPlan-{env} | Standard | Order not required; Bedrock can handle concurrent requests; higher throughput |
| pickpacer-aiBatch-{env} | Standard | Order not required; aiBatchResultProcessor is idempotent |
| pickpacer-notifications-{env} | SNS Topic (not SQS) | Fan-out to multiple subscribers (SES + SMS) |
| pickpacer-paymentWebhook-{env} | Standard | Idempotent webhook handler; PayMongo sends each event once |
| pickpacer-scheduledTasks-{env} | Standard | EventBridge-triggered; one message per scheduled event |
| pickpacer-wearableSync-{env} | Standard | Per-user OAuth callbacks; no ordering requirement |

**No queues use FIFO.** Rationale: FIFO queues limit Lambda to 10 messages/batch (vs 10,000
for Standard), require a MessageGroupId, and add cost. The Pickpacer pipeline is idempotent by
design (DynamoDB condition expressions, generation IDs), making FIFO unnecessary.

### Visibility Timeout Configuration

Rule: `visibility_timeout >= 6 × Lambda_timeout`

| Queue | Lambda Timeout | Visibility Timeout |
|-------|---------------|-------------------|
| trainingPlan | 150s (Bedrock) | 900s (15 min) |
| aiBatch | 60s | 360s (6 min) |
| paymentWebhook | 30s | 180s (3 min) |
| scheduledTasks | 60s | 360s |
| wearableSync | 30s | 180s |

### Retry Policy and DLQ

All source queues use `maxReceiveCount: 5`. DLQ retention: 14 days.

After maxReceiveCount, the message goes to DLQ. A CloudWatch alarm on
`ApproximateNumberOfMessagesVisible` > 0 on any DLQ triggers developer notification.

DLQ redrive (when re-processing is needed):

```bash
# AWS CLI — start DLQ redrive to source queue
aws sqs start-message-move-task \
  --source-arn arn:aws:sqs:ap-southeast-1:ACCOUNT:pickpacer-trainingPlan-dlq-prod \
  --region ap-southeast-1
```

---

## 9. Component Boundaries and Interfaces

### Component Map

| Component | Responsibility | Inputs | Outputs |
|-----------|---------------|--------|---------|
| Amplify Frontend | React UI, Amplify client SDK, AppSync queries | User interactions | AppSync mutations, S3 presigned fetches |
| AppSync API | GraphQL schema, auth, resolvers | AppSync queries/mutations | DynamoDB reads/writes, Lambda invocations |
| generateTrainingPlan Lambda | Build Bedrock prompt, send to SQS | AppSync mutation or aiBatchResultProcessor call | SQS message to trainingPlanQueue |
| aiProcessorHandler Lambda | Call Bedrock, format response | SQS message from trainingPlanQueue | SQS message to aiBatchQueue |
| aiBatchResultProcessor Lambda | Write Activities, notify, recurse | SQS message from aiBatchQueue | DynamoDB writes, SNS publish, SQS send (season) |
| paymentHooksProcessor Lambda | Validate PayMongo signature, update subscription | SQS message from paymentWebhookQueue | DynamoDB writes |
| scheduledTasksRunner Lambda | Maintenance tasks (cleanup, reminders) | SQS from EventBridge | DynamoDB reads/writes, SNS publish |
| Per-wearable Lambda | Exchange OAuth tokens, sync activities | SQS from wearableSync queue | DynamoDB writes, external API calls |
| Cognito User Pool | Auth, tokens, hosted UI | Auth requests | JWT tokens |
| DynamoDB | Data persistence | Lambda writes, AppSync resolver writes | Read responses |
| Secrets Manager | Credential storage | Lambda GetSecretValue | API keys, webhook secrets |

### Interface Contracts

**SQS Message Schema (trainingPlanQueue):**
```typescript
{
  userId: string;
  planType: 'week' | 'season';
  targetWeek: number;
  seasonEndWeek: number;
  generationDepth: number;
  generationId: string;
  totalWeeksRequested: number;
  prompt?: string;  // Optional: pre-built prompt for testing
  requestedAt: string;  // ISO timestamp
}
```

**SQS Message Schema (aiBatchQueue):**
```typescript
{
  userId: string;
  generationId: string;
  targetWeek: number;
  planType: 'week' | 'season';
  seasonEndWeek: number;
  generationDepth: number;
  bedrockResponse: string;  // Raw JSON from Bedrock
  processedAt: string;
}
```

---

## 10. Amplify Gen 2 Environment Strategy

Amplify Gen 2 uses git branch-based environments. Each environment (`dev`, `prod`) deploys
independently to AWS with separate resource names:

```
Branch: main   → Environment: prod → all resources named *-prod
Branch: dev    → Environment: dev  → all resources named *-dev
```

In `amplify/backend.ts`, the environment is read from Amplify's context:

```typescript
// Amplify injects the environment as an env var during deployment
const env = process.env.AMPLIFY_APP_ENV ?? 'dev';
```

All SQS, SNS, Lambda, and S3 resource names must be suffixed with `-${env}` consistently.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Amplify Gen 2 CDK custom resources | HIGH | Verified against official docs |
| Lambda IAM grant patterns | HIGH | Verified against official docs |
| AppSync JS resolvers replacing VTL | HIGH | Verified against official docs |
| Capacitor + Cognito OAuth flow | MEDIUM | Core pattern clear; some Capacitor-specific edge cases known in community as problematic (see known issues section) |
| Lambda recursive loop detection | HIGH | Verified against AWS Lambda official docs |
| Lambda layer management | HIGH | Verified against official docs |
| DynamoDB GSI design | HIGH | Verified against AWS docs and best practices |
| SQS FIFO vs Standard decision | HIGH | Based on Pickpacer's idempotent design |

---

## Known Issues and Risk Flags

### Risk 1: Capacitor + Amplify v6 signInWithRedirect (MEDIUM risk)

Multiple open GitHub issues report `InvalidRedirectException` in Capacitor when using
`signInWithRedirect` with Amplify v6. The root cause is mismatched origins: the Capacitor
WebView origin differs between iOS (`capacitor://localhost`) and Android (`https://localhost`).

**Mitigation:** Register BOTH origins as allowed callback URLs in Cognito App Client.
Test on both platforms early (Phase 3, not Phase 7+). The issue is configuration-solvable,
not architecturally blocking.

References: [Issue #12956](https://github.com/aws-amplify/amplify-js/issues/12956),
[Issue #13521](https://github.com/aws-amplify/amplify-js/issues/13521)

### Risk 2: Bedrock claude-sonnet-4-6 Regional Availability

Bedrock model IDs and regional availability change. Verify that `anthropic.claude-sonnet-4-6`
and `anthropic.claude-sonnet-4-5` are available in `ap-southeast-1` at deployment time.
Check the [Bedrock model availability page](https://docs.aws.amazon.com/bedrock/latest/userguide/models-regions.html).

### Risk 3: Lambda Layer + Node 20 Package Compatibility

The existing layer was built for Node 14/16. Every package must be audited for Node 20
compatibility before the layer is rebuilt. This is a pre-planning deliverable.

### Risk 4: AppSync JS Resolver Runtime Limitations

AppSync JS resolvers run in a restricted runtime (no Node.js built-ins, no npm packages —
only `@aws-appsync/utils` is available). Complex resolver logic must go to Lambda. Do not
attempt to use `dayjs`, `lodash`, or any npm package in a custom resolver file.

---

## Sources

- [Amplify Gen 2 Custom Resources](https://docs.amplify.aws/react/build-a-backend/add-aws-services/custom-resources/)
- [Amplify Gen 2 Overriding Resources](https://docs.amplify.aws/react/build-a-backend/add-aws-services/overriding-resources/)
- [Grant Access to Other Resources (Lambda IAM)](https://docs.amplify.aws/react/build-a-backend/functions/grant-access-to-other-resources/)
- [Connect to Amazon Bedrock](https://docs.amplify.aws/react/build-a-backend/data/custom-business-logic/connect-bedrock/)
- [Add Custom Queries and Mutations (AppSync JS resolvers)](https://docs.amplify.aws/react/build-a-backend/data/custom-business-logic/)
- [Amplify Gen 2 Tokens and Credentials](https://docs.amplify.aws/react/build-a-backend/auth/concepts/tokens-and-credentials/)
- [Lambda Layers in Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/functions/add-lambda-layers/)
- [Lambda Recursive Loop Detection](https://docs.aws.amazon.com/lambda/latest/dg/invocation-recursion.html)
- [Detecting and Stopping Recursive Loops in AWS Lambda](https://aws.amazon.com/blogs/compute/detecting-and-stopping-recursive-loops-in-aws-lambda-functions/)
- [SQS FIFO Queue and Lambda Concurrency](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/fifo-queue-lambda-behavior.html)
- [SQS Dead Letter Queues Best Practices](https://ranthebuilder.cloud/blog/amazon-sqs-dead-letter-queues-and-failures-handling-best-practices)
- [DynamoDB GSI Complete Guide](https://dynomate.io/blog/dynamodb-gsi/)
- [Working with Dates in DynamoDB](https://aws.amazon.com/blogs/database/working-with-date-and-timestamp-data-types-in-amazon-dynamodb/)
- [CDK SqsEventSource](https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_lambda_event_sources.SqsEventSource.html)
