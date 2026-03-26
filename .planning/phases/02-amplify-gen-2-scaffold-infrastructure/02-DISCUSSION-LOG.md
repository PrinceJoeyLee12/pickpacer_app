# Phase 2: Amplify Gen 2 Scaffold + Infrastructure - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-03-26
**Phase:** 02-amplify-gen-2-scaffold-infrastructure
**Areas discussed:** Frontend scaffold scope, Cognito password policy, CDK stack organization, New queue types

---

## Frontend Scaffold Scope

| Option | Description | Selected |
|--------|-------------|----------|
| Full scaffold | Copy material-kit-react template, install all deps, routing, Redux, Amplify.configure() | |
| Minimal skeleton | Vite + Amplify.configure() + placeholder route only | ✓ |
| Amplify-only | Just amplify/ directory, no frontend src/ | |

**Q2 (follow-up) — What should exist by end of Phase 2?**

| Option | Description | Selected |
|--------|-------------|----------|
| Vite init + Amplify.configure | npm create vite (react-ts), aws-amplify v6, Amplify.configure(), single route | ✓ |
| Vite init only | Just Vite project, Amplify wired in Phase 3 | |
| No frontend | Pure backend/infra in Phase 2 | |

**User's choice:** Minimal skeleton — Vite (react-ts) + aws-amplify v6 + Amplify.configure() with amplify_outputs.json + single placeholder route.
**Notes:** No template copy, no Redux, no folder structure in Phase 2. Phase 7 handles full frontend setup.

---

## Cognito Password Policy

| Option | Description | Selected |
|--------|-------------|----------|
| Strong policy now | Upper + lower + number + symbol from day 1 | |
| Keep weak policy, harden Phase 10 | Mirror source pool (min 8, no char requirements) | ✓ |
| Strong but skip symbols | Upper + lower + number, no symbol | |

**User's choice:** Keep weak policy — mirror source pool exactly. Harden in Phase 10.
**Notes:** User also mentioned wanting Google authentication (social login) and data provisioning. Both noted as deferred — Google auth is a new capability not in v1 scope; data provisioning for dev belongs in Phase 6.

---

## CDK Stack Organization

| Option | Description | Selected |
|--------|-------------|----------|
| Single infra stack | One PickpacerInfraStack containing all resources | ✓ |
| Two stacks: messaging + storage | MessagingStack (SQS + SNS + EventBridge) + StorageStack (S3) | |
| One stack per INFRA item | Maximum isolation, most boilerplate | |

**User's choice:** Single infra stack — all SQS queues, DLQs, SNS topics, S3 buckets, EventBridge rule in one `PickpacerInfraStack`.
**Notes:** Simpler for a solo developer. Easy ARN cross-references within the same stack.

---

## New Queue Types

| Option | Description | Selected |
|--------|-------------|----------|
| Accept AUDIT-03 recommendations | trainingPlan=FIFO, scheduledTasks=Standard, wearableSync=Standard | ✓ |
| All FIFO | Uniform FIFO across all queues | |
| All Standard | Simplest option, trainingPlan loses ordering guarantee | |

**User's choice:** Accept AUDIT-03 recommendations.
**Notes:** FIFO for trainingPlan (per-user ordering in AI pipeline), Standard for scheduledTasks and wearableSync (both idempotent).

---

## Claude's Discretion

- S3 CORS header values (AllowedHeaders, MaxAge, AllowedMethods)
- SSE-KMS key selection for training-plans bucket
- CDK L2 construct choices

## Deferred Ideas

- Google authentication — new capability, note for v2 milestone
- Data provisioning for Google auth — tied to Google auth feature; general seed data belongs in Phase 6
- Strong Cognito password policy — deferred to Phase 10 (tracked in SCHEMA-04, SEC-07)
