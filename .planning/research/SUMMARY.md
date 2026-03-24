# Project Research Summary

**Project:** Pickpacer — Amplify Gen 1 → Gen 2 Migration + Capacitor Mobile
**Domain:** AI-powered running training plan app (live production migration)
**Researched:** 2026-03-25
**Confidence:** HIGH

## Executive Summary

Pickpacer is a platform migration, not a greenfield build. A live production app with 100–1,000 users (paxers_amplify_4) must be re-platformed from React JS + Amplify Gen 1 + Node 14/16 Lambdas to React TS + Amplify Gen 2 + Node 20 Lambdas, wrapped in Capacitor for iOS/Android, with a refreshed UI under the Minimal UI Free TypeScript template — all within a 1-month hard deadline with zero business logic changes. The core value of the app is its AI training plan generation pipeline (SQS → Bedrock → batch processor → master/slave activities → calendar). Everything in the migration must protect and validate that this pipeline works end-to-end before anything else ships.

The recommended approach is: scaffold first (Gen 2 project + sandbox + amplify_outputs.json), then migrate the Lambda layer (AWS SDK v3), then migrate all 16 in-scope Lambdas with Node 20 TypeScript, then data (Cognito → DynamoDB → S3 in strict dependency order), then build the frontend under the Minimal UI template, and finally wire in Capacitor for mobile. Six pre-planning audit documents must be produced before any code is written — these are hard blockers, not optional. The training plan pipeline is the gating feature: it blocks every other phase from being called "done."

The top risks are: (1) AWS SDK v2 breaking all 16 Lambdas on Node 20 cold start — mitigated by auditing every Lambda before migration; (2) Cognito user migration causing password resets and broken DynamoDB owner field references — mitigated by using the Lambda Migration Trigger approach and running a sub-remapping script before frontend cutover; (3) Lambda layers not being natively supported in `defineFunction` — mitigated by using CDK escape hatches for every function; (4) Bedrock token quota exhaustion from unset `max_tokens` — mitigated by capping every Bedrock call at 8,000–12,000 tokens and requesting quota increases upfront; and (5) the season plan "recursive" SQS loop hitting AWS Lambda's 16-invocation circuit breaker — mitigated by disabling recursive loop detection on `aiBatchResultProcessor` via CDK and implementing an application-level circuit breaker.

---

## Key Findings

### Recommended Stack

The stack is largely determined by existing constraints: Minimal UI Free TypeScript template (MUI v7 + React 19 + Vite 6), Amplify Gen 2 (TypeScript schema, `ampx` CLI, `amplify_outputs.json`), and Node 20 Lambda runtime. The key non-obvious constraint is **Capacitor 7, not 8** — Capacitor 8 requires Node 22+, and this project is pinned to Node 20 for Lambda runtime parity. All AWS SDK usage in Lambdas must be SDK v3 only; SDK v2 (`aws-sdk`) does not exist in the Node 20 runtime. Bedrock calls from `ap-southeast-1` must use the `global.` prefix model ID (`global.anthropic.claude-sonnet-4-6`) because Claude Sonnet 4.6 is not available as a direct in-region model in Singapore — only via global cross-region inference.

**Core technologies:**
- React 19 + TypeScript 5.8 + Vite 6 + MUI v7: frontend stack from Minimal UI template
- Amplify Gen 2 (`@aws-amplify/backend` v1.x + `ampx` CLI): backend IaC with TypeScript schema
- `aws-amplify` v6: frontend client for Auth, Data, Storage — replaces Gen 1 client API
- Capacitor 7 (`@capacitor/core` ~7.x): iOS + Android wrapper — v7 required for Node 20 parity
- Node 20 Lambda runtime + AWS SDK v3 only: all 16 Lambdas must be fully migrated from SDK v2
- `@aws-sdk/client-bedrock-runtime` v3 with `global.anthropic.claude-sonnet-4-6`: AI generation
- CDK constructs in `amplify/backend.ts` via `backend.createStack()`: SQS, SNS, Lambda layers, IAM

### Expected Features

This is a migration — all features already exist and work. The question for each feature is migration risk, not whether to build it.

**Must have (table stakes — migrate before any launch):**
- AI training plan generation (SQS + Bedrock + batch processor) — gating feature; everything else is blocked until this works end-to-end
- Custom calendar with master/slave activity rendering (dnd-kit) — core product UX
- User profile + VDOT calculator — required for AI plan personalization
- Wearable sync: Garmin + COROS + Strava — runners expect watch data in the app
- Payment processing via PayMongo + subscription management — credit system gates plan generation
- Email + SMS + push notifications — async plan generation requires delivery confirmation
- Plan generation status feedback (timer modal, failure modal) — async UX completeness

**Should have (differentiators — migrate alongside table stakes):**
- Season plan generation (multi-week AI arcs) — primary competitive advantage over Garmin Coach
- Master/slave activity distinction — prevents AI plan corruption on user edits
- COROS integration — critical for Southeast Asia market (ap-southeast-1 primary market)
- PayMongo local payment methods — Philippines market advantage
- Promo codes — acquisition friction reducer
- Offline calendar cache (Capacitor Preferences) — needed for mobile release

**Defer to post-migration (v2+):**
- Amplify Gen 2 AI Kit integration — placeholder only (Phase 12)
- Garmin OAuth 2 migration — current OAuth 1 works until 12/31/2026; redesign is future work
- Bedrock Structured Outputs adoption — new capability (Feb 2026); logic-freeze rule prohibits changing `extractJsonFromResponse` now
- GPS background tracking, live workout tracking, in-app social feed — permanently out of scope

**Permanently excluded (anti-features):**
- Events page, event organization, race registration, organization management
- Excluded Lambdas: `aiChatSupportResolver`, `eventPortalResolver`, `garminWorkoutPushResolver`, `organizationResolver`, and 5 others

### Architecture Approach

The system is a three-layer async pipeline: React/Capacitor frontend → AppSync (GraphQL) with Amplify-managed DynamoDB → six Lambda-SQS flows for async processing. The AI pipeline specifically chains `generateTrainingPlan` → `pickpacer-trainingPlan-{env}` SQS → `aiProcessorHandler` (Bedrock call) → `pickpacer-aiBatch-{env}` SQS → `aiBatchResultProcessor` (writes master+slave activities, sends notifications, triggers next week for season plans). All SQS queues, SNS topics, DLQs, Lambda layers, and IAM grants must be provisioned as CDK constructs in `amplify/backend.ts` via `backend.createStack()` — Amplify Gen 2 has no built-in SQS/SNS primitives. All 16 in-scope Lambdas are CDK-defined (not `defineFunction`) because they predate Amplify Gen 2 and require shared Lambda layer attachment via CDK escape hatch.

**Major components:**
1. Amplify Gen 2 backend (`amplify/`) — Auth (Cognito), Data (AppSync + DynamoDB schema via TypeScript), Storage (S3 presigned-URL-only)
2. CDK custom stacks in `amplify/backend.ts` — 6 SQS queues with DLQs, 1 SNS notification topic, Lambda definitions with full IAM grants
3. Lambda layer (shared helpers) — Node 20 compatible, AWS SDK v3 only, third-party wearable/payment SDKs
4. 16 in-scope Lambda functions — migrated to Node 20 TypeScript, referencing shared layer via CDK
5. Capacitor wrapper — iOS + Android build with deep link handling (`pickpacer://` custom scheme), push notification registration, and Capacitor Preferences for offline cache and secure token storage
6. React frontend — Minimal UI template, custom calendar (dnd-kit), auth pages, plan generation modals

### Critical Pitfalls

1. **AWS SDK v2 missing in Node 20 runtime** — every `require('aws-sdk')` crashes on cold start with `Runtime.ImportModuleError`. Mitigation: audit all 16 Lambdas for SDK v2 usage before writing any migration code; migrate every call to SDK v3 imports.

2. **Cognito migration breaks DynamoDB owner field** — new pool assigns new sub UUIDs; all AppSync owner-based queries return empty results for migrated users. Mitigation: use Lambda Migration Trigger (not CSV import) to avoid forced password resets; run sub-remapping script (`old sub → new sub`) on all DynamoDB owner fields before frontend cutover.

3. **Lambda layers cannot be attached via `defineFunction`** — Amplify Gen 2 `defineFunction` does not support attaching custom shared layers. Mitigation: define all 16 Lambdas as CDK `lambda.Function` constructs and call `.addLayers()` directly; define the layer as a `LayerVersion` CDK construct in a custom stack.

4. **Bedrock token quota burndown** — unset `max_tokens` reserves 64K × 5 = 320K quota units per request; rapid quota exhaustion under moderate load. Mitigation: always set `max_tokens` to 8,000–12,000 in every Bedrock call; request quota increase at project start (takes 24–48 hours).

5. **Season plan SQS loop hits Lambda recursive loop detection at 16 cycles** — AWS terminates the chain before a 20+ week season completes. Mitigation: set `RecursiveLoop: Allow` on `aiBatchResultProcessor` via CDK; implement application-level circuit breaker with `generationDepth` counter + `seasonEndWeek` check + DynamoDB idempotency key.

6. **PayMongo webhook auto-disabled after 3 failed event retries** — 12 retries over 136.5 minutes; 3 consecutive failures permanently disable the webhook. Mitigation: return HTTP 200 immediately on receipt, process asynchronously via SQS; add idempotency via `paymongoEventId` in DynamoDB; add signature validation.

7. **DynamoDB live migration misses writes during scan window** — new records created while scan is in progress are silently absent in the new table. Mitigation: enable DynamoDB Streams on source tables before migration scan starts; use stream to replay all writes during the migration window.

---

## Implications for Roadmap

Based on combined research, the migration has hard dependency chains that must drive phase ordering. The pre-planning audits are hard blockers — no code can start until they are complete. The backend scaffold and Lambda layer must exist before individual Lambda migration. The Cognito migration must precede DynamoDB owner field remapping, which must precede frontend cutover. Capacitor can be added after the web app is stable but must be resolved before any mobile-specific UI work.

### Phase 0: Pre-Planning Audits
**Rationale:** Six audit documents are required before any code. They expose blockers (incompatible packages, out-of-scope Lambdas, missing SQS/SNS wiring) that would otherwise surface mid-migration and derail the 1-month timeline.
**Delivers:** Lambda layer package audit (Node 20 compatibility), custom services audit, SQS/SNS inventory, DynamoDB schema model status table, web/mobile conflict matrix, per-Lambda quality assessment with migration risk ratings.
**Avoids:** CRIT-1 (layer attach failure), CRIT-2 (SDK v2 blindspots), MOD-5 (missing DynamoDB Streams before scan)

### Phase 1: Amplify Gen 2 Project Scaffold
**Rationale:** `amplify_outputs.json` must exist before any frontend or Lambda code can reference Gen 2 resources. Everything downstream depends on a running sandbox.
**Delivers:** New `pickpacer` repo with Vite + React TS + Minimal UI template baseline, Amplify Gen 2 initialized, `ampx sandbox` running, `amplify_outputs.json` committed, `Amplify.configure(outputs)` wired in `main.tsx`, two environments (dev/prod) configured.
**Uses:** React 19, Vite 6, MUI v7, `@aws-amplify/backend` v1.x, `ampx` CLI
**Avoids:** MOD-1 (`amplify_outputs.json` not found), MIN-1 (Vite env vars vs `process.env`)

### Phase 2: Backend Infrastructure (CDK Custom Stack)
**Rationale:** All SQS queues, SNS topics, DLQs, IAM policies, and Lambda layer must be defined before individual Lambda functions are deployed. The CDK stack is the foundation for all 16 Lambdas.
**Delivers:** `amplify/backend.ts` with all 6 SQS queues + DLQs, 1 SNS topic, Lambda layer CDK construct (Node 20 compatible packages), IAM grants wired, Bedrock quota increase requested.
**Implements:** CDK custom stacks pattern (ARCHITECTURE.md section 1), IAM least-privilege grants (ARCHITECTURE.md section 2)
**Avoids:** MOD-12 (SQS/SNS not auto-provisioned by Amplify), CRIT-1 (layer attach must use CDK), MOD-7 (Bedrock quota — request now, not when throttling starts)

### Phase 3: Amplify Gen 2 Data Schema + Auth
**Rationale:** The TypeScript schema must be written before Lambdas can reference DynamoDB table ARNs from `backend.data.resources.tables`. Auth must be configured before any Cognito operations (Lambda triggers, migration).
**Delivers:** Full `amplify/data/resource.ts` TypeScript schema (rewrite from Gen 1 GraphQL SDL), `amplify/auth/resource.ts` with Cognito configuration, owner-based and group-based authorization rules, Lambda resource authorization for `aiProcessorHandler` and `aiBatchResultProcessor`.
**Uses:** `a.schema()` builder, `defineData`, `defineAuth`, `.authorization(allow => [...])` patterns
**Avoids:** CRIT-4 (owner field format — understand the schema before writing migration scripts), MOD-3 (field-level auth rules must be tested in sandbox first)

### Phase 4: Lambda Layer + Node 20 SDK v3 Migration
**Rationale:** The shared Lambda layer is the dependency of all 16 Lambdas. It must be upgraded to Node 20 + SDK v3 before any individual Lambda can be migrated safely.
**Delivers:** Lambda layer rebuilt for Node 20 (Amazon Linux 2023), all `require('aws-sdk')` calls replaced with SDK v3 imports, third-party packages (strava-v3, paymongo-node, coros-connect) audited for Node 20 compatibility, ESM/CJS module format locked to CJS for all handlers.
**Avoids:** CRIT-2 (SDK v2 missing in Node 20), MIN-2 (ESM/CJS module format mismatch), MOD-11 (OpenSSL 3.x breaking older crypto calls)

### Phase 5: Core AI Pipeline Lambdas (Gating Feature)
**Rationale:** The training plan pipeline is the gating feature. It must work end-to-end before anything else is called "done." These three Lambdas are the highest risk and highest value.
**Delivers:** `generateTrainingPlan`, `aiProcessorHandler`, and `aiBatchResultProcessor` fully migrated to Node 20 TypeScript, SQS wiring verified, Bedrock `global.anthropic.claude-sonnet-4-6` model ID tested, circuit breaker implemented on `aiBatchResultProcessor` (season plan recursion), `max_tokens` capped in all Bedrock calls.
**Avoids:** MOD-7 (token burndown), CRIT for season plan recursion (16-invocation limit), FEATURES.md pitfalls 1–4 (JSON schema validation, partial batch failures, model version drift, batch API latency)

### Phase 6: Remaining 13 In-Scope Lambdas
**Rationale:** With the layer and CDK stack ready, all remaining Lambdas follow the same migration pattern. These can be done in parallel groupings.
**Delivers:** All 16 in-scope Lambdas migrated. Groups: (a) wearable Lambdas (garminAuthResolver, garminSyncResolver, stravaOAuth, corosOAuth); (b) payment Lambdas (paymentHooksProcessorFunction + PayMongo signature validation added); (c) notification Lambdas (emailProcessorFunction, processSendingSMS); (d) utility Lambdas (userManagementResolver, promoCodeResolver, scheduledTasksRunner, etc.)
**Avoids:** MOD-9 (PayMongo webhook fragility — add idempotency + async processing here), MOD-11 (DNS IPv6-first for Garmin/COROS/Strava — add `family: 4` if needed)

### Phase 7: Data Migration (Cognito → DynamoDB → S3)
**Rationale:** Cognito migration must come first (it creates the new sub UUIDs needed for DynamoDB remapping). DynamoDB migration must complete and owner fields must be remapped before frontend can switch user pools. S3 migration is last (lower risk, no user-blocking dependency).
**Delivers:** Cognito Lambda Migration Trigger deployed (no forced password resets), all in-scope DynamoDB tables scanned and written to new tables with DynamoDB Streams capturing live writes during window, old sub → new sub owner field remapping completed, S3 assets copied to `pickpacer-assets-{env}` with presigned-URL-only access policy.
**Avoids:** CRIT-3 (password reset), CRIT-4 (broken owner field), MOD-4 (unprocessed batch write items), MOD-5 (records missed during scan window), MOD-6 (S3 bucket import not supported in Gen 2)

### Phase 8: Frontend — Auth + Core Pages
**Rationale:** Auth pages are the entry point; they must work before any other page can be tested with real user sessions. Core pages (profile, calculator, settings, bug report) are lower risk and establish the Minimal UI template pattern.
**Delivers:** Sign-in/sign-up pages under Minimal UI template, `Amplify.configure(outputs)` verified working with new Cognito pool, user profile page re-skinned (zero logic changes), calculator page re-skinned, settings page re-skinned, bug reporting page migrated as-is, all `paxers` branding replaced with `pickpacer`.
**Avoids:** CRIT-5 (Capacitor OAuth origin mismatch — for web-only phase, use email/password `signIn` only; defer Hosted UI to Capacitor phase)

### Phase 9: Frontend — Custom Calendar + Training Plan Modals
**Rationale:** The calendar is the most complex UI component (custom grid, dnd-kit, master/slave rendering logic). Training plan modals (generate, timer, failure) complete the end-to-end user flow.
**Delivers:** Custom calendar fully migrated with master (locked, no drag handle) vs slave (editable, drag handle) rendering distinction under Minimal UI color palette, dnd-kit with TouchSensor preserved for mobile touch, swipe navigation preserved, weekly totals modal, all plan generation modals (GenerateWeekPlanModal, NextWeekPlanModal, PlanGenerationTimerModal, GenerationFailureModal, OfflineErrorModal).
**Avoids:** FEATURES.md calendar UX patterns (44px touch targets, lock icon on master activities, visual separation of both on same day)

### Phase 10: Frontend — Wearable + Payment Integrations
**Rationale:** OAuth flows for wearables and PayMongo webhook flows are web-only; test on web before adding Capacitor deep link complexity.
**Delivers:** Garmin OAuth connect/disconnect UI (with OAuth 1 deprecation warning documented), COROS and Strava OAuth connect/disconnect UI, PayMongo payment flow UI, subscription management UI, promo code UI.

### Phase 11: Capacitor Mobile Build
**Rationale:** Capacitor is added after the web app is fully verified. The web/mobile conflict matrix (pre-planning deliverable) must have been resolved before this phase begins.
**Delivers:** Capacitor 7 added (`cap init`, `cap add ios`, `cap add android`), React Router switched to `HashRouter` (required for Capacitor), `viewport-fit=cover` and CSS safe area insets applied, push notification registration (FCM + APNs) wired to Lambda for SNS endpoint, deep link routing (`pickpacer://` custom scheme) for wearable OAuth callbacks, Capacitor Preferences used for offline calendar cache and secure Amplify token storage, splash screen and status bar configured for App Store requirements.
**Avoids:** CRIT-5 (OAuth origin mismatch — use `@capacitor/browser` for any Hosted UI flows), MIN-5 (Android custom URL scheme routing — use HashRouter), MOD-10 (iOS safe area + keyboard viewport), MIN-3 (Axios FormData global conflict)

### Phase 12: Security Hardening + Production Readiness
**Rationale:** All security requirements must be verified before production cutover. This is the final gate.
**Delivers:** Field-level authorization verified in DynamoDB (no sensitive fields exposed), IAM least-privilege audit (no `*` resources in Bedrock, DynamoDB, or Secrets Manager policies), all secrets in AWS Secrets Manager (nothing hardcoded), S3 CORS updated to include `capacitor://localhost` and `http://localhost` origins, Bedrock quota confirmed sufficient for production load, PayMongo webhook signature validation live, DLQ alarm notifications configured, Garmin OAuth 1 retirement (12/31/2026) flagged as follow-on work.

### Phase Ordering Rationale

- Phases 0–3 are strict prerequisites before any Lambda code is written. Skipping these guarantees mid-migration surprises.
- The dependency chain within Phases 7 (data migration) is immutable: Cognito must precede DynamoDB sub remapping; remapping must precede frontend cutover.
- Phase 5 (core AI pipeline) must be verified working end-to-end before any later phase is called "done" — it is the integration test of the entire backend.
- Phase 11 (Capacitor) deliberately comes late because the web/mobile conflict matrix resolves the routing and auth decisions that affect all earlier frontend phases.
- The season plan circuit breaker (Phase 5) must be in place before any production traffic is allowed, because a 20+ week season will silently truncate without it.

### Research Flags

Phases needing deeper research during planning:
- **Phase 7 (Data Migration):** The Cognito Lambda Migration Trigger implementation details are high-stakes and need step-by-step verification against actual `paxers_amplify_4` user pool configuration before writing migration code.
- **Phase 11 (Capacitor):** The web/mobile conflict matrix (pre-planning deliverable) may reveal additional conflicts not in the research. Specifically, Cognito Hosted UI on iOS/Android needs real device testing — the `signInWithRedirect` origin mismatch (CRIT-5) has no official fix as of research date.
- **Phase 3 (Data Schema):** The existing Gen 1 `schema.graphql` needs a full model-by-model comparison against in-scope DynamoDB tables to confirm every in-scope model, relationship, and GSI is accounted for in the Gen 2 TypeScript schema.

Phases with well-documented patterns (skip additional research):
- **Phase 1 (Scaffold):** Amplify Gen 2 Vite + React quickstart is fully documented with official examples.
- **Phase 2 (CDK Stack):** SQS, SNS, and IAM CDK patterns are standard; ARCHITECTURE.md has verified working code samples.
- **Phase 4 (Lambda Layer):** SDK v3 migration is well-documented; the audit deliverable from Phase 0 drives this mechanically.
- **Phase 8 (Auth + Core Pages):** Minimal UI template pattern is established locally at `/home/lenovo/material-kit-react`; no new research needed.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All versions verified against npm registry, official docs, and Minimal UI template `package.json`. Capacitor 7 vs 8 constraint verified against official Capacitor 8 upgrade guide. Bedrock model ID and `global.` prefix verified against AWS blog and model availability data. |
| Features | HIGH | Features verified by direct source code inspection of `/home/lenovo/paxers_amplify_4/`. Feature freeze and out-of-scope items explicitly documented in PROJECT.md. |
| Architecture | HIGH | All patterns verified against official AWS Amplify Gen 2 docs, CDK docs, and tracked GitHub issues. SQS circuit breaker pattern and Lambda recursive loop detection limit confirmed against AWS Lambda docs. |
| Pitfalls | HIGH | Critical pitfalls (CRIT-1 through CRIT-6) verified against official docs and tracked GitHub issues. Moderate pitfalls verified against AWS and PayMongo official docs. One gap: COROS API docs were 404 (LOW confidence on COROS internal patterns). |

**Overall confidence:** HIGH

### Gaps to Address

- **COROS API internals:** COROS developer documentation was not publicly accessible (404). The existing COROS integration in `paxers_amplify_4` must be read in detail before Phase 6 (Lambda migration) to understand what the Lambda does and what API calls it makes. Low risk: the logic is frozen; just need to audit for Node 20 compatibility.
- **Garmin OAuth 1 exact implementation:** The existing Garmin auth uses an unusual non-standard pattern (JWT-encrypted token storage, no standard OAuth redirect). Read the `connectGarminAccount` and `garminAuthResolver` Lambda source before Phase 6. The migration preserves it as-is; just need to understand it to not break it.
- **Bedrock global inference profile ARN:** The research recommends `global.anthropic.claude-sonnet-4-6` as the model ID, but the exact inference profile ARN for the CDK IAM `Resource` field must be confirmed in the AWS Bedrock console before Phase 5. The PITFALLS.md notes a discrepancy between `global.` and `us.` prefix formats.
- **Cognito existing pool configuration:** Before Phase 7, the existing Cognito user pool MFA settings, attribute schema, and password policy must be read from the AWS console to ensure the new pool matches and the Lambda Migration Trigger can validate correctly.
- **PayMongo webhook signature validation presence:** FEATURES.md notes the existing `paymentHooksProcessorFunction` may not validate the `Paymongo-Signature` header. This must be confirmed by reading the Lambda source before Phase 6.

---

## Sources

### Primary (HIGH confidence)
- `/home/lenovo/paxers_amplify_4/` — direct source code inspection of Lambdas, calendar, OAuth patterns, SQS flows
- `/home/lenovo/material-kit-react/package.json` — Minimal UI template version verification
- [AWS Amplify Gen 2 Migrate from Gen 1](https://docs.amplify.aws/react/start/migrate-to-gen2/)
- [Amplify Gen 2 Vite + React Quickstart](https://docs.amplify.aws/gen2/start/quickstart/vite-react-app)
- [Amplify Gen 2 Custom Resources (CDK)](https://docs.amplify.aws/react/build-a-backend/add-aws-services/custom-resources/)
- [Amplify Gen 2 Lambda Layers](https://docs.amplify.aws/react/build-a-backend/functions/add-lambda-layers/)
- [Amplify Gen 2 Owner-Based Auth](https://docs.amplify.aws/react/build-a-backend/data/customize-authz/per-user-per-owner-data-access/)
- [Node.js 20.x runtime in AWS Lambda](https://aws.amazon.com/blogs/compute/node-js-20-x-runtime-now-available-in-aws-lambda/)
- [AWS SDK v2 end-of-support announcement](https://aws.amazon.com/blogs/developer/announcing-end-of-support-for-aws-sdk-for-javascript-v2/)
- [Capacitor 7 GA Announcement](https://ionic.io/blog/capacitor-7-has-hit-ga)
- [Capacitor 8 Update Guide (Node 22+ requirement)](https://capacitorjs.com/docs/updating/8-0)
- [Amazon Bedrock Structured Outputs — AWS What's New (Feb 2026)](https://aws.amazon.com/about-aws/whats-new/2026/02/structured-outputs-available-amazon-bedrock/)
- [Global Cross-Region Inference for SE Asia — AWS Blog](https://aws.amazon.com/blogs/machine-learning/global-cross-region-inference-for-latest-anthropic-claude-opus-sonnet-and-haiku-models-on-amazon-bedrock-in-thailand-malaysia-singapore-indonesia-and-taiwan/)
- [Bedrock token burndown quotas](https://docs.aws.amazon.com/bedrock/latest/userguide/quotas-token-burndown.html)
- [PayMongo Webhooks](https://developers.paymongo.com/docs/webhooks)
- [PayMongo Webhook Retry Logic](https://developers.paymongo.com/docs/webhook-retry-logic)
- [Strava Webhooks](https://developers.strava.com/docs/webhooks/)
- [Cognito import users from CSV](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-using-import-tool.html)
- [Amplify CLI @auth identity claim changes](https://docs.amplify.aws/gen1/react/tools/cli/migration/identity-claim-changes/)
- [BatchWriteItem API Reference](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_BatchWriteItem.html)
- [Ionic Storage guide — Capacitor Preferences vs IndexedDB](https://ionic.io/blog/choosing-a-data-storage-solution-ionic-storage-capacitor-storage-sqlite-or-ionic-secure-storage)
- [signInWithRedirect Capacitor origin mismatch — Issue #13521](https://github.com/aws-amplify/amplify-js/issues/13521)

### Secondary (MEDIUM confidence)
- [Garmin Health API PING pattern](https://docs.openwearables.io/api-reference/garmin-webhooks/garmin-ping-notification) — Garmin PING/Pull webhook behavior
- [Migrating Cognito User Pools with Amplify — 1904labs](https://insights.1904labs.com/blog/2023-2-15-migrating-cognito-user-pools-with-amplify) — Lambda Migration Trigger approach
- [Migrate DynamoDB tables with zero downtime](https://www.eliasbrange.dev/posts/migrate-dynamodb-with-zero-downtime/) — DynamoDB Streams migration pattern
- [Capacitor safe area GitHub discussion](https://github.com/ionic-team/capacitor/discussions/6688)

### Tertiary (LOW confidence)
- [COROS API — Nango integration docs](https://nango.dev/docs/integrations/all/coros) — COROS official docs were 404; derived from third-party integration platform

---
*Research completed: 2026-03-25*
*Ready for roadmap: yes*
