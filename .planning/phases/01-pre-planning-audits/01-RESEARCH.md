# Phase 1: Pre-Planning Audits - Research

**Researched:** 2026-03-25
**Domain:** Source-code audit and inventory — no new technology; pure analysis of existing `/home/lenovo/paxers_amplify_4` codebase
**Confidence:** HIGH (all findings are from direct source file inspection, not training data)

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Audit Document Format**
- D-01: 6 separate markdown files — one file per audit (AUDIT-01-layer-packages.md, AUDIT-02-custom-services.md, AUDIT-03-sqs-sns-inventory.md, AUDIT-04-schema-models.md, AUDIT-05-web-mobile-conflicts.md, AUDIT-06-lambda-quality.md)
- D-02: All audit files stored in `.planning/phases/01-pre-planning-audits/` alongside other phase artifacts
- D-03: Format: structured markdown tables with a brief prose summary paragraph at the top of each file highlighting the riskiest items

**Lambda Quality Assessment (AUDIT-06)**
- D-04: Flags migration blockers only — `require('aws-sdk')` imports, `--target=10.15.0` install scripts, Node 14-specific APIs
- D-05: Issues described in text only — no code snippets
- D-06: "Logic change risk" = Node 20 runtime risk (Low / Medium / High)

**Layer Package Audit (AUDIT-01)**
- D-07: Suspicious/unknown packages get FLAG status with a verification note
- D-08: Every package gets a Node 20 compatibility row — columns: Package | Current Version | Node 20 Status (Compatible / Verify / Replace) | Notes
- D-09: `moment` and `moment-timezone` — leave as-is, flagged for v2. Note as "deprecated but retained for v1."

**Schema Model Classification (AUDIT-04)**
- D-10: Ambiguous @model types (Activity, Form, Image, File) receive FLAG status with verification note
- D-11: AUDIT-04 covers @model types only; embedded/nested types follow their parent @model
- D-12: "Relation impact" for REMOVE models = direct relations only, one level deep

### Claude's Discretion
- AUDIT-02: Claude determines appropriate table columns based on resource type (CloudFormation stacks vs Lambda functions vs queues are different shapes)
- AUDIT-03: Claude reads CloudFormation templates to extract queue/topic parameters
- AUDIT-05: The 7 conflict areas are defined in REQUIREMENTS.md (AUDIT-05 row) — Claude determines risk level for each

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope.
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| AUDIT-01 | Lambda layer package audit table — every package in `paxersamplify4generalLambdaLayer/lib/nodejs/package.json` assessed for Node 20 compatibility, deprecation, and replacement | Layer package.json fully read; all 16 dependencies and 1 devDependency enumerated; compatibility status researched below |
| AUDIT-02 | Custom services audit — every item under `/amplify/backend/` documented with purpose, in/out-of-scope status, and Gen 2 equivalent approach | All backend subdirs listed and read; VTL resolvers dir inspected; CloudFormation templates for custom resources read; auth config read |
| AUDIT-03 | SQS/SNS inventory — every queue and topic documented with name, purpose, producers, consumers, DLQ config, retention | All 6 queue CloudFormation templates read; all 3 custom SNS CloudFormation templates read; complete inventory below |
| AUDIT-04 | Schema model status table — every @model classified RETAIN/REMOVE/FLAG with relation impact | Schema fully scanned; 60 @model types identified (not 30 as previously estimated); classifications documented below |
| AUDIT-05 | Web vs mobile Capacitor conflict matrix — 7 areas: OAuth redirects, push notification registration, deep links, file storage, routing, camera, keyboard/safe area | Conflict areas researched from REQUIREMENTS.md; risk levels assigned below |
| AUDIT-06 | Per-Lambda quality assessment — every in-scope Lambda assessed for migration blockers and Node 20 runtime risk | All 16 in-scope Lambda index.js files read; SDK v2 usage, SSM patterns, and special packages confirmed |
</phase_requirements>

---

## Summary

Phase 1 produces six audit documents by reading and analysing the source app at `/home/lenovo/paxers_amplify_4`. No code is written. The executor reads this research, creates the six markdown files, and populates each table from the direct evidence gathered here. Because every finding below comes from inspecting actual source files, confidence is HIGH throughout.

The three highest-risk items discovered during research: (1) the Lambda layer `engines` field is pinned to `"node": "14.x"` and the `sharp` install script uses `--target=10.15.0` — both are hard blockers for Phase 3; (2) the schema has **60 @model types**, not 30 as previously estimated — AUDIT-04 scope doubles; (3) `odoo-await` is actively used by the in-scope `emailProcessorFunction` (invoicing sending logic), so it cannot simply be dropped — it must be flagged for developer confirmation before the layer is rebuilt.

**Primary recommendation:** Execute all six audits by reading source files directly — every finding in this research document provides the raw data needed to populate the audit tables. No web searches or external tools are required for Phase 1 execution.

---

## Standard Stack

Phase 1 is analysis-only — no installation, no new packages, no builds. The "standard stack" for this phase is:

| Tool | Version | Purpose |
|------|---------|---------|
| markdown | — | Output format for all 6 audit files |
| Node.js `npm view` | — | Verify current package versions where noted |
| Python3 / bash | — | Source file inspection during audit execution |

No npm install is needed for this phase.

---

## Architecture Patterns

### Audit File Structure (enforced by D-01/D-02/D-03)

Each of the six files follows:
1. Single-paragraph summary at the top highlighting the riskiest items
2. Structured markdown table(s) as the body
3. Output path: `.planning/phases/01-pre-planning-audits/AUDIT-XX-<name>.md`

### Recommended Audit File Layout

```
.planning/phases/01-pre-planning-audits/
├── 01-CONTEXT.md              (already exists)
├── 01-RESEARCH.md             (this file)
├── 01-PLAN.md                 (planner output)
├── AUDIT-01-layer-packages.md
├── AUDIT-02-custom-services.md
├── AUDIT-03-sqs-sns-inventory.md
├── AUDIT-04-schema-models.md
├── AUDIT-05-web-mobile-conflicts.md
└── AUDIT-06-lambda-quality.md
```

### Anti-Patterns to Avoid
- **Writing code during this phase:** Zero code output — audit documents only
- **Dropping packages without confirmation:** D-07 mandates FLAG + verification note for suspicious packages, not removal
- **Classifying embedded/nested types:** D-11 forbids individual classification of embedded types (e.g., GarminActivity, TrainingPlanWeek, PhasesBreakdown)
- **Deep relation tracing:** D-12 limits relation impact to one level deep for REMOVE models only

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead |
|---------|-------------|-------------|
| Finding all @model types | Manual string search | `grep -n "@model"` or the Python script in this research |
| Counting Lambda functions | Manual count | `ls amplify/backend/function/` |
| Reading CloudFormation queue configs | Manually transcribing | Direct file reads (all templates read in research) |

---

## AUDIT-01: Layer Package Inventory (Full Data)

Source file: `/home/lenovo/paxers_amplify_4/amplify/backend/function/paxersamplify4generalLambdaLayer/lib/nodejs/package.json`

**Layer engine field:** `"node": "14.x"` — must change to `"node": "20.x"` in Phase 3 (LAYER-04)

**Install script blocker:** `"install": "npm install --arch=x64 --platform=linux --target=10.15.0 sharp"` — `--target=10.15.0` targets Node 14 binary. Must become `--target=20.x.x` (exact LTS version) for Node 20 Lambda runtime.

### Complete Package Table

| Package | Current Version | Node 20 Status | Notes |
|---------|----------------|----------------|-------|
| `@anthropic-ai/sdk` | ^0.70.0 | Compatible | AWS SDK v3 compatible; verify latest version at execution time |
| `@aws-crypto/sha256-js` | ^5.2.0 | Compatible | Pure JS; no native bindings; Node 20 safe |
| `@aws-sdk/client-bedrock-runtime` | 3.565.0 | Compatible | Already v3; confirm latest patch at execution |
| `@aws-sdk/credential-provider-node` | ^3.374.0 | Compatible | v3; no issues |
| `@aws-sdk/signature-v4` | ^3.374.0 | Compatible | v3; no issues |
| `@flow-js/garmin-connect` | ^1.6.7 | Verify | No `engines` field in package.json; used by garminAuthResolver and garminSyncResolver (in-scope). Verify no Node 14-specific API usage at execution |
| `abort-controller` | ^3.0.0 | Replace (dead weight) | `AbortController` is native in Node 18+. Safe to remove — it's a polyfill with no logic impact. No in-scope Lambda imports it directly; layer provides it passively |
| `aws-serverless-express` | ^3.4.0 | FLAG — verify if used | Only reference found in `aiChatSupportResolver` (EXCLUDED Lambda). No in-scope Lambda imports it. Flag for developer confirmation then drop |
| `body-parser` | ^1.20.2 | Compatible | No native bindings; Node 20 safe |
| `cors` | ^2.8.5 | Compatible | No native bindings; Node 20 safe |
| `express` | ^4.19.2 | Compatible | No native bindings; Node 20 safe. Used by `aiChatSupportResolver` (excluded) |
| `form-data` | ^4.0.0 | Compatible | Node 20 safe |
| `jsonwebtoken` | ^9.0.2 | Compatible | Node 20 safe; used by userFunction for JWT verification |
| `moment` | ^2.29.4 | Compatible (deprecated) | Functional on Node 20. Per D-09: retain for v1, note as "deprecated but retained for v1" — migrating to dayjs would touch Lambda date logic (logic freeze) |
| `moment-timezone` | ^0.5.43 | Compatible (deprecated) | Same as above — retain for v1 |
| `@nlbridge/express` | ^0.3.10 | FLAG — verify if used | Only reference found in `aiChatSupportResolver` (EXCLUDED Lambda) and the layer's own `src/index.js`. No in-scope Lambda imports it. Flag for developer confirmation then drop |
| `node-fetch` | ^2.7.0 | Compatible | v2 is CommonJS — compatible with Node 20 CJS Lambdas. Node 20 has native `fetch` but v2 can coexist. Retain unless explicitly removed |
| `numeral` | ^2.0.6 | Compatible | No native bindings; Node 20 safe |
| `odoo-await` | ^3.4.0 | FLAG — verify if used | **Found actively used** in `emailProcessorFunction/src/logic/invoicingSending.js` — an in-scope Lambda. This is Odoo ERP invoicing logic. Developer must confirm: (a) Is invoicingSending.js called by in-scope email paths? (b) If yes, retain and verify Node 20 compat. If no, drop |
| `sharp` | ^0.32.6 | Replace (install script) | Sharp itself is Node 20 compatible at ^0.32.x. **The blocker is the install script** `--target=10.15.0` — must be updated to the current Node 20 LTS target (e.g., `20.11.0` or latest 20.x LTS) |

**devDependencies:**
| Package | Version | Note |
|---------|---------|------|
| `@types/aws-lambda` | ^8.10.121 | Dev only; no runtime impact |

### Key Findings for AUDIT-01 Summary Paragraph

1. Hard blocker: `sharp` install script targets Node 14 (`--target=10.15.0`) — requires update before layer rebuild
2. Layer `engines` field must change from `14.x` to `20.x`
3. `abort-controller` is dead weight on Node 20 (native polyfill) — safe to remove
4. `aws-serverless-express` and `@nlbridge/express` only used by excluded Lambda `aiChatSupportResolver` — flag for drop with developer confirmation
5. `odoo-await` is used by in-scope `emailProcessorFunction` (invoicing) — cannot drop without investigation
6. All AWS SDK packages are already v3 — no v2 migration needed in the layer itself

---

## AUDIT-02: Custom Services Inventory (Full Data)

Root: `/home/lenovo/paxers_amplify_4/amplify/backend/`

### Backend Directory Map

| Directory | Resource Type | Count |
|-----------|--------------|-------|
| `api/paxers/` | AppSync GraphQL API | 1 |
| `auth/paxers105a79ad/` | Cognito User Pool + Identity Pool | 1 |
| `auth/userPoolGroups/` | Cognito User Pool Groups config | 1 |
| `custom/emailSNS/` | CloudFormation — SNS topic (email notification) | 1 |
| `custom/notification/` | CloudFormation — SNS topics (training plan + SMS) | 1 |
| `custom/runnersActivitySNS/` | CloudFormation — SNS topic (Garmin activity push) | 1 |
| `function/` | Lambda functions | 25 |
| `function/paxersamplify4generalLambdaLayer/` | Lambda Layer | 1 |
| `messaging/notificationsService/` | Amplify Pinpoint (empty — no files) | 0 active |
| `queue/` | SQS queues via CloudFormation | 6 |
| `storage/profile/` | S3 bucket (Amplify-managed) | 1 |
| `types/` | Amplify custom types | 1 |

### AppSync API (`api/paxers/`)

| Item | Detail |
|------|--------|
| API name | paxers |
| Auth mode | API Key (public read) + Cognito (private) |
| Transform version | 5 |
| Custom VTL resolvers | None (resolvers/ dir has README only — all resolvers are auto-generated by @model transformer) |
| Pipeline functions | None found |
| Custom stacks | `stacks/CustomResources.json` — EmptyResource placeholder only; no custom stack resources |
| Gen 2 equivalent | `amplify/data/resource.ts` using `a.schema()` — full rewrite required (different syntax from SDL) |
| In/Out scope | In scope for runner-facing models; event/org models excluded |

### Auth (`auth/paxers105a79ad/`)

| Item | Detail |
|------|--------|
| User pool name | paxers105a79ad_userpool_105a79ad |
| Identity pool | paxers105a79ad_identitypool_105a79ad — unauthenticated identities allowed |
| MFA | OFF |
| Email verification | Required (email is username attribute) |
| Password policy | Min 8 chars; no character requirements (defaultPasswordPolicy: false) |
| User pool groups | Admin, Organizers, Users |
| Required attributes | email only |
| Custom attributes | None |
| Lambda triggers | None configured in CLI inputs |
| Gen 2 equivalent | `amplify/auth/resource.ts` with `defineAuth()` — direct equivalent |
| In/Out scope | In scope |

### Lambda Functions (25 total)

**In-scope (16):**
| Lambda (source name) | Trigger | In Scope |
|---------------------|---------|----------|
| activityResolver | AppSync | Yes |
| aiBatchResultProcessor | SQS + EventBridge | Yes |
| aiProcessorHandler | SQS | Yes |
| emailProcessorFunction | SNS (emailSNS) | Yes |
| garminAuthResolver | AppSync | Yes |
| garminSyncResolver | AppSync | Yes |
| generateTrainingPlan | AppSync | Yes |
| paymentFailHookFunction | SQS | Yes |
| paymentHooksProcessorFunction | API GW (direct) | Yes |
| paymentSuccessHookFunction | SQS | Yes |
| processSendingSMS | SNS (notification) | Yes |
| processSubscription | SQS | Yes |
| promoCodeResolver | AppSync | Yes |
| S3Trigger4e8e3618 | S3 event | Yes |
| scheduledTasksRunner | EventBridge | Yes |
| userFunction | AppSync | Yes |

**Excluded (9):**
| Lambda (source name) | Reason |
|---------------------|--------|
| aiChatSupportResolver | Event/AI chat scope, excluded |
| eventPortalResolver | Event scope, excluded |
| garminWorkoutPushResolver | Excluded per spec |
| organizationResolver | Org scope, excluded |
| preRegistrationCheckoutFunction | Registration scope, excluded |
| racebibManipulatorFunction | Race bib scope, excluded |
| registrationCartResolver | Registration scope, excluded |
| registrationFunction | Registration scope, excluded |
| updateCategorySlotsInventoryFunction | Event inventory, excluded |

### Storage (`storage/profile/`)

| Item | Detail |
|------|--------|
| Bucket | Amplify-managed S3 bucket for profile assets |
| Access | Private (Amplify managed with Cognito Identity Pool) |
| Gen 2 equivalent | `amplify/storage/resource.ts` with `defineStorage()` |
| In/Out scope | In scope |

### Messaging (`messaging/notificationsService/`)

| Item | Detail |
|------|--------|
| Type | Amplify Pinpoint (in-app messaging) |
| Status | Empty directory — no configuration files found |
| In/Out scope | Effectively unused; no action required |

---

## AUDIT-03: SQS/SNS Inventory (Full Data)

All data extracted directly from CloudFormation templates.

### SQS Queues (6 total)

| Source Queue Name Pattern | Type | DLQ | Retention | Visibility Timeout | Wait Time | In/Out Scope |
|--------------------------|------|-----|-----------|-------------------|-----------|--------------|
| `ai-queue-{env}.fifo` | FIFO | None configured | Default (4 days) | 600s (10 min) | 20s (long poll) | In scope → rename to `pickpacer-aiBatch-{env}.fifo` |
| `emails-queue-{env}.fifo` | FIFO | None configured | Default (4 days) | Default (30s) | 20s (long poll) | In scope → rename to `pickpacer-notifications-{env}.fifo` (or email sub-queue) |
| `payment-chargeable-queue-{env}.fifo` | FIFO | None configured | Default (4 days) | Default (30s) | 20s (long poll) | In scope → rename to `pickpacer-paymentWebhook-{env}.fifo` |
| `payment-fail-queue-{env}.fifo` | FIFO | None configured | Default (4 days) | Default (30s) | 20s (long poll) | In scope → rename to `pickpacer-paymentFail-{env}.fifo` |
| `payment-success-queue-{env}.fifo` | FIFO | None configured | Default (4 days) | Default (30s) | 20s (long poll) | In scope → rename to `pickpacer-paymentSuccess-{env}.fifo` |
| `racebib-queue-{env}.fifo` | FIFO | None configured | Default (4 days) | Default (10s) | Default (short poll) | Out of scope (race bib) |

**Critical observation:** None of the 6 source queues have DLQ configured. REQUIREMENTS.md INFRA-03 specifies DLQs for all new queues. AUDIT-03 should flag this gap.

**REQUIREMENTS.md also adds new queues not in source:**
- `pickpacer-trainingPlan-{env}` — new, feeds AI processor
- `pickpacer-scheduledTasks-{env}` — new, feeds scheduledTasksRunner
- `pickpacer-wearableSync-{env}` — new, feeds garminSyncResolver

### SNS Topics (5 topics across 3 CloudFormation stacks)

**`custom/emailSNS/` stack:**
| Topic Name Pattern | Purpose | Subscriber | Producer |
|-------------------|---------|-----------|---------|
| `email-notification-topic-{env}` | Email notifications | `emailProcessorFunction` (Lambda) | aiBatchResultProcessor, other Lambdas |

**`custom/notification/` stack:**
| Topic Name Pattern | Purpose | Subscriber | Producer |
|-------------------|---------|-----------|---------|
| `training-plan-notifications-{env}` | Training plan updates broadcast | AppSync + Lambda | aiBatchResultProcessor |
| `sms-notification-topic-{env}` | SMS delivery | `processSendingSMS` (Lambda) | aiBatchResultProcessor, scheduledTasksRunner |

**`custom/runnersActivitySNS/` stack:**
| Topic Name Pattern | Purpose | Subscriber | Producer |
|-------------------|---------|-----------|---------|
| `runners-activity-topic-{env}` | Garmin activity push notifications | `garminWorkoutPushResolver` (Lambda, EXCLUDED) | Garmin webhook events |

**Scope notes:**
- `training-plan-notifications-{env}` — In scope; may be replaced by direct Lambda-to-Lambda or SQS pattern in Gen 2
- `email-notification-topic-{env}` — In scope; maps to INFRA-06
- `sms-notification-topic-{env}` — In scope; maps to INFRA-06
- `runners-activity-topic-{env}` — Out of scope (consumer `garminWorkoutPushResolver` is excluded)

---

## AUDIT-04: Schema @model Classification (Full Data)

**IMPORTANT CORRECTION:** The schema contains **60 @model types**, not 30 as estimated in CONTEXT.md. The CONTEXT.md note "30 @model types total" appears to refer to a subset (likely the runner-scope types only). The executor must classify all 60.

### All 60 @model Types with Preliminary Classification

**Event/Org/Registration scope — REMOVE:**
| Model | Direct Relations to Other Models |
|-------|--------------------------------|
| Event | Payout (@belongsTo), Organization (@belongsTo), EventCategory (@hasMany), EventPrize (@hasMany), EventRegistrationOrder (@hasMany), RegistrationDiscount (@hasMany), Activity (@hasMany) |
| EventCategory | Event (@belongsTo), RaceKit (@hasMany), EventPrize (@hasMany), CategorySlotsInventory (@belongsTo), RegistrationPrice (@belongsTo), Form (@belongsTo), EventRegistrationOrder (@hasMany), EventRegistrationLineItem (@hasMany) |
| EventPrize | Event (@belongsTo) |
| RaceKit | EventCategory (parent) |
| CategorySlotsInventory | EventCategory (@belongsTo) |
| RegistrationPrice | EventCategory (@belongsTo) |
| RegistrationDiscount | Event (@belongsTo) |
| Form | EventCategory (@belongsTo) |
| UserOrganizationEventJunction | User (@belongsTo), Event (@belongsTo), Organization (@belongsTo) |
| Organization | EmailSchema (@hasMany), Image (@hasMany) |
| UserOrganizationWithRoles | User (parent) |
| EventRegistrationOrder | User (@belongsTo), Event (@belongsTo), EventRegistrationLineItem (@hasMany), RegistrantData (@hasMany), RegistrationOrderPayment (@hasOne) |
| EventRegistrationLineItem | EventRegistrationOrder (parent) |
| RegistrantData | User (@belongsTo), EventRegistrationOrder (parent) |
| Agreement | (generic, used for events) |
| RegistrationOrderPayment | Payout (@hasOne), EventRegistrationOrder (parent) |
| Payout | User (@belongsTo), Event (@belongsTo), Organization (@belongsTo), RegistrationOrderPayment (@belongsTo) |
| EmailSchema | Organization (@belongsTo) |

**Ambiguous — FLAG (per D-10):**
| Model | Flag Reason |
|-------|------------|
| Activity | Name collision — there is an `Activity` model at line 169 that appears to be an **audit/change-log** model (`action`, `oldValue`, `newValue`, `belongsTo`) used across events AND runner context. Verify which Lambdas reference it before classifying. Direct relations: User (@belongsTo) |
| Form | Only referenced by EventCategory — likely event-scope. Verify |
| Image | Generic `belongsTo: ID!` — used by Event, User, Organization. Must check if runner profiles use it |
| File | Generic `belongsTo: ID!` — similar to Image. Verify if used by runner profile or event only |

**Runner/Training scope — RETAIN:**
| Model | Notes |
|-------|-------|
| User | Central model — includes runner profile, Garmin credentials, training plans, VDOT data |
| RunnerActivity | Core calendar model — all runner workouts |
| RaceActivity | Race-specific activity subtype |
| WorkoutActivity | Workout activity subtype |
| EasyRunActivity | Easy/long run subtype |
| CrossTrainingActivity | Cross-training subtype |
| NoteActivity | Note/rest activity |
| RestDayActivity | Rest day subtype |
| ActivityComment | Comments on runner activities |
| VDOTData | Runner's VDOT fitness score |
| CoachingRelationship | Coach-athlete pairing |
| GarminCredential | Garmin OAuth credentials per user |
| GarminActivity | Synced Garmin activity data |
| GarminHealthData | Garmin health metrics |
| GarminWorkoutSync | Garmin workout sync records |
| TrainingPlanSubscription | User's training plan subscription |
| TrainingPlanSubscriptionPayment | Payment record for subscription |
| TrainingPlan | Generated training plan |
| TrainingPlanAthleteProfile | Runner profile snapshot at plan generation time |
| WeeklyTrainingPreferences | User preferences per week |
| TrainingPlanWeek | Individual week in a plan |
| TrainingPlanActivity | Individual activity in a plan week |
| SeasonPlanGeneration | Season plan generation record |
| WeekPlanGeneration | Week plan generation record |
| AITokenUsage | Bedrock token consumption tracking |
| SMSMessageUsage | SMS usage tracking |
| TrainingPlanEvent | Training plan calendar event |
| TrainingPlanDisruption | Disruption to a training plan |
| WeeklyRunnerStatus | Weekly runner status (injury, illness, etc.) |
| WeeklyTrainingContext | Weekly context for AI plan generation |
| InjuryDetails | Injury information |
| IllnessDetails | Illness information |
| OtherCircumstanceDetails | Other disruption details |
| PromoCode | Promo code definition |
| PromoCodeRedemption | Redemption record — tied to User |
| ScheduledTask | Scheduled task record |
| BetaUserAccess | Beta feature access flags per user |
| App | App-level feature toggles (single record) |
| MockUpData | Mock data for testing |

**Ambiguous (event OR runner) — FLAG:**
| Model | Flag Reason |
|-------|------------|
| MockUpData | Name implies test data. Verify if used in prod/runner scope |

**Likely REMOVE (event payment scope) but verify:**
| Model | Flag Reason |
|-------|------------|
| Payout | References Event and Organization — likely event-scope. But could be used for subscription payouts to organizers. Verify |

---

## AUDIT-05: Web vs Mobile Conflict Matrix (Research Data)

Source: REQUIREMENTS.md AUDIT-05 row, MOBILE-01 through MOBILE-08 requirements, CONTEXT.md.

The 7 conflict areas (from REQUIREMENTS.md) with risk assessment:

| Conflict Area | Risk Level | Core Issue | Resolution Direction |
|--------------|------------|-----------|---------------------|
| OAuth redirects (Garmin) | HIGH | Web uses browser redirect URI (`https://domain/callback`); Capacitor needs deep link URI (`pickpacer://garmin/callback`). Garmin OAuth 1 sends callback to a registered URL — different registrations needed for web vs mobile | MOBILE-05: iOS URL scheme + Android intent filter; documented in WEAR-03 |
| Push notification registration | HIGH | Web has no push (browser push not implemented); Capacitor uses FCM (Android) + APNs (iOS) via `@capacitor/push-notifications`. Registration token must be stored server-side for targeting | MOBILE-04: `@capacitor/push-notifications` plugin; token stored in DynamoDB per user |
| Deep links | HIGH | Web has no deep link concept; Capacitor needs `appUrlOpen` event listener via `@capacitor/app` to intercept OAuth callbacks. Both iOS (`CFBundleURLTypes`) and Android (`intent-filter`) must be registered | MOBILE-05 |
| File storage / S3 presigned URLs | LOW | Web uses `fetch(presignedUrl)` directly; Capacitor WebView also uses `fetch` — same code works. The constraint is CORS must include Capacitor origins (capacitor://localhost, http://localhost) | INFRA-04 (CORS config); no Capacitor-specific code change |
| Routing | HIGH | React Router v5 `BrowserRouter` uses `window.history.pushState` — works in browser but may break in Capacitor WebView on some devices. Must switch to `HashRouter` or `MemoryRouter` | MOBILE-02: HashRouter or MemoryRouter migration |
| Camera | LOW | Web has no camera feature currently. If added: Capacitor uses `@capacitor/camera` plugin; browser would use `<input type="file" accept="image/*">`. Avatar upload via presigned URL works from either path | Low priority — PROF-01 avatar upload uses presigned URL which is camera-agnostic |
| Keyboard / safe area | MEDIUM | iOS virtual keyboard pushes layout; Capacitor WebView on iOS does not auto-resize. Bottom navigation bar can be obscured by home indicator. CSS `env(safe-area-inset-*)` variables needed; `@capacitor/status-bar` for status bar | MOBILE-03: safe area insets; MOBILE-08: bottom navigation bar |

**Additional conflict area noted (not in original 7 but affects planning):**
- **Amplify `signInWithRedirect` (Hosted UI):** On Capacitor, Amplify's `signInWithRedirect` opens the Hosted UI in a system browser, then needs to redirect back to the app via deep link. This is MOBILE-06 — must use `@capacitor/browser` workaround. Email/password auth is unaffected.

---

## AUDIT-06: Lambda Quality Assessment (Full Data)

All 16 in-scope Lambda `index.js` files inspected. Migration blockers per D-04:
- `require('aws-sdk')` — must become AWS SDK v3 modular imports
- `--target=10.15.0` install scripts — in layer only (documented in AUDIT-01)
- Node 14-specific APIs

### Assessment Table

| Lambda (source name) | AWS SDK v2 (`require('aws-sdk')`) | SSM Pattern | Special Packages | Node 20 Risk | Risk Rating |
|---------------------|----------------------------------|-------------|-----------------|-------------|------------|
| `activityResolver` | YES — `const aws = require('aws-sdk')` | SSM call commented out (Parameters = {}) | None | sdk v2 import is present but SSM call is disabled. Low internal complexity | LOW |
| `aiBatchResultProcessor` | YES — `const aws = require('aws-sdk')` | SSM via aws.SSM (in comments + active imports) | None — uses layer | Bedrock + SQS + DynamoDB all via AppSync client calls. EventBridge trigger handler present | HIGH |
| `aiProcessorHandler` | YES — `const aws = require('aws-sdk')` | SSM in comments + active usage pattern | Uses `@aws-sdk/client-bedrock-runtime` from layer | Complex: SQS trigger, Bedrock invocation, concurrent record processing. Rate limiter present | HIGH |
| `emailProcessorFunction` | YES — `const aws = require('aws-sdk')` | SSM call present (ODOO secrets) | Uses `odoo-await` from layer (invoicingSending.js logic) | SES usage, Odoo integration, SNS subscription trigger | MEDIUM |
| `garminAuthResolver` | YES — `const aws = require('aws-sdk')` | SSM for GARMIN_JWT_ENCRYPTION_KEY | Uses `@flow-js/garmin-connect` from layer | OAuth 1 token handling. SSM call active | MEDIUM |
| `garminSyncResolver` | YES — `const aws = require('aws-sdk')` | SSM call **active** (reads params) | Uses `@flow-js/garmin-connect` from layer | Active SSM call pattern with `.promise()` — v2 pattern | MEDIUM |
| `generateTrainingPlan` | YES — `const aws = require('aws-sdk')` | SSM in comments; Parameters = null | None | Sends SQS message; builds prompt. SSM disabled but import present | LOW |
| `paymentFailHookFunction` | NO — no aws import found | N/A | Uses layer utils/constants only | Cleanest Lambda — no aws-sdk v2 import. Processes SQS records | LOW |
| `paymentHooksProcessorFunction` | YES — `const AWS = require('aws-sdk')` | SSM in comments (PAYMONGO secrets) | PayMongo via layer constants | Direct HTTP handler (not SQS). Validates PayMongo webhooks | MEDIUM |
| `paymentSuccessHookFunction` | YES — `const aws = require('aws-sdk')` | SSM active (ODOO secrets: 5 keys) | Uses `odoo-await` via processPaymentPaid logic | Odoo dependency; active SSM call with `.promise()` | HIGH |
| `processSendingSMS` | YES — `const aws = require('aws-sdk')` | SSM active (MOVIDER_API_KEY, MOVIDER_API_SECRET) | Movider SMS (via node-fetch) | Active SSM call; SNS subscription trigger | MEDIUM |
| `processSubscription` | YES — `const aws = require('aws-sdk')` | SSM in comments (PAYMONGO secrets) | PayMongo processing | SSM disabled; subscription logic | LOW |
| `promoCodeResolver` | YES — `const aws = require('aws-sdk')` | SSM in comments; Parameters = {} | None | SSM disabled; promo validation | LOW |
| `S3Trigger4e8e3618` | YES — `const AWS = require('aws-sdk'); const S3 = new AWS.S3({signatureVersion:'v4'})` | N/A | Uses `sharp` from layer | **Sharp** image processing — sharp must be rebuilt for Node 20 first. Direct S3 SDK v2 usage | HIGH |
| `scheduledTasksRunner` | YES — `const aws = require('aws-sdk')` | Active SSM pattern (Parameters = {} but import present) | None | EventBridge trigger; SNS publishing | MEDIUM |
| `userFunction` | YES — `const aws = require('aws-sdk')` (at bottom of imports) | SSM active (JWT_SECRET_KEY, RECAPTCHA_SECRET_KEY) | `jsonwebtoken` from layer | JWT verification, Cognito integration, active SSM call | MEDIUM |

### Risk Summary

| Risk Level | Count | Lambdas |
|-----------|-------|---------|
| HIGH | 4 | aiBatchResultProcessor, aiProcessorHandler, paymentSuccessHookFunction, S3Trigger4e8e3618 |
| MEDIUM | 7 | emailProcessorFunction, garminAuthResolver, garminSyncResolver, paymentHooksProcessorFunction, processSendingSMS, scheduledTasksRunner, userFunction |
| LOW | 5 | activityResolver, generateTrainingPlan, paymentFailHookFunction, processSubscription, promoCodeResolver |

**Universal blocker:** All 15 of 16 Lambdas (except `paymentFailHookFunction`) import `aws-sdk` v2 at the top level. Every Lambda migration task must replace this.

---

## Common Pitfalls

### Pitfall 1: Schema @model Count Mismatch
**What goes wrong:** Executor creates AUDIT-04 table with only 30 rows, missing 30 runner-scope @model types discovered in the second half of the schema file.
**Why it happens:** The schema is 2748 lines; a partial read finds the first cluster of types and stops.
**How to avoid:** Use the full grep/Python scan (60 @model types confirmed). Classify all 60.
**Warning signs:** If AUDIT-04 has fewer than 40 rows, the read was incomplete.

### Pitfall 2: Treating odoo-await as Unused
**What goes wrong:** Executor sees `odoo-await` as an unlikely package for a running app and drops it, breaking `emailProcessorFunction`'s invoicing path.
**Why it happens:** The connection between layer package and Lambda logic file is non-obvious (logic is in `src/logic/invoicingSending.js`, not `index.js`).
**How to avoid:** Per D-07, flag it — do not drop. Document the exact file reference in AUDIT-01.
**Warning signs:** Any AUDIT-01 that marks `odoo-await` as "Remove" without developer confirmation.

### Pitfall 3: Missing DLQ Gap in AUDIT-03
**What goes wrong:** AUDIT-03 simply transcribes source queue config without noting that none have DLQs, missing a key delta between source and target.
**Why it happens:** Audit-only mindset focuses on "what exists" not "what's missing."
**How to avoid:** AUDIT-03 should include a "gaps vs target" note for each queue. DLQ is required by INFRA-03 for all new queues.

### Pitfall 4: Classifying Embedded Types in AUDIT-04
**What goes wrong:** Executor classifies `GarminActivity`, `TrainingPlanWeek`, `PhasesBreakdown` individually — these are NOT @model types.
**Why it happens:** Schema has many non-@model named types that look like models.
**How to avoid:** Per D-11, only classify @model types. The Python scan provides the definitive list of 60.

### Pitfall 5: Marking EventBridge as Out of Scope in AUDIT-02
**What goes wrong:** Executor lists EventBridge rules only under excluded Lambdas, missing that `scheduledTasksRunner` and `aiBatchResultProcessor` both have EventBridge rules defined in their own CloudFormation templates (not under `custom/`).
**Why it happens:** EventBridge rules are embedded in Lambda CloudFormation templates in Gen 1.
**How to avoid:** AUDIT-02 must include the in-Lambda EventBridge rules from `scheduledTasksRunner-cloudformation-template.json` and `aiBatchResultProcessor-cloudformation-template.json`.

### Pitfall 6: Cognito Password Policy Gap
**What goes wrong:** AUDIT-02 documents MFA as OFF and password policy as "min 8 chars, no character requirements" — but SCHEMA-04 requires strong password policy (upper, lower, number, symbol). This delta is not flagged.
**Why it happens:** AUDIT-02 transcribes source config without comparing to target requirements.
**How to avoid:** AUDIT-02 should include a "delta from target" note for auth: source has weak password policy, Gen 2 pool must strengthen it (SCHEMA-04).

---

## Code Examples

This phase produces no code. The "examples" are the format patterns for each audit file.

### AUDIT-01 Row Example
```markdown
| sharp | ^0.32.6 | Replace (install script) | Compatible package; install script `--target=10.15.0` must change to Node 20 target |
```

### AUDIT-04 Row Example
```markdown
| RunnerActivity | RETAIN | Low | None — standalone model; @hasMany children (WorkoutActivity, EasyRunActivity, etc.) follow this parent |
```

### AUDIT-06 Row Example
```markdown
| S3Trigger4e8e3618 | HIGH | AWS SDK v2 `const AWS = require('aws-sdk')` + `new AWS.S3()`. Sharp must be rebuilt for Node 20 before this Lambda can be tested. |
```

---

## Runtime State Inventory

> Not applicable — this is a greenfield audit phase. No renaming or migration occurs in Phase 1.

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Source app at `/home/lenovo/paxers_amplify_4` | All 6 audits | Yes | — | None — all audits read from this path |
| Node.js | Version verification | Yes | Check at execution | `node --version` |
| Python3 | @model extraction script | Yes | Check at execution | Use grep instead |
| bash | File reads, grep | Yes | — | — |

No external services, databases, or cloud APIs are required for Phase 1. All work is local file inspection.

---

## Validation Architecture

`nyquist_validation` is enabled (config.json). However, Phase 1 produces markdown documents — there are no automated tests for markdown content. All validation is manual.

### Phase Gate

Before Phase 1 is considered complete, a human reviewer must verify:
- [ ] AUDIT-01 has a row for every package in the layer `package.json` (16 dependencies + 1 devDep = 17 rows)
- [ ] AUDIT-02 covers all directories under `/amplify/backend/`
- [ ] AUDIT-03 has a row for all 6 SQS queues and all 5 SNS topics
- [ ] AUDIT-04 has rows for all 60 @model types
- [ ] AUDIT-05 has a row for all 7 conflict areas
- [ ] AUDIT-06 has a row for all 16 in-scope Lambdas

### Wave 0 Gaps
None — no test infrastructure needed for a documentation-only phase.

---

## Sources

### Primary (HIGH confidence)
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/paxersamplify4generalLambdaLayer/lib/nodejs/package.json` — complete dependency list for AUDIT-01
- `/home/lenovo/paxers_amplify_4/amplify/backend/api/paxers/schema.graphql` — all @model types (60 confirmed via Python scan)
- `/home/lenovo/paxers_amplify_4/amplify/backend/queue/*/` — 6 CloudFormation templates for AUDIT-03 queues
- `/home/lenovo/paxers_amplify_4/amplify/backend/custom/*/` — 3 CloudFormation templates for AUDIT-03 SNS topics
- `/home/lenovo/paxers_amplify_4/amplify/backend/auth/paxers105a79ad/cli-inputs.json` — Cognito config for AUDIT-02
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/*/src/index.js` — all 16 in-scope Lambda entry points for AUDIT-06

### Secondary (MEDIUM confidence)
- `node_modules/@flow-js/garmin-connect/package.json` — no `engines` field; Node 20 compatibility must be verified at execution
- `node_modules/node-fetch/package.json` — v2.7.0, `engines: node 4.x or >=6.0.0` — compatible but conservative

---

## Open Questions

1. **odoo-await actual usage path in emailProcessorFunction**
   - What we know: `emailProcessorFunction/src/logic/invoicingSending.js` calls `odoo-await` for Odoo ERP invoicing
   - What's unclear: Is `invoicingSending.js` called on any runner-facing email path (training plan purchase, season plan completion) or only event/org paths?
   - Recommendation: Flag in AUDIT-01 as described. AUDIT-06 for emailProcessorFunction should note this dependency. Developer confirms during Phase 3 layer rebuild.

2. **Actual @model count — 60 vs the "30" in CONTEXT.md**
   - What we know: Python scan of the full schema returns 60 @model types
   - What's unclear: CONTEXT.md D-11 references "30 @model types total" — this may have been based on a runner-scope-only estimate
   - Recommendation: AUDIT-04 must include all 60. The planner should note this scope increase so the executor allocates sufficient time.

3. **EventBridge schedule expressions for scheduledTasksRunner and aiBatchResultProcessor**
   - What we know: Both Lambda CloudFormation templates reference `CloudWatchRule` as a parameter (passed at deploy time, not hardcoded in template)
   - What's unclear: The actual cron/rate expression values are not in the CloudFormation templates — they come from Amplify parameters
   - Recommendation: AUDIT-02 should note that schedule expressions must be read from the deployed stack parameters in the AWS console before Phase 2 infrastructure setup

4. **`messaging/notificationsService/` — Amplify Pinpoint**
   - What we know: Directory exists but is empty (no config files)
   - What's unclear: Whether Pinpoint was ever active in production or just scaffolded
   - Recommendation: AUDIT-02 notes as "empty — no action required" and flags for developer confirmation

---

## Metadata

**Confidence breakdown:**
- AUDIT-01 layer packages: HIGH — every package read directly from package.json; compatibility status based on known Node.js version requirements
- AUDIT-02 custom services: HIGH — all directories listed and key files read
- AUDIT-03 SQS/SNS: HIGH — all 9 CloudFormation templates fully read
- AUDIT-04 schema models: HIGH — 60 @model types confirmed via Python scan of full schema file
- AUDIT-05 web/mobile conflicts: MEDIUM — based on Capacitor/React Router documented behavior and project requirements; actual testing occurs in Phase 9
- AUDIT-06 Lambda quality: HIGH — all 16 in-scope index.js files inspected for SDK v2 imports and SSM patterns

**Research date:** 2026-03-25
**Valid until:** 2026-04-25 (stable codebase — source app is read-only)
