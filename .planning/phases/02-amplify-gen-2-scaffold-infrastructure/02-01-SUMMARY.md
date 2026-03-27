---
phase: 02-amplify-gen-2-scaffold-infrastructure
plan: "01"
subsystem: infra
tags: [amplify-gen2, vite, react-ts, cognito, appsync, aws-cdk]

# Dependency graph
requires:
  - phase: 01-pre-planning-audits
    provides: Audit docs (AUDIT-02 through AUDIT-10) confirming Cognito config, queue inventory, brand requirements
provides:
  - Running Amplify Gen 2 sandbox with real amplify_outputs.json
  - Cognito User Pool with email auth and 3 groups (Admin, Organizers, Users)
  - AppSync API with placeholder Todo model
  - Password policy override (min 8 chars, no character requirements) per D-03
  - CDK bootstrap in ap-southeast-1
affects:
  - Phase 02-02 (CDK infra stack with SQS/SNS/S3/EventBridge)
  - Phase 02-03 (Google OAuth integration after Cognito domain known)
  - Phase 03 (full schema migration)
  - Phase 04 (Lambda function definitions)

# Tech tracking
tech-stack:
  added: [aws-amplify@6.16.3, @aws-amplify/backend@~1.21.1, @aws-amplify/backend-cli@^1.8.2, vite@^8.0.1, typescript@~5.9.3]
  patterns: [Amplify Gen 2 code-first IaC, esbuild-based TypeScript, CDK bootstrap, ampx sandbox]

key-files:
  created:
    - amplify/backend.ts - defineBackend entry point with password policy override
    - amplify/auth/resource.ts - Cognito User Pool with email + groups
    - amplify/data/resource.ts - Placeholder AppSync schema (Phase 3 replaces)
    - amplify/package.json - { "type": "module" } for ESM
    - amplify/tsconfig.json - ES2022 + paths for $amplify/*
    - amplify_outputs.json - Real AWS resource references (committed)
  modified:
    - src/main.tsx - Added Amplify.configure(outputs)
    - src/App.tsx - Minimal Pickpacer placeholder
    - .gitignore - Added .amplify/, ensured amplify_outputs.json NOT gitignored

key-decisions:
  - "D-01: Minimal skeleton only - no Minimal UI template in Phase 2, deferred to Phase 7"
  - "D-03: Password policy mirrors source (min 8, no character requirements) - strong policy deferred to Phase 10"
  - "D-05: MFA OFF, unauthenticated identities allowed - matching source Cognito pool"
  - "D-06: 3 groups preserved (Admin, Organizers, Users) - matching source pool"
  - "Pitfall 2 resolved: Email-only auth in initial sandbox, Google OAuth added in Plan 03 after Cognito domain is known"
  - "AWS_REGION=ap-southeast-1 passed to ampx sandbox (not default in shell)"

patterns-established:
  - "Pattern: amplify_outputs.json is committed to repo (not gitignored) - downstream phases reference it"
  - "Pattern: CDK bootstrap via `npx cdk bootstrap aws://account/region` before first sandbox deploy"
  - "Pattern: defineBackend + cfnUserPool escape hatch for password policy override"

requirements-completed: [INFRA-01, BRAND-01]

# Metrics
duration: 28min
completed: 2026-03-27
---

# Phase 02 Plan 01: Amplify Gen 2 Scaffold Infrastructure Summary

**Amplify Gen 2 sandbox deployed in ap-southeast-1 with Cognito User Pool (email + 3 groups) and AppSync API with real amplify_outputs.json committed**

## Performance

- **Duration:** 28 min
- **Started:** 2026-03-27T04:04:23Z
- **Completed:** 2026-03-27T04:32:00Z
- **Tasks:** 2
- **Files modified:** 23 files (15 created in Task 1, 8 created in Task 2)

## Accomplishments

- Vite React-TS project scaffolded with Amplify Gen 2 dependencies installed
- Amplify Gen 2 sandbox deployed to ap-southeast-1 (Cognito User Pool + AppSync API)
- amplify_outputs.json committed with real AWS resource ARNs (user_pool_id, AppSync endpoint)
- Cognito User Pool configured with email login, 3 groups (Admin, Organizers, Users), weak password policy
- CDK bootstrapped in ap-southeast-1 for first-time use
- Zero "paxers" references in codebase (BRAND-01 enforced)
- TypeScript compiles clean across both src/ and amplify/ directories

## Task Commits

Each task was committed atomically:

1. **Task 1: Create Vite React-TS project and install all dependencies** - `809cecf` (feat)
2. **Task 2: Scaffold Amplify Gen 2 backend and run first sandbox deployment** - `2c58bcd` (feat)

## Files Created/Modified

- `amplify/backend.ts` - defineBackend with auth + data, password policy override (cfnUserPool escape hatch)
- `amplify/auth/resource.ts` - defineAuth with email login and 3 groups
- `amplify/data/resource.ts` - Minimal placeholder Todo model (Phase 3 replaces with full schema)
- `amplify/package.json` - { "type": "module" } for ESM support
- `amplify/tsconfig.json` - ES2022, bundler moduleResolution, $amplify/* path alias
- `amplify_outputs.json` - Generated sandbox outputs with real Cognito pool ID, AppSync endpoint, region ap-southeast-1
- `src/main.tsx` - React entry point with Amplify.configure(outputs)
- `src/App.tsx` - Minimal Pickpacer h1 placeholder
- `.gitignore` - Added .amplify/, amplify_outputs.json NOT gitignored

## Decisions Made

- Email-only auth for initial sandbox; Google OAuth deferred to Plan 02-03 (chicken-and-egg: Cognito domain needed for Google Cloud Console redirect URI)
- CDK bootstrap required before first `ampx sandbox` in ap-southeast-1 (AWS_REGION env var passed explicitly)
- D-03 password policy override applied via CFN escape hatch (Amplify Gen 2 default requires upper+lower+number+symbol, but source pool has no character requirements)

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- **Vite scaffold into non-empty directory:** Vite refused to scaffold into `.` (non-empty). Used temp directory approach: `npm create vite@latest /tmp/pickpacer-init` then copy files, skipping CLAUDE.md and .planning/.
- **npm ENOTEMPTY on install:** Background npm install left stale zod directory. Cleaned `node_modules/.zod*` and retried successfully.
- **ampx sandbox missing AWS region:** Sandbox requires explicit AWS region. Fixed with `AWS_REGION=ap-southeast-1 npx ampx sandbox`.
- **CDK not bootstrapped:** First-time CDK use in ap-southeast-1 required `npx cdk bootstrap aws://865210472758/ap-southeast-1` before sandbox deployment.
- **amplify/cli-inputs.json missing:** Not an issue - defineAuth in Gen 2 uses TypeScript, not CLI JSON inputs.

## Next Phase Readiness

- amplify_outputs.json committed - Phase 02-02 (CDK infra stack) can reference real Cognito pool ID and AppSync endpoint
- Cognito domain auto-generated by sandbox - Plan 02-03 can now register Google OAuth redirect URI in Google Cloud Console
- CDK bootstrapped - ready for SQS/SNS/S3/EventBridge provisioning in Plan 02-02

---
*Phase: 02-amplify-gen-2-scaffold-infrastructure / Plan 01*
*Completed: 2026-03-27*
