# Phase 3: Lambda Layer + Data Schema - Context

**Gathered:** 2026-03-27
**Status:** Ready for planning

<domain>
## Phase Boundary

Upgrade the shared Lambda layer to Node 24 and write the Amplify Gen 2 TypeScript schema for all RETAIN models — every downstream Lambda attaches the layer and every AppSync query resolves against the schema.

**Not in this phase:** Individual Lambda functions (Phase 4/5), data migration (Phase 6), frontend (Phase 7).

</domain>

<decisions>
## Implementation Decisions

### Node 24 Runtime
- **D-22:** All Lambdas target **Node 24** (LTS since October 2025). CLAUDE.md is the project spec and declares Node 24. REQUIREMENTS.md Phase 3 rows and all prior phase artifacts updated accordingly. Phase 3 scope unchanged — only runtime label updated from "Node 20" to "Node 24".

### Lambda Layer — Package Decisions
- **D-19:** Layer created as `lambda.LayerVersion` resource within existing `PickpacerInfraStack` — no separate stack. Layer ARN referenced directly within the same CDK stack scope. Same deploy/destroy lifecycle as queues/buckets/SNS already in that stack.
- **D-20:** Remove `aws-serverless-express` and `@nlbridge/express` from layer — both only referenced by excluded `aiChatSupportResolver`. No in-scope Lambda imports them. Confirmed safe to drop.
- **D-21:** `odoo-await` retained — confirmed production-critical for Odoo transaction logging and invoice sending in `emailProcessorFunction` (Phase 5) and `paymentSuccessHookFunction` (Phase 5). Node 24 compatibility verified: pure JavaScript (xmlrpc + uuid), no native bindings, `engines: ">=11.16"`. No action needed.
- **D-23:** `sharp` upgrade to `^0.33.x` with `--target=24.x` — confirmed hard blocker from AUDIT-01. Upgrade version and rebuild binary. `abort-controller` safe to remove (dead weight — native `AbortController` since Node 18+).
- **D-24:** `@flow-js/garmin-connect` — verified compatible with Node 24. Uses Node's built-in `crypto` module (NOT the deprecated npm `crypto` package). All dependencies (`axios`, `luxon`, `oauth-1.0a`) are pure JS. Include in layer as-is.

### Lambda Layer — Shared Helpers (LAYER-03)
- **D-25:** Shared helpers to implement in layer: S3 helper (`upload()`, `getPresignedUrl()`, `delete()`), DynamoDB wrapper (`get()`, `put()`, `query()`, `batchWrite()`), structured error factory, secrets cache helper. Scope confirmed — these four modules cover all LAYER-03 requirements.
- **D-26:** Helper test strategy — unit tests for shared helpers before any Lambda attaches the layer. LAYER-05 verification must produce proof (test output or sandbox invocation) before Phase 4/5 Lambdas depend on layer.

### Schema — Already Decided
- **D-06 (Phase 2):** 3 groups preserved — Admin, Organizers, Users. Group-based auth already in `defineAuth`. SCHEMA-03 applies these groups to admin-access models.
- **D-27:** Owner-based auth on all user-owned models (SCHEMA-02) — RunnerActivity, TrainingPlan, User profile, etc. Standard Amplify Gen 2 `allow.owner()` pattern.
- **D-28:** REMOVE models confirmed absent from Gen 2 schema (SCHEMA-06): 17 event/org/registration models from AUDIT-04. User model relation fields to those REMOVE models must be cleaned up (UserOrganizationEventJunction, UserOrganizationWithRoles, EventRegistrationOrder, RegistrantData, Payout if REMOVE).

### Schema — FLAG Models
- **D-29:** 6 FLAG models from AUDIT-04 deferred to Phase 3 planning. Activity, Form, Image, File, MockUpData, Payout — classified ambiguous. Downstream agents should proceed with RETAIN classification for planning and flag any issues during implementation.

### Schema — Organization
- **D-30:** Schema file organization — single `a.schema({})` in `amplify/data/resource.ts` (Claude's discretion). 36 RETAIN models fit in one file. Split only if file becomes unwieldy during implementation.

### AppSync JS Resolvers
- **D-31:** SCHEMA-05: JS resolvers replace all Gen 1 VTL pipeline functions. Mechanical replacement — VTL `request()`/`response()` pattern maps directly to JS equivalents. Any complex resolver logic (pipeline functions beyond simple CRUDL) should be flagged during Phase 3 implementation.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase 1 Audit Outputs
- `.planning/phases/01-pre-planning-audits/AUDIT-01-layer-packages.md` — All 20 layer packages assessed; sharp upgrade blocker, odoo-await verified, garmin-connect compatible, abort-controller dead weight
- `.planning/phases/01-pre-planning-audits/AUDIT-04-schema-models.md` — 36 RETAIN / 17 REMOVE / 6 FLAG models with relation impact
- `.planning/phases/01-pre-planning-audits/AUDIT-06-lambda-quality.md` — Per-Lambda risk ratings (all 16 in-scope Lambdas)

### Project-Level Specs
- `.planning/REQUIREMENTS.md` — LAYER-01 through LAYER-05, SCHEMA-01 through SCHEMA-06
- `.planning/ROADMAP.md` — Phase 3 goal and success criteria
- `.planning/PROJECT.md` — Constraints: Node 24, no public S3, presigned URLs only, ap-southeast-1

### Phase 2 Context
- `.planning/phases/02-amplify-gen-2-scaffold-infrastructure/02-CONTEXT.md` — `PickpacerInfraStack` structure, D-07 stack organization, Cognito groups (D-06/D-17)

### Source App
- `/home/lenovo/paxers_amplify_4/amplify/backend/function/paxersamplify4generalLambdaLayer/lib/nodejs/package.json` — Baseline package list for layer rebuild
- `/home/lenovo/paxers_amplify_4/amplify/backend/api/paxers/schema.graphql` — 2748-line source schema (AUDIT-04 reference)

### Amplify Gen 2
- `amplify/data/resource.ts` — Current placeholder schema (Todo model only) — must be replaced with full RETAIN schema

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `amplify/backend.ts` — Already has `PickpacerInfraStack` with CDK resources. Layer `lambda.LayerVersion` added here.
- `amplify/data/resource.ts` — Placeholder Todo schema. LAYER-03 shared helpers will be in `amplify/layer/` directory (TBD during planning).
- `amplify/auth/resource.ts` — `defineAuth` with 3 groups already configured (Admin, Organizers, Users).

### Integration Points
- Phase 3 layer → Phase 4/5 Lambdas: all 16 Lambdas attach `pickpacer-generalLayer-{env}` via `layers: [layerArn]` in `defineFunction`
- Phase 3 schema → Phase 4 AppSync queries: RETAIN models must be in AppSync API before pipeline Lambdas can write data
- `amplify_outputs.json` (from Phase 2 sandbox) — needed for `ampx sandbox` to pick up schema changes

</code_context>

<specifics>
## Specific Ideas

- `odoo-await` uses XML-RPC over HTTP — protocol unchanged in Node 24. Safe.
- `@flow-js/garmin-connect` OAuth 1.0a uses built-in `crypto.createHmac` — Node 24 compatible.
- `moment`/`moment-timezone` retained (deprecated) per D-09 — logic freeze applies, no date logic changes.
- `node-fetch` v2 retained — CJS module compatible with Node 24, native fetch available but coexist is fine.

</specifics>

<deferred>
## Deferred Ideas

### FLAG Model Classification
- **Activity, Form, Image, File, MockUpData, Payout** — 6 FLAG models from AUDIT-04 need final classification before SCHEMA-01 is considered complete. Plan should flag these and defer final classification to Phase 3 execution if developer cannot confirm before planning.

### Schema — VTL Resolver Audit
- Not all VTL resolvers may be simple CRUDL. Phase 3 implementation should audit VTL resolver files in `/home/lenovo/paxers_amplify_4/amplify/backend/api/paxers/resolvers/` before marking SCHEMA-05 complete. Complex pipeline resolvers may need custom JS resolver logic beyond the standard `request()`/`response()` pattern.

</deferred>

---

*Phase: 03-lambda-layer-data-schema*
*Context gathered: 2026-03-27*
