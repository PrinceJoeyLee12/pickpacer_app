---
phase: 04-training-plan-pipeline-gating
plan: "04-02"
subsystem: infra
tags: [lambda, node24, sns, ses, movider, aws-sdk-v3, typescript]

# Dependency graph
requires:
  - phase: 04-01
    provides: SNS topics pickpacer-smsNotification-{env} and pickpacer-emailNotification-{env} already provisioned
provides:
  - processSendingSMS Lambda (Node 24, SNS-triggered, Movider API)
  - emailProcessorFunction Lambda (Node 24, SNS-triggered, SES SendEmailCommand)
  - Movider SMS helper with Secrets Manager key fetch
  - SES email helper with markdown-to-HTML renderer
  - invoicingSending.ts with odoo-await preserved per D-21
affects:
  - 04-03 (SNS subscription wiring in backend.ts)
  - Phase 05 (notification pipeline integration)

# Tech tracking
tech-stack:
  added:
    - @aws-sdk/client-ses (layer)
    - @aws-sdk/client-sns (layer)
    - @aws-sdk/client-sqs (layer)
  patterns:
    - SNS envelope parsing with {ctx, type, data, timestamp} format
    - defineFunction with Node 24 runtime + layer ARN attachment
    - getSecret() from layer secretsCache for Secrets Manager access

key-files:
  created:
    - amplify/functions/processSendingSMS/resource.ts
    - amplify/functions/processSendingSMS/handler.ts
    - amplify/functions/processSendingSMS/src/movidersHelper.ts
    - amplify/functions/emailProcessorFunction/resource.ts
    - amplify/functions/emailProcessorFunction/handler.ts
    - amplify/functions/emailProcessorFunction/src/emailHelper.ts
    - amplify/functions/emailProcessorFunction/src/invoicingSending.ts
  modified:
    - amplify/layer/package.json (added AWS SDK v3 clients)

key-decisions:
  - "Used X-Movider-APIKey header for Movider auth (plan spec) vs form-urlencoded api_key in source — followed plan spec"
  - "SES SendEmailCommand used instead of source's sendRawEmail (simpler HTML email flow)"
  - "invoicingSending.ts converted from require() CommonJS to import ESM — no logic changes per D-21"
  - "Layer package.json extended with @aws-sdk/client-ses, @aws-sdk/client-sns, @aws-sdk/client-sqs (Rule 3 auto-fix)"
  - "@aws-sdk/client-ses not in layer — blocking issue for email Lambda, added at ^3.1018.0"

patterns-established:
  - "defineFunction + layer ARN + backend.outputs.custom pattern for SNS-triggered Lambdas"
  - "SNS record parsing: record.EventSource === 'aws:sns' (capital E) for SNS, lowercase for SQS"
  - "getSecret() from /opt/secretsCache for Secrets Manager access in Lambda"

requirements-completed: [NOTIF-01, NOTIF-02]

# Metrics
duration: 12min
completed: 2026-03-27
---

# Phase 04 Plan 02: Notification Lambdas (processSendingSMS, emailProcessorFunction) Summary

**Migrated processSendingSMS and emailProcessorFunction Lambdas to Node 24 TypeScript with AWS SDK v3 — both SNS-triggered, using Secrets Manager for credentials and preserving odoo-await exactly per D-21**

## Performance

- **Duration:** 12 min
- **Started:** 2026-03-27T07:44:05Z
- **Completed:** 2026-03-27T07:56:00Z
- **Tasks:** 2
- **Files modified:** 8 (3 SMS Lambda, 4 email Lambda, 1 layer package.json)

## Accomplishments

- processSendingSMS Lambda parses SNS envelope and dispatches by type (SEASON_PLAN_GENERATED, TRAINING_PLAN_WEEK_GENERATED)
- Movider API called via native fetch with X-Movider-APIKey header — API key from Secrets Manager via layer getSecret()
- emailProcessorFunction Lambda handles both SNS (capital E) and SQS (lowercase e) EventSource records
- SES SendEmailCommand (SDK v3) used for season plan emails — buildMailBody() renders runnerOverview markdown to styled HTML
- invoicingSending.ts preserves odoo-await invoice logging exactly as source (D-21)
- Layer extended with @aws-sdk/client-ses, @aws-sdk/client-sns, @aws-sdk/client-sqs at ^3.1018.0

## Task Commits

Each task was committed atomically:

1. **Task 1: processSendingSMS Lambda (Node 24 TS, SNS-triggered)** - `5f1e405` (feat)
2. **Task 2: emailProcessorFunction Lambda (Node 24 TS, SNS-triggered, SES)** - `aaaf462` (feat)
3. **Layer package.json: add AWS SDK v3 clients** - `a40546b` (chore)

## Files Created/Modified

- `amplify/functions/processSendingSMS/resource.ts` - defineFunction with Node 24 runtime + generalLayer + SMS_TOPIC_ARN env
- `amplify/functions/processSendingSMS/handler.ts` - SNS event handler, parseRecord(), dispatch by type, getSecret() for API key
- `amplify/functions/processSendingSMS/src/movidersHelper.ts` - sendSMSViaMovider() with X-Movider-APIKey header + form-urlencoded body
- `amplify/functions/emailProcessorFunction/resource.ts` - defineFunction with Node 24 runtime + generalLayer + EMAIL_TOPIC_ARN env
- `amplify/functions/emailProcessorFunction/handler.ts` - SNS/SQS record parser, sendSeasonPlanGeneratedEmail() via emailHelper
- `amplify/functions/emailProcessorFunction/src/emailHelper.ts` - sendEmailViaSES() with SendEmailCommand, buildMailBody() markdown renderer
- `amplify/functions/emailProcessorFunction/src/invoicingSending.ts` - odoo-await invoice logging preserved exactly (D-21)
- `amplify/layer/package.json` - added @aws-sdk/client-ses, @aws-sdk/client-sns, @aws-sdk/client-sqs at ^3.1018.0

## Decisions Made

- Used X-Movider-APIKey header for Movider auth (plan spec) vs form-urlencoded api_key in source — plan takes precedence
- SES SendEmailCommand used instead of source's sendRawEmail (simpler HTML email flow, no MIME construction needed)
- invoicingSending.ts converted from require() CommonJS to import ESM — no logic changes, preserved exactly per D-21
- Layer package.json extended with AWS SDK v3 clients — @aws-sdk/client-ses was missing and blocking (Rule 3)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Added missing @aws-sdk/client-ses to layer package.json**
- **Found during:** Task 2 (emailProcessorFunction implementation)
- **Issue:** emailProcessorFunction uses SendEmailCommand from @aws-sdk/client-ses, but this package was not in layer package.json. TypeScript import would fail at deployment.
- **Fix:** Added @aws-sdk/client-ses, @aws-sdk/client-sns, @aws-sdk/client-sqs at ^3.1018.0 (matching existing layer SDK versions). Ran npm install in layer directory.
- **Files modified:** amplify/layer/package.json
- **Verification:** npm install succeeded, TypeScript resolves @aws-sdk/client-ses
- **Committed in:** a40546b (chore commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Auto-fix necessary — Lambda cannot send emails without AWS SDK v3 SES client. No scope creep.

## Issues Encountered

- `/opt/` path imports (secretsCache, utils/logger, constants) not resolvable by TypeScript at compile time — consistent with pre-existing generateTrainingPlan function pattern. These resolve at Lambda runtime when layer is attached.
- `../../../backend` import in resource.ts not resolvable by TypeScript — consistent with pre-existing generateTrainingPlan/resource.ts pattern. Amplify Gen 2 handles this at synth time.

## Next Phase Readiness

- Both Lambdas defined with defineFunction, ready for SNS subscription wiring (Plan 04-03)
- SNS_TOPIC_ARN and EMAIL_TOPIC_ARN env vars already reference backend.outputs.custom topic ARNs
- Movider API key secret `pickpacer/moviders/api-key` must be stored in AWS Secrets Manager before deployment
- NO_REPLY_EMAIL env var in emailProcessorFunction should be updated post-verification with production sender address

---
*Phase: 04-training-plan-pipeline-gating / plan 04-02*
*Completed: 2026-03-27*
