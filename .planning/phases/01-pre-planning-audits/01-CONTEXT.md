# Phase 1: Pre-Planning Audits - Context

**Gathered:** 2026-03-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Produce six audit documents that give the developer zero blind spots before writing a single line of migration code. All six audits are analysis-only deliverables — no code is written in this phase. The audits feed directly into every downstream phase: AUDIT-01/02 feeds Phase 3 (layer), AUDIT-03 feeds Phase 2 (infrastructure), AUDIT-04 feeds Phase 3 (schema), AUDIT-05 feeds Phase 9 (mobile), AUDIT-06 feeds Phases 3-5 (Lambda migration).

</domain>

<decisions>
## Implementation Decisions

### Audit Document Format
- **D-01:** 6 separate markdown files — one file per audit (AUDIT-01-layer-packages.md, AUDIT-02-custom-services.md, AUDIT-03-sqs-sns-inventory.md, AUDIT-04-schema-models.md, AUDIT-05-web-mobile-conflicts.md, AUDIT-06-lambda-quality.md)
- **D-02:** All audit files stored in `.planning/phases/01-pre-planning-audits/` alongside other phase artifacts
- **D-03:** Format: structured markdown tables with a brief prose summary paragraph at the top of each file highlighting the riskiest items. Easy to scan, easy to grep, easy to link from downstream phases.

### Lambda Quality Assessment (AUDIT-06)
- **D-04:** Flags **migration blockers only** — things that will break on Node 20 / AWS SDK v3: `require('aws-sdk')` imports, `--target=10.15.0` install scripts, Node 14-specific APIs. Does NOT flag style, naming, or other patterns.
- **D-05:** Issues are described in text only — no code snippets. The planner and executor produce code in Phases 3-5. Audit focuses on cataloguing.
- **D-06:** "Logic change risk" rating = **Node 20 runtime risk** (Low / Medium / High). Reflects how likely the Lambda is to have runtime issues after migration, based on package dependencies, async patterns, and SDK usage.

### Layer Package Audit (AUDIT-01)
- **D-07:** Suspicious or unknown packages (e.g., `odoo-await`, `@nlbridge/express`, `aws-serverless-express`) get **FLAG status with a verification note** ("verify if used before migrating"). Developer confirms during the audit pass. Nothing is dropped without explicit confirmation.
- **D-08:** **Every package** in the layer gets a Node 20 compatibility row — no packages left unassessed. Columns: Package | Current Version | Node 20 Status (Compatible / Verify / Replace) | Notes
- **D-09:** `moment` and `moment-timezone` — leave as-is, flagged for v2. Functional on Node 20 and migrating to `dayjs` would touch Lambda date logic (logic freeze applies). Note in AUDIT-01 as "deprecated but retained for v1."

### Schema Model Classification (AUDIT-04)
- **D-10:** Ambiguous `@model` types — `Activity`, `Form`, `Image`, `File` — receive **FLAG** status in AUDIT-04 with a note on what to verify (which Lambdas reference them, whether they appear in event-scope or runner-scope context). Final classification deferred to Phase 3 schema rewrite after source code inspection.
- **D-11:** AUDIT-04 covers **@model types only** (30 total). Embedded/nested types (e.g., `GarminActivity`, `TrainingPlanWeek`, `PhasesBreakdown`) follow their parent @model — they are not individually classified.
- **D-12:** "Relation impact" for REMOVE models = **direct relations only**, one level deep. List which other @model types reference this model via `@hasMany` / `@belongsTo`. Enough for Phase 3 to know what breaks without tracing the full event/org dependency tree.

### Claude's Discretion
- AUDIT-02 custom services: document every resource under `/amplify/backend/` (api, custom, function, messaging, queue, storage, types) — Claude determines the appropriate table columns based on resource type (CloudFormation stacks vs Lambda functions vs queues are different shapes of data)
- AUDIT-03 SQS/SNS inventory: source queue configs are in `/amplify/backend/queue/` and `/amplify/backend/custom/` — Claude reads the CloudFormation templates to extract queue/topic parameters
- AUDIT-05 web/mobile conflict matrix: the 7 conflict areas are defined in REQUIREMENTS.md (AUDIT-05 row) — Claude determines which are high/medium/low risk

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Source App — Lambda Layer
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/paxersamplify4generalLambdaLayer/lib/nodejs/package.json` — Baseline package list for AUDIT-01. Every package in this file must appear in the audit table.

### Source App — GraphQL Schema
- `/home/lenovo/paxers_amplify_4/amplify/backend/api/paxers/schema.graphql` — 2748-line source schema for AUDIT-04. 30 @model types total.

### Source App — Backend Resources
- `/home/lenovo/paxers_amplify_4/amplify/backend/` — Root of all Gen 1 custom resources for AUDIT-02: api/, auth/, custom/ (SNS), function/ (25 Lambdas), messaging/, queue/ (6 SQS queues), storage/

### Source App — Lambda Functions
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/` — 25 Lambda directories for AUDIT-06. In-scope Lambdas only (16); excluded Lambdas listed in REQUIREMENTS.md Out of Scope.

### Planning Artifacts
- `.planning/REQUIREMENTS.md` — AUDIT-01 through AUDIT-06 rows define what each audit must contain. AUDIT-05 lists the 7 conflict areas explicitly.
- `.planning/PROJECT.md` — Out of Scope section lists the 9 excluded Lambdas and excluded DynamoDB tables. Use this as the REMOVE baseline for AUDIT-04 and AUDIT-06 scoping.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- None yet — `pickpacer_app` is a new repo with no source files. All audit work reads from the source app at `/home/lenovo/paxers_amplify_4/`.

### Established Patterns
- Source app uses Gen 1 CloudFormation templates for SQS (`/amplify/backend/queue/*/`) — AUDIT-03 reads these directly
- Source app has VTL resolvers in `/amplify/backend/api/paxers/resolvers/` — AUDIT-02 must document these
- Lambda layer `package.json` uses `--target=10.15.0` in the `sharp` install script — this is a known Node 20 blocker (AUDIT-01 + AUDIT-06 both touch this)

### Integration Points
- AUDIT-01 output directly gates Phase 3 (LAYER-01/02 cannot start until every package has a Node 20 verdict)
- AUDIT-04 output directly gates Phase 3 (SCHEMA-01 cannot start without the RETAIN/REMOVE/FLAG table)
- AUDIT-05 output directly gates Phase 9 (MOBILE-01-08 all reference the conflict matrix)
- AUDIT-06 output informs Phase 3-5 execution order (high-risk Lambdas should be migrated and tested before low-risk ones)

</code_context>

<specifics>
## Specific Ideas

- The `odoo-await` package is an Odoo ERP client — extremely unlikely to be needed by a running/training app. AUDIT-01 should flag this immediately for developer verification. If confirmed unused, it should be dropped before the layer is rebuilt.
- `aws-serverless-express` wraps a Lambda as an Express app — this is an unusual pattern. If any Lambda uses this, AUDIT-06 should note it as a potential complexity factor for Node 20 migration.
- `abort-controller` is a polyfill for `AbortController` — this was needed in Node 14 but is natively available in Node 18+. On Node 20, this package is dead weight and should be removed (no logic impact — it's a polyfill).
- The schema has a `runnersActivitySNS` custom resource under `/amplify/backend/custom/` — AUDIT-02 should document this alongside `emailSNS` and `notification`.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 01-pre-planning-audits*
*Context gathered: 2026-03-25*
