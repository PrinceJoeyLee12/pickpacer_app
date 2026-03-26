# AUDIT-06: Per-Lambda Quality Assessment

**Source:** `/home/lenovo/paxers_amplify_4/amplify/backend/function/`
**Audited:** 2026-03-26
**Feeds:** Phase 3-5 Lambda migration — migration order, blocker identification

---

## Summary

The universal migration blocker is that 15 of the 16 in-scope Lambdas import `aws-sdk` v2 at the top level. The only exception is `paymentFailHookFunction`, which uses no AWS SDK import and is the cleanest Lambda in the set. Every other Lambda must have its `require('aws-sdk')` replaced with modular AWS SDK v3 imports as the first step of migration. In addition, several Lambdas use the `.promise()` pattern on SSM calls — this is an SDK v2 pattern that must be replaced with SDK v3 async/await in each affected Lambda. Four Lambdas are rated HIGH risk: `aiBatchResultProcessor` (training plan pipeline, EventBridge + SQS trigger, core business logic), `aiProcessorHandler` (SQS-triggered Bedrock invocation, concurrent record processing, rate limiter), `paymentSuccessHookFunction` (active SSM call with five secret keys, Odoo integration), and `S3Trigger4e8e3618` (depends on `sharp` from the layer — this Lambda cannot be functionally tested until `sharp` has been rebuilt for Node 20, making it doubly blocked). The `odoo-await` dependency appears in both `emailProcessorFunction` and `paymentSuccessHookFunction`; developer confirmation of whether the Odoo ERP invoicing paths are active is required before the layer is rebuilt (see AUDIT-01).

---

## Assessment Table

| Lambda (source name) | AWS SDK v2 Import | SSM Pattern | Special Packages | Migration Blockers | Risk Rating |
|---------------------|------------------|-------------|-----------------|-------------------|-------------|
| activityResolver | Yes | SSM call commented out — Parameters field is empty object | None | SDK v2 import present at top of file but SSM call is disabled. Low internal complexity with straightforward DynamoDB access pattern | LOW |
| aiBatchResultProcessor | Yes | SSM referenced in comments and active imports present | None — uses layer packages for Bedrock and SQS | Bedrock invocation, SQS trigger, DynamoDB writes, EventBridge trigger handler all present. Core training plan pipeline Lambda — creates master and slave activities. Concurrent record processing | HIGH |
| aiProcessorHandler | Yes | SSM referenced in comments and active usage pattern present | Uses `@aws-sdk/client-bedrock-runtime` from layer | SQS trigger, Bedrock model invocation, concurrent SQS record processing. Rate limiter logic present. Active SSM import alongside v2 require | HIGH |
| emailProcessorFunction | Yes | SSM call present — reads ODOO-related secret keys | Uses `odoo-await` from layer in `src/logic/invoicingSending.js` | SES email sending via SDK v2. Odoo ERP integration for invoicing. SNS subscription trigger. Developer confirmation required on whether Odoo invoicing path is active | MEDIUM |
| garminAuthResolver | Yes | SSM active — reads GARMIN_JWT_ENCRYPTION_KEY | Uses `@flow-js/garmin-connect` from layer | OAuth 1.0 token handling. Active SSM call with `.promise()` pattern that must be replaced with SDK v3 async/await | MEDIUM |
| garminSyncResolver | Yes | SSM call active — reads configuration parameters | Uses `@flow-js/garmin-connect` from layer | Active SSM call with `.promise()` pattern — this is the primary SDK v2 pattern that must be replaced. Garmin activity sync logic | MEDIUM |
| generateTrainingPlan | Yes | SSM referenced in comments only — Parameters field is null | None | Sends SQS message to training plan queue; builds AI prompt. SSM is disabled but v2 import is present at top of file | LOW |
| paymentFailHookFunction | No | Not applicable — no AWS SDK import | Uses layer utility constants only | Cleanest Lambda in the set — the only in-scope Lambda with no `aws-sdk` v2 import. Processes SQS payment failure records. Minimal migration risk | LOW |
| paymentHooksProcessorFunction | Yes | SSM referenced in comments — reads PAYMONGO secret keys | PayMongo webhook processing via layer constants | Direct HTTP handler (not SQS-triggered). Validates PayMongo webhook payloads. PayMongo signature validation should be confirmed present (LAMBDA-06 requirement) | MEDIUM |
| paymentSuccessHookFunction | Yes | SSM active — reads five secret keys including ODOO credentials | Uses `odoo-await` via the `processPaymentPaid` logic path | Odoo dependency and active SSM call with `.promise()` pattern. Five active SSM parameter reads. Odoo invoicing integration on payment success | HIGH |
| processSendingSMS | Yes | SSM active — reads MOVIDER_API_KEY and MOVIDER_API_SECRET | Movider SMS delivery via `node-fetch` | Active SSM call with `.promise()` pattern that must be replaced. SNS subscription trigger. SMS delivery via Movider third-party API | MEDIUM |
| processSubscription | Yes | SSM referenced in comments only — disabled | PayMongo subscription processing via layer | SSM disabled; subscription lifecycle logic preserved as-is. SDK v2 import present but low runtime risk | LOW |
| promoCodeResolver | Yes | SSM referenced in comments only — Parameters field is empty object | None | SSM disabled; promo code validation logic. SDK v2 import present but SSM is not active | LOW |
| S3Trigger4e8e3618 | Yes | Not applicable — no SSM pattern found | Uses `sharp` from layer for image processing | Two blockers: (1) SDK v2 import with `signatureVersion v4` for S3 operations — must migrate to SDK v3 S3 client; (2) `sharp` must be rebuilt for Node 20 before this Lambda can be functionally tested. Direct S3 event trigger | HIGH |
| scheduledTasksRunner | Yes | SSM import present — Parameters field is empty object indicating disabled SSM reads | None | EventBridge cron trigger. SNS publishing for scheduled notifications. SSM import active but disabled; SDK v2 import must be replaced | MEDIUM |
| userFunction | Yes | SSM active — reads JWT_SECRET_KEY and RECAPTCHA_SECRET_KEY | `jsonwebtoken` from layer | JWT verification for all authenticated requests. Cognito integration. Active SSM call with `.promise()` pattern that must be replaced with SDK v3 async/await | MEDIUM |

---

## Risk Summary

| Risk Level | Count | Lambdas |
|-----------|-------|---------|
| HIGH | 4 | aiBatchResultProcessor, aiProcessorHandler, paymentSuccessHookFunction, S3Trigger4e8e3618 |
| MEDIUM | 7 | emailProcessorFunction, garminAuthResolver, garminSyncResolver, paymentHooksProcessorFunction, processSendingSMS, scheduledTasksRunner, userFunction |
| LOW | 5 | activityResolver, generateTrainingPlan, paymentFailHookFunction, processSubscription, promoCodeResolver |

**Total in-scope Lambdas: 16**

---

## Universal Migration Actions

Every in-scope Lambda requires the following migration steps regardless of its individual risk rating:

1. Replace top-level `require('aws-sdk')` with modular AWS SDK v3 imports specific to the services used by that Lambda (for example, replace with `@aws-sdk/client-dynamodb` and `@aws-sdk/lib-dynamodb` for DynamoDB, `@aws-sdk/client-ssm` for SSM, `@aws-sdk/client-s3` for S3, etc.)

2. Replace all `.promise()` SSM call patterns with the SDK v3 async/await pattern using the `SSMClient` and `GetParameterCommand` from `@aws-sdk/client-ssm`

3. Move any hardcoded credentials or secret values found in Lambda source to AWS Secrets Manager or SSM Parameter Store, and reference them via the secrets cache helper that will be added to the layer in LAYER-03

4. Update Lambda handler exports to use the Node 20 compatible CommonJS or ES module pattern — verify that the handler signature matches what Amplify Gen 2 CDK `defineFunction` expects

---

## Migration Order Recommendation

Based on risk ratings, migrate Lambdas in this recommended order to front-load risk:

1. HIGH-risk Lambdas first (requires layer with `sharp` rebuilt before S3Trigger4e8e3618 can be tested):
   - `aiBatchResultProcessor` — gating feature pipeline
   - `aiProcessorHandler` — gating feature pipeline
   - `paymentSuccessHookFunction` — complex SSM + Odoo dependency
   - `S3Trigger4e8e3618` — blocked on sharp rebuild

2. MEDIUM-risk Lambdas next (active SSM calls, third-party integrations):
   - `userFunction`, `garminAuthResolver`, `garminSyncResolver`, `processSendingSMS`, `emailProcessorFunction`, `paymentHooksProcessorFunction`, `scheduledTasksRunner`

3. LOW-risk Lambdas last (SSM disabled, simple logic):
   - `activityResolver`, `generateTrainingPlan`, `paymentFailHookFunction`, `processSubscription`, `promoCodeResolver`
