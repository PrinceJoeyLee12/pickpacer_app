# Phase 2: Amplify Gen 2 Scaffold + Infrastructure - Context

**Gathered:** 2026-03-26
**Status:** Ready for planning

<domain>
## Phase Boundary

Initialize the `pickpacer_app` repo with a running Amplify Gen 2 sandbox and provision all AWS infrastructure via a single CDK custom stack — so every downstream Lambda, frontend, and data migration phase has real AWS resource names to reference. This phase produces a functional sandbox endpoint, the complete CDK-provisioned infrastructure (SQS queues, DLQs, SNS topics, S3 buckets, EventBridge rule), and a minimal Vite frontend skeleton that confirms the frontend connects to the backend.

**Not in this phase:** Full frontend template setup (Phase 7), Lambda layer (Phase 3), data schema (Phase 3), data migration (Phase 6), security hardening (Phase 10).

</domain>

<decisions>
## Implementation Decisions

### Frontend Scaffold
- **D-01:** Minimal skeleton only — `npm create vite` (react-ts), install `aws-amplify` v6, add `Amplify.configure()` with `amplify_outputs.json`, single placeholder route rendering "Pickpacer" text. This confirms the sandbox connects to the frontend without bloating Phase 2 scope.
- **D-02:** No Minimal UI template copy in Phase 2. No Redux store setup. No folder structure. Phase 7 handles all of that when calendar and profile pages are built. **Redux Toolkit (modern `@reduxjs/toolkit` with `createSlice`/`createAsyncThunk`) confirmed for Phase 7 — use RTK, not legacy `redux` + `react-redux` patterns.**

### Cognito User Pool
- **D-03:** New pool mirrors source pool policy: minimum 8 characters, **no character class requirements** (no upper/lower/number/symbol enforcement). This avoids breaking the migration window — existing users are unaffected, new registrations match current expectations.
- **D-04:** Strong password policy (SCHEMA-04/SEC-07) is **deferred to Phase 10** (Security Hardening). Not applied in Phase 2.
- **D-05:** MFA stays OFF (matches source pool). Unauthenticated identities allowed on Identity Pool (matches source).
- **D-06:** User pool groups preserved: Admin, Organizers, Users (same as source).
- **D-17:** **Google OAuth added as an additional identity provider** (NOT replacing email/password). Both sign-in methods coexist: existing users keep email/password credentials, new users can choose Google or email. `defineAuth` must include `externalProviders: { google: { clientId: secret(), clientSecret: secret() }, callbackUrls: [...], logoutUrls: [...] }`. Google Client ID and Secret go to AWS Secrets Manager — never hardcoded. Hosted UI must support both providers.
- **D-18:** Google OAuth app must be created in Google Cloud Console before Phase 2 executes — requires OAuth 2.0 Client ID + Secret, authorized redirect URIs pointing to Cognito Hosted UI domain. Document the exact redirect URI format (`https://{cognito-domain}/oauth2/idpresponse`) for the executor.

### CDK Stack Organization
- **D-07:** Single CDK custom stack (`PickpacerInfraStack`) in `backend.ts` containing all infrastructure: 8 SQS queues + 8 DLQs, SNS topics, S3 buckets, and EventBridge rule. Simpler deploy/destroy lifecycle; ARN cross-references within the same stack. No cross-stack reference complexity for a solo developer at this scale.
- **D-08:** Stack is created via `backend.createStack('PickpacerInfraStack', (scope) => { ... })` pattern in Amplify Gen 2 `backend.ts`.

### SQS Queue Types — New Queues (not in source app)
- **D-09:** `pickpacer-trainingPlan-{env}`: **FIFO** — preserves per-user ordering for the AI pipeline (same user should not have two in-flight plan generations competing).
- **D-10:** `pickpacer-scheduledTasks-{env}`: **Standard** — EventBridge is already idempotent; no ordering guarantee needed. Simpler than FIFO for a cron-style queue.
- **D-11:** `pickpacer-wearableSync-{env}`: **Standard** — sync events are idempotent (check before write); no ordering needed.

### SQS Queue Configuration — Migrated Queues (5 from source)
- **D-12:** All migrated queues remain FIFO (same as source). Visibility timeouts preserved: `pickpacer-aiBatch-{env}.fifo` keeps 600s visibility timeout (Bedrock processing time). All others keep source defaults.
- **D-13:** DLQ config for all 8 queues: `maxReceiveCount=3`, `14-day retention`, DLQ type matches source queue type (FIFO DLQ for FIFO source). All locked from AUDIT-03 analysis.

### SNS Topics
- **D-14:** 3 in-scope SNS topics provisioned in the single infra stack: `pickpacer-emailNotification-{env}`, `pickpacer-trainingPlanNotifications-{env}`, `pickpacer-smsNotification-{env}`. Lambda subscriptions wired in the same stack.

### S3 Buckets
- **D-15:** All 4 buckets provisioned with no public access: `pickpacer-assets-{env}`, `pickpacer-training-plans-{env}` (SSE-KMS + versioning), `pickpacer-exports-{env}` (lifecycle policy), `pickpacer-lambda-artifacts-{env}`. CORS configured for web origin + Capacitor (capacitor://localhost, http://localhost:5173 for dev).

### EventBridge
- **D-16:** Schedule expressions for INFRA-05 must be read from the deployed `paxers_amplify_4` CloudFormation stack in the AWS console before Phase 2 begins (they are CloudFormation parameters, not in source code). Both `scheduledTasksRunner` and `aiBatchResultProcessor` EventBridge rules are affected.

### Claude's Discretion
- Exact S3 bucket CORS header values (AllowedHeaders, MaxAge, AllowedMethods) — use sensible defaults for a Vite web app + Capacitor.
- SSE-KMS key ID for `pickpacer-training-plans-{env}` — use AWS-managed key (aws/s3) unless a customer-managed key is already documented.
- Exact CDK L2 construct choices (e.g., `Queue` vs `FifoQueue`, `Bucket` vs `BlockPublicAccess.BLOCK_ALL`) — use CDK best practices.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase 1 Audit Outputs (direct inputs to Phase 2)
- `.planning/phases/01-pre-planning-audits/AUDIT-02-custom-services.md` — Cognito pool config, password policy delta, EventBridge rule details, complete backend resource map
- `.planning/phases/01-pre-planning-audits/AUDIT-03-sqs-sns-inventory.md` — Full SQS queue list, SNS topic list, DLQ gap analysis, recommended DLQ config, queue naming convention

### Project-Level Specs
- `.planning/REQUIREMENTS.md` — INFRA-01 through INFRA-06, BRAND-01 rows define exact success criteria for Phase 2
- `.planning/PROJECT.md` — Constraints section: manual resources, no public S3, presigned URLs only, ap-southeast-1 only, no hardcoded secrets

### Source App References
- `/home/lenovo/paxers_amplify_4/amplify/backend/auth/paxers105a79ad/cli-inputs.json` — Exact Cognito pool configuration to mirror
- `/home/lenovo/paxers_amplify_4/amplify/backend/auth/userPoolGroups/cli-inputs.json` — User pool groups (Admin, Organizers, Users)

### Technology Stack
- `CLAUDE.md` (project root) — Technology Stack section: Amplify Gen 2 versions, Capacitor 8, React 19, Vite versions, AWS SDK v3 patterns, Node 24 Lambda runtime

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- None in `pickpacer_app` yet — repo contains only CLAUDE.md. Phase 2 initializes all source files.
- `/home/lenovo/material-kit-react/` — Minimal UI Free TypeScript template (NOT copied in Phase 2 — deferred to Phase 7)

### Established Patterns
- Source app CDK pattern: CloudFormation templates in `/amplify/backend/custom/*/cloudformation-template.json` — review before writing CDK equivalents to ensure parameter parity
- Source app SQS FIFO queues: all use `.fifo` suffix in queue name (required by AWS for FIFO queues)
- Source app Cognito pool: `paxers105a79ad_userpool_105a79ad` — new pool name must follow `pickpacer-userpool-{env}` convention

### Integration Points
- `amplify_outputs.json` (generated by `ampx sandbox`) — consumed by Vite frontend via `Amplify.configure(outputs)`. Phase 2 produces this file.
- Phase 3 depends on Phase 2's `amplify_outputs.json` to attach Lambda functions to the correct Cognito pool and AppSync API.
- Phase 4 depends on Phase 2's SQS queue ARNs/URLs being real AWS resources (CDK outputs → Lambda env vars).

</code_context>

<specifics>
## Specific Ideas

- The single infra stack approach means `PickpacerInfraStack` outputs (queue URLs, bucket names, SNS topic ARNs) can be injected as Lambda environment variables via CDK cross-references within the same `backend.ts` — no manual ARN copying needed.
- The Vite placeholder should commit `amplify_outputs.json` to the repo (or at least the schema, since sandbox generates the full outputs) so CI/CD in later phases doesn't fail on a missing file.
- EventBridge schedule expressions: if the developer cannot read them from AWS console before Phase 2, they can use a placeholder cron expression and update it before Phase 2 is considered done — blocking Phase 2 completion on console access is the right call.

</specifics>

<deferred>
## Deferred Ideas

### New capabilities (not in v1 scope)
- ~~**Google authentication (social login)**~~ — **Pulled into Phase 2 as D-17/D-18.** Google + Email/Password dual-provider Cognito setup is now in scope for Phase 2.
- **Data provisioning for Google auth** — Seed data / test accounts for Google-authenticated users. If dev environment seed data is needed, that belongs in Phase 6 Data Migration.

### Strong Cognito password policy
- **Strong password policy (upper/lower/number/symbol)** — Deferred to Phase 10 Security Hardening per D-04. SCHEMA-04 and SEC-07 are the tracking requirements.

</deferred>

---

*Phase: 02-amplify-gen-2-scaffold-infrastructure*
*Context gathered: 2026-03-26*
