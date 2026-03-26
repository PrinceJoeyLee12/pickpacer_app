# Phase 2: Amplify Gen 2 Scaffold + Infrastructure - Research

**Researched:** 2026-03-26
**Domain:** Amplify Gen 2 (CDK, Auth, Functions), AWS infrastructure (SQS FIFO, SNS, S3, EventBridge), Node 24 Lambda, Cognito OAuth
**Confidence:** HIGH (all primary findings verified against official AWS docs or official Amplify Gen 2 docs)

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01:** Minimal skeleton only — `npm create vite` (react-ts), install `aws-amplify` v6, add `Amplify.configure()` with `amplify_outputs.json`, single placeholder route rendering "Pickpacer" text.
- **D-02:** No Minimal UI template copy in Phase 2. No Redux store setup. No folder structure. Redux Toolkit (RTK) confirmed for Phase 7.
- **D-03:** New pool mirrors source pool policy: minimum 8 characters, **no character class requirements** (no upper/lower/number/symbol enforcement). Avoids breaking the migration window.
- **D-04:** Strong password policy (SCHEMA-04/SEC-07) is **deferred to Phase 10** (Security Hardening). Not applied in Phase 2.
- **D-05:** MFA stays OFF (matches source pool). Unauthenticated identities allowed on Identity Pool (matches source).
- **D-06:** User pool groups preserved: Admin, Organizers, Users (same as source).
- **D-07:** Single CDK custom stack (`PickpacerInfraStack`) in `backend.ts` containing all infrastructure: 8 SQS queues + 8 DLQs, SNS topics, S3 buckets, and EventBridge rule.
- **D-08:** Stack is created via `backend.createStack('PickpacerInfraStack', (scope) => { ... })` pattern in Amplify Gen 2 `backend.ts`.
- **D-09:** `pickpacer-trainingPlan-{env}`: **FIFO** — preserves per-user ordering.
- **D-10:** `pickpacer-scheduledTasks-{env}`: **Standard** — EventBridge is idempotent.
- **D-11:** `pickpacer-wearableSync-{env}`: **Standard** — sync events are idempotent.
- **D-12:** All migrated queues remain FIFO. `pickpacer-aiBatch-{env}.fifo` keeps 600s visibility timeout. All others keep source defaults.
- **D-13:** DLQ config for all 8 queues: `maxReceiveCount=3`, `14-day retention`, DLQ type matches source queue type.
- **D-14:** 3 in-scope SNS topics: `pickpacer-emailNotification-{env}`, `pickpacer-trainingPlanNotifications-{env}`, `pickpacer-smsNotification-{env}`.
- **D-15:** All 4 buckets provisioned with no public access: `pickpacer-assets-{env}`, `pickpacer-training-plans-{env}` (SSE-KMS + versioning), `pickpacer-exports-{env}` (lifecycle policy), `pickpacer-lambda-artifacts-{env}`. CORS for web + Capacitor.
- **D-16:** EventBridge schedule expressions must be read from deployed `paxers_amplify_4` CloudFormation stack in AWS console before Phase 2 begins.
- **D-17:** Google OAuth added as additional identity provider alongside email/password. `externalProviders.google` with `secret()` for credentials. Hosted UI supports both providers.
- **D-18:** Google OAuth app must be created in Google Cloud Console before Phase 2 executes. Redirect URI format: `https://{cognito-domain}/oauth2/idpresponse`.

### Claude's Discretion

- Exact S3 bucket CORS header values (AllowedHeaders, MaxAge, AllowedMethods) — use sensible defaults for Vite web app + Capacitor.
- SSE-KMS key ID for `pickpacer-training-plans-{env}` — use AWS-managed key (`aws/s3`) unless a customer-managed key is documented.
- Exact CDK L2 construct choices — use CDK best practices.

### Deferred Ideas (OUT OF SCOPE)

- Data provisioning for Google auth (seed data for Google-authenticated users) — Phase 6.
- Strong Cognito password policy (upper/lower/number/symbol) — Phase 10, SEC-07.
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| AUTH-01 | Cognito User Pool with Google OAuth + email/password, secrets in Secrets Manager, Hosted UI enabled | defineAuth `externalProviders.google` with `secret()` — Section "defineAuth Google OAuth" |
| INFRA-01 | Amplify Gen 2 project initialized with `amplify/backend.ts` and `amplify_outputs.json` generated | Manual installation steps — Section "Amplify Gen 2 Scaffold" |
| INFRA-02 | Two environments: dev (develop branch) and prod (main branch) in ap-southeast-1 | Branch-based environments — Section "Branch Environments" |
| INFRA-03 | All 8 SQS queues with DLQs provisioned via CDK | CDK Queue construct — Section "SQS CDK Patterns" |
| INFRA-04 | All 4 S3 buckets, no public access, CORS for web + Capacitor | CDK Bucket construct — Section "S3 CDK Patterns" |
| INFRA-05 | EventBridge rule for scheduledTasksRunner Lambda | CDK Rule + Schedule — Section "EventBridge CDK Patterns" |
| INFRA-06 | SNS topics with SES subscription and SNS-to-SMS routing | CDK Topic construct — Section "SNS CDK Patterns" |
| BRAND-01 | All `paxers` references replaced with `pickpacer` in all resource names | Enforced through naming convention in all CDK resources |
</phase_requirements>

---

## Summary

Phase 2 initializes the `pickpacer_app` repository from empty (currently only `CLAUDE.md` exists) into a running Amplify Gen 2 project with sandbox, and provisions all AWS infrastructure in a single CDK stack. The research confirms all locked decisions are technically sound and viable. Two critical findings emerge: (1) Node 24 Lambda removes callback-style handlers entirely — this is a Phase 4/5 concern but must be flagged now since all 16 source Lambdas use callback handlers; (2) Cognito Hosted UI domain is auto-generated by Amplify after sandbox runs — the exact domain cannot be known before provisioning, which means Google Cloud Console redirect URI registration cannot be done until after `ampx sandbox` runs the first time with `externalProviders` configured.

The `ampx` CLI is not currently installed on this machine (verified). It must be installed as a dev dependency (`@aws-amplify/backend-cli`) as part of Phase 2 execution. The `backend.createStack()` API for CDK inline stacks is confirmed and straightforward. All CDK constructs for FIFO SQS with DLQs, S3 with CORS, EventBridge rules, and SNS topics are L2 constructs in `aws-cdk-lib` with no external dependencies needed.

**Primary recommendation:** Execute Phase 2 as a five-wave sequence: (1) repo init + Vite skeleton, (2) `ampx sandbox` bootstrap to get Cognito domain, (3) Google Cloud Console registration, (4) full defineAuth with Google OAuth, (5) CDK infra stack deployment. This ordering resolves the Cognito domain chicken-and-egg problem.

---

## Project Constraints (from CLAUDE.md)

| Directive | Constraint |
|-----------|------------|
| No public S3 | All buckets: `BlockPublicAccess.BLOCK_ALL`; presigned URLs only |
| No hardcoded secrets | Google Client ID/Secret via `secret()` → SSM Parameter Store (Amplify-managed) |
| Resources manual | Document each AWS resource before creating — CDK stack output counts as documentation |
| Region | `ap-southeast-1` only — CDK stacks must specify `env.region = 'ap-southeast-1'` |
| Node 24 Lambda | `runtime: 24` in all `defineFunction` calls |
| Logic freeze | Zero business logic changes — CDK provisions infra only; no Lambda code in Phase 2 |
| Capacitor 8 | iOS: SPM, iOS 16+ minimum; Android: minSdk 23 |

---

## Standard Stack

### Core (Phase 2 specific)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@aws-amplify/backend` | 1.22.0 (latest) | Backend definition (defineAuth, defineData, defineFunction, defineBackend) | Core Gen 2 IaC package |
| `@aws-amplify/backend-cli` | 1.8.2 (latest) | `ampx` CLI for sandbox + secrets | Required to run `ampx sandbox` |
| `aws-amplify` | 6.16.3 (latest) | Frontend client (Amplify.configure) | Official Gen 2 client |
| `typescript` | ~5.8.2 | Type safety | Required for Gen 2 schema inference |
| `vite` | ~6.2.5 | Build tool | Official Gen 2 support; CLAUDE.md pinned |
| `@vitejs/plugin-react-swc` | ~3.8.1 | React transform | CLAUDE.md pinned |
| `react` | 19.1.0 | UI framework | CLAUDE.md pinned |
| `aws-cdk-lib` | 2.244.0 (latest) | All CDK L2 constructs (SQS, SNS, S3, EventBridge) | Bundled with Amplify Gen 2 backend |

**Version verification:** All versions verified against npm registry on 2026-03-26.

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `constructs` | ~10.x | CDK construct base | Required peer dep for aws-cdk-lib |
| `react-router-dom` | ~7.4.1 | Routing (placeholder route only in Phase 2) | CLAUDE.md pinned |

**Installation for Phase 2:**

```bash
# 1. Create Vite React-TS project
npm create vite@latest pickpacer -- --template react-ts

# 2. Install Amplify backend toolchain (dev deps)
npm install --save-dev @aws-amplify/backend@latest @aws-amplify/backend-cli@latest typescript

# 3. Install Amplify frontend client
npm install aws-amplify@latest

# 4. Scaffold Amplify backend structure
npm create amplify@latest
```

---

## Architecture Patterns

### Recommended Project Structure

```
pickpacer_app/
├── amplify/
│   ├── backend.ts           # defineBackend + backend.createStack('PickpacerInfraStack')
│   ├── auth/
│   │   └── resource.ts      # defineAuth: email + Google OAuth, groups, password policy
│   ├── data/
│   │   └── resource.ts      # Minimal placeholder schema (Phase 3 writes full schema)
│   ├── tsconfig.json        # ESM support for amplify/ directory
│   └── package.json         # { "type": "module" }
├── src/
│   ├── main.tsx             # Amplify.configure(outputs) + root render
│   ├── App.tsx              # Single placeholder route: "Pickpacer"
│   └── vite-env.d.ts
├── amplify_outputs.json     # Generated by ampx sandbox (commit to repo)
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

### Pattern 1: defineBackend with CDK Stack

**What:** `defineBackend` registers auth/data resources. `backend.createStack()` creates a named CDK stack for all custom infra. Everything in one `backend.ts`.

**When to use:** Single developer, all infra in Phase 2, ARN cross-references within same stack.

```typescript
// Source: https://docs.amplify.aws/react/build-a-backend/add-aws-services/custom-resources/
import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as cdk from 'aws-cdk-lib';

const backend = defineBackend({ auth, data });

const infraStack = backend.createStack('PickpacerInfraStack');

// All SQS, SNS, S3, EventBridge resources go inside infraStack
// (see section-specific examples below)

// Export outputs for downstream phases
backend.addOutput({
  custom: {
    trainingPlanQueueUrl: trainingPlanQueue.queueUrl,
    aiBatchQueueUrl: aiBatchQueue.queueUrl,
    // ... other queue URLs, bucket names, SNS ARNs
  },
});
```

### Pattern 2: defineAuth with Google OAuth + Email/Password

**What:** `defineAuth` configures Cognito User Pool. Google OAuth sits inside `externalProviders`. Both `email: true` and `google` coexist. `secret()` references SSM Parameter Store keys set via `ampx sandbox secret set`.

**Critical note on callbackUrls:** The `callbackUrls` and `logoutUrls` properties belong at the `externalProviders` level (NOT inside the `google` object). This is confirmed by official Amplify docs.

```typescript
// Source: https://docs.amplify.aws/react/build-a-backend/auth/concepts/external-identity-providers/
import { defineAuth, secret } from '@aws-amplify/backend';

export const auth = defineAuth({
  loginWith: {
    email: true,
    externalProviders: {
      google: {
        clientId: secret('GOOGLE_CLIENT_ID'),
        clientSecret: secret('GOOGLE_CLIENT_SECRET'),
        scopes: ['email', 'profile', 'openid'],
        attributeMapping: {
          email: 'email',
          familyName: 'family_name',
          givenName: 'given_name',
        },
      },
      callbackUrls: [
        'http://localhost:5173',           // Vite dev server
        'https://pickpacer.com/callback',  // Production web
        'myapp://callback',               // Capacitor deep link (Phase 9)
      ],
      logoutUrls: [
        'http://localhost:5173',
        'https://pickpacer.com',
        'myapp://',
      ],
    },
  },
  groups: ['Admin', 'Organizers', 'Users'],  // D-06: preserve source groups
});
```

**Setting secrets (two contexts):**

```bash
# Sandbox (local development)
npx ampx sandbox secret set GOOGLE_CLIENT_ID
npx ampx sandbox secret set GOOGLE_CLIENT_SECRET

# Branch deployments (Amplify Console)
# Set via Amplify Console > App Settings > Environment variables (mark as secret)
```

### Pattern 3: Password Policy Override for D-03

**What:** The default Amplify Gen 2 password policy requires upper+lower+number+symbol. D-03 locks the Phase 2 pool to minimum 8 chars only (matching source app). Override via CFN escape hatch in `backend.ts` — this must be applied after `defineBackend` resolves.

```typescript
// Source: AWS Amplify Gen 2 fine-grained control patterns
// Apply AFTER defineBackend({auth, data}) call
const { cfnUserPool } = backend.auth.resources.cfnResources;
cfnUserPool.policies = {
  passwordPolicy: {
    minimumLength: 8,
    requireLowercase: false,  // D-03: match source app
    requireNumbers: false,
    requireSymbols: false,
    requireUppercase: false,
    temporaryPasswordValidityDays: 7,
  },
};

// D-05: unauthenticated identities allowed (matches source app default)
// Amplify Gen 2 enables this by default — no override needed unless you want to disable
// To explicitly verify/disable:
// const { cfnIdentityPool } = backend.auth.resources.cfnResources;
// cfnIdentityPool.allowUnauthenticatedIdentities = true; // default is true
```

### Pattern 4: CDK FIFO SQS Queue with DLQ

**What:** AWS CDK L2 `Queue` construct. FIFO queues require: `fifo: true` (or `.fifo` suffix in name), `.fifo` suffix in `queueName`. DLQ must also be FIFO for FIFO source queues. DLQ config: `maxReceiveCount: 3`, `retentionPeriod: 14 days`.

```typescript
// Source: https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_sqs.Queue.html
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as cdk from 'aws-cdk-lib';

// FIFO queue with DLQ (example: aiBatch queue with 600s visibility timeout)
const aiBatchDlq = new sqs.Queue(infraStack, 'AiBatchDlq', {
  fifo: true,
  queueName: 'pickpacer-aiBatch-dev-dlq.fifo',
  retentionPeriod: cdk.Duration.days(14),
  contentBasedDeduplication: true,
});

const aiBatchQueue = new sqs.Queue(infraStack, 'AiBatchQueue', {
  fifo: true,
  queueName: 'pickpacer-aiBatch-dev.fifo',
  visibilityTimeout: cdk.Duration.seconds(600), // D-12: preserve 600s for Bedrock
  receiveMessageWaitTime: cdk.Duration.seconds(20), // Long polling from source
  contentBasedDeduplication: true,
  deadLetterQueue: {
    queue: aiBatchDlq,
    maxReceiveCount: 3,  // D-13
  },
});

// Standard queue with DLQ (example: scheduledTasks)
const scheduledTasksDlq = new sqs.Queue(infraStack, 'ScheduledTasksDlq', {
  queueName: 'pickpacer-scheduledTasks-dev-dlq',
  retentionPeriod: cdk.Duration.days(14),
});

const scheduledTasksQueue = new sqs.Queue(infraStack, 'ScheduledTasksQueue', {
  queueName: 'pickpacer-scheduledTasks-dev',
  deadLetterQueue: {
    queue: scheduledTasksDlq,
    maxReceiveCount: 3,
  },
});
```

### Pattern 5: CDK S3 Bucket with No Public Access + CORS

**What:** `Bucket` L2 construct. `BlockPublicAccess.BLOCK_ALL` enforces project constraint. CORS origins include Vite dev, production web, and Capacitor WebView origins (`capacitor://localhost` for iOS, `http://localhost` for Android).

```typescript
// Source: https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_s3.Bucket.html
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as kms from 'aws-cdk-lib/aws-kms';
import * as cdk from 'aws-cdk-lib';

// Standard assets bucket (no KMS)
const assetsBucket = new s3.Bucket(infraStack, 'AssetsBucket', {
  bucketName: 'pickpacer-assets-dev',
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  cors: [{
    allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.PUT, s3.HttpMethods.POST, s3.HttpMethods.DELETE, s3.HttpMethods.HEAD],
    allowedOrigins: [
      'http://localhost:5173',        // Vite dev
      'https://pickpacer.com',        // Production web
      'capacitor://localhost',        // iOS Capacitor WebView
      'http://localhost',             // Android Capacitor WebView
    ],
    allowedHeaders: ['*'],
    maxAge: 3000,
  }],
});

// Training plans bucket (SSE-KMS + versioning per D-15)
const trainingPlansBucket = new s3.Bucket(infraStack, 'TrainingPlansBucket', {
  bucketName: 'pickpacer-training-plans-dev',
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  versioned: true,
  encryption: s3.BucketEncryption.KMS_MANAGED, // AWS-managed key per Claude's Discretion
  cors: [{
    allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.PUT, s3.HttpMethods.POST],
    allowedOrigins: ['http://localhost:5173', 'https://pickpacer.com', 'capacitor://localhost', 'http://localhost'],
    allowedHeaders: ['*'],
    maxAge: 3000,
  }],
});

// Exports bucket (lifecycle policy per D-15)
const exportsBucket = new s3.Bucket(infraStack, 'ExportsBucket', {
  bucketName: 'pickpacer-exports-dev',
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  lifecycleRules: [{
    expiration: cdk.Duration.days(30), // Exports expire after 30 days
    enabled: true,
  }],
  cors: [{
    allowedMethods: [s3.HttpMethods.GET],
    allowedOrigins: ['http://localhost:5173', 'https://pickpacer.com', 'capacitor://localhost', 'http://localhost'],
    allowedHeaders: ['*'],
    maxAge: 3000,
  }],
});

// Lambda artifacts bucket (no CORS needed — Lambda-to-Lambda internal)
const lambdaArtifactsBucket = new s3.Bucket(infraStack, 'LambdaArtifactsBucket', {
  bucketName: 'pickpacer-lambda-artifacts-dev',
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
});
```

### Pattern 6: CDK EventBridge Rule

**What:** `Rule` L2 construct with `Schedule.cron()` or `Schedule.rate()`. Target is a Lambda function via `targets.LambdaFunction`. Schedule expression must be retrieved from deployed source app before this is written.

```typescript
// Source: https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_events-readme.html
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';

// Placeholder — REPLACE schedule expression with value from AWS console (D-16)
const scheduledTasksRule = new events.Rule(infraStack, 'ScheduledTasksRule', {
  ruleName: 'pickpacer-scheduledTasksRule-dev',
  // TODO: Replace with actual cron/rate expression from AWS console
  // Example: schedule: events.Schedule.cron({ minute: '0', hour: '2' })
  schedule: events.Schedule.rate(cdk.Duration.days(1)), // PLACEHOLDER
  description: 'Triggers pickpacer-scheduledTasksRunner-dev Lambda',
});
// Target Lambda added in Phase 4 when Lambda is defined
// scheduledTasksRule.addTarget(new targets.LambdaFunction(scheduledTasksRunnerFn));
```

### Pattern 7: CDK SNS Topic with Lambda Subscription

**What:** `Topic` construct from `aws-cdk-lib/aws-sns`. Lambda subscriptions from `aws-cdk-lib/aws-sns-subscriptions`.

```typescript
// Source: https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_sns-readme.html
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';

const emailNotificationTopic = new sns.Topic(infraStack, 'EmailNotificationTopic', {
  topicName: 'pickpacer-emailNotification-dev',
  displayName: 'Pickpacer Email Notifications',
});

const trainingPlanNotificationsTopic = new sns.Topic(infraStack, 'TrainingPlanNotificationsTopic', {
  topicName: 'pickpacer-trainingPlanNotifications-dev',
});

const smsNotificationTopic = new sns.Topic(infraStack, 'SmsNotificationTopic', {
  topicName: 'pickpacer-smsNotification-dev',
});

// Lambda subscriptions wired in Phase 4 when Lambda functions are defined
// emailNotificationTopic.addSubscription(new subscriptions.LambdaSubscription(emailProcessorFn));
```

### Pattern 8: Frontend Integration (Vite + Amplify.configure)

```typescript
// src/main.tsx
// Source: https://docs.amplify.aws/react/start/manual-installation/
import React from 'react';
import ReactDOM from 'react-dom/client';
import { Amplify } from 'aws-amplify';
import outputs from '../amplify_outputs.json';
import App from './App';

Amplify.configure(outputs);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

### Anti-Patterns to Avoid

- **Using `@aws-amplify/backend-cli` globally:** Install as dev dependency (`npm install --save-dev @aws-amplify/backend-cli`) not globally — ensures CI/CD consistency.
- **Hardcoding `amplify_outputs.json` values:** Always consume via `Amplify.configure(outputs)` — the file is generated and may change between sandbox runs.
- **Using `defineStorage()` for buckets needing custom CORS:** `defineStorage()` creates an Amplify-managed bucket without custom CORS headers. For buckets requiring Capacitor origins, use `backend.createStack()` with the CDK `Bucket` construct directly.
- **FIFO DLQ for Standard queue:** DLQ type must match source queue type. FIFO queues require FIFO DLQs — mixing types causes CloudFormation failure.
- **Placing `callbackUrls` inside the `google` object:** The `callbackUrls` and `logoutUrls` are siblings of `google`, not children. Place them at the `externalProviders` level.
- **Committing `amplify_outputs.json` without the actual sandbox run:** The file is generated by `ampx sandbox`; committing an empty placeholder causes `Amplify.configure()` to fail. Run sandbox first.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SQS queue + DLQ | Custom CloudFormation JSON | CDK `sqs.Queue` with `deadLetterQueue` prop | CDK handles FIFO constraints, `.fifo` suffix enforcement, ARN resolution |
| S3 bucket policy | Manual bucket policy JSON | CDK `BlockPublicAccess.BLOCK_ALL` + `enforceSSL: true` | CDK synthesizes correct policy; manual JSON misses SSL enforcement |
| Cognito domain naming | Custom domain logic | Amplify auto-generates domain after sandbox — read from `amplify_outputs.json` | Cannot predict domain before sandbox runs |
| Secret injection | Env var or hardcode | `secret()` function in `defineAuth` | Routes to SSM Parameter Store; never in code |
| CDK package install | Separate CDK install | Use `aws-cdk-lib` bundled with `@aws-amplify/backend` | Amplify pins CDK version; avoid version mismatch |

**Key insight:** CDK abstracts CloudFormation constraint enforcement (FIFO naming, DLQ type matching, S3 public access policy syntax) that would take multiple debugging iterations to get right manually.

---

## Critical Pitfalls

### Pitfall 1: Node 24 Lambda — Callback Handlers Removed

**What goes wrong:** All 16 source Lambdas use callback-style handlers: `exports.handler = function(event, context, callback) { callback(null, result); }`. These handlers throw `Runtime.CallbackHandlerDeprecated` error and are completely non-executable on `nodejs24.x`. Also removed: `context.callbackWaitsForEmptyEventLoop`, `context.succeed`, `context.fail`, `context.done`.

**Why it happens:** Node 24 Lambda runtime removed callback support entirely to enforce async/await pattern.

**How to avoid:** Every Lambda migration in Phases 4 and 5 MUST convert handler signatures to async: `export const handler = async (event) => { return result; }`. This is not optional — it is a complete handler rewrite requirement.

**Warning signs:** `Runtime.CallbackHandlerDeprecated` in CloudWatch logs. Lambda invocations that hang until timeout. Any function returning nothing (callback never called) results in silent failure.

**Phase 2 impact:** No Lambda code is written in Phase 2, but the **task descriptions in PLAN.md for Phases 4 and 5 MUST note this requirement** on every Lambda migration task.

**Source:** AWS official announcement November 2025; [AWS Lambda Node.js 24 blog](https://aws.amazon.com/blogs/compute/node-js-24-runtime-now-available-in-aws-lambda/); `nodejs24.x` runtime identifier confirmed in AWS Lambda runtimes table (deprecation: Apr 30, 2028).

---

### Pitfall 2: Cognito Hosted UI Domain — Chicken-and-Egg for Google OAuth Setup

**What goes wrong:** D-18 requires registering `https://{cognito-domain}/oauth2/idpresponse` in Google Cloud Console before Phase 2 executes. But the Cognito domain is auto-generated by Amplify when `ampx sandbox` first runs — it is NOT configurable from `defineAuth` in Phase 2 (custom domain support is an open issue in amplify-backend). The domain cannot be known before the sandbox runs.

**Why it happens:** Amplify Gen 2 auto-generates the Cognito Hosted UI domain prefix from the Amplify App ID and branch name. It is available at `amplify_outputs.json` → `auth.oauth.domain` only after the first deployment.

**How to avoid:** Two-step execution:
1. Run `ampx sandbox` WITHOUT the Google `externalProviders` block initially (email-only auth). This generates `amplify_outputs.json` and the Cognito domain.
2. Read the domain from `amplify_outputs.json`. Register it in Google Cloud Console.
3. Add `externalProviders.google` to `defineAuth`. Run `ampx sandbox` again. Sandbox hot-deploys the Google IDP configuration.

**Warning signs:** `ampx sandbox` fails with "Invalid redirect_uri" during OAuth callback testing. Google OAuth redirect fails with "redirect_uri_mismatch" error.

**Source:** Official Amplify docs + GitHub issue [amplify-backend #2350](https://github.com/aws-amplify/amplify-backend/issues/2350) confirms Amplify Gen 2 does not support configuring Cognito custom domain in `defineAuth`.

---

### Pitfall 3: `ampx` CLI Not Installed

**What goes wrong:** `ampx` is not a global system tool — it is the `@aws-amplify/backend-cli` package. Running `ampx sandbox` fails with "command not found" unless the package is installed.

**Why it happens:** Machine-level check confirmed: `ampx` is not installed (current system only has Node 20.20.1 via nvm). Current Node on machine is v20 — this does NOT affect the Lambda runtime target (`runtime: 24` in defineFunction targets the Lambda execution environment, not the developer machine).

**How to avoid:** Install as dev dependency in the project: `npm install --save-dev @aws-amplify/backend-cli@latest`. Run via `npx ampx sandbox` or add `"sandbox": "ampx sandbox"` to `package.json` scripts.

**Warning signs:** `bash: ampx: command not found`.

---

### Pitfall 4: S3 Bucket Names and Global Uniqueness

**What goes wrong:** S3 bucket names are globally unique across all AWS accounts. `pickpacer-assets-dev` may already be taken by another account.

**Why it happens:** S3 namespace is global. CDK will fail at deploy time with "BucketAlreadyExists".

**How to avoid:** Append a short unique suffix: `pickpacer-assets-dev-{account-id-suffix}` OR use CDK `removalPolicy` with auto-generated names (omit `bucketName` prop — CDK generates a unique name). For this project, use explicit names with account-id suffix OR accept CDK auto-generated names and export them via `backend.addOutput()` for downstream reference.

**Recommendation:** Omit the `bucketName` prop for all 4 buckets. Let CDK auto-generate. Export bucket names via `backend.addOutput({ custom: { assetsBucketName: assetsBucket.bucketName } })`. Downstream Lambdas read from `amplify_outputs.json`.

---

### Pitfall 5: CDK Version Mismatch

**What goes wrong:** `aws-cdk-lib` installed separately at a different version from the one bundled by `@aws-amplify/backend`. Results in CloudFormation synthesis errors or type incompatibilities.

**Why it happens:** Amplify pins its own CDK version internally.

**How to avoid:** Do NOT add `aws-cdk-lib` to `package.json` separately. Import directly from `aws-cdk-lib` which is already available as a transitive dependency of `@aws-amplify/backend`. If CDK types are needed for TypeScript in the IDE, add `aws-cdk-lib` to `devDependencies` at the SAME version as what `@aws-amplify/backend` uses (check `node_modules/@aws-amplify/backend/package.json` after install).

---

### Pitfall 6: FIFO Queue `.fifo` Suffix — Environment Variable Interpolation

**What goes wrong:** Queue name must end in `.fifo` for FIFO queues. If using environment variable interpolation like `pickpacer-aiBatch-${env}.fifo`, TypeScript string template syntax works, but CloudFormation resource logical IDs cannot contain dots. Queue name (the SQS name) CAN contain dots, but CDK logical ID (second arg to `new sqs.Queue()`) cannot.

**How to avoid:** Keep CDK logical IDs alphanumeric (e.g., `'AiBatchQueue'`). The `.fifo` suffix goes only in `queueName`.

---

### Pitfall 7: `{env}` in Resource Names — No Auto-Injection in CDK

**What goes wrong:** The naming convention `pickpacer-aiBatch-{env}` uses `{env}` as a placeholder. CDK does not auto-inject the environment name. Resources will literally be named `pickpacer-aiBatch-{env}` if the placeholder is not replaced.

**Why it happens:** Unlike Amplify Gen 1 CLI, the CDK stack inside `backend.createStack()` does not expose a built-in environment name string.

**How to avoid:** Read the environment from a CDK context value or an environment variable. Pattern:

```typescript
// In backend.ts
const env = process.env.AWS_BRANCH ?? 'dev'; // 'dev' for sandbox, branch name for CI/CD
```

Alternatively, use a fixed `dev` suffix during sandbox and rely on Amplify Hosting's branch-specific deployments for prod (separate Amplify app or branch).

---

## Node 24 Lambda Runtime: Key Breaking Changes

This is a Phase 2 concern for `defineFunction` configuration and a Phase 4/5 concern for Lambda code.

| Change | Detail | Impact |
|--------|--------|--------|
| **Callback handlers removed** | `exports.handler = function(event, context, callback)` throws `Runtime.CallbackHandlerDeprecated` | ALL 16 source Lambdas must convert to async/await |
| **Runtime identifier** | `nodejs24.x` | Set `runtime: 24` in `defineFunction`; CDK uses `Runtime.NODEJS_24_X` |
| **OS** | Amazon Linux 2023 | Same as Node 20/22 — no binary compatibility concerns |
| **`context.callbackWaitsForEmptyEventLoop`** | Removed | Replace with explicit Promise resolution |
| **`context.succeed/fail/done`** | Removed | Use `return`/`throw` instead |
| **AWS SDK v2** | Not bundled (same as Node 20) | All Lambdas must use SDK v3 (already required by project) |
| **Native `fetch`** | Available (same as Node 20+) | No `node-fetch` needed |
| **ESM/CJS** | Both supported | Match project's module format |
| **Deprecation** | Apr 30, 2028 | Long support window — good choice for this project |

**defineFunction syntax (confirmed):**

```typescript
// Source: https://docs.amplify.aws/react/build-a-backend/functions/configure-functions/
import { defineFunction } from '@aws-amplify/backend';

export const myFunction = defineFunction({
  name: 'pickpacer-myFunction',
  runtime: 24,  // Use integer, not string — 'nodejs24.x' is the Lambda runtime identifier
  entry: './handler.ts',
});
```

---

## Amplify Gen 2 Branch Environments

### How It Works

Each Git branch connected to Amplify Hosting gets a fully isolated backend environment:

| Branch | Environment | Amplify Default Domain | Backend Resources |
|--------|-------------|----------------------|-------------------|
| `develop` | dev | `https://develop.{appId}.amplifyapp.com` | Isolated DynamoDB tables, Cognito pool, SQS queues |
| `main` | prod | `https://main.{appId}.amplifyapp.com` | Separate isolated set |

**Configuration:**
- Each branch has its own `amplify_outputs.json` (generated during CI/CD build via `npx ampx generate outputs --branch $AWS_BRANCH --app-id $AWS_APP_ID`)
- Sandbox (`ampx sandbox`) is developer-local and does NOT correspond to a branch environment — it creates a personal cloud sandbox
- Branch environments require the app to be connected to a Git repo in Amplify Hosting

**`amplify_outputs.json` for CI/CD:**

```yaml
# amplify.yml build spec (Amplify Hosting CI/CD)
backend:
  phases:
    build:
      commands:
        - npm ci --cache .npm --prefer-offline
        - npx ampx pipeline-deploy --branch $AWS_BRANCH --app-id $AWS_APP_ID
```

**For Phase 2 sandbox work:**
- Developer runs `ampx sandbox` locally — generates `amplify_outputs.json` in project root
- Commit `amplify_outputs.json` to repo AFTER sandbox runs (so Phase 3 has a real file to reference)
- `amplify_outputs.json` is gitignored by default — remove from `.gitignore` for this project

**Resource naming with environment suffix:**
- Amplify auto-appends a hash to resource names (e.g., Cognito pool gets `pickpacer-dev-abcd1234`)
- For CDK custom stack resources (SQS, S3, SNS), use explicit names with `dev`/`prod` suffix via env variable (`process.env.AWS_BRANCH ?? 'dev'`)

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | All JS execution | ✓ | v20.20.1 (nvm) | — |
| npm | Package install | ✓ | 10.8.2 | — |
| git | Version control | ✓ | 2.43.0 | — |
| `ampx` CLI | `ampx sandbox` | ✗ | — | Install via `npm install --save-dev @aws-amplify/backend-cli` |
| AWS CLI / credentials | CDK deploy, console access | Unknown — not checked | — | Required; executor must configure |
| Amplify Hosting app | Branch environments (INFRA-02) | Unknown — not verified | — | Create in AWS Console before branch deployments |

**Missing dependencies with no fallback:**
- AWS credentials configured for `ap-southeast-1` — executor must verify `aws sts get-caller-identity` before starting.
- Amplify Hosting app connected to repo — required for INFRA-02 (branch environments). Create in AWS Console.

**Missing dependencies with fallback:**
- `ampx` CLI — install as dev dependency (see Pitfall 3 above).

**Node version note:** Developer machine runs Node 20.20.1 (nvm). This is fine for running `ampx sandbox` locally. Lambda runtime target of Node 24 is set in `defineFunction({ runtime: 24 })` and refers to the Lambda execution environment, not the local machine.

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Amplify Gen 1 `amplify add auth` | `defineAuth()` in TypeScript | Gen 2 GA (2024) | Complete mental model shift — no CLI, code-first |
| CloudFormation JSON/YAML for custom resources | CDK TypeScript in `backend.createStack()` | Gen 2 GA (2024) | Type-safe infra with IDE support |
| Lambda callback handlers (`callback(null, result)`) | `async handler()` returning value | Node 24 (Nov 2025) | All 16 source Lambdas need handler rewrite |
| `amplify push` to deploy | `ampx sandbox` (local) + Amplify Hosting (CI/CD) | Gen 2 | Different mental model: sandbox = personal dev cloud |
| VTL resolvers for AppSync | Lambda resolvers or JS resolvers | Gen 2 | Source app already uses Lambda resolvers — no VTL migration |
| Node 20 as Lambda target | Node 24 (`nodejs24.x`) as Lambda target | Nov 2025 | Node 20 EOL Apr 2026 — Node 24 is better long-term choice |

**Deprecated/outdated:**
- `amplify` CLI (Gen 1): Replaced by `ampx`. Do not use `amplify init` or `amplify push` in this project.
- Callback-style Lambda handlers: Removed in `nodejs24.x` runtime.
- Gen 1 `amplify/backend/auth/*.json` CLI inputs: Replaced by `defineAuth()` TypeScript.

---

## Google Cloud Console Prerequisites (D-18 Pre-Execution Checklist)

This is a blocking prerequisite for AUTH-01. Must be completed after first `ampx sandbox` run.

1. **Create OAuth 2.0 Client ID** in Google Cloud Console → APIs & Services → Credentials
2. **Application type:** Web application
3. **Authorized JavaScript origins:** `https://{cognito-domain}` (read from `amplify_outputs.json` after sandbox)
4. **Authorized redirect URIs:** `https://{cognito-domain}/oauth2/idpresponse`
5. **Download:** Client ID and Client Secret
6. **Store secrets:**
   ```bash
   npx ampx sandbox secret set GOOGLE_CLIENT_ID
   npx ampx sandbox secret set GOOGLE_CLIENT_SECRET
   ```
7. **Re-run sandbox** with `externalProviders.google` added to `defineAuth`.

**Cognito domain format** (auto-generated by Amplify): `pickpacer-{hash}-dev.auth.ap-southeast-1.amazoncognito.com`
Exact domain found at: `amplify_outputs.json` → `auth.oauth.domain`

---

## Queue Inventory Reference (Phase 2 CDK)

Complete queue list with all parameters needed for CDK code:

| CDK Logical ID | Queue Name | Type | Visibility | Long Poll | DLQ Logical ID |
|----------------|-----------|------|-----------|-----------|----------------|
| `AiBatchQueue` | `pickpacer-aiBatch-{env}.fifo` | FIFO | 600s | 20s | `AiBatchDlq` |
| `NotificationsQueue` | `pickpacer-notifications-{env}.fifo` | FIFO | 30s | 20s | `NotificationsDlq` |
| `PaymentWebhookQueue` | `pickpacer-paymentWebhook-{env}.fifo` | FIFO | 30s | Default | `PaymentWebhookDlq` |
| `PaymentFailQueue` | `pickpacer-paymentFail-{env}.fifo` | FIFO | 30s | Default | `PaymentFailDlq` |
| `PaymentSuccessQueue` | `pickpacer-paymentSuccess-{env}.fifo` | FIFO | 30s | Default | `PaymentSuccessDlq` |
| `TrainingPlanQueue` | `pickpacer-trainingPlan-{env}.fifo` | FIFO | 30s | Default | `TrainingPlanDlq` |
| `ScheduledTasksQueue` | `pickpacer-scheduledTasks-{env}` | Standard | 30s | Default | `ScheduledTasksDlq` |
| `WearableSyncQueue` | `pickpacer-wearableSync-{env}` | Standard | 30s | Default | `WearableSyncDlq` |

All DLQs: `retentionPeriod: 14 days`, `maxReceiveCount: 3`. FIFO DLQs have `contentBasedDeduplication: true`.

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | None established — Phase 2 is infra-only (CDK + scaffold) |
| Config file | None — see Wave 0 |
| Quick run command | `npx tsc --noEmit` (TypeScript compile check) |
| Full suite command | `npx tsc --noEmit && npx ampx sandbox --once` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| INFRA-01 | `amplify_outputs.json` generated and valid | smoke | `npx tsc --noEmit` (TypeScript check) + inspect file | ❌ Wave 0 |
| INFRA-02 | Two branch environments exist | manual | AWS Console verification | manual-only |
| INFRA-03 | All 8 SQS queues + 8 DLQs visible in AWS console | manual | AWS Console + `aws sqs list-queues --region ap-southeast-1` | manual-only |
| INFRA-04 | All 4 S3 buckets exist, no public access | manual | `aws s3api list-buckets` + console bucket policy check | manual-only |
| INFRA-05 | EventBridge rule exists with correct schedule | manual | AWS Console Events → Rules | manual-only |
| INFRA-06 | 3 SNS topics exist with subscriptions | manual | `aws sns list-topics --region ap-southeast-1` | manual-only |
| AUTH-01 | Google OAuth + email/password sign-in works | smoke | Manual browser test: initiate Google sign-in via Hosted UI | manual-only |
| BRAND-01 | No `paxers` in resource names | automated | `grep -r "paxers" amplify/ src/ package.json --include="*.ts" --include="*.json"` | ❌ Wave 0 |

**Note:** Phase 2 is primarily infra provisioning — most verification is manual AWS console inspection. TypeScript compilation is the key automated gate.

### Sampling Rate

- **Per task commit:** `npx tsc --noEmit` (catches TypeScript errors in CDK definitions)
- **Per wave merge:** `npx tsc --noEmit` + manual AWS console verification of provisioned resources
- **Phase gate:** All resources visible in AWS console ap-southeast-1 + `ampx sandbox` runs without errors + `amplify_outputs.json` committed

### Wave 0 Gaps

- [ ] `amplify/tsconfig.json` — required for ESM module support in amplify/ directory
- [ ] `amplify/package.json` — `{ "type": "module" }` required
- [ ] `@aws-amplify/backend-cli` install — `npm install --save-dev @aws-amplify/backend-cli@latest`
- [ ] Brand check script — `grep -r "paxers" amplify/ src/` in CI or verify task

*(No existing test infrastructure — this is a greenfield repo)*

---

## Open Questions

1. **EventBridge schedule expressions for `scheduledTasksRunner` and `aiBatchResultProcessor`**
   - What we know: Both schedule expressions are CloudFormation parameters in the source app (not hardcoded). Must be read from AWS console.
   - What's unclear: The exact cron/rate values. Phase 2 cannot complete INFRA-05 without them.
   - Recommendation: In Phase 2 plan, create a blocking pre-condition task: "Read deployed CloudFormation stack parameters for EventBridge schedule expressions before writing CDK Rule." If not accessible, use rate(1 day) placeholder and mark as TODO.

2. **Cognito token validity settings**
   - What we know: Source pool has `userpoolClientRefreshTokenValidity: 30` (30 days). Access/ID token validity not explicitly set in CLI inputs (defaults apply).
   - What's unclear: Whether matching these exactly in Gen 2 is required or assumed to be default-compatible.
   - Recommendation: Use Gen 2 defaults for token validity in Phase 2 (access: 60 min, refresh: 30 days default). Document delta — no functional impact until migration window.

3. **S3 bucket name uniqueness**
   - What we know: S3 names are globally unique. Explicit names may conflict.
   - What's unclear: Whether `pickpacer-assets-dev` is available in the target AWS account.
   - Recommendation: Omit explicit bucket names in CDK; let AWS auto-generate. Export generated names via `backend.addOutput()`. Downstream phases read from `amplify_outputs.json`.

---

## Sources

### Primary (HIGH confidence)
- [AWS Lambda Runtimes — Official Docs](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html) — Node 24 `nodejs24.x` runtime identifier, deprecation date Apr 2028
- [Node.js 24 Lambda Blog Post](https://aws.amazon.com/blogs/compute/node-js-24-runtime-now-available-in-aws-lambda/) — Callback handler removal confirmed
- [Amplify Gen 2 External Identity Providers](https://docs.amplify.aws/react/build-a-backend/auth/concepts/external-identity-providers/) — Google OAuth `defineAuth` TypeScript syntax
- [Amplify Gen 2 Custom Resources](https://docs.amplify.aws/react/build-a-backend/add-aws-services/custom-resources/) — `backend.createStack()` pattern
- [Amplify Gen 2 Configure Functions](https://docs.amplify.aws/react/build-a-backend/functions/configure-functions/) — `runtime: 24` integer syntax confirmed
- [Amplify Gen 2 User Groups](https://docs.amplify.aws/react/build-a-backend/auth/concepts/user-groups/) — `groups: ['Admin', 'Organizers', 'Users']` syntax
- [Amplify Gen 2 Guest Access](https://docs.amplify.aws/react/build-a-backend/auth/concepts/guest-access/) — `cfnIdentityPool.allowUnauthenticatedIdentities` pattern
- [Amplify Gen 2 Manual Installation](https://docs.amplify.aws/react/start/manual-installation/) — Directory structure and Amplify.configure() pattern
- [AWS CDK SQS Queue](https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_sqs.Queue.html) — FIFO queue + DLQ L2 construct
- [AWS CDK S3 Bucket](https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_s3.Bucket.html) — BlockPublicAccess.BLOCK_ALL + CORS
- [AWS CDK Events README](https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_events-readme.html) — EventBridge Rule + Schedule
- Source audit files: `AUDIT-02-custom-services.md`, `AUDIT-03-sqs-sns-inventory.md` — Phase 1 deliverables

### Secondary (MEDIUM confidence)
- [Amplify Gen 2 Branch Deployments](https://docs.amplify.aws/react/deploy-and-host/fullstack-branching/branch-deployments/) — Branch = environment, per-branch `amplify_outputs.json`
- [AWS Lambda Node.js 24 — what's new](https://aws.amazon.com/about-aws/whats-new/2025/11/aws-lambda-nodejs-24/) — Nov 25 2025 GA announcement
- npm registry verified: `@aws-amplify/backend@1.22.0`, `@aws-amplify/backend-cli@1.8.2`, `aws-amplify@6.16.3`, `aws-cdk-lib@2.244.0`

### Tertiary (LOW confidence, flag for validation)
- [amplify-backend GitHub issue #2350](https://github.com/aws-amplify/amplify-backend/issues/2350) — Confirms no Cognito custom domain support in `defineAuth` (open issue) — single source, unverified by official docs

---

## Metadata

**Confidence breakdown:**
- Standard stack versions: HIGH — verified against npm registry 2026-03-26
- Node 24 Lambda breaking changes: HIGH — AWS official blog + Lambda runtimes docs
- defineAuth Google OAuth syntax: HIGH — official Amplify Gen 2 docs
- CDK FIFO SQS + S3 patterns: HIGH — official CDK API docs
- Branch environments: MEDIUM — official docs partially verified; exact env variable injection pattern needs executor validation
- Cognito domain auto-generation: MEDIUM — confirmed by community sources + open GitHub issue; official docs incomplete

**Research date:** 2026-03-26
**Valid until:** 2026-04-26 (stable ecosystem; Amplify Gen 2 API changes infrequently)
