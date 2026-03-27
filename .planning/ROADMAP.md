# Roadmap: Pickpacer

## Overview

Pickpacer migrates a live production app (paxers_amplify_4, 100–1k users) from React JS + Amplify Gen 1 + Node 14/16 Lambdas to React TS + Amplify Gen 2 + Node 24 Lambdas, wrapped in Capacitor 8 for iOS/Android, within a 1-month hard deadline. The migration is strictly logic-preserving: no feature changes, only runtime/platform upgrades and branding rename. Ten phases progress from pre-code audits through infrastructure, the gating AI pipeline, Lambda migration, data migration, frontend, integrations, mobile, and security hardening — in a dependency-constrained order where each phase unblocks the next.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Pre-Planning Audits** - Produce audit documents covering backend and frontend before any code is written
- [x] **Phase 2: Amplify Gen 2 Scaffold + Infrastructure** - Initialize new repo, scaffold Gen 2 backend, provision all AWS infrastructure (completed 2026-03-27)
- [x] **Phase 3: Lambda Layer + Data Schema** - Upgrade shared Lambda layer to Node 24 and write Amplify Gen 2 TypeScript schema (completed 2026-03-27)
- [ ] **Phase 4: Training Plan Pipeline (Gating)** - Migrate the three AI pipeline Lambdas and notifications end-to-end
- [ ] **Phase 5: Remaining Lambda Migration** - Migrate all 13 remaining in-scope Lambdas to Node 24 TypeScript
- [ ] **Phase 6: Data Migration** - Migrate Cognito users, DynamoDB tables, and S3 assets to the new stack
- [ ] **Phase 7: Frontend — Calendar + Profile Pages** - Migrate the custom calendar, training plan modals, and all profile/settings pages
- [ ] **Phase 8: Integrations — Garmin + Payments** - Migrate Garmin OAuth/sync and PayMongo payment/subscription flows
- [ ] **Phase 9: Mobile — Capacitor Build** - Add Capacitor 7, resolve web/mobile conflicts, configure push notifications and deep links
- [ ] **Phase 10: Security Hardening** - Enforce field-level auth, IAM least privilege, secrets management, and DLQ alerting

## Phase Details

### Phase 1: Pre-Planning Audits
**Goal**: All audit documents exist and the developer has zero blind spots — backend (Lambda layer, custom services, SQS/SNS, schema, web/mobile conflicts, Lambda quality) and frontend (pages, Redux, shared code, packages/modules) — before writing a single line of migration code
**Depends on**: Nothing (first phase)
**Requirements**: AUDIT-01, AUDIT-02, AUDIT-03, AUDIT-04, AUDIT-05, AUDIT-06
**Success Criteria** (what must be TRUE):
  1. A package compatibility table exists covering every package in the Lambda layer, with Node 24 status, deprecation flag, and replacement noted where needed
  2. Every custom backend resource in `/amplify/backend/` is documented with its purpose, in/out-of-scope status, and Gen 2 equivalent approach
  3. Every SQS queue and SNS topic is inventoried with name, purpose, producers, consumers, DLQ config, and retention period
  4. Every model in `schema.graphql` is classified RETAIN/REMOVE/FLAG with downstream relation impact documented
  5. A web vs mobile conflict matrix exists covering OAuth redirects, push notifications, deep links, routing, camera, and keyboard/safe area
  6. Every in-scope Lambda has a quality assessment with identified issues, proposed improvements, and logic change risk rating
  7. Every in-scope frontend page has a component tree, Redux usage map, and Capacitor flags documented
  8. The full Redux store shape, middleware chain, and per-slice inventory are documented with a v1 migration decision
  9. All shared code files (utils/common, constants/common) are inventoried with stale-layer reconciliation and packages/shared migration design
  10. Every frontend package has a REUSE/REPLACE/DROP verdict and every API module has a Gen 2 migration pattern
**Plans**: 4 plans
Plans:
- [x] 01-01-PLAN.md — Lambda layer package audit (AUDIT-01) + per-Lambda quality assessment (AUDIT-06)
- [x] 01-02-PLAN.md — Custom services inventory (AUDIT-02) + SQS/SNS inventory (AUDIT-03)
- [ ] 01-03-PLAN.md — Schema model classification (AUDIT-04) + web vs mobile conflict matrix (AUDIT-05)
- [x] 01-04-PLAN.md — Frontend pages, Redux state, shared-code & package audit (AUDIT-07 through AUDIT-10)
**Rollback**: No code exists yet — abandon any draft documents and restart

### Phase 2: Amplify Gen 2 Scaffold + Infrastructure
**Goal**: A running Amplify Gen 2 sandbox exists in the new `pickpacer` repo with all AWS infrastructure provisioned — every downstream Lambda, frontend, and data migration phase can reference real AWS resource names
**Depends on**: Phase 1
**Requirements**: AUTH-01, INFRA-01, INFRA-02, INFRA-03, INFRA-04, INFRA-05, INFRA-06, BRAND-01
**Success Criteria** (what must be TRUE):
  1. `ampx sandbox` runs without errors and `amplify_outputs.json` is committed in the repo
  2. Dev and prod environments are configured on separate branches (`develop` → dev, `main` → prod) in `ap-southeast-1`
  3. All eight SQS queues with DLQs and three SNS topics are visible and named correctly in the AWS console
  4. All four S3 buckets exist with no public access and CORS configured — no object is accessible via direct URL
  5. All `paxers` references are absent from the new repo — Lambda names, bucket names, queue names, env vars, and UI labels all use `pickpacer`
  6. Cognito User Pool supports both Google OAuth and email/password sign-in — Google Client ID and Secret are stored in AWS Secrets Manager, Hosted UI enabled
**Plans**: 3 plans
Plans:
- [x] 02-01-PLAN.md — Vite + React-TS project scaffold + Amplify Gen 2 backend init + first sandbox deployment (INFRA-01, BRAND-01)
- [x] 02-02-PLAN.md — CDK PickpacerInfraStack: SQS queues + DLQs + SNS topics + S3 buckets + EventBridge rule (INFRA-03, INFRA-04, INFRA-05)
- [x] 02-03-PLAN.md — Google OAuth + Amplify Hosting branch environments + final verification (AUTH-01, INFRA-02, BRAND-01)
**Rollback**: Delete the new repo and all CDK-created AWS resources; source app is untouched
**UI hint**: yes

### Phase 3: Lambda Layer + Data Schema
**Goal**: The shared Lambda layer runs on Node 24 and all in-scope data models are defined in the Gen 2 TypeScript schema — every subsequent Lambda can attach the layer and every AppSync query has a valid schema to resolve against
**Depends on**: Phase 2
**Requirements**: LAYER-01, LAYER-02, LAYER-03, LAYER-04, LAYER-05, SCHEMA-01, SCHEMA-02, SCHEMA-03, SCHEMA-04, SCHEMA-05, SCHEMA-06
**Success Criteria** (what must be TRUE):
  1. The Lambda layer deploys to Node 24 runtime without errors; `sharp` ^0.33.x is rebuilt for Node 24 + Linux x64 and `node-fetch` v2 is confirmed compatible
  2. Shared helper modules (S3, DynamoDB, error factory, secrets cache) are importable from any Lambda that attaches the layer
  3. All RETAIN models from the schema audit appear in the Gen 2 TypeScript schema with owner-based and group-based authorization rules applied
  4. All REMOVE models (events, organizations, registration, race bibs) are absent from the Gen 2 schema
  5. AppSync JS resolvers (`request()`/`response()` pattern) replace all Gen 1 VTL pipeline functions for in-scope models
**Plans**: 2 plans
Plans:
- [x] 03-01-PLAN.md — Lambda layer: Node 24 runtime, sharp upgrade, shared helpers (S3, DynamoDB, error factory, secrets cache), unit tests (LAYER-01 through LAYER-05)
- [x] 03-02-PLAN.md — Amplify Gen 2 TypeScript schema: 36 RETAIN models, owner-based auth, group-based auth, JS resolver audit, deploy to sandbox (SCHEMA-01 through SCHEMA-06)
**Rollback**: Delete the layer version; revert `amplify/data/resource.ts` to previous commit; sandbox re-deploys the old schema

### Phase 4: Training Plan Pipeline (Gating)
**Goal**: A user can trigger AI training plan generation from the app and receive a completed plan (master + slave activities on the calendar) with SMS, email, and push notifications — the entire end-to-end pipeline works in the dev environment before any other phase is called done
**Depends on**: Phase 3
**Requirements**: PIPELINE-01, PIPELINE-02, PIPELINE-03, PIPELINE-04, PIPELINE-05, PIPELINE-06, PIPELINE-07, NOTIF-01, NOTIF-02, NOTIF-03
**Success Criteria** (what must be TRUE):
  1. Triggering plan generation sends a message to `pickpacer-trainingPlan-{env}` SQS and the Lambda distinguishes season vs week plan correctly
  2. `aiProcessorHandler` calls Amazon Bedrock (`global.anthropic.claude-sonnet-4-6`) with `max_tokens` explicitly set and writes the AI response to DynamoDB
  3. `aiBatchResultProcessor` creates master activities (locked, `isPartOfTrainingPlan=true`) and slave activities (editable, linked to master via `plannedSourceActivityId`)
  4. After plan generation completes, the user receives an SMS, an email, and a push notification
  5. A season plan correctly triggers `aiBatchResultProcessor` to call `generateTrainingPlan` again for the next week — the 3-layer circuit breaker prevents runaway recursion
  6. Bedrock service quota increase has been requested at least 24 hours before any production Bedrock call
**Plans**: 3 plans
Plans:
- [x] 04-01-PLAN.md -- AI pipeline Lambdas: generateTrainingPlan + aiProcessorHandler + aiBatchResultProcessor (PIPELINE-01 through PIPELINE-04)
- [x] 04-02-PLAN.md -- Notification Lambdas: processSendingSMS + emailProcessorFunction (NOTIF-01, NOTIF-02)
- [x] 04-03-PLAN.md -- CDK event source wiring: SQS EventSourceMappings + SNS subscriptions (all 5 Lambdas)
**Rollback**: Roll back all three Lambda deployments to their prior versions; the frontend can still call the old flow in paxers_amplify_4 until cutover

### Phase 5: Remaining Lambda Migration
**Goal**: All 13 remaining in-scope Lambdas are running on Node 24 TypeScript with AWS SDK v3, attached to the shared layer, and deployed to the dev environment — no Lambda in scope is left on Node 14/16 or AWS SDK v2
**Depends on**: Phase 3 (layer must exist), Phase 4 (gating pipeline verified first)
**Requirements**: LAMBDA-01, LAMBDA-02, LAMBDA-03, LAMBDA-04, LAMBDA-05, LAMBDA-06, LAMBDA-07, LAMBDA-08, LAMBDA-09, LAMBDA-10, LAMBDA-11, LAMBDA-12, LAMBDA-13, LAMBDA-14
**Success Criteria** (what must be TRUE):
  1. All 16 Lambda functions (including the 3 pipeline Lambdas from Phase 4) use the naming convention `pickpacer-{functionName}-{env}` and reference `pickpacer-generalLayer-{env}`
  2. No Lambda contains a `require('aws-sdk')` import — all AWS calls use SDK v3 modular imports
  3. No Lambda contains hardcoded credentials — every secret is fetched from AWS Secrets Manager or SSM Parameter Store
  4. Payment Lambdas (`paymentFailHook`, `paymentHooksProcessor`, `paymentSuccessHook`) validate the `Paymongo-Signature` header and reject unsigned payloads with 401
  5. Garmin sync Lambda checks for an existing activity before writing to DynamoDB (idempotency)
**Plans**: TBD
**Rollback**: Roll back individual Lambda versions via the AWS console; each Lambda is independently versioned

### Phase 6: Data Migration
**Goal**: All production user data — Cognito users, in-scope DynamoDB tables, and S3 assets — exists in the new stack without data loss, without forcing password resets, and with all DynamoDB owner fields remapped to new Cognito sub UUIDs
**Depends on**: Phase 2 (infrastructure provisioned), Phase 3 (schema defines target tables)
**Requirements**: DATAMIG-01, DATAMIG-02, DATAMIG-03, DATAMIG-04, DATAMIG-05, DATAMIG-06, DATAMIG-07
**Success Criteria** (what must be TRUE):
  1. DynamoDB Streams are enabled on all source RETAIN tables before the migration scan begins — no writes are missed during the migration window
  2. All in-scope DynamoDB tables exist in the new stack with row counts matching the source tables post-migration
  3. Existing production users can log in to the new Cognito pool with their existing passwords — no forced password reset occurs
  4. All DynamoDB owner fields reference the new Cognito sub UUIDs — owner-based AppSync queries return correct results for migrated users
  5. S3 assets exist in `pickpacer-assets-{env}` with per-user folder structure preserved and object count matching the source bucket
  6. Bedrock quota increase was requested at least 24 hours before first production Bedrock call (confirmed via DATAMIG-07)
**Plans**: TBD
**Rollback**: Source Cognito pool and DynamoDB tables remain untouched throughout; point DNS / frontend config back to source app to restore production

### Phase 7: Frontend — Calendar + Profile Pages
**Goal**: A logged-in user can view the custom calendar with correct master/slave rendering, generate a training plan from the calendar, and access their profile, calculator, settings, and bug report pages — all under the Minimal UI TypeScript template
**Depends on**: Phase 4 (pipeline must be end-to-end before calendar can show AI-generated activities), Phase 3 (schema + auth must exist)
**Requirements**: CAL-01, CAL-02, CAL-03, CAL-04, CAL-05, CAL-06, CAL-07, PROF-01, PROF-02, PROF-03, PROF-04, PROF-05
**Success Criteria** (what must be TRUE):
  1. The calendar page renders master activities as non-interactive and slave activities as editable/swappable, visually distinguishable from each other
  2. The Generate Training Plan button opens `GenerateWeekPlanModal` with all original steps in exact order — user answers are passed to the Lambda in the original data shape
  3. The calendar receives real-time GraphQL subscription updates as `aiBatchResultProcessor` creates activities — activities appear without a page refresh
  4. The user profile page supports avatar upload via presigned URL — no direct S3 URL appears in the frontend
  5. Profile calculator, settings page, and bug reporting page are all functional with zero business logic changes
**Plans**: TBD
**Rollback**: Revert to the paxers_amplify_4 frontend; the new frontend is deployed separately and traffic is not yet switched
**UI hint**: yes

### Phase 8: Integrations — Garmin + Payments
**Goal**: Users can connect Garmin and have activities synced, and the payment/subscription flow works end-to-end including webhook processing — all tested on web before adding Capacitor complexity
**Depends on**: Phase 5 (Garmin and payment Lambdas must be migrated), Phase 7 (frontend pages must exist)
**Requirements**: WEAR-01, WEAR-02, WEAR-03, PAY-01, PAY-02, PAY-03, PAY-04, PAY-05
**Success Criteria** (what must be TRUE):
  1. A user can connect their Garmin account via OAuth 1 — the redirect URI works correctly on web and the connection status is saved
  2. Garmin activity sync writes activities to DynamoDB idempotently — running sync twice does not create duplicate activities
  3. PayMongo webhooks are processed asynchronously via SQS — the webhook handler responds 200 immediately and the `paymentHooksProcessor` processes the event
  4. The `Paymongo-Signature` header is validated on every payment webhook — an unsigned test request receives a 401 response
  5. Subscription management and promo code redemption work end-to-end with zero logic changes from the source app
**Plans**: TBD
**Rollback**: Disable the new webhook URLs in the PayMongo dashboard; repoint to old Lambda endpoints; Garmin auth reverts to old OAuth handler

### Phase 9: Mobile — Capacitor Build
**Goal**: The app builds and runs on iOS and Android via Capacitor 7, with push notifications, Garmin deep links, offline calendar cache, and correct safe area handling — all web/mobile conflicts from the Phase 1 audit are resolved
**Depends on**: Phase 7 (web app complete), Phase 8 (Garmin OAuth deep link defined), Phase 1 (conflict matrix must be in hand)
**Requirements**: MOBILE-01, MOBILE-02, MOBILE-03, MOBILE-04, MOBILE-05, MOBILE-06, MOBILE-07, MOBILE-08
**Success Criteria** (what must be TRUE):
  1. The app builds successfully with `cap build ios` and `cap build android` against Node 24 and Capacitor 8
  2. React Router uses `HashRouter` (or `MemoryRouter`) — navigation works correctly inside the Capacitor WebView on both platforms
  3. Push notifications are delivered on device after plan generation completes
  4. The Garmin OAuth callback deep link (`pickpacer://`) opens the app correctly on both iOS and Android
  5. The offline calendar cache (Capacitor Preferences) shows the current week's activities when the device has no network connection
  6. The bottom navigation bar (`My Calendar`, `My Profile`, `Settings`) is persistent on all in-scope pages with correct safe area inset handling
**Plans**: TBD
**Rollback**: Remove Capacitor targets; the web app continues to work independently; mobile build can be retried without affecting production
**UI hint**: yes

### Phase 10: Security Hardening
**Goal**: The production deployment passes a security review: all sensitive data is protected at the field level, no IAM wildcard resources exist, no credentials are hardcoded, all S3 access is presigned-URL-only, and CloudWatch alarms fire when any DLQ receives a message
**Depends on**: Phase 9 (all features must be deployed before the security sweep)
**Requirements**: SEC-01, SEC-02, SEC-03, SEC-04, SEC-05, SEC-06, SEC-07, SEC-08
**Success Criteria** (what must be TRUE):
  1. Amplify Gen 2 field-level authorization rules are applied to all sensitive model fields — a request without owner authorization cannot read health data, payment info, or personal attributes
  2. No Lambda execution role has a wildcard `*` resource in its IAM policy — verified in the AWS console
  3. A full codebase scan finds zero hardcoded credentials — every secret is in AWS Secrets Manager or SSM Parameter Store
  4. Attempting to load any S3 asset via a direct URL returns 403 — only presigned URLs succeed
  5. Sending a test message to any DLQ triggers a CloudWatch alarm within the expected evaluation period
**Plans**: TBD
**Rollback**: Security changes are additive; reverting an overly-restrictive IAM policy or auth rule does not break the app

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Pre-Planning Audits | 3/4 | In Progress |  |
| 2. Amplify Gen 2 Scaffold + Infrastructure | 3/3 | Complete   | 2026-03-27 |
| 3. Lambda Layer + Data Schema | 2/2 | Complete   | 2026-03-27 |
| 4. Training Plan Pipeline (Gating) | 3/3 | Complete | 2026-03-27 |
| 5. Remaining Lambda Migration | 0/TBD | Not started | - |
| 6. Data Migration | 0/TBD | Not started | - |
| 7. Frontend — Calendar + Profile Pages | 0/TBD | Not started | - |
| 8. Integrations — Garmin + Payments | 0/TBD | Not started | - |
| 9. Mobile — Capacitor Build | 0/TBD | Not started | - |
| 10. Security Hardening | 0/TBD | Not started | - |
