# Pickpacer

## What This Is

Pickpacer is an AI-powered training plan generator for runners. It migrates the existing `paxers_amplify_4` production app into a new repository with Amplify Gen 2, Node 24 Lambdas, a Capacitor mobile build, and a refreshed UI — preserving all business logic exactly. The app generates personalized weekly and season training plans via Amazon Bedrock, displays them on a custom calendar, and syncs with wearables (Garmin, COROS, Strava).

## Core Value

A runner can generate an AI-powered training plan and view it on their calendar — this flow must work end-to-end before anything else ships.

## Requirements

### Validated

- ✓ AI training plan generation via `generateTrainingPlan` → SQS → `aiProcessorHandler` → `aiBatchResultProcessor` — existing in paxers_amplify_4
- ✓ Custom calendar with master (locked) and slave (editable) activity display — existing
- ✓ User profile and calculator — existing
- ✓ Wearable integrations: Garmin, COROS, Strava — existing
- ✓ Payment processing via PayMongo — existing
- ✓ SMS + email notifications — existing
- ✓ Promo codes — existing
- ✓ Subscription management — existing
- ✓ Bug reporting page — existing
- ✓ Lambda layer: Node 24, sharp ^0.33.x, 4 helper modules (S3/DynamoDB/errorFactory/secretsCache), 18 passing tests (Phase 3)

### Active

- [ ] Migrate repo to `pickpacer` — Vite + React TS + Minimal UI Free TypeScript
- [ ] Amplify Gen 2 setup: Auth, Data schema, Storage, two environments (dev/prod)
- [ ] Lambda layer upgrade: audit all packages, replace deprecated/incompatible ones, Node 24
- [ ] DynamoDB data migration: in-scope tables only, paginated scan → transform → batch write
- [ ] Cognito user migration: export → reimport → force password reset → remap owner references
- [ ] S3 asset migration: old bucket → `pickpacer-assets-{env}`, preserve per-user folder structure
- [ ] Custom Calendar page: full migration with master/slave rendering, subscription state, activity interactions
- [ ] Training plan generation flow: GenerateWeekPlanModal + NextWeekPlanModal + all downstream Lambdas
- [ ] User profile page + calculator: full migration, zero logic changes
- [ ] Bug reporting page: full migration as-is
- [ ] Settings page: full migration
- [ ] All 16 in-scope Lambdas migrated to Node 24 TypeScript with quality rules applied
- [ ] SQS/SNS architecture: all 6 flows documented and provisioned with DLQs
- [ ] S3 buckets: 4 buckets provisioned, presigned-URL-only access, no public access
- [ ] Wearable integrations migrated: Garmin + COROS + Strava, shared OAuth base in layer
- [ ] Payment webhooks migrated: PayMongo signature validation added
- [ ] Mobile build: Capacitor iOS + Android, conflict matrix resolved
- [ ] Security hardening: field-level auth, IAM least privilege, secrets in Secrets Manager
- [ ] All `paxers` branding replaced with `pickpacer` everywhere
- [x] Pre-planning deliverables produced before any code: Lambda layer audit, custom services audit, SQS/SNS inventory, schema model status table, web/mobile conflict matrix, per-Lambda quality assessment — *Validated in Phase 01: pre-planning-audits*

### Out of Scope

- Events page — permanently excluded per project spec
- Event organization pages — permanently excluded
- Event hosting / portal pages — permanently excluded
- Race registration flows — permanently excluded
- Organization management — permanently excluded
- Lambdas: `aiChatSupportResolver`, `eventPortalResolver`, `garminWorkoutPushResolver`, `organizationResolver`, `preRegistrationCheckoutFunction`, `racebibManipulatorFunction`, `registrationCartResolver`, `registrationFunction`, `updateCategorySlotInventoryFunction` — all excluded
- DynamoDB tables for organizations, events, registration, race bibs, event portals — do not migrate
- Amplify Gen 2 AI Kit live implementation (Phase 12 is placeholder only) — deferred to future milestone
- Rebuilding business logic — this is migration only, logic is frozen

## Context

**Source app:** `/home/lenovo/paxers_amplify_4/` — React (JavaScript), Amplify Gen 1, Node 14/16 Lambdas, DynamoDB, AppSync, Cognito. Currently live with 100–1,000 active users.

**UI template:** `/home/lenovo/material-kit-react/` — Minimal UI Free TypeScript. Must study before designing any component.

**Target runtime:** Node 24 for all Lambdas. Amazon Bedrock AI: primary `global.claude-sonnet-4-6`, fallback `global.claude-sonnet-4-5`. Region: `ap-southeast-1` (Singapore).

**Migration philosophy:** Business logic is frozen. The only permitted changes are: package/runtime upgrades, Amplify Gen 1 → Gen 2 patterns, UI layer enhancement, branding change `paxers` → `pickpacer`. If uncertain whether a simplification is safe, keep the original logic.

**Training plan flow (sacred):** `generateTrainingPlan` Lambda builds an AI prompt (season plan if from GenerateWeekPlanModal, week plan if from NextWeekPlanModal) → sends to SQS → `aiProcessorHandler` calls Bedrock → `aiBatchResultProcessor` creates master + slave activities + sends notifications. This pipeline is the core of the app.

**Master vs slave activities:** Master = AI-generated, locked (user cannot edit/delete). Slave = AI-generated alongside master, user can edit or swap. `aiBatchResultProcessor` is the sole creator of both. Calendar renders them differently.

**Season vs week plan:** Different prompts, different Lambda paths. Season plan: first week created, then `generateTrainingPlan` called again for subsequent weeks. Week plan: single week only.

**Timeline:** 1-month hard deadline. Solo developer + Claude.

**Pre-planning deliverables required:** Six audit/analysis documents must be produced before any code — Lambda layer package audit, custom services audit, SQS/SNS inventory, schema model status table, web/mobile conflict matrix, per-Lambda quality assessment.

## Constraints

- **Timeline**: 1 month, hard deadline — phases must be tightly scoped and parallelized where possible
- **Solo**: One developer — phases must be sequenced to avoid blocking dependencies
- **Live users**: 100–1,000 active users on production — data migration must be scripted, validated, and reversible; downtime window must be planned
- **Logic freeze**: Zero business logic changes — if a change is needed for a technical reason, document it explicitly and confirm before implementing
- **Node 24**: All Lambdas must run on Node 24 — verify every package in the layer is compatible before migration starts
- **No public S3**: All file access via presigned URLs only — no exceptions
- **Secrets**: Nothing hardcoded — all credentials go to AWS Secrets Manager or SSM before any Lambda is deployed
- **Resources manual**: All AWS resources created manually (not via Amplify auto-provisioning) — document each before creating
- **Region**: ap-southeast-1 only — no cross-region calls

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Migrate, not rebuild | 100–1k live users, 1-month deadline, frozen logic | — Pending |
| Amplify Gen 2 | Next-gen Amplify with TypeScript-first schema, better DX | — Pending |
| Vite + React TS | Faster builds, TypeScript parity with Amplify Gen 2 | — Pending |
| Capacitor JS for mobile | Existing investment, wraps web app for iOS + Android | — Pending |
| Amazon Bedrock (Sonnet 4.6 → 4.5 fallback) | AI training plan generation, same region, IAM auth | — Pending |
| SQS-backed async processing | Decouples Lambda invocations, handles Bedrock latency, DLQ safety | — Pending |
| Presigned URLs only for S3 | No public bucket access, security requirement | — Pending |
| Lambda layer for shared helpers | Reduces duplication across 16 Lambdas, single upgrade point | — Pending |
| PayMongo for payments | Existing provider, working integration — migrate only | — Pending |
| Pre-planning deliverables before code | Six audits ensure no surprises mid-migration | ✓ Complete — 10 audit docs produced (AUDIT-01 through AUDIT-10) |

---

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd:transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd:complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-03-26 — Phase 01 complete (pre-planning-audits: 10 audit docs, all phases unblocked)*
