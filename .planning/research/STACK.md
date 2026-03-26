# Technology Stack

**Project:** Pickpacer — Amplify Gen 1 → Gen 2 Migration
**Researched:** 2026-03-25
**Overall confidence:** HIGH (all critical claims verified against official docs)

---

## Recommended Stack

### Frontend Core

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| React | 19.1.0 | UI framework | Version used by Minimal UI template; full React 19 support in MUI v7 |
| TypeScript | ~5.8.2 | Type safety | Required for Amplify Gen 2 schema type inference end-to-end |
| Vite | ~6.2.5 | Build tool | Gen 2 officially supports Vite; fast HMR; Amplify sandbox workflow uses `npm run dev` |
| @vitejs/plugin-react-swc | ~3.8.1 | React transform | SWC-based; faster than Babel; already in Minimal UI template |

**Source:** Minimal UI template `/home/lenovo/material-kit-react/package.json` (confirmed live, Node >=20).

### UI Template

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| @mui/material | ~7.0.1 | Component library | Minimal UI Free TypeScript is MUI v7-based; MUI v7 = full React 19 support |
| @mui/lab | ~7.0.0-beta.10 | Extra MUI components | Date pickers, advanced components |
| @emotion/react + @emotion/styled | ~11.14.0 | MUI CSS-in-JS engine | Required by MUI v7 |
| @iconify/react | ~5.2.1 | Icon library | Used throughout Minimal UI template |
| react-router-dom | ~7.4.1 | Routing | Version in template; react-router v7 = major API change from v6 |
| dayjs | ~1.11.13 | Date handling | Lightweight; used in template; replaces moment |
| simplebar-react | ~3.3.0 | Custom scrollbars | Used in template sidebar |

**Do NOT use:** `@aws-amplify/ui-react` Authenticator or themed components — Minimal UI provides its own auth UI. Only use `aws-amplify` JS library for API calls.

### Amplify Gen 2 Backend

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| aws-amplify | ~6.16.3 | Frontend client (Auth, Data, Storage) | Latest Gen 2 client; Gen 1 was v4/v5 |
| @aws-amplify/backend | ~1.21.1 | Backend definition (defineAuth, defineData, defineFunction) | Core Gen 2 IaC package |
| @aws-amplify/backend-cli | latest | `ampx` CLI for sandbox + deploy | Replaces `amplify` CLI in Gen 2 |

**Source:** npm registry verified 2026-03-25. `@aws-amplify/backend` is version 1.x (not v2).

### Amazon Bedrock AI

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| @aws-sdk/client-bedrock-runtime | ~3.x latest | Invoke Bedrock models | AWS SDK v3; v2 not bundled in Node 20 Lambda runtime |
| @anthropic-ai/bedrock-sdk | latest | Anthropic SDK for Bedrock | Thinner wrapper; alternative to raw @aws-sdk approach |

**Recommended approach:** Use `@aws-sdk/client-bedrock-runtime` directly in Lambda handlers (lower-level control, no extra dependency, matches existing pattern in paxers_amplify_4).

### Mobile — Capacitor

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| @capacitor/core | ~7.x | iOS + Android bridge | **Use v7, NOT v8.** Capacitor 8 requires Node 22+; this project uses Node 20 |
| @capacitor/ios | ~7.x | iOS platform | Requires Xcode 16+, iOS 14+ deployment target |
| @capacitor/android | ~7.x | Android platform | Requires Android Studio Ladybug 2024.2.1+, minSdk 23 |
| @capacitor/push-notifications | ~7.x | FCM + APNs push | Official plugin; uses Firebase on Android, APNs on iOS |
| @capacitor/app | ~7.x | App lifecycle + deep links | Needed for OAuth redirect handling via `appUrlOpen` event |
| @capacitor/status-bar | ~7.x | Status bar control | iOS/Android status bar customization |
| @capacitor/splash-screen | ~7.x | Splash screen | Native splash before web loads |
| @capacitor/camera | ~7.x | Camera access | If profile photo upload needed |
| @capacitor/preferences | ~7.x | Key-value storage | Lightweight local storage for tokens/settings |

**Source:** Capacitor 7 GA blog post (ionic.io/blog/capacitor-7-has-hit-ga). Capacitor 8 requires Node 22+ per official update guide — confirmed blocker for Node 20 environment.

### Node 20 Lambda Runtime

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Node.js | 20.x | Lambda runtime | Target runtime per project spec; Node 14/16 EOL |
| @aws-sdk/client-dynamodb | ~3.x | DynamoDB access | v2 not bundled in Node 20 Lambda; must use v3 |
| @aws-sdk/lib-dynamodb | ~3.x | DynamoDB Document Client | Higher-level marshaling on top of client-dynamodb |
| @aws-sdk/client-sqs | ~3.x | SQS send/receive | Required for training plan async pipeline |
| @aws-sdk/client-sns | ~3.x | SNS publish (SMS) | SMS notifications |
| @aws-sdk/client-ses | ~3.x | SES email | Email notifications |
| @aws-sdk/client-s3 | ~3.x | S3 presigned URLs + operations | Asset uploads/downloads |
| @aws-sdk/s3-request-presigner | ~3.x | Presigned URL generation | Presigned-only access requirement |
| @aws-sdk/client-secrets-manager | ~3.x | Secrets Manager | Third-party credentials (PayMongo, Garmin, COROS) |

**Do NOT bundle:** AWS SDK v3 packages that are already in the Lambda runtime (`@aws-sdk/*`). They are available globally in Node 18+ Lambda runtimes. Bundle only if a specific version is needed.

### Third-Party Integrations (Lambda Layer)

| Technology | Package | Notes |
|------------|---------|-------|
| Strava | `strava-v3` (latest) | Use strava-v3, not the stale `strava` package (inactive). Verify Node 20 engine field before pinning |
| PayMongo | `paymongo-node` (official) | Use `webhooks.constructEvent()` for signature validation |
| COROS | `coros-connect` | Existing package — audit for Node 20 engine compatibility before migration |
| Garmin | Custom OAuth implementation | Garmin does not provide an npm SDK; implement OAuth 2.0 PKCE manually using `node-fetch` or built-in `fetch` |
| Axios / node-fetch | Latest | HTTP client for third-party API calls; Node 20 has native `fetch` — prefer it over axios unless complex interceptors needed |

---

## Amplify Gen 1 → Gen 2: Migration Map

### Feature-by-Feature Status

| Gen 1 Feature | Gen 2 Equivalent | Status | Notes |
|---------------|-----------------|--------|-------|
| `amplify/backend/api` (AppSync + GraphQL SDL) | `amplify/data/resource.ts` (TypeScript schema) | Different syntax — requires full rewrite | Gen 2 uses `a.schema()` builder, not GraphQL SDL |
| `amplify/backend/auth` (amplify push config) | `amplify/auth/resource.ts` (defineAuth) | Direct equivalent | OAuth, groups, MFA all supported |
| `amplify/backend/function` (CLI-managed) | `amplify/functions/*/resource.ts` (defineFunction) | Direct equivalent | Node 20 runtime set via `runtime: 20` |
| Lambda Layers (Gen 1 `amplify/backend/function/LambdaLayerXxx`) | `layers` property in `defineFunction` | Supported | ARN-based reference; max 5 layers per function |
| `amplify/backend/storage` (S3 + Cognito access rules) | `amplify/storage/resource.ts` (defineStorage) | Direct equivalent | Auth/guest access patterns available |
| DataStore (offline sync) | NOT in Gen 2 | Missing — not needed | paxers_amplify_4 uses direct AppSync, not DataStore |
| Custom GraphQL resolvers (VTL) | JavaScript resolvers in Gen 2 | Different — rewrite required if used | paxers_amplify_4 uses Lambda resolvers, not VTL |
| `@auth` directive (GraphQL) | `.authorization(allow => [...])` | Different syntax | See authorization section below |
| `@model` directive (GraphQL) | `a.model({})` | Direct equivalent | Auto-generates CRUDL operations |
| Amplify Console (amplify push) | `ampx sandbox` (local) + Amplify Hosting (CI/CD) | Workflow change | Branch = environment in Gen 2 |
| `amplify/team-provider-info.json` | Per-branch `amplify_outputs.json` | Replaced | Generated from cloud deployment |
| Multi-environment (dev/prod) | Branch-based environments (develop=dev, main=prod) | Same concept, different config | No `amplify env` command — branches drive environments |
| Custom CloudFormation in `amplify/backend/custom` | CDK constructs in `backend.createStack()` | More powerful | SQS, SNS, custom IAM all via CDK |
| Admin queries Lambda (Cognito group management) | CDK-based Lambda + Cognito admin APIs | Manual CDK | Not auto-generated in Gen 2 |

### Critical Migration Breaking Changes

**1. No amplify CLI — replaced by ampx**
Gen 2 uses `@aws-amplify/backend-cli` (`ampx`), not `amplify`. The commands `amplify push`, `amplify env`, `amplify add` are gone. Local dev uses `ampx sandbox`.

**2. Schema language changes completely**
Gen 1: GraphQL SDL (`schema.graphql`).
Gen 2: TypeScript builder (`a.schema({ ModelName: a.model({...}) })`).
The entire `schema.graphql` must be rewritten as a TypeScript file.

**3. amplify_outputs.json replaces aws-exports.js**
Gen 1 generated `src/aws-exports.js`. Gen 2 generates `amplify_outputs.json` at project root. The `Amplify.configure()` call signature changes:

```typescript
// Gen 1
import awsconfig from './aws-exports';
Amplify.configure(awsconfig);

// Gen 2
import outputs from '../amplify_outputs.json';
Amplify.configure(outputs);
```

**4. Auth API changes (aws-amplify v6)**
The `Auth` module was reorganized in aws-amplify v6. Gen 1 used `Auth.signIn()`, `Auth.currentAuthenticatedUser()`. Gen 2 uses `signIn()`, `getCurrentUser()` as named imports from `aws-amplify/auth`.

**5. DataStore is gone — use `generateClient()`**
Gen 1 code using DataStore must be replaced with:
```typescript
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../amplify/data/resource';
const client = generateClient<Schema>();
```

**6. Lambda layers need ARN-based configuration**
Gen 1 created Lambda layers via `amplify add lambda-layer`. In Gen 2, layers must exist in AWS first (manually created or via CDK), then referenced by ARN in `defineFunction`.

**7. Environment variables and secrets**
Gen 1 stored secrets in `amplify/team-provider-info.json` (insecure). Gen 2 uses `secret()` in `defineFunction` which reads from AWS Secrets Manager or SSM Parameter Store at deploy time.

```typescript
// Gen 2 secret reference
export const myFunction = defineFunction({
  environment: {
    PAYMONGO_KEY: secret('PAYMONGO_SECRET_KEY'),
  }
});
```

---

## Amazon Bedrock: ap-southeast-1 Configuration

### Regional Availability (VERIFIED — HIGH confidence)

Claude Sonnet 4.6 is NOT available as a direct in-region model in ap-southeast-1. It is available via **global cross-region inference** from ap-southeast-1. This is the correct production pattern for Singapore.

**Confirmed available in ap-southeast-1 via global inference:**
- Claude Sonnet 4.6
- Claude Sonnet 4.5
- Claude Opus 4.6

Source: modelavailability.com/platforms/aws/regions/ap-southeast-1 + AWS Bedrock model card + Claude on Bedrock docs (verified 2026-03-25).

### Model IDs (VERIFIED — HIGH confidence)

| Model | Global Inference Model ID | Notes |
|-------|--------------------------|-------|
| Primary: Claude Sonnet 4.6 | `global.anthropic.claude-sonnet-4-6` | `global.` prefix = cross-region routing |
| Fallback: Claude Sonnet 4.5 | `global.anthropic.claude-sonnet-4-5-20250929-v1:0` | Confirmed available globally |

The `global.` prefix routes through Amazon's inference network for maximum availability. Do NOT use bare `anthropic.claude-sonnet-4-6` from ap-southeast-1 — that targets in-region capacity which does not exist for this model in Singapore.

**APAC cross-region inference is NOT available** for Sonnet 4.6 (the `apac.` prefix). Only `global.` works from ap-southeast-1 for these models.

### AWS SDK v3 Call Pattern (Node 20 Lambda)

Use the **Converse API** for new code (cleaner, model-agnostic). Use **InvokeModelCommand** if maintaining existing paxers_amplify_4 patterns.

**Option A: Converse API (recommended for new code)**
```typescript
import {
  BedrockRuntimeClient,
  ConverseCommand,
} from '@aws-sdk/client-bedrock-runtime';

const client = new BedrockRuntimeClient({ region: 'ap-southeast-1' });

const PRIMARY_MODEL = 'global.anthropic.claude-sonnet-4-6';
const FALLBACK_MODEL = 'global.anthropic.claude-sonnet-4-5-20250929-v1:0';

async function invokeModel(prompt: string, modelId = PRIMARY_MODEL): Promise<string> {
  const command = new ConverseCommand({
    modelId,
    messages: [{ role: 'user', content: [{ text: prompt }] }],
    inferenceConfig: {
      maxTokens: 8192,
      temperature: 0.7,
    },
  });

  const response = await client.send(command);
  return response.output?.message?.content?.[0]?.text ?? '';
}
```

**Option B: InvokeModelCommand (matches existing paxers_amplify_4 pattern)**
```typescript
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';

const client = new BedrockRuntimeClient({ region: 'ap-southeast-1' });

async function invokeModel(prompt: string): Promise<string> {
  const payload = {
    anthropic_version: 'bedrock-2023-05-31',
    max_tokens: 8192,
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
  };

  const command = new InvokeModelCommand({
    modelId: 'global.anthropic.claude-sonnet-4-6',
    body: JSON.stringify(payload),
    contentType: 'application/json',
    accept: 'application/json',
  });

  const response = await client.send(command);
  const decoded = new TextDecoder().decode(response.body);
  const body = JSON.parse(decoded);
  return body.content[0].text;
}
```

**Token limits:**
- Context window: 1,000,000 tokens (1M)
- Max output tokens: 64,000 tokens
- Per `aiBatchResultProcessor` patterns — set `max_tokens` per call based on plan complexity

**IAM permission required on Lambda execution role:**
```json
{ "Effect": "Allow", "Action": "bedrock:InvokeModel", "Resource": "arn:aws:bedrock:ap-southeast-1::foundation-model/anthropic.claude-sonnet-4-6" }
```

Note: For global inference profiles, the resource ARN may need the global inference profile ARN — verify in Bedrock console under "Cross-region inference profiles".

---

## Amplify Gen 2 Data: Schema and Authorization

### TypeScript Schema Structure

```typescript
// amplify/data/resource.ts
import { a, defineData, type ClientSchema } from '@aws-amplify/backend';

const schema = a.schema({
  UserProfile: a
    .model({
      userId: a.string().required(),
      email: a.string(),
      firstName: a.string(),
      lastName: a.string(),
      subscriptionStatus: a.enum(['active', 'inactive', 'trial']),
    })
    .authorization(allow => [
      allow.owner(),
      allow.group('Admin'),
    ]),

  TrainingActivity: a
    .model({
      userId: a.string().required(),
      weekNumber: a.integer(),
      activityType: a.string(),
      isMaster: a.boolean(),
    })
    .authorization(allow => [
      allow.owner(),
    ]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
```

### Authorization Patterns

**Owner-based (per-user data):**
```typescript
.authorization(allow => [allow.owner()])
// Amplify auto-adds owner field as <sub>::<username>
// Default CRUD permissions for record creator only
```

**Restricted owner operations:**
```typescript
.authorization(allow => [allow.owner().to(['create', 'read', 'update'])])
// Owner cannot delete — useful for master activities
```

**Group-based (admin access):**
```typescript
.authorization(allow => [
  allow.owner(),
  allow.group('Admin'),
])
```

**Lambda function access (for aiProcessorHandler, aiBatchResultProcessor):**
```typescript
.authorization(allow => [
  allow.owner(),
  allow.resource(aiProcessorFunction),  // grants Lambda read/write access
  allow.resource(aiBatchResultFunction),
])
```

**Field-level authorization (hide sensitive fields):**
```typescript
UserProfile: a.model({
  email: a.string().authorization(allow => [allow.owner()]),
  subscriptionStatus: a.string(),
})
```

### DynamoDB Mapping

Each `a.model()` maps to a single DynamoDB table with:
- Partition key: `id` (auto-generated string UUID)
- Sort key: none by default
- GSI: Amplify auto-creates `byOwner` GSI when owner auth is used
- All fields stored as DynamoDB attributes; complex types use JSON serialization
- No automatic pagination on list queries — use `nextToken` from Amplify client

**Critical difference from Gen 1 AppSync:** Gen 1 DynamoDB tables use a `@model` directive and are named `{ModelName}-{apiId}-{env}`. Gen 2 tables are named by Amplify CDK stack. Data migration scripts must map old table names → new table names.

---

## Vite + React TS: Amplify Gen 2 Integration

### Project Structure

```
pickpacer/
├── amplify/
│   ├── auth/
│   │   └── resource.ts          # defineAuth(...)
│   ├── data/
│   │   └── resource.ts          # defineData(schema)
│   ├── storage/
│   │   └── resource.ts          # defineStorage(...)
│   ├── functions/
│   │   ├── generateTrainingPlan/
│   │   │   ├── resource.ts      # defineFunction({runtime: 20, ...})
│   │   │   └── handler.ts       # Lambda handler
│   │   └── ...                  # one directory per Lambda
│   └── backend.ts               # defineBackend({auth, data, storage, functions...})
│                                # + backend.createStack() for SQS/SNS
├── amplify_outputs.json         # generated; in .gitignore for prod; committed for dev
├── src/
│   ├── main.tsx                 # Amplify.configure(outputs)
│   └── ...                      # React app
├── vite.config.ts
├── tsconfig.json
└── package.json
```

### main.tsx Configuration

```typescript
import { Amplify } from 'aws-amplify';
import outputs from '../amplify_outputs.json';

Amplify.configure(outputs);
```

### vite.config.ts

No special Amplify plugin is needed for Gen 2. Standard Vite config works:

```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': '/src' },
  },
});
```

**Known issue:** The `aws-amplify` package uses ES modules. If you hit `"The requested module does not provide an export named"` errors, ensure `vite.config.ts` does NOT include `optimizeDeps.exclude: ['aws-amplify']`. Let Vite bundle it normally.

### Local Development Workflow

```bash
# Terminal 1: Amplify sandbox (deploys backend changes to cloud continuously)
npx ampx sandbox

# Terminal 2: Vite dev server
npm run dev
```

`ampx sandbox` writes `amplify_outputs.json` to the project root on each backend change. The Vite server picks it up automatically.

---

## Capacitor: Mobile Build Setup

### Capacitor 7 — Why Not 8

Capacitor 8 requires Node 22+. This project runs Node 20 for all environments (Lambda runtime parity). Capacitor 7 supports Node 20 and provides all required plugins. Upgrade to Cap 8 can happen at next milestone when Node is bumped.

### iOS Requirements (Capacitor 7)
- Xcode 16+ (iOS SDK 18)
- iOS 14+ minimum deployment target
- CocoaPods (default; SPM is Capacitor 8 default)

### Android Requirements (Capacitor 7)
- Android Studio Ladybug 2024.2.1+
- Java JDK 21
- minSdkVersion 23

### Amplify + Capacitor Integration Pattern

`amplify_outputs.json` is a file included in the Vite build output and bundled into the Capacitor webview. No special Capacitor-Amplify bridge is needed — the web app runs inside the webview with full access to aws-amplify.

For prod builds, `amplify_outputs.json` must be present at build time. CI/CD pipeline must download it from Amplify Hosting before `npm run build`.

### Push Notifications Setup

```typescript
// src/utils/pushNotifications.ts
import { PushNotifications } from '@capacitor/push-notifications';
import { Capacitor } from '@capacitor/core';

export async function initPushNotifications() {
  if (!Capacitor.isNativePlatform()) return;

  const permission = await PushNotifications.requestPermissions();
  if (permission.receive !== 'granted') return;

  await PushNotifications.register();

  PushNotifications.addListener('registration', (token) => {
    // Send token to your Lambda for SNS endpoint registration
    console.log('Push registration token:', token.value);
  });
}
```

### OAuth Deep Link Setup (Garmin, COROS, Strava)

Capacitor handles OAuth redirects via the `appUrlOpen` event on `@capacitor/app`:

```typescript
import { App } from '@capacitor/app';

App.addListener('appUrlOpen', ({ url }) => {
  // Handle oauth callback: pickpacer://oauth/callback?code=xxx
  const parsed = new URL(url);
  if (parsed.pathname === '/oauth/callback') {
    const code = parsed.searchParams.get('code');
    // exchange code for token
  }
});
```

Register `pickpacer://` custom URL scheme in:
- iOS: `Info.plist` → `CFBundleURLTypes`
- Android: `AndroidManifest.xml` → `intent-filter` with `android.intent.action.VIEW`

---

## Node 20 Lambda: Key Breaking Changes from Node 14/16

### 1. AWS SDK v2 Not Available (CRITICAL)

Node 14/16 Lambda runtimes bundled `aws-sdk` v2. Node 20 bundles `@aws-sdk/*` v3 only.

Every `require('aws-sdk')` in existing Lambdas must become explicit v3 imports:

```typescript
// Node 14/16 (Gen 1)
const AWS = require('aws-sdk');
const dynamo = new AWS.DynamoDB.DocumentClient();

// Node 20 (Gen 2)
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({}));
```

### 2. CommonJS vs ESM

Node 20 fully supports ESM. Amplify Gen 2 functions are compiled by esbuild and output CommonJS by default (safe). However, if any package in the Lambda layer is ESM-only (no `main` field in `package.json`, only `exports`), it may fail with `require()` of ES Module.

**Mitigation:** All Lambda handlers in this migration should be TypeScript compiled to CJS by esbuild (`defineFunction` handles this automatically). Audit layer packages for ESM-only packages.

### 3. OpenSSL Legacy Provider Removed

Node 17+ removed `--openssl-legacy-provider`. If any build script in the existing app uses this flag, remove it.

### 4. DNS Resolution Changed to IPv6-First

Node 18+ prefers IPv6. This can break HTTP calls in Lambda if the target only has IPv4. Explicit `{ family: 4 }` option may be needed for legacy third-party APIs.

### 5. GLIBC Version

Node 20 on Lambda uses Amazon Linux 2023, which ships GLIBC 2.34+ (no longer an issue — the old GLIBC 2.28 concern was for Lambda runtimes on AL2, not AL2023).

### 6. defineFunction Runtime Configuration

```typescript
// amplify/functions/generateTrainingPlan/resource.ts
import { defineFunction, secret } from '@aws-amplify/backend';

export const generateTrainingPlan = defineFunction({
  name: 'generateTrainingPlan',
  runtime: 20,                    // explicit Node 20
  timeoutSeconds: 900,            // 15 minutes for AI calls
  memoryMB: 1024,
  environment: {
    PAYMONGO_SECRET: secret('PAYMONGO_SECRET_KEY'),
    SQS_QUEUE_URL: process.env.SQS_QUEUE_URL ?? '',
  },
  layers: {
    'pickpacer-layer': 'arn:aws:lambda:ap-southeast-1:{ACCOUNT}:layer:pickpacer-layer:1',
  },
});
```

---

## SQS + SNS: CDK in backend.ts

The training plan async pipeline (SQS-backed) and notifications (SNS) must be provisioned via CDK since Amplify Gen 2 does not auto-generate them:

```typescript
// amplify/backend.ts
import { defineBackend } from '@aws-amplify/backend';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as lambda from 'aws-cdk-lib/aws-lambda-event-sources';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { generateTrainingPlan } from './functions/generateTrainingPlan/resource';
import { aiProcessorHandler } from './functions/aiProcessorHandler/resource';

const backend = defineBackend({ auth, data, generateTrainingPlan, aiProcessorHandler });

const messagingStack = backend.createStack('PickpacerMessaging');

const trainingPlanQueue = new sqs.Queue(messagingStack, 'TrainingPlanQueue', {
  visibilityTimeout: cdk.Duration.seconds(900),
  deadLetterQueue: {
    queue: new sqs.Queue(messagingStack, 'TrainingPlanDLQ'),
    maxReceiveCount: 3,
  },
});

// Wire SQS → Lambda trigger
backend.aiProcessorHandler.resources.lambda.addEventSource(
  new lambda.SqsEventSource(trainingPlanQueue, { batchSize: 1 })
);
```

---

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Lambda invocation | `@aws-sdk/client-bedrock-runtime` (InvokeModelCommand) | `@anthropic-ai/bedrock-sdk` | Extra dependency; existing paxers_amplify_4 uses raw SDK; migration = minimal change |
| Capacitor version | Capacitor 7 | Capacitor 8 | Cap 8 requires Node 22+; this project is pinned to Node 20 |
| Vite plugin | `@vitejs/plugin-react-swc` | `@vitejs/plugin-react` (Babel) | SWC is faster; already in Minimal UI template |
| Data schema | Amplify Gen 2 TypeScript schema | AppSync standalone + SDL | Gen 2 schema provides end-to-end TypeScript types; better DX |
| Secret management | AWS Secrets Manager via `secret()` in defineFunction | SSM Parameter Store | Secrets Manager is more appropriate for high-value credentials; supports rotation |
| HTTP client in Lambda | Native `fetch` (Node 18+) | `axios`, `node-fetch` | Node 20 has fetch built-in; reduces layer size |
| OAuth in mobile | `@capacitor/app` + custom code | `@byteowls/capacitor-oauth2` | Garmin/COROS use non-standard OAuth; custom gives more control; keeps layer thin |

---

## Installation Reference

### Frontend (pickpacer web)

```bash
# Create project base from Minimal UI template (already exists at /home/lenovo/material-kit-react)
# Then add Amplify
npm install aws-amplify
npm install -D @aws-amplify/backend @aws-amplify/backend-cli

# Capacitor
npm install @capacitor/core @capacitor/cli
npm install @capacitor/ios @capacitor/android
npm install @capacitor/push-notifications @capacitor/app @capacitor/status-bar @capacitor/splash-screen @capacitor/preferences
npx cap init pickpacer com.pickpacer.app
npx cap add ios
npx cap add android
```

### Lambda Layer (shared helpers)

```bash
# Core AWS SDK v3 clients (do NOT include — available in runtime)
# Only custom/third-party packages go in layer

npm install strava-v3 paymongo-node
# Audit coros-connect for Node 20 compatibility before including
# Add node-fetch only if native fetch is insufficient
```

### Backend (Amplify Gen 2)

```bash
# Install backend toolchain
npm install -D @aws-amplify/backend@^1.21.1 @aws-amplify/backend-cli
# Initialize
npx ampx configure
npx ampx sandbox   # starts local sandbox against dev environment
```

---

## Sources

- [AWS Amplify Gen 2 Migrate from Gen 1](https://docs.amplify.aws/react/start/migrate-to-gen2/)
- [Amplify Gen 2 Vite + React Quickstart](https://docs.amplify.aws/gen2/start/quickstart/vite-react-app)
- [Amplify Gen 2 Configure Functions](https://docs.amplify.aws/react/build-a-backend/functions/configure-functions/)
- [Amplify Gen 2 Lambda Layers](https://docs.amplify.aws/react/build-a-backend/functions/add-lambda-layers/)
- [Amplify Gen 2 Custom Resources (CDK)](https://docs.amplify.aws/react/build-a-backend/add-aws-services/custom-resources/)
- [Amplify Gen 2 Owner-Based Auth](https://docs.amplify.aws/react/build-a-backend/data/customize-authz/per-user-per-owner-data-access/)
- [Amplify Gen 2 Group-Based Auth](https://docs.amplify.aws/react/build-a-backend/data/customize-authz/user-group-based-data-access/)
- [Claude on Amazon Bedrock — Official Anthropic Docs](https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock)
- [Claude Sonnet 4.6 Model Card — AWS Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-4-6.html)
- [AWS SDK v3 Bedrock Runtime — InvokeModelCommand](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/bedrock-runtime/command/InvokeModelCommand/)
- [AWS SDK v3 Bedrock Runtime Code Examples](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_bedrock-runtime_code_examples.html)
- [Capacitor 7 GA Announcement](https://ionic.io/blog/capacitor-7-has-hit-ga)
- [Capacitor 8 Update Guide](https://capacitorjs.com/docs/updating/8-0)
- [Capacitor Push Notifications Plugin](https://capacitorjs.com/docs/apis/push-notifications)
- [Node.js 20 Lambda Runtime — AWS Blog](https://aws.amazon.com/blogs/compute/node-js-20-x-runtime-now-available-in-aws-lambda/)
- [Global Cross-Region Inference for Singapore — AWS Blog](https://aws.amazon.com/blogs/machine-learning/global-cross-region-inference-for-latest-anthropic-claude-opus-sonnet-and-haiku-models-on-amazon-bedrock-in-thailand-malaysia-singapore-indonesia-and-taiwan/)
- Minimal UI Free TypeScript — verified locally at `/home/lenovo/material-kit-react/package.json`
