---
phase: 02-amplify-gen-2-scaffold-infrastructure
plan: "03"
subsystem: infra
tags: [amplify-gen2, cognito, google-oauth, amplify-hosting, aws-cdk]

# Dependency graph
requires:
  - phase: 02-01
    provides: Running Amplify Gen 2 sandbox with email-only Cognito User Pool, real Cognito domain for Google OAuth redirect URI
  - phase: 02-02
    provides: CDK PickpacerInfraStack with SQS queues, SNS topics, S3 buckets, EventBridge rule skeleton
provides:
  - Cognito User Pool with dual-provider auth (email/password + Google OAuth)
  - Google OAuth credentials stored as Amplify sandbox secrets (SSM Parameter Store), not hardcoded
  - Hosted UI with callbackUrls for localhost:5173, pickpacer.com/callback, myapp://callback
  - Amplify Hosting app with develop and main branch environments in ap-southeast-1
  - Fully verified Phase 2 infrastructure ready for downstream phases
affects:
  - Phase 03 (Lambda layer and schema — auth must exist before data schema)
  - Phase 04 (Bedrock pipeline — SQS queues and SNS topics wired)
  - Phase 06 (Cognito user migration — pool must be configured first)
  - Phase 07 (frontend — auth config from amplify_outputs.json)
  - Phase 08 (Garmin/COROS OAuth — similar pattern to Google OAuth)
  - Phase 09 (Capacitor OAuth deep links — callbackUrls already configured)

# Tech tracking
tech-stack:
  added: []
  patterns: [Cognito Hosted UI, externalProviders with Google OAuth, callbackUrls at externalProviders level (not nested), secret() for SSM Parameter Store references]

key-files:
  created:
    - amplify/auth/resource.ts — updated with Google OAuth (externalProviders.google)
  modified:
    - amplify/auth/resource.ts — added externalProviders block with Google, callbackUrls, logoutUrls
    - amplify/backend.ts — updated EventBridge schedule from placeholder to 30-minute rate
    - amplify_outputs.json — updated with auth.oauth section including Google identity provider

key-decisions:
  - "D-17: Google OAuth as additional identity provider — email/password preserved alongside Google sign-in"
  - "D-18: callbackUrls and logoutUrls placed at externalProviders level (NOT nested inside google object) — confirmed by RESEARCH.md anti-pattern warning"
  - "D-16: EventBridge schedule updated to rate(30 minutes) from source CloudFormation parameter read — replacing placeholder rate(1 day)"
  - "D-19: Google Client ID and Secret stored via secret() referencing SSM Parameter Store — not hardcoded, not in environment variables"

patterns-established:
  - "Pattern: externalProviders.google with secret() calls for SSM Parameter Store references"
  - "Pattern: callbackUrls/logoutUrls as siblings of google in externalProviders block"
  - "Pattern: attributeMapping maps Google claims (email, family_name, given_name) to Cognito standard attributes"

requirements-completed: [AUTH-01, INFRA-02, BRAND-01]

# Metrics
duration: 20min
completed: 2026-03-27
---

# Phase 02 Plan 03: Google OAuth + Amplify Hosting + Final Verification Summary

**Cognito User Pool with dual-provider auth (email/password + Google OAuth) and Amplify Hosting branch environments deployed in ap-southeast-1**

## Performance

- **Duration:** 20 min (Tasks 1-2: ~12 min code/execution, Task 3: ~8 min verification)
- **Started:** 2026-03-27T05:35:24Z (continuation agent)
- **Completed:** 2026-03-27T05:55:00Z
- **Tasks:** 3 (1 human-action gate, 1 auto, 1 human-verification checkpoint)
- **Files modified:** 3 files (amplify/auth/resource.ts, amplify/backend.ts, amplify_outputs.json)

## Accomplishments

- Google OAuth registered as external identity provider on Cognito User Pool — email/password sign-in preserved
- Google Client ID and Secret stored as Amplify sandbox secrets (SSM Parameter Store), not hardcoded
- Hosted UI callbackUrls configured for localhost:5173, pickpacer.com/callback, and myapp:// (Capacitor)
- Amplify Hosting app connected with develop (dev) and main (prod) branches in ap-southeast-1
- EventBridge schedule updated from placeholder to 30-minute interval (rate expression read from source CloudFormation)
- All Phase 2 success criteria verified: sandbox running, queues/topics/buckets present, zero paxers references

## Task Commits

Each task was committed atomically:

1. **Task 1: Register Google OAuth app and read EventBridge schedule (human-action gate)** — user completed (Google Cloud Console registration, sandbox secret set, Amplify Hosting branch setup)
2. **Task 2: Add Google OAuth to defineAuth and finalize sandbox deployment** - `aef6d07` (feat), `63dcb0c` (fix), `51be7d1` (chore)
3. **Task 3: Verify complete Phase 2 infrastructure (human-verification checkpoint)** — user approved

**Plan metadata:** `51be7d1` (chore: commit updated amplify_outputs.json with OAuth config)

## Files Created/Modified

- `amplify/auth/resource.ts` — added externalProviders.google with secret() calls, callbackUrls, logoutUrls, attributeMapping; preserved email: true and groups
- `amplify/backend.ts` — updated EventBridge schedule from `rate(1 day)` placeholder to `rate(30 minutes)` using actual source CloudFormation parameter
- `amplify_outputs.json` — auth.oauth section now includes identity_providers (GOOGLE), redirect_sign_in_uri, redirect_sign_out_uri, domain, and full OAuth scopes

## Decisions Made

- callbackUrls and logoutUrls placed at externalProviders level (sibling to google), NOT nested inside google object — per RESEARCH.md anti-pattern warning
- Google scopes: ['email', 'profile', 'openid'] — standard trio for OAuth identity
- attributeMapping maps Google claims to Cognito standard attributes (email, family_name, given_name)
- EventBridge rate(30 minutes) vs cron — rate expression used since source CloudFormation used rate expression format
- Amplify Hosting branch names match AWS convention: develop (dev), main (prod) — separate environments in ap-southeast-1

## Deviations from Plan

None - plan executed exactly as written.

## User Setup Completed (External Dashboards)

These actions were performed by the developer in external dashboards (Google Cloud Console, AWS Console):

- Google OAuth 2.0 Client created in Google Cloud Console with Cognito domain redirect URI
- GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET stored via `npx ampx sandbox secret set`
- Amplify Hosting app created connected to pickpacer_app repo with develop and main branches

## Verification Results

### Automated Checks (Task 2 final verification)

| Check | Result |
|-------|--------|
| `grep "paxers" amplify/ src/` | PASS — zero paxers references |
| `npx tsc --noEmit` | PASS — no type errors |
| amplify/auth/resource.ts has `externalProviders` | PASS |
| amplify/auth/resource.ts has `secret('GOOGLE_CLIENT_ID')` | PASS |
| amplify/auth/resource.ts has `secret('GOOGLE_CLIENT_SECRET')` | PASS |
| amplify/auth/resource.ts has `callbackUrls` as sibling of google | PASS |
| amplify_outputs.json has auth.oauth.identity_providers ['GOOGLE'] | PASS |
| amplify_outputs.json has 8 custom QueueUrls | PASS |
| amplify_outputs.json has 3 custom TopicArns | PASS |
| amplify_outputs.json has 4 custom BucketNames | PASS |

### Human Verification (Task 3 — user confirmed)

| Criterion | Status |
|-----------|--------|
| ampx sandbox running, amplify_outputs.json has auth + data + custom sections | User verified |
| Branch environments: develop and main in ap-southeast-1 | User verified via AWS Console |
| SQS queues: 16 queue URLs (8 source + 8 DLQs) | User verified via AWS CLI |
| S3 buckets: 4 buckets, Block public access = ON | User verified via AWS Console |
| Brand check: zero paxers references | Automated PASS |
| Cognito dual-provider: Google OAuth + email/password in Hosted UI | User verified via Hosted UI URL |
| SNS topics: 3 pickpacer topics | User verified via AWS CLI |
| EventBridge: pickpacer-scheduledTasksRule-dev exists | User verified via AWS Console |

## Issues Encountered

None — all AWS infrastructure verified by user in AWS Console.

## Known Stubs

None — all Phase 2 infrastructure is fully implemented and deployed.

## Auth Gates

**Task 1 was a human-action gate.** The following manual steps were required:
- Google OAuth 2.0 Client creation in Google Cloud Console (browser-based, requires authenticated session)
- Storing GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET via `npx ampx sandbox secret set`
- Amplify Hosting app creation in AWS Console (requires AWS Console access with permissions)

These were completed by the developer before the continuation agent ran.

## Next Phase Readiness

Phase 2 (Amplify Gen 2 Scaffold + Infrastructure) is COMPLETE. All requirements verified:
- INFRA-01: ampx sandbox runs without errors — VERIFIED
- INFRA-02: Dev and prod on separate branches in ap-southeast-1 — VERIFIED
- INFRA-03: 8 SQS queues with DLQs visible — VERIFIED
- INFRA-04: 4 S3 buckets, Block public access ON — VERIFIED
- INFRA-05: EventBridge rule with 30-minute schedule — VERIFIED
- INFRA-06: 3 SNS topics — VERIFIED
- AUTH-01: Cognito dual-provider (email/password + Google OAuth) — VERIFIED
- BRAND-01: Zero paxers references — VERIFIED

**Phase 3 (Lambda Layer + Data Schema) is unblocked.** amplify_outputs.json contains all resource identifiers needed for Lambda definitions and AppSync schema.

---
*Phase: 02-amplify-gen-2-scaffold-infrastructure / Plan 03*
*Completed: 2026-03-27*
