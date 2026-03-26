<!-- GSD:project-start source:PROJECT.md -->
## Project

**Pickpacer**

Pickpacer is an AI-powered training plan generator for runners. It migrates the existing `paxers_amplify_4` production app into a new repository with Amplify Gen 2, Node 24 Lambdas, a Capacitor mobile build, and a refreshed UI — preserving all business logic exactly. The app generates personalized weekly and season training plans via Amazon Bedrock, displays them on a custom calendar, and syncs with wearables (Garmin, COROS, Strava).

**Core Value:** A runner can generate an AI-powered training plan and view it on their calendar — this flow must work end-to-end before anything else ships.

### Constraints

- **Timeline**: 1 month, hard deadline — phases must be tightly scoped and parallelized where possible
- **Solo**: One developer — phases must be sequenced to avoid blocking dependencies
- **Live users**: 100–1,000 active users on production — data migration must be scripted, validated, and reversible; downtime window must be planned
- **Logic freeze**: Zero business logic changes — if a change is needed for a technical reason, document it explicitly and confirm before implementing
- **Node 24**: All Lambdas must run on Node 24 (LTS since October 2025) — verify every package in the layer is compatible before migration starts
- **No public S3**: All file access via presigned URLs only — no exceptions
- **Secrets**: Nothing hardcoded — all credentials go to AWS Secrets Manager or SSM before any Lambda is deployed
- **Resources manual**: All AWS resources created manually (not via Amplify auto-provisioning) — document each before creating
- **Region**: ap-southeast-1 only — no cross-region calls
<!-- GSD:project-end -->

<!-- GSD:stack-start source:research/STACK.md -->
## Technology Stack

## Recommended Stack
### Frontend Core
| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| React | 19.1.0 | UI framework | Version used by Minimal UI template; full React 19 support in MUI v7 |
| TypeScript | ~5.8.2 | Type safety | Required for Amplify Gen 2 schema type inference end-to-end |
| Vite | ~6.2.5 | Build tool | Gen 2 officially supports Vite; fast HMR; Amplify sandbox workflow uses `npm run dev` |
| @vitejs/plugin-react-swc | ~3.8.1 | React transform | SWC-based; faster than Babel; already in Minimal UI template |
### UI Template
| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| @mui/material | ~7.0.1 | Component library | Minimal UI Free TypeScript is MUI v7-based; MUI v7 = full React 19 support |
| @mui/lab | ~7.0.0-beta.10 | Extra MUI components | Date pickers, advanced components |
| @emotion/react + @emotion/styled | ~11.14.0 | MUI CSS-in-JS engine | Required by MUI v7 |
| @iconify/react | ~5.2.1 | Icon library | Used throughout Minimal UI template |
| react-router-dom | ~7.4.1 | Routing | Version in template; react-router v7 = major API change from v6 |
| dayjs | ~1.11.13 | Date handling | Lightweight; used in template; replaces moment |
| simplebar-react | ~3.3.0 | Custom scrollbars | Used in template sidebar |
### Amplify Gen 2 Backend
| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| aws-amplify | ~6.16.3 | Frontend client (Auth, Data, Storage) | Latest Gen 2 client; Gen 1 was v4/v5 |
| @aws-amplify/backend | ~1.21.1 | Backend definition (defineAuth, defineData, defineFunction) | Core Gen 2 IaC package |
| @aws-amplify/backend-cli | latest | `ampx` CLI for sandbox + deploy | Replaces `amplify` CLI in Gen 2 |
### Amazon Bedrock AI
| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| @aws-sdk/client-bedrock-runtime | ~3.x latest | Invoke Bedrock models | AWS SDK v3; v2 not bundled in Node 24 Lambda runtime |
| @anthropic-ai/bedrock-sdk | latest | Anthropic SDK for Bedrock | Thinner wrapper; alternative to raw @aws-sdk approach |
### Mobile — Capacitor
| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| @capacitor/core | ~8.x | iOS + Android bridge | Capacitor 8 requires Node 22+; this project uses Node 24 (LTS) ✓ |
| @capacitor/ios | ~8.x | iOS platform | Requires Xcode 16+, iOS 16+ minimum deployment target |
| @capacitor/android | ~8.x | Android platform | Requires Android Studio Ladybug 2024.2.1+, minSdk 23 |
| @capacitor/push-notifications | ~8.x | FCM + APNs push | Official plugin; uses Firebase on Android, APNs on iOS |
| @capacitor/app | ~8.x | App lifecycle + deep links | Needed for OAuth redirect handling via `appUrlOpen` event |
| @capacitor/status-bar | ~8.x | Status bar control | iOS/Android status bar customization |
| @capacitor/splash-screen | ~8.x | Splash screen | Native splash before web loads |
| @capacitor/camera | ~8.x | Camera access | If profile photo upload needed |
| @capacitor/preferences | ~8.x | Key-value storage | Lightweight local storage for tokens/settings |
### Node 24 Lambda Runtime
| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Node.js | 24.x | Lambda runtime | LTS since October 2025; Node 14/16/20 EOL path; enables Capacitor 8 |
| @aws-sdk/client-dynamodb | ~3.x | DynamoDB access | v2 not bundled in Node 24 Lambda; must use v3 |
| @aws-sdk/lib-dynamodb | ~3.x | DynamoDB Document Client | Higher-level marshaling on top of client-dynamodb |
| @aws-sdk/client-sqs | ~3.x | SQS send/receive | Required for training plan async pipeline |
| @aws-sdk/client-sns | ~3.x | SNS publish (SMS) | SMS notifications |
| @aws-sdk/client-ses | ~3.x | SES email | Email notifications |
| @aws-sdk/client-s3 | ~3.x | S3 presigned URLs + operations | Asset uploads/downloads |
| @aws-sdk/s3-request-presigner | ~3.x | Presigned URL generation | Presigned-only access requirement |
| @aws-sdk/client-secrets-manager | ~3.x | Secrets Manager | Third-party credentials (PayMongo, Garmin, COROS) |
### Third-Party Integrations (Lambda Layer)
| Technology | Package | Notes |
|------------|---------|-------|
| Strava | `strava-v3` (latest) | Use strava-v3, not the stale `strava` package (inactive). Verify Node 24 engine field before pinning |
| PayMongo | `paymongo-node` (official) | Use `webhooks.constructEvent()` for signature validation |
| COROS | `coros-connect` | Existing package — audit for Node 24 engine compatibility before migration |
| Garmin | Custom OAuth implementation | Garmin does not provide an npm SDK; implement OAuth 2.0 PKCE manually using `node-fetch` or built-in `fetch` |
| Axios / node-fetch | Latest | HTTP client for third-party API calls; Node 24 has native `fetch` (stable) — prefer it over axios unless complex interceptors needed |
## Amplify Gen 1 → Gen 2: Migration Map
### Feature-by-Feature Status
| Gen 1 Feature | Gen 2 Equivalent | Status | Notes |
|---------------|-----------------|--------|-------|
| `amplify/backend/api` (AppSync + GraphQL SDL) | `amplify/data/resource.ts` (TypeScript schema) | Different syntax — requires full rewrite | Gen 2 uses `a.schema()` builder, not GraphQL SDL |
| `amplify/backend/auth` (amplify push config) | `amplify/auth/resource.ts` (defineAuth) | Direct equivalent | OAuth, groups, MFA all supported |
| `amplify/backend/function` (CLI-managed) | `amplify/functions/*/resource.ts` (defineFunction) | Direct equivalent | Node 24 runtime set via `runtime: 24` |
| Lambda Layers (Gen 1 `amplify/backend/function/LambdaLayerXxx`) | `layers` property in `defineFunction` | Supported | ARN-based reference; max 5 layers per function |
| `amplify/backend/storage` (S3 + Cognito access rules) | `amplify/storage/resource.ts` (defineStorage) | Direct equivalent | Auth/guest access patterns available |
| DataStore (offline sync) | NOT in Gen 2 | Missing — not needed | paxers_amplify_4 uses direct AppSync, not DataStore |
| Custom GraphQL resolvers (VTL) | JavaScript resolvers in Gen 2 | Different — rewrite required if used | paxers_amplify_4 uses Lambda resolvers, not VTL |
| `@auth` directive (GraphQL) | `.authorization(allow => [...])` | Different syntax | See authorization section below |
| `@model` directive (GraphQL) | `a.model({})` | Direct equivalent | Auto-generates CRUDL operations |
| Amplify Console (amplify push) | `ampx sandbox` (local) + Amplify Hosting (CI/CD) | Workflow change | Branch = environment in Gen 2 |
| `amplify/team-provider-info.json` | Per-branch `amplify_outputs.json` | Replaced | Generated from cloud deployment |
| Multi-environment (dev/prod) | Branch-based environments (develop=dev, main=prod) | Same concept, different config | No `amplify env` command — branches drive environments |
| Custom CloudFormation in `amplify/backend/custom` | CDK constructs in `backend.createStack()` | More powerful | SQS, SNS, custom IAM all via CDK |
| Admin queries Lambda (Cognito group management) | CDK-based Lambda + Cognito admin APIs | Manual CDK | Not auto-generated in Gen 2 |
### Critical Migration Breaking Changes
## Amazon Bedrock: ap-southeast-1 Configuration
### Regional Availability (VERIFIED — HIGH confidence)
- Claude Sonnet 4.6
- Claude Sonnet 4.5
- Claude Opus 4.6
### Model IDs (VERIFIED — HIGH confidence)
| Model | Global Inference Model ID | Notes |
|-------|--------------------------|-------|
| Primary: Claude Sonnet 4.6 | `global.anthropic.claude-sonnet-4-6` | `global.` prefix = cross-region routing |
| Fallback: Claude Sonnet 4.5 | `global.anthropic.claude-sonnet-4-5-20250929-v1:0` | Confirmed available globally |
### AWS SDK v3 Call Pattern (Node 24 Lambda)
- Context window: 1,000,000 tokens (1M)
- Max output tokens: 64,000 tokens
- Per `aiBatchResultProcessor` patterns — set `max_tokens` per call based on plan complexity
## Amplify Gen 2 Data: Schema and Authorization
### TypeScript Schema Structure
### Authorization Patterns
### DynamoDB Mapping
- Partition key: `id` (auto-generated string UUID)
- Sort key: none by default
- GSI: Amplify auto-creates `byOwner` GSI when owner auth is used
- All fields stored as DynamoDB attributes; complex types use JSON serialization
- No automatic pagination on list queries — use `nextToken` from Amplify client
## Vite + React TS: Amplify Gen 2 Integration
### Project Structure
### main.tsx Configuration
### vite.config.ts
### Local Development Workflow
# Terminal 1: Amplify sandbox (deploys backend changes to cloud continuously)
# Terminal 2: Vite dev server
## Capacitor: Mobile Build Setup
### Capacitor 8 — Why Not 7
Node 24 satisfies Capacitor 8's Node 22+ requirement. Use Capacitor 8 — it is the current release and defaults to SPM for iOS (no CocoaPods setup required).
### iOS Requirements (Capacitor 8)
- Xcode 16+ (iOS SDK 18)
- iOS 16+ minimum deployment target (Capacitor 8 raised the floor from iOS 14 — users on iOS 14/15 cannot use the app)
- SPM (default in Capacitor 8; CocoaPods is no longer needed)
### Android Requirements (Capacitor 8)
- Android Studio Ladybug 2024.2.1+
- Java JDK 21
- minSdkVersion 23
### Amplify + Capacitor Integration Pattern
### Push Notifications Setup
### OAuth Deep Link Setup (Garmin, COROS, Strava)
- iOS: `Info.plist` → `CFBundleURLTypes`
- Android: `AndroidManifest.xml` → `intent-filter` with `android.intent.action.VIEW`
## Node 24 Lambda: Key Breaking Changes from Node 14/16
### 1. AWS SDK v2 Not Available (CRITICAL)
### 2. CommonJS vs ESM
### 3. OpenSSL Legacy Provider Removed
### 4. DNS Resolution Changed to IPv6-First
### 5. GLIBC Version
### 6. defineFunction Runtime Configuration
## SQS + SNS: CDK in backend.ts
## Alternatives Considered
| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Lambda invocation | `@aws-sdk/client-bedrock-runtime` (InvokeModelCommand) | `@anthropic-ai/bedrock-sdk` | Extra dependency; existing paxers_amplify_4 uses raw SDK; migration = minimal change |
| Capacitor version | Capacitor 8 | Capacitor 7 | Node 24 satisfies Cap 8's Node 22+ requirement; Cap 8 adds SPM default and iOS 16+ baseline |
| Vite plugin | `@vitejs/plugin-react-swc` | `@vitejs/plugin-react` (Babel) | SWC is faster; already in Minimal UI template |
| Data schema | Amplify Gen 2 TypeScript schema | AppSync standalone + SDL | Gen 2 schema provides end-to-end TypeScript types; better DX |
| Secret management | AWS Secrets Manager via `secret()` in defineFunction | SSM Parameter Store | Secrets Manager is more appropriate for high-value credentials; supports rotation |
| HTTP client in Lambda | Native `fetch` (Node 18+) | `axios`, `node-fetch` | Node 24 has stable native fetch; reduces layer size |
| OAuth in mobile | `@capacitor/app` + custom code | `@byteowls/capacitor-oauth2` | Garmin/COROS use non-standard OAuth; custom gives more control; keeps layer thin |
## Installation Reference
### Frontend (pickpacer web)
# Create project base from Minimal UI template (already exists at /home/lenovo/material-kit-react)
# Then add Amplify
# Capacitor
### Lambda Layer (shared helpers)
# Core AWS SDK v3 clients (do NOT include — available in runtime)
# Only custom/third-party packages go in layer
# Audit coros-connect for Node 24 compatibility before including
# Add node-fetch only if native fetch is insufficient
### Backend (Amplify Gen 2)
# Install backend toolchain
# Initialize
## Sources
- [AWS Amplify Gen 2 Migrate from Gen 1](https://docs.amplify.aws/react/start/migrate-to-gen2/)
- [Amplify Gen 2 Vite + React Quickstart](https://docs.amplify.aws/gen2/start/quickstart/vite-react-app)
- [Amplify Gen 2 Configure Functions](https://docs.amplify.aws/react/build-a-backend/functions/configure-functions/)
- [Amplify Gen 2 Lambda Layers](https://docs.amplify.aws/react/build-a-backend/functions/add-lambda-layers/)
- [Amplify Gen 2 Custom Resources (CDK)](https://docs.amplify.aws/react/build-a-backend/add-aws-services/custom-resources/)
- [Amplify Gen 2 Owner-Based Auth](https://docs.amplify.aws/react/build-a-backend/data/customize-authz/per-user-per-owner-data-access/)
- [Amplify Gen 2 Group-Based Auth](https://docs.amplify.aws/react/build-a-backend/data/customize-authz/user-group-based-data-access/)
- [Claude on Amazon Bedrock — Official Anthropic Docs](https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock)
- [Claude Sonnet 4.6 Model Card — AWS Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-4-6.html)
- [AWS SDK v3 Bedrock Runtime — InvokeModelCommand](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/bedrock-runtime/command/InvokeModelCommand/)
- [AWS SDK v3 Bedrock Runtime Code Examples](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_bedrock-runtime_code_examples.html)
- [Capacitor 7 GA Announcement](https://ionic.io/blog/capacitor-7-has-hit-ga)
- [Capacitor 8 Update Guide](https://capacitorjs.com/docs/updating/8-0)
- [Capacitor Push Notifications Plugin](https://capacitorjs.com/docs/apis/push-notifications)
- [Node.js 20 Lambda Runtime — AWS Blog](https://aws.amazon.com/blogs/compute/node-js-20-x-runtime-now-available-in-aws-lambda/) *(reference — project uses Node 24)*
- [Global Cross-Region Inference for Singapore — AWS Blog](https://aws.amazon.com/blogs/machine-learning/global-cross-region-inference-for-latest-anthropic-claude-opus-sonnet-and-haiku-models-on-amazon-bedrock-in-thailand-malaysia-singapore-indonesia-and-taiwan/)
- Minimal UI Free TypeScript — verified locally at `/home/lenovo/material-kit-react/package.json`
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd:quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd:debug` for investigation and bug fixing
- `/gsd:execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->



<!-- GSD:profile-start -->
## Developer Profile

> Profile not yet configured. Run `/gsd:profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
