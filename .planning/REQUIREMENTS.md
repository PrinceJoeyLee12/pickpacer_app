# Requirements: Pickpacer

**Defined:** 2026-03-25
**Core Value:** A runner can generate an AI-powered training plan and view it on their calendar — this flow must work end-to-end before anything else ships.

---

## v1 Requirements

### Audits (Pre-Code Deliverables)

- [x] **AUDIT-01**: Lambda layer package audit table produced — every package in `paxersamplify4generalLambdaLayer/lib/nodejs/package.json` assessed for Node 24 compatibility, deprecation status, and replacement where needed
- [x] **AUDIT-02**: Custom services audit produced — every item under `/amplify/backend/` documented (VTL resolvers, CloudFormation stacks, AppSync pipeline functions, EventBridge rules, Cognito triggers) with purpose, in/out-of-scope status, and Gen 2 equivalent approach
- [x] **AUDIT-03**: SQS/SNS inventory produced — every queue and topic documented with name, purpose, producers, consumers, DLQ config, retention
- [x] **AUDIT-04**: Schema model status table produced — every model in `schema.graphql` classified as RETAIN/REMOVE/FLAG with relation impact documented
- [x] **AUDIT-05**: Web vs mobile Capacitor conflict matrix produced — OAuth redirects, push notification registration, deep links, file storage, routing, camera, keyboard/safe area
- [x] **AUDIT-06**: Per-Lambda quality assessment produced — every in-scope Lambda assessed for identified issues, proposed improvements, and logic change risk

### Auth

- [x] **AUTH-01**: Cognito User Pool configured with **both** Google OAuth and email/password as identity providers — Google added as a social IDP via `externalProviders` in `defineAuth`, Google Client ID and Secret stored in AWS Secrets Manager, Hosted UI enabled and supports both providers, Cognito redirect URIs registered in Google Cloud Console

### Infrastructure

- [x] **INFRA-01**: Amplify Gen 2 project initialized with `amplify/backend.ts` TypeScript CDK entry point and `amplify_outputs.json` generated
- [x] **INFRA-02**: Two environments configured: `dev` (develop branch) and `prod` (main branch) in `ap-southeast-1`
- [x] **INFRA-03**: All 8 SQS queues provisioned via CDK custom stack with DLQs: `pickpacer-aiBatch-{env}`, `pickpacer-notifications-{env}`, `pickpacer-paymentWebhook-{env}`, `pickpacer-paymentFail-{env}`, `pickpacer-paymentSuccess-{env}`, `pickpacer-trainingPlan-{env}`, `pickpacer-scheduledTasks-{env}`, `pickpacer-wearableSync-{env}` (5 migrated FIFO + 1 new FIFO + 2 new Standard, per AUDIT-03)
- [x] **INFRA-04**: All 4 S3 buckets provisioned: `pickpacer-assets-{env}`, `pickpacer-training-plans-{env}` (SSE-KMS, versioned), `pickpacer-exports-{env}` (lifecycle policy), `pickpacer-lambda-artifacts-{env}` — all with no public access, CORS configured for web + Capacitor origins
- [x] **INFRA-05**: EventBridge rule provisioned for `pickpacer-scheduledTasks-{env}` → `pickpacer-scheduledTasksRunner-{env}` Lambda
- [ ] **INFRA-06**: 3 SNS topics provisioned (`pickpacer-emailNotification-{env}`, `pickpacer-trainingPlanNotifications-{env}`, `pickpacer-smsNotification-{env}`); SES email subscription and SNS-to-SMS routing wired in Phase 4/5 when Lambda ARNs exist

### Lambda Layer

- [x] **LAYER-01**: New layer `pickpacer-generalLayer-{env}` created using all packages from `paxersamplify4generalLambdaLayer/lib/nodejs/package.json` as the baseline — no package removed without explicit justification
- [x] **LAYER-02**: All packages verified or upgraded for Node 24 compatibility — `sharp` upgraded to ^0.33.x and rebuilt with correct Node 24 + Linux x64 target (removing old `--target=10.15.0` flag), `node-fetch` v2 confirmed compatible or minimal shim added
- [x] **LAYER-03**: Shared helper modules added to layer: centralized S3 helper (`upload()`, `getPresignedUrl()`, `delete()`), DynamoDB wrapper (`get()`, `put()`, `query()`, `batchWrite()`), structured error factory, secrets cache helper
- [x] **LAYER-04**: Layer `engines` field updated to `"node": "24.x"` and install script corrected for Node 24 Lambda target
- [x] **LAYER-05**: Layer helpers tested independently before any Lambda depends on them

### Data Schema & Auth

- [x] **SCHEMA-01**: Amplify Gen 2 TypeScript schema (`a.schema({...})`) written for all RETAIN models from `schema.graphql` — this is a full rewrite, not a port of the Gen 1 SDL
- [x] **SCHEMA-02**: Owner-based authorization rules applied to all user-owned models (activities, training plans, profiles)
- [x] **SCHEMA-03**: Group-based authorization rules applied where admin access is needed
- [ ] **SCHEMA-04**: Cognito User Pool configured: strong password policy, email verification, optional MFA, custom attributes preserved from Gen 1 pool
- [x] **SCHEMA-05**: AppSync JS resolvers written (`request()`/`response()` pattern) to replace all Gen 1 VTL pipeline functions for in-scope models
- [x] **SCHEMA-06**: All REMOVE models from schema audit excluded from Gen 2 schema (events, organizations, registration, race bibs)

### Training Plan Pipeline (Gating Feature)

- [x] **PIPELINE-01**: `pickpacer-generateTrainingPlan-{env}` Lambda migrated to Node 24 TypeScript — reads prompt construction logic line-by-line from source, zero business logic changes, sends SQS message to `pickpacer-trainingPlan-{env}`
- [ ] **PIPELINE-02**: Lambda distinguishes season plan (from `GenerateWeekPlanModal`) vs week plan (from `NextWeekPlanModal`) and builds the correct prompt — prompt construction logic is final and frozen
- [x] **PIPELINE-03**: `pickpacer-aiProcessorHandler-{env}` Lambda migrated to Node 24 TypeScript — receives SQS message, calls Amazon Bedrock (`global.anthropic.claude-sonnet-4-6`, fallback `global.anthropic.claude-sonnet-4-5-20250929-v1:0`) with `max_tokens` explicitly set, parses response, writes to DynamoDB, zero logic changes
- [ ] **PIPELINE-04**: Bedrock integration handles `ThrottlingException` with exponential backoff, model timeout → queue for retry, explicit fallback chain documented
- [x] **PIPELINE-05**: `pickpacer-aiBatchResultProcessor-{env}` Lambda migrated to Node 24 TypeScript — creates master activities (locked, `isPartOfTrainingPlan=true`) and slave activities (editable, `isPartOfTrainingPlan=false`, `plannedSourceActivityId=masterActivityId`), sends SMS + email + push notifications on completion, zero logic changes
- [x] **PIPELINE-06**: Season plan recursion implemented: `aiBatchResultProcessor` calls `generateTrainingPlan` again for next week, `RecursiveLoop: Allow` set in CDK, 3-layer circuit breaker implemented (season-end check, generation depth counter in SQS message, DynamoDB idempotency guard)
- [ ] **PIPELINE-07**: End-to-end flow verified: user triggers plan generation → Lambda → SQS → Bedrock → DynamoDB → calendar shows master + slave activities → notification received

### Lambda Migration (Remaining In-Scope)

- [ ] **LAMBDA-01**: `pickpacer-activityResolver-{env}` migrated to Node 24 TypeScript — all `require('aws-sdk')` replaced with SDK v3 modular imports, quality rules applied (error handling, DynamoDB safety, auth from JWT claims only)
- [ ] **LAMBDA-02**: `pickpacer-emailProcessor-{env}` migrated — SES SDK v3, structured error responses, no hardcoded credentials
- [ ] **LAMBDA-03**: `pickpacer-garminAuthResolver-{env}` migrated — `@flow-js/garmin-connect` package retained, OAuth 1 pattern preserved as-is (note: retires 12/31/2026, flagged for next milestone), Node 24 compatible
- [ ] **LAMBDA-04**: `pickpacer-garminSyncResolver-{env}` migrated — activity sync idempotency (check for existing activity before writing), SQS-backed async via `pickpacer-wearableSync-{env}`, Node 24
- [ ] **LAMBDA-05**: `pickpacer-paymentFailHook-{env}` migrated — PayMongo webhook signature validation added if missing, idempotency key handling, respond 200 immediately + process async
- [ ] **LAMBDA-06**: `pickpacer-paymentHooksProcessor-{env}` migrated — PayMongo `Paymongo-Signature` header validated on every request, unsigned payloads rejected + logged, SQS-backed processing
- [ ] **LAMBDA-07**: `pickpacer-paymentSuccessHook-{env}` migrated — same payment security rules as above
- [ ] **LAMBDA-08**: `pickpacer-processSendingSMS-{env}` migrated — SNS SDK v3, Node 24 compatible
- [ ] **LAMBDA-09**: `pickpacer-processSubscription-{env}` migrated — subscription logic preserved exactly, Node 24
- [ ] **LAMBDA-10**: `pickpacer-promoCodeResolver-{env}` migrated — promo code validation preserved, Node 24
- [ ] **LAMBDA-11**: `pickpacer-s3Trigger-{env}` migrated — S3 SDK v3, presigned URL pattern, no base64 between Lambda and client
- [ ] **LAMBDA-12**: `pickpacer-scheduledTasksRunner-{env}` migrated — EventBridge triggered, Node 24
- [ ] **LAMBDA-13**: `pickpacer-userFunction-{env}` migrated — Cognito JWT identity derivation (never trust userId from request body), Node 24
- [ ] **LAMBDA-14**: All 16 Lambda names use convention `pickpacer-{functionName}-{env}`, all reference `pickpacer-generalLayer-{env}`, all hardcoded credentials removed and moved to AWS Secrets Manager / SSM

### Data Migration

- [ ] **DATAMIG-01**: DynamoDB migration script written — paginated scan of all RETAIN tables, transform (rename `paxers` → `pickpacer` fields/prefixes where applicable), batch write to new tables, count validation post-migration
- [ ] **DATAMIG-02**: DynamoDB Streams enabled on source tables before migration scan starts to capture writes during migration window
- [ ] **DATAMIG-03**: Cognito user migration uses Lambda Migration Trigger approach (NOT CSV bulk import) — existing passwords preserved, no forced password reset from user perspective
- [ ] **DATAMIG-04**: Sub remapping script written and run after Cognito migration — old Cognito `sub` → new `sub` mapped across all DynamoDB owner fields
- [ ] **DATAMIG-05**: S3 asset sync from old bucket → `pickpacer-assets-{env}` — per-user folder structure preserved, object count validated post-sync
- [ ] **DATAMIG-06**: Migration order followed: infrastructure provisioned → DynamoDB migrated (dev, validate, prod) → S3 sync → Cognito migration → sub remapping → frontend cutover
- [ ] **DATAMIG-07**: Bedrock service quota increase requested 24–48 hours before first production Bedrock calls

### Calendar UI

- [ ] **CAL-01**: Custom Calendar page migrated from `CustomCalendarPage.js` — all state, GraphQL subscriptions, and activity renders preserved, built on Minimal UI Free TypeScript template
- [ ] **CAL-02**: Master activities (locked, `isPartOfTrainingPlan=true`) rendered as non-interactive / non-editable in calendar
- [ ] **CAL-03**: Slave activities (`isPartOfTrainingPlan=false`, linked to master via `plannedSourceActivityId`) rendered as editable / swappable
- [ ] **CAL-04**: Generate Training Plan button triggers `GenerateWeekPlanModal` — all modal steps executed in exact order, no steps removed or reordered
- [ ] **CAL-05**: `GenerateWeekPlanModal` step sequence and answer data shapes preserved exactly — all user answers passed to Lambda in original shape
- [ ] **CAL-06**: `NextWeekPlanModal` step sequence and answer data shapes preserved exactly — produces week plan prompt (not season plan)
- [ ] **CAL-07**: Calendar displays GraphQL subscription updates in real-time as activities are created by `aiBatchResultProcessor`

### Profile & Calculator

- [ ] **PROF-01**: User profile page migrated — all fields, avatar upload (via presigned URL), and display logic preserved
- [ ] **PROF-02**: Profile calculator migrated — all calculator logic preserved exactly, zero business logic changes
- [ ] **PROF-03**: Settings page migrated — all settings options preserved
- [ ] **PROF-04**: Bug reporting page migrated as-is — same form, same submission logic
- [ ] **PROF-05**: Avatar images served exclusively via presigned URLs — no direct public S3 access

### Garmin Integration (v1)

- [ ] **WEAR-01**: Garmin OAuth flow migrated — `@flow-js/garmin-connect` package retained as-is, OAuth 1 pattern preserved, redirect URI documented for web and deep link (Capacitor)
- [ ] **WEAR-02**: Garmin sync Lambda (`pickpacer-garminSyncResolver-{env}`) processes activities idempotently — checks for existing activity before writing to DynamoDB
- [ ] **WEAR-03**: Garmin OAuth redirect URI differences between web (browser) and Capacitor (deep link) documented and resolved in conflict matrix

### Payments & Subscriptions

- [ ] **PAY-01**: PayMongo webhook signature validation present and enforced on every request — `Paymongo-Signature` header verified, unsigned payloads rejected with 401 and logged
- [ ] **PAY-02**: Payment webhook processing is SQS-backed — webhook handler responds 200 immediately, enqueues to `pickpacer-paymentWebhook-{env}`, `paymentHooksProcessor` processes async
- [ ] **PAY-03**: Separate webhook URLs per environment (dev / prod) configured in PayMongo dashboard
- [ ] **PAY-04**: Subscription management logic preserved exactly — no flow changes
- [ ] **PAY-05**: Promo code validation logic preserved exactly — no logic changes

### Notifications

- [x] **NOTIF-01**: SMS notifications sent via `pickpacer-processSendingSMS-{env}` after plan generation completes (same trigger as source app)
- [x] **NOTIF-02**: Email notifications sent via SES + `pickpacer-emailProcessor-{env}` after plan generation completes
- [x] **NOTIF-03**: Capacitor push notifications sent on mobile after plan generation completes — same trigger as SMS/email

### Mobile (Capacitor)

- [ ] **MOBILE-01**: Capacitor 8 integrated into Vite + React TS project — iOS (SPM, iOS 16+ target) and Android targets configured
- [ ] **MOBILE-02**: React Router migrated from `BrowserRouter` + `useHistory` (v5) to `HashRouter` or `MemoryRouter` compatible with Capacitor WebView
- [ ] **MOBILE-03**: Safe area insets handled — status bar, notch, bottom home indicator, keyboard avoid
- [ ] **MOBILE-04**: Capacitor push notifications configured — plan completion notification delivered on device
- [ ] **MOBILE-05**: Deep links configured for Garmin OAuth callback — both iOS URL scheme and Android intent filter registered
- [ ] **MOBILE-06**: Capacitor `signInWithRedirect` (OAuth/Hosted UI) replaced with `@capacitor/browser` workaround — email/password auth unaffected
- [ ] **MOBILE-07**: Offline cache implemented using Capacitor Preferences (not IndexedDB — iOS eviction risk) — current week + next week of activities cached; read-only calendar shown offline; sync on reconnect via `@capacitor/network`
- [ ] **MOBILE-08**: Bottom navigation bar implemented: `[ My Calendar ] [ My Profile ] [ Settings ]` — persistent on all in-scope pages

### Security

- [ ] **SEC-01**: Amplify Gen 2 field-level authorization applied to all sensitive model fields (health data, payment info, personal attributes)
- [ ] **SEC-02**: IAM least privilege for all Lambda execution roles — no wildcard actions or resources
- [ ] **SEC-03**: Entire codebase (source + new) scanned for hardcoded credentials — every instance moved to AWS Secrets Manager or SSM Parameter Store with Lambda memory caching
- [ ] **SEC-04**: All S3 bucket policies enforce no public access — verified via AWS console + bucket policy audit
- [ ] **SEC-05**: All frontend file access uses presigned URLs only — no direct S3 URLs in frontend code
- [ ] **SEC-06**: API Gateway request validation and throttling configured
- [ ] **SEC-07**: Cognito strong password policy enforced (min 8 chars, upper, lower, number, symbol)
- [ ] **SEC-08**: CloudWatch alarms on all DLQs — alert when messages land in any DLQ

### Branding

- [x] **BRAND-01**: All `paxers` references replaced with `pickpacer` — UI labels, Lambda names, env vars, DynamoDB table names, S3 bucket names, SNS/SQS names, CloudFormation stack names, Cognito pool names

---

## v2 Requirements

### COROS Integration

- **COROS-01**: COROS OAuth flow implemented using `coros-connect` package
- **COROS-02**: COROS activity sync Lambda with idempotency
- **COROS-03**: COROS OAuth deep link configured for Capacitor

### Strava Integration

- **STRAVA-01**: Strava OAuth flow implemented using `strava` npm package
- **STRAVA-02**: Strava activity sync with webhook-based updates
- **STRAVA-03**: Strava OAuth deep link configured for Capacitor

### AI Chat Support

- **CHAT-01**: User chat mechanism with AI auto-responses (Amplify Gen 2 AI Kit integration)
- **CHAT-02**: Chat history stored in DynamoDB
- **CHAT-03**: Real-time chat updates via AppSync subscriptions
- **Note**: Purpose is auto-responding to user queries. Schema placeholders included in v1 to avoid future rework.

### Garmin OAuth 2

- **GARMIN-01**: Migrate from OAuth 1 (retires 12/31/2026) to standard Garmin OAuth 2
- **Note**: Hard deadline 12/31/2026 — must be addressed before that date

---

## Out of Scope

| Feature | Reason |
|---------|--------|
| Events page | Permanently excluded per project spec |
| Event organization pages | Permanently excluded per project spec |
| Event hosting / portal pages | Permanently excluded per project spec |
| Race registration flows | Permanently excluded per project spec |
| Organization management | Permanently excluded per project spec |
| `aiChatSupportResolver` Lambda | Event/org scope, excluded |
| `eventPortalResolver` Lambda | Event scope, excluded |
| `garminWorkoutPushResolver` Lambda | Excluded per spec |
| `organizationResolver` Lambda | Org scope, excluded |
| `preRegistrationCheckoutFunction` Lambda | Registration scope, excluded |
| `racebibManipulatorFunction` Lambda | Race bib scope, excluded |
| `registrationCartResolver` Lambda | Registration scope, excluded |
| `registrationFunction` Lambda | Registration scope, excluded |
| `updateCategorySlotInventoryFunction` Lambda | Event inventory, excluded |
| DynamoDB tables for events/orgs/registration | These belong to excluded scope |
| Live Amplify Gen 2 AI Kit implementation | Deferred to next milestone (v2 chat feature) |
| GPS tracking / live workout tracking | Mobile-only, not in this migration scope |
| Background sync | Too complex for v1 mobile build |
| COROS integration (v1) | Deferred to v2 — Garmin covers most users |
| Strava integration (v1) | Deferred to v2 |
| DataStore (Amplify) | Not in Gen 2 — no features depend on it |

---

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| AUDIT-01 | Phase 1 | Complete |
| AUDIT-02 | Phase 1 | Complete |
| AUDIT-03 | Phase 1 | Complete |
| AUDIT-04 | Phase 1 | Complete |
| AUDIT-05 | Phase 1 | Complete |
| AUDIT-06 | Phase 1 | Complete |
| AUTH-01 | Phase 2 | Complete |
| INFRA-01 | Phase 2 | Complete |
| INFRA-02 | Phase 2 | Complete |
| INFRA-03 | Phase 2 | Complete |
| INFRA-04 | Phase 2 | Complete |
| INFRA-05 | Phase 2 | Complete |
| INFRA-06 | Phase 2 | Pending |
| BRAND-01 | Phase 2 | Complete |
| LAYER-01 | Phase 3 | Complete |
| LAYER-02 | Phase 3 | Complete |
| LAYER-03 | Phase 3 | Complete |
| LAYER-04 | Phase 3 | Complete |
| LAYER-05 | Phase 3 | Complete |
| SCHEMA-01 | Phase 3 | Complete |
| SCHEMA-02 | Phase 3 | Complete |
| SCHEMA-03 | Phase 3 | Complete |
| SCHEMA-04 | Phase 3 | Pending |
| SCHEMA-05 | Phase 3 | Complete |
| SCHEMA-06 | Phase 3 | Complete |
| PIPELINE-01 | Phase 4 | Complete |
| PIPELINE-02 | Phase 4 | Pending |
| PIPELINE-03 | Phase 4 | Complete |
| PIPELINE-04 | Phase 4 | Pending |
| PIPELINE-05 | Phase 4 | Complete |
| PIPELINE-06 | Phase 4 | Complete |
| PIPELINE-07 | Phase 4 | Pending |
| NOTIF-01 | Phase 4 | Complete |
| NOTIF-02 | Phase 4 | Complete |
| NOTIF-03 | Phase 4 | Complete |
| LAMBDA-01 | Phase 5 | Pending |
| LAMBDA-02 | Phase 5 | Pending |
| LAMBDA-03 | Phase 5 | Pending |
| LAMBDA-04 | Phase 5 | Pending |
| LAMBDA-05 | Phase 5 | Pending |
| LAMBDA-06 | Phase 5 | Pending |
| LAMBDA-07 | Phase 5 | Pending |
| LAMBDA-08 | Phase 5 | Pending |
| LAMBDA-09 | Phase 5 | Pending |
| LAMBDA-10 | Phase 5 | Pending |
| LAMBDA-11 | Phase 5 | Pending |
| LAMBDA-12 | Phase 5 | Pending |
| LAMBDA-13 | Phase 5 | Pending |
| LAMBDA-14 | Phase 5 | Pending |
| DATAMIG-01 | Phase 6 | Pending |
| DATAMIG-02 | Phase 6 | Pending |
| DATAMIG-03 | Phase 6 | Pending |
| DATAMIG-04 | Phase 6 | Pending |
| DATAMIG-05 | Phase 6 | Pending |
| DATAMIG-06 | Phase 6 | Pending |
| DATAMIG-07 | Phase 6 | Pending |
| CAL-01 | Phase 7 | Pending |
| CAL-02 | Phase 7 | Pending |
| CAL-03 | Phase 7 | Pending |
| CAL-04 | Phase 7 | Pending |
| CAL-05 | Phase 7 | Pending |
| CAL-06 | Phase 7 | Pending |
| CAL-07 | Phase 7 | Pending |
| PROF-01 | Phase 7 | Pending |
| PROF-02 | Phase 7 | Pending |
| PROF-03 | Phase 7 | Pending |
| PROF-04 | Phase 7 | Pending |
| PROF-05 | Phase 7 | Pending |
| WEAR-01 | Phase 8 | Pending |
| WEAR-02 | Phase 8 | Pending |
| WEAR-03 | Phase 8 | Pending |
| PAY-01 | Phase 8 | Pending |
| PAY-02 | Phase 8 | Pending |
| PAY-03 | Phase 8 | Pending |
| PAY-04 | Phase 8 | Pending |
| PAY-05 | Phase 8 | Pending |
| MOBILE-01 | Phase 9 | Pending |
| MOBILE-02 | Phase 9 | Pending |
| MOBILE-03 | Phase 9 | Pending |
| MOBILE-04 | Phase 9 | Pending |
| MOBILE-05 | Phase 9 | Pending |
| MOBILE-06 | Phase 9 | Pending |
| MOBILE-07 | Phase 9 | Pending |
| MOBILE-08 | Phase 9 | Pending |
| SEC-01 | Phase 10 | Pending |
| SEC-02 | Phase 10 | Pending |
| SEC-03 | Phase 10 | Pending |
| SEC-04 | Phase 10 | Pending |
| SEC-05 | Phase 10 | Pending |
| SEC-06 | Phase 10 | Pending |
| SEC-07 | Phase 10 | Pending |
| SEC-08 | Phase 10 | Pending |

**Coverage:**
- v1 requirements: 92 total (6 AUDIT + 1 AUTH + 6 INFRA + 1 BRAND + 5 LAYER + 6 SCHEMA + 7 PIPELINE + 3 NOTIF + 14 LAMBDA + 7 DATAMIG + 7 CAL + 5 PROF + 3 WEAR + 5 PAY + 8 MOBILE + 8 SEC)
- Mapped to phases: 92
- Unmapped: 0 ✓

---
*Requirements defined: 2026-03-25*
*Last updated: 2026-03-25 — traceability populated after roadmap creation*
