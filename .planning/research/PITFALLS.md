# Domain Pitfalls: Pickpacer Migration

**Domain:** Amplify Gen 1 → Gen 2 migration, Node 14/16 → 20, Capacitor mobile, DynamoDB/Cognito live migration
**Researched:** 2026-03-25
**Overall confidence:** HIGH (most items verified against official AWS docs and tracked GitHub issues)

---

## Critical Pitfalls

These cause rewrites, data loss, or production outages if not caught before the migration starts.

---

### CRIT-1: Lambda Layers Not Supported in `defineFunction` — Requires CDK Escape Hatch

**What goes wrong:** The Amplify Gen 2 `defineFunction` API does NOT support Lambda layers via its standard API. The docs describe layer support, but this support exists only for pre-built AWS layers (e.g., Powertools). Attaching your OWN shared layer to every function requires using the CDK escape hatch on each function's underlying `NodejsFunction` construct.

**Why it happens:** Amplify Gen 2 wraps CDK's `NodejsFunction` construct. The `defineFunction` wrapper exposes only a subset of options.

**Consequences:** All 16 in-scope Lambdas currently share a Lambda layer for shared helpers. If migrated naively with `defineFunction`, each Lambda will try to bundle the shared code, causing conflicts and TypeScript build errors when the layer provides types but no local source.

**Prevention:**
1. For each function, after calling `defineFunction`, use `backend.functionName.resources.lambda` to access the underlying CDK construct and call `.addLayers()`.
2. Define the shared layer as a `LayerVersion` CDK construct in a custom stack in `amplify/backend.ts`.
3. Reference it by ARN (same region, `ap-southeast-1`) in each function's CDK override.

**Detection:** TypeScript compiler error: `Cannot find module '@yourLayer/utils'` during `ampx sandbox` deploy. OR a deploy that succeeds but fails at runtime with `MODULE_NOT_FOUND`.

**Source:** [Lambda Layers - Amplify Gen 2 Docs](https://docs.amplify.aws/react/build-a-backend/functions/add-lambda-layers/), [Issue #1281](https://github.com/aws-amplify/amplify-backend/issues/1281)

---

### CRIT-2: AWS SDK v2 Is Gone in the Node 20 Lambda Runtime

**What goes wrong:** Every Lambda currently uses `const AWS = require('aws-sdk')`. In the Node 20 runtime, AWS has replaced the bundled SDK from v2 to v3. `require('aws-sdk')` resolves to nothing at runtime.

**Error message:** `Runtime.ImportModuleError: Error: Cannot find module 'aws-sdk'`

**Why it happens:** Up to Node 16, the Lambda managed runtime included SDK v2 pre-installed. Node 18 and Node 20 ship with SDK v3 only. The v2 package (`aws-sdk`) is not installed — it physically does not exist in the runtime environment.

**Consequences:** Every Lambda that does `require('aws-sdk')` crashes on cold start. This affects ALL 16 in-scope Lambdas unless they bundle v2 explicitly or are migrated to v3.

**Prevention:**
- Migrate each Lambda to AWS SDK v3 modular imports: `import { DynamoDBClient } from '@aws-sdk/client-dynamodb'`.
- Do NOT bundle v2 as a workaround — it increases bundle size 7.5x and adds cold start latency.
- The Lambda layer package audit (pre-planning deliverable) must flag every occurrence of `require('aws-sdk')`.

**Detection:** `Runtime.ImportModuleError: Cannot find module 'aws-sdk'` in CloudWatch logs immediately after any invocation.

**Source:** [Node.js 20.x runtime now available in AWS Lambda](https://aws.amazon.com/blogs/compute/node-js-20-x-runtime-now-available-in-aws-lambda/), [AWS SDK v2 end-of-support](https://aws.amazon.com/blogs/developer/announcing-end-of-support-for-aws-sdk-for-javascript-v2/)

---

### CRIT-3: Cognito User Pool Migration — Passwords Cannot Be Migrated, Sub Changes

**What goes wrong:** There is no way to migrate password hashes from one Cognito user pool to another. CSV bulk import sets every user's status to `RESET_REQUIRED`. All 100–1,000 users will be forced to reset their passwords on their next sign-in.

**Why it happens:** AWS does not expose Cognito's internal password hashing. This is by design for security reasons.

**Consequences:**
1. Every existing user is locked out until they reset their password — which is a forced, disruptive action.
2. Each user gets a NEW `sub` UUID in the new pool. Every DynamoDB record that stores the owner field (in format `<sub>::<username>` or just `username` depending on CLI version) will point to the old sub and must be remapped.

**Attribute constraint:** The `cognito:username` in the CSV must be unique, may not contain spaces or tabs, and cannot be the `sub` UUID (that is auto-assigned).

**MFA constraint:** `cognito:mfa_enabled` must align with the new pool's MFA settings or the import job fails.

**Prevention:**
1. Use the Lambda Migration Trigger approach instead of CSV bulk import. With a `USER_MIGRATION_AUTHENTICATION` trigger, users can sign in with their existing password on first attempt; Cognito calls your Lambda which validates against the old pool (or a stored credential), creates the user in the new pool with `CONFIRMED` status, and the user is never disrupted.
2. If CSV import is used, build a password reset email flow and warn users before migration window.
3. Map old sub → new sub in a DynamoDB migration script. Store `custom:prev_sub_id` on the new Cognito user profile during import to enable the remapping query.

**Detection:** Post-migration, AppSync queries using owner-based `@auth` will return 0 records for migrated users because the owner field in DynamoDB contains the old sub.

**Source:** [Cognito import users from CSV](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-using-import-tool.html), [Migrating Cognito User Pools with Amplify](https://insights.1904labs.com/blog/2023-2-15-migrating-cognito-user-pools-with-amplify)

---

### CRIT-4: Cognito Owner Field Format — Gen 1 Stores `sub::username`, New Pool Gets a New Sub

**What goes wrong:** Amplify CLI >= v8.1 (with feature flag) and v9+ stores the owner field in DynamoDB as `<sub>::<username>`. When users are migrated to a new Cognito pool, their sub UUID changes. All existing DynamoDB records reference the old sub. AppSync owner-based authorization will deny ALL queries and mutations for migrated users.

**Why it happens:** The owner field value is written once at record creation time. It is never auto-updated when a user moves pools.

**Consequences:** Silent data inaccessibility. The user can authenticate successfully but every `listMyActivities` style query returns empty results.

**Prevention:**
1. Before migration, audit every DynamoDB table's owner field values. Determine the format (pure username vs `sub::username`).
2. Build a remapping script: for each user, look up `custom:prev_sub_id` → find all records owned by that old sub → batch-update to new `sub::username`.
3. Run the remapping script AFTER Cognito migration, BEFORE switching the frontend to the new user pool.

**Migration order:** Cognito migration → sub remapping script → DynamoDB owner field update → frontend cutover.

**Source:** [Amplify CLI @auth identity claim changes](https://docs.amplify.aws/gen1/react/tools/cli/migration/identity-claim-changes/)

---

### CRIT-5: Capacitor + Amplify OAuth `signInWithRedirect` — Origin Mismatch Error

**What goes wrong:** When using `signInWithRedirect` (for social logins or Cognito Hosted UI) inside a Capacitor app, Amplify v6 performs an origin validation check. The app runs in a WebView at `capacitor://localhost` (iOS) or `http://localhost` (Android), but the OAuth redirect callback points to your app's custom scheme (e.g., `pickpacer://callback`). Amplify detects the origin mismatch and throws.

**Error message:** `InvalidRedirectException: signInRedirect or signOutRedirect had an invalid format or was not found`

**Why it happens:** Amplify v6 introduced strict origin validation. This was not present in v5. The GitHub issue remains open as of 2024 with no official fix.

**Consequences:** Any OAuth/Hosted UI auth flow is completely broken on native iOS and Android. This includes Cognito Hosted UI sign-in, Google social login, and any federated provider.

**Prevention:**
1. For Pickpacer: if email/password auth is sufficient (no social login), use `signIn` directly — this works fine in Capacitor WebViews.
2. If Hosted UI or social login is needed: use `@capacitor/browser` to open the auth URL in an in-app browser (not the WebView), handle the redirect via deep link, and manually call `Hub.dispatch` with the auth event.
3. Configure `redirectSignIn` and `redirectSignOut` in `amplify_outputs.json` to include both `http://localhost` (web dev) and your deep link scheme.
4. Test on BOTH iOS (uses `capacitor://localhost` scheme) and Android (uses `http://localhost` scheme) — the origin differs and each must be registered in Cognito's allowed callback URLs.

**Detection:** `InvalidRedirectException` on any platform after tapping sign-in.

**Source:** [Issue #13521 aws-amplify/amplify-js](https://github.com/aws-amplify/amplify-js/issues/13521), [Issue #13110](https://github.com/aws-amplify/amplify-js/issues/13110)

---

### CRIT-6: DataStore Is Completely Removed in Gen 2 — No Offline Sync

**What goes wrong:** Amplify Gen 2 has no DataStore. If the existing app uses `DataStore.query()`, `DataStore.save()`, or `DataStore.observe()` anywhere in the frontend or Lambda code, these calls will fail entirely. There is no automatic migration path.

**Why it happens:** AWS made a deliberate architecture decision to eliminate DataStore from Gen 2 and replace it with direct AppSync API calls.

**Consequences:** Any real-time sync or offline-first patterns built on DataStore must be manually replaced with direct `client.models.X.list()` / `.create()` / `.update()` calls (Gen 2 data client) plus manual subscription setup.

**Prevention:** Audit the source app for any `import { DataStore } from 'aws-amplify/datastore'` or `DataStore.*` usage before starting the migration. Replace with direct AppSync client calls.

**Source:** [Amplify Gen 2 FAQ](https://docs.amplify.aws/react/how-amplify-works/faq/), [Issue #8150 aws-amplify/docs](https://github.com/aws-amplify/docs/issues/8150)

---

## Moderate Pitfalls

These cause days of debugging or blocked phases if ignored.

---

### MOD-1: `amplify_outputs.json` Replaces `amplifyconfiguration.json` — Frontend Config Completely Different

**What goes wrong:** Gen 1 uses `aws-exports.js` or `amplifyconfiguration.json`. Gen 2 generates `amplify_outputs.json`. Every place in the frontend that calls `Amplify.configure(awsExports)` must be updated to `Amplify.configure(outputs)` where `outputs` is imported from `amplify_outputs.json`.

**Why it happens:** Gen 2 uses a new TypeScript-first schema output format. The file shape is completely different from Gen 1's exports.

**Consequences:** If the old config import is not updated, all Amplify client calls (Auth, Data, Storage) silently use wrong endpoints and fail with auth errors.

**Prevention:** On first Amplify Gen 2 `ampx sandbox` run, verify `amplify_outputs.json` is generated. Update `main.tsx` / entry point immediately.

**Source:** [About amplify_outputs.json](https://docs.amplify.aws/react/reference/amplify_outputs/)

---

### MOD-2: Gen 2 `defineFunction` Environment Variables Do Not Support Custom Functions

**What goes wrong:** Gen 2 provides a type-safe environment variable system via `$amplify/env/<function-name>`. However, this does NOT work for Custom Functions (CDK-defined Lambdas). For CDK-defined functions, environment variables and secrets must be wired up directly in the CDK construct definition.

**Why it happens:** The `defineFunction` env system generates type files during the `ampx` build pipeline, which doesn't run for purely CDK-side constructs.

**Consequences:** Lambda functions using CDK (required for attaching layers, using SQS/SNS triggers, custom runtimes) cannot use the Amplify env system. Secrets must be referenced via SSM Parameter Store or Secrets Manager directly.

**Prevention:**
- Use `secretsmanager.Secret.fromSecretNameV2()` or `ssm.StringParameter.fromStringParameterName()` inside CDK function definitions.
- Do not attempt to use `secret('MY_KEY')` in CDK-defined functions — it will be undefined at runtime.

**Source:** [Environment variables and secrets - Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/functions/environment-variables-and-secrets/)

---

### MOD-3: Gen 2 Authorization — `allow.owner()` Field-Level Rules Do NOT Inherit Model-Level Rules

**What goes wrong:** In Gen 2, field-level authorization rules are completely independent of model-level rules. A required field with a field-level rule that omits `read` permissions will block the entire query, even if the model-level rule grants access.

**Error pattern:** Queries succeed but return `null` for specific fields. No error is thrown; the field is silently redacted.

**Why it happens:** Gen 2 operates on deny-by-default. Authorization rules are evaluated per-field, and a missing read rule on a required field causes the field to be `null` in the response.

**Known bug:** GitHub Issue #2372 documents that field-level authorization rules cause deployment failures in some Gen 2 versions.

**Prevention:**
1. On all model fields with field-level auth rules, always explicitly include read permissions.
2. Test field-level auth rules in sandbox BEFORE deploying to any shared environment.
3. When defining `allow.owner()`, verify the `identityClaim` matches what Cognito actually puts in the JWT (`sub` vs `username` vs `sub::username`).

**Source:** [Customize your auth rules - Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/data/customize-authz/), [Issue #2372](https://github.com/aws-amplify/amplify-category-api/issues/2372)

---

### MOD-4: DynamoDB BatchWrite — Unprocessed Items Are Silent, Must Be Retried Manually

**What goes wrong:** `BatchWriteItem` does NOT raise an exception when individual items are throttled. Instead, it returns `UnprocessedItems` in the response. If your migration script does not check and retry `UnprocessedItems`, silently drops items and your migrated table is missing records.

**Why it happens:** DynamoDB handles partial batch failures this way by design.

**Consequences:** Data loss that is not visible until a user complains about missing training plans.

**Prevention:**
1. After every `batchWrite` call, check `response.UnprocessedItems`. If non-empty, re-queue them with exponential backoff.
2. Use batches of 10–15 items (not max 25) for safer throughput on PAY_PER_REQUEST tables.
3. Pre-sort items by partition key before batching to reduce hot partition hits.
4. Enable CloudWatch metric `SystemErrors` and `ThrottledRequests` alarms before running the migration.

**Source:** [BatchWriteItem API Reference](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_BatchWriteItem.html), [Managing DynamoDB Throttling](https://knowledge.businesscompassllc.com/managing-dynamodb-throttling-a-practical-guide-to-batching-and-adaptive-retry-strategies/)

---

### MOD-5: DynamoDB Live Migration — Dual-Write Window Must Be Handled

**What goes wrong:** During the migration window, the old app (paxers_amplify_4) is still live. Users are writing new records to the OLD DynamoDB tables while the migration script is scanning and copying those same tables to the new tables. Records written after the scan page has already passed them will be MISSED.

**Why it happens:** DynamoDB `Scan` is not a snapshot-in-time operation. New writes land after the scan page has moved on.

**Consequences:** New activities, new training plan records, new user data created during the migration window are absent in the new tables.

**Prevention:**
1. Use DynamoDB Streams on the source tables. During the migration window, capture all new writes via stream and replay them into the target tables.
2. Alternatively: after the bulk scan-and-copy completes, run a second pass using the stream or by timestamp filter to pick up any records created after the scan started.
3. Migration downtime window option: briefly put the old app into maintenance mode (returning 503), complete the copy, switch traffic. For 100–1,000 users, a 10–15 minute maintenance window is acceptable; notify users in advance.

**Source:** [Migrate DynamoDB tables with zero downtime](https://www.eliasbrange.dev/posts/migrate-dynamodb-with-zero-downtime/), [Middleware-assisted zero-downtime migration](https://aws.amazon.com/blogs/architecture/middleware-assisted-zero-downtime-live-database-migration-to-aws/)

---

### MOD-6: S3 Bucket Import Not Supported in Gen 2 — Workaround Required

**What goes wrong:** Gen 1 had `amplify import storage` to attach an existing S3 bucket. Gen 2 has no equivalent `import` command. The feature matrix in the Gen 2 migration guide explicitly lists "Import S3 bucket" as unsupported.

**Why it happens:** Gen 2 is code-first with CDK. Resources are defined in `amplify/backend.ts`, not imported via CLI commands.

**Consequences:** The S3 asset migration strategy (copying content from old bucket to `pickpacer-assets-{env}`) must be implemented via CDK construct + `backend.addOutput()` — not via CLI. The bucket must be created and configured entirely in CDK code.

**Prevention:**
1. Create the new S3 bucket manually (per the project constraint: "Resources manual").
2. Reference it in `amplify/backend.ts` using `s3.Bucket.fromBucketName()` and call `backend.addOutput()` to expose it to the frontend via `amplify_outputs.json`.
3. Set CORS rules and IAM policies on the bucket via CDK, not via the Amplify console.

**Source:** [Gen 2 feature matrix - migrate-to-gen2](https://docs.amplify.aws/react/start/migrate-to-gen2/), [Use Amplify Storage with any S3 bucket](https://docs.amplify.aws/react/build-a-backend/storage/use-with-custom-s3/)

---

### MOD-7: Bedrock Token Quota Burndown — `max_tokens` Not Set = Silent Quota Exhaustion

**What goes wrong:** If `max_tokens` is not set in Bedrock `InvokeModel` / `Converse` calls, the SDK defaults to the model's maximum output capacity. For Claude Sonnet 4.6, this is 64,000 output tokens. Bedrock's token quota uses a "burndown" model: it reserves `max_tokens` worth of quota at request start, before any tokens are generated.

**Specific multiplier for Claude Sonnet 4.x:** Output tokens consume quota at 5x rate (1 output token = 5 TPM quota units).

**Consequences:** With `max_tokens` unset, each training plan request reserves `64,000 × 5 = 320,000` quota units immediately. With moderate concurrent users, the TPM quota depletes instantly, causing `ThrottlingException` (HTTP 429) for all subsequent requests — even though the actual tokens generated may be only 2,000–4,000.

**Prevention:**
1. Always set `max_tokens` to a realistic value in every Bedrock API call. For training plan generation, estimate actual usage and cap at 2x that value. A cap of 8,000–12,000 is likely sufficient.
2. Implement exponential backoff with jitter on `ThrottlingException`. The `aiProcessorHandler` Lambda's SQS integration already provides natural retry spacing via SQS visibility timeout — tune the visibility timeout to be longer than the backoff period.
3. Monitor TPM quota in CloudWatch. If running a new AWS account, quota limits may start as low as 2 RPM — request a quota increase immediately.

**Source:** [Bedrock Throttling Troubleshoot](https://repost.aws/knowledge-center/bedrock-throttling-error), [Token burndown quotas](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas-token-burndown.html), [Claude 4 Sonnet rate limit at zero](https://repost.aws/questions/QUo8l_TSmASBKr99KK4iUsgQ/claude-4-sonnet-rate-limit-at-zero)

---

### MOD-8: Bedrock Model ID for Claude Sonnet 4.6 in ap-southeast-1 — Global Cross-Region Inference

**What goes wrong:** Calling Bedrock with a regional model ID for Claude Sonnet 4.6 may fail if the model is not directly available in ap-southeast-1 for on-demand invocation. The correct approach is to use the global cross-region inference profile ID.

**Confirmed availability:** Global cross-region inference for Claude Sonnet 4.6 IS available from ap-southeast-1 (Singapore). AWS announced this for SE Asia regions including Singapore, Malaysia, Thailand, Indonesia, and Taiwan.

**Correct model ID to use:** `us.anthropic.claude-sonnet-4-6-20250101-v1:0` (global inference profile) — confirm the exact profile ID in the AWS Bedrock console → Inference profiles before hardcoding. The global prefix `global.` or `us.` prefix depends on the profile type.

**Token limits (on-demand, Claude Sonnet 4.x):**
- Max output tokens: 65,536 (64K) for on-demand throughput
- Note: Claude 3.7 Sonnet has 131,072 max output tokens; Sonnet 4.x is lower

**Caveat:** Global cross-region inference routes to whichever destination region is available. For ap-southeast-1, this means your Bedrock call may be processed in any commercial AWS region. This does NOT violate the project's "ap-southeast-1 only" constraint as long as you call Bedrock FROM ap-southeast-1 — the data processing region is determined by AWS routing, not your Lambda.

**Action required:** Verify the exact inference profile ARN in the AWS console before implementing. Cross-region inference profiles do not use the same model ID format as direct regional model invocations.

**Source:** [Global cross-Region inference for SE Asia](https://aws.amazon.com/blogs/machine-learning/global-cross-region-inference-for-latest-anthropic-claude-opus-sonnet-and-haiku-models-on-amazon-bedrock-in-thailand-malaysia-singapore-indonesia-and-taiwan/), [Supported Regions for inference profiles](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-support.html)

---

### MOD-9: PayMongo Webhook — 12 Retries Over 136.5 Minutes, 3 Consecutive Failures = Webhook Disabled

**What goes wrong:** PayMongo retries failed webhook deliveries up to 12 times with exponential backoff. If 3 consecutive events each exhaust all 12 retries, the webhook is **automatically disabled** and must be manually re-enabled via the dashboard.

**Missed events are permanent:** PayMongo does NOT re-send missed events if your webhook was down. To recover, you must query the PayMongo API by payment intent ID to verify transaction status.

**Consequence:** A Lambda cold start causing a 500 response, or a deployment causing 2–3 minutes of downtime, can exhaust multiple retry cycles and disable the webhook. Payment events during that window are silently lost.

**Prevention:**
1. Implement idempotency: store a `paymongoEventId` (from the event payload) in DynamoDB with a TTL of 48 hours. On each incoming webhook, check if the event ID has already been processed. Return 200 immediately if it has.
2. Respond with HTTP 200 immediately upon receipt. Do actual processing asynchronously (SQS queue → processor Lambda) to prevent timeouts.
3. Add PayMongo signature validation: HMAC-SHA256 of raw request body with webhook secret key. Compare against `Paymongo-Signature` header. Discard requests that fail validation.
4. Add replay attack defense: check that the timestamp in the signature header is within the last 5 minutes.
5. Monitor the webhook status in PayMongo dashboard after each deployment.

**Source:** [PayMongo Webhook Retry Logic](https://developers.paymongo.com/docs/webhook-retry-logic), [PayMongo Webhook Implementation Best Practices](https://developers.paymongo.com/docs/webhook-implementation-best-practices)

---

### MOD-10: iOS Safe Area and Keyboard Viewport Issues in Capacitor

**What goes wrong:** Adding Capacitor to a React app that uses `height: 100vh` will cause content to overlap the iOS status bar (top) and home indicator (bottom). Additionally, when the keyboard opens, `100vh` does not shrink — inputs near the bottom of the screen are hidden under the keyboard.

**Root cause 1 — Safe area:** The default viewport meta tag `width=device-width, initial-scale=1.0` does not account for notch/home indicator. CSS `env(safe-area-inset-*)` returns `0px` inside the Capacitor WebView unless `viewport-fit=cover` is set.

**Root cause 2 — Keyboard:** Chromium versions below 140 in the Android WebView do not correctly report safe area insets when the keyboard is open. The standard `dvh` (dynamic viewport height) unit fixes this on modern WebViews.

**Prevention:**
1. Update the `<meta>` viewport tag: `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">`.
2. Add to global CSS: `padding-top: env(safe-area-inset-top); padding-bottom: env(safe-area-inset-bottom);` to the root container.
3. Replace `height: 100vh` with `height: 100dvh` where keyboard interference matters.
4. Install `capacitor-plugin-safe-area` if you need programmatic access to inset values in JavaScript.
5. Test on a physical notched device (not simulator) — simulators often report `0` insets.

**Source:** [Capacitor safe area plugin](https://www.npmjs.com/package/capacitor-plugin-safe-area), [Capacitor safe area GitHub discussion](https://github.com/ionic-team/capacitor/discussions/6688)

---

### MOD-11: Node 20 — OpenSSL Stricter Defaults Break Older Crypto Code

**What goes wrong:** Node 20 ships with OpenSSL 3.x. OpenSSL 3 rejects SHA-1 signatures, very short RSA keys (< 2048 bit), and MD5 in certain contexts by default. Lambda functions performing custom crypto operations (e.g., PayMongo HMAC signing, JWT validation, wearable API auth) may silently fail or throw `ERR_OSSL_*` errors.

**Why it happens:** OpenSSL 3's stricter security defaults deprecate older algorithms that were allowed in OpenSSL 1.x (used by Node 14/16).

**DNS resolution change (Node 18+):** The DNS resolver changed default behavior from IPv4-first to following the OS default (which on some systems is IPv6-first). Outbound API calls that relied on IPv4 may fail with `ECONNREFUSED` if the target (e.g., Garmin, COROS, Strava APIs) does not respond on IPv6. Fix: pass `family: 4` to DNS lookup options, or use `--dns-result-order=ipv4first` in the Lambda environment.

**Prevention:**
1. Audit all `crypto.createHash()`, `crypto.createSign()`, and `crypto.createHmac()` calls for algorithm compatibility with OpenSSL 3.
2. For PayMongo HMAC: HMAC-SHA256 is fine (not affected).
3. For Garmin/COROS/Strava OAuth: verify that the OAuth library in the Lambda layer uses a supported key type.
4. If `ERR_OSSL_EVP_UNSUPPORTED` appears: do NOT use `--openssl-legacy-provider` (deprecated). Fix the underlying algorithm usage.

**Source:** [Seamlessly Upgrading AWS Lambda Functions to Node.js 18 or 20](https://blogs.businesscompassllc.com/2025/01/seamlessly-upgrading-aws-lambda.html)

---

### MOD-12: Amplify Gen 2 SQS/SNS — Must Be Defined as CDK Custom Resources

**What goes wrong:** Amplify Gen 2 has no built-in SQS or SNS primitives. There is no `defineQueue()` or `defineTopic()` equivalent. All 6 SQS flows must be created as CDK constructs within `backend.createStack()`.

**Why it matters:** Lambda trigger connections (SQS → Lambda) also cannot be done through `defineFunction` for CDK-defined resources. You must call `queue.grantConsumeMessages(lambdaFn)` and `lambdaFn.addEventSource(new SqsEventSource(queue))` explicitly in CDK.

**Permission wiring is not automatic:** Unlike Amplify's managed resource bindings, CDK custom resources require explicit IAM grants. Missing a `.grantPublish()` or `.grantSendMessages()` call produces `AccessDeniedException` at runtime, not at deploy time.

**Prevention:**
1. Create a dedicated CDK stack in `amplify/backend.ts` for all SQS queues and SNS topics.
2. For each queue, wire the trigger explicitly: `lambdaFn.addEventSource(new SqsEventSource(queue, { batchSize: 1 }))`.
3. Add dead-letter queues (DLQs) in the same CDK stack: `deadLetterQueue: { queue: dlq, maxReceiveCount: 3 }`.
4. Document each permission grant line — silent `AccessDeniedException` errors are the #1 debugging time sink in CDK IAM.

**Source:** [Custom resources - Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/add-aws-services/custom-resources/)

---

## Minor Pitfalls

These cause hours of debugging but not architectural changes.

---

### MIN-1: Vite `import.meta.env` vs `process.env` — Frontend Environment Variables

**What goes wrong:** Vite does not use `process.env` for frontend environment variables. It uses `import.meta.env.VITE_*`. Any Gen 1 frontend code using `process.env.REACT_APP_*` will be `undefined` after migrating to Vite.

**Prevention:** Rename all frontend env vars to `VITE_*` prefix. Access via `import.meta.env.VITE_KEY`. Lambda code (Node.js) still uses `process.env` — the change only affects the frontend bundle.

---

### MIN-2: Node 20 — `require(esm)` Is Now Stable But Default Module Format Matters

**What goes wrong:** TypeScript compiled to ESM (`.mjs`) format in Node 20 can cause issues with packages that are CommonJS-only. Conversely, if using CJS output, ESM-only packages (those with `"exports"` field and no `require` entry) cannot be `require()`-d.

**Specific issue:** If your Lambda layer's shared code is compiled as ESM but individual Lambda handlers are compiled as CJS (or vice versa), you get `ERR_REQUIRE_ESM` at runtime.

**Prevention:** Lock ALL Lambdas and the shared layer to the same module format. Recommendation: CJS output for Lambda handlers (safer, wider ecosystem compatibility). Use esbuild bundling (`NodejsFunction` with `bundling: { format: OutputFormat.CJS }`) which handles the interop automatically.

**Source:** [require(esm) stability blog](https://joyeecheung.github.io/blog/2025/12/30/require-esm-in-node-js-from-experiment-to-stability/)

---

### MIN-3: Axios + Node 20 — FormData Global Conflict

**What goes wrong:** Axios 1.6.x and later uses `globalThis.FormData` by default. Node 20 provides `FormData` as a global but its implementation differs slightly from the `form-data` npm package. Lambda functions that use Axios to make `multipart/form-data` requests (e.g., uploading to Strava) may get unexpected 500/502 responses.

**Prevention:** Explicitly import and pass `FormData` from the `form-data` package to Axios: `axios.post(url, data, { headers: data.getHeaders() })`. Do not rely on the global.

**Source:** [Axios Node 20 compatibility issue #5929](https://github.com/axios/axios/issues/5929), [Axios FormData issue #6578](https://github.com/axios/axios/issues/6578)

---

### MIN-4: `cognito:username` in Import CSV Cannot Be the sub UUID

**What goes wrong:** When building the Cognito import CSV, using the sub UUID as the `cognito:username` column value causes import failures. The username must be a human-readable string (the user's email or original username), not a UUID.

**Consequence:** The username format in the new pool must match what is stored in the owner field in DynamoDB, or the post-migration remapping script will fail to find the correct records.

**Prevention:** Use email address or original username as `cognito:username` in the CSV. Store the OLD sub in `custom:prev_sub_id`. Use the old sub only for the DynamoDB owner field remapping step.

---

### MIN-5: Capacitor Android — Custom URL Scheme Routing Breaks with WebView 117+

**What goes wrong:** Android WebView 117+ cannot change the URL path when using a non-http/https custom scheme (e.g., `pickpacer://`). This affects deep link routing within the app.

**Prevention:** Use hash-based routing (`createHashRouter` in React Router) for the Capacitor build. This ensures deep links deliver to the app root and React Router handles path resolution client-side.

---

### MIN-6: Amplify Gen 2 `manyToMany` — Explicit Join Table Required

**What goes wrong:** Amplify Gen 2 does support many-to-many relationships but NOT via a `@manyToMany` directive (which exists only in Gen 1). Gen 2 requires manually defining a join table model with two `@belongsTo` sides. Developers who copy Gen 1 schema expecting `@manyToMany` to work will get a schema compilation error.

**Prevention:** Define many-to-many as two `hasMany` + one explicit join model with `belongsTo` on both sides. This is actually more explicit and flexible — do not fight it.

**Source:** [Modeling relationships - Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/data/data-modeling/relationships/)

---

### MIN-7: Amplify Gen 2 AppSync JS Resolvers — No `throw`, No Callbacks, Limited ES Features

**What goes wrong:** Custom AppSync JavaScript resolvers (used for custom queries/mutations in Gen 2) run in a restricted APPSYNC_JS runtime, not Node.js. Specific limitations:
- No `throw` — must use `util.error()` instead
- No function parameters passed as callbacks
- No Sets or other advanced ES features

**Prevention:** Keep custom AppSync JS resolvers minimal. If complex logic is needed, use a Lambda function resolver instead. Lambda resolvers do run full Node.js.

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| Amplify Gen 2 project init | `amplify_outputs.json` not found until `ampx sandbox` runs once | Run sandbox on Day 1; commit the generated file to source control |
| Lambda layer migration | Layer attach via `defineFunction` fails silently or at TypeScript compile | Use CDK escape hatch on every function; plan this before writing any Lambda code |
| Node 20 upgrade - any Lambda | `Cannot find module 'aws-sdk'` on cold start | Run `grep -r "require('aws-sdk')" ./lambdas` across ALL 16 functions in audit phase |
| Node 20 upgrade - any Lambda | Native modules in Lambda layer (e.g., bcrypt, sharp) need recompilation | Build layer on Amazon Linux 2 (matching Lambda runtime), not developer macOS/Windows |
| Cognito migration | User lockout + sub change breaking all DynamoDB owner queries | Use Lambda Migration Trigger (not CSV), write sub-remapping script before cutover |
| DynamoDB migration | Records written during scan window are missing | Enable DynamoDB Streams on source tables before starting scan |
| DynamoDB migration | Batch write silently drops throttled items | Check `UnprocessedItems` on every batch call; retry with exponential backoff |
| Capacitor add | `height: 100vh` overlaps notch and home indicator | Update viewport meta + CSS safe area before first physical device test |
| Capacitor add | OAuth sign-in broken on iOS and Android | Email/password only for initial mobile build; OAuth via `@capacitor/browser` if needed |
| Bedrock integration | Max tokens unset → 64K reserved per request → rapid quota exhaustion | Always set `max_tokens` explicitly in every Bedrock call |
| Bedrock integration | New AWS account may have 2 RPM quota | Request quota increase at project start, not when throttling starts |
| PayMongo webhooks | 3 consecutive failures auto-disable webhook | Implement idempotency + async processing; monitor webhook status after each deploy |
| S3 migration | CORS blocking presigned URL uploads from Capacitor `capacitor://localhost` origin | Add `capacitor://localhost` and `http://localhost` to S3 CORS allowed origins |
| SQS/SNS provisioning | Lambda trigger not wired automatically by Amplify | Add `lambdaFn.addEventSource(new SqsEventSource(queue))` explicitly in CDK |

---

## Migration Order Dependencies

The following hard ordering constraints must be respected:

```
1. Pre-planning audits (Lambda layer audit, schema model status, SQS/SNS inventory)
   BEFORE any code is written

2. Amplify Gen 2 project scaffold + sandbox running
   BEFORE Lambda migration begins (need amplify_outputs.json)

3. Node 20 / SDK v3 migration of Lambda layer
   BEFORE migrating individual Lambdas
   (layer is the foundation; individual Lambdas depend on it)

4. DynamoDB Streams enabled on source tables
   BEFORE starting the data migration scan

5. Cognito migration (new pool created + Lambda trigger deployed)
   BEFORE DynamoDB owner field remapping script runs
   (need the old-sub → new-sub mapping to exist first)

6. DynamoDB owner field remapping completed
   BEFORE frontend cutover to new Cognito pool
   (users must find their own data in the new pool)

7. Capacitor web/mobile conflict matrix documented
   BEFORE building any UI component
   (some CSS/routing decisions affect both targets)

8. Bedrock quota increase requested
   BEFORE deploying aiProcessorHandler to production
   (quota increases take 24–48 hours to process)
```

---

## Sources

- [Gen 2 for Gen 1 customers - AWS Amplify](https://docs.amplify.aws/react/start/migrate-to-gen2/)
- [Lambda Layers - AWS Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/functions/add-lambda-layers/)
- [Custom resources - AWS Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/add-aws-services/custom-resources/)
- [Customize auth rules - AWS Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/data/customize-authz/)
- [Environment variables and secrets - AWS Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/functions/environment-variables-and-secrets/)
- [About amplify_outputs.json](https://docs.amplify.aws/react/reference/amplify_outputs/)
- [Modeling relationships - AWS Amplify Gen 2](https://docs.amplify.aws/react/build-a-backend/data/data-modeling/relationships/)
- [Node.js 20.x runtime now available in AWS Lambda](https://aws.amazon.com/blogs/compute/node-js-20-x-runtime-now-available-in-aws-lambda/)
- [AWS SDK v2 end-of-support](https://aws.amazon.com/blogs/developer/announcing-end-of-support-for-aws-sdk-for-javascript-v2/)
- [Amazon Cognito import users from CSV](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-using-import-tool.html)
- [Amplify CLI @auth identity claim changes](https://docs.amplify.aws/gen1/react/tools/cli/migration/identity-claim-changes/)
- [Global cross-Region inference for SE Asia - Amazon Bedrock](https://aws.amazon.com/blogs/machine-learning/global-cross-region-inference-for-latest-anthropic-claude-opus-sonnet-and-haiku-models-on-amazon-bedrock-in-thailand-malaysia-singapore-indonesia-and-taiwan/)
- [Bedrock token burndown quotas](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas-token-burndown.html)
- [PayMongo Webhook Retry Logic](https://developers.paymongo.com/docs/webhook-retry-logic)
- [PayMongo Webhook Best Practices](https://developers.paymongo.com/docs/webhook-implementation-best-practices)
- [BatchWriteItem API Reference](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_BatchWriteItem.html)
- [Migrate DynamoDB tables with zero downtime](https://www.eliasbrange.dev/posts/migrate-dynamodb-with-zero-downtime/)
- [signInWithRedirect broken in Capacitor Issue #13521](https://github.com/aws-amplify/amplify-js/issues/13521)
- [Capacitor safe area plugin](https://www.npmjs.com/package/capacitor-plugin-safe-area)
- [Migrating Cognito User Pools with Amplify - 1904labs](https://insights.1904labs.com/blog/2023-2-15-migrating-cognito-user-pools-with-amplify)
- [Axios Node.js 20 compatibility issue #5929](https://github.com/axios/axios/issues/5929)
