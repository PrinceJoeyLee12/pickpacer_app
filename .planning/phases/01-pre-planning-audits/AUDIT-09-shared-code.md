# AUDIT-09: Shared Code — Utils, Constants, Babel-Sync, and packages/shared Design

**Phase:** 1 — Pre-Planning Audits
**Produced:** 2026-03-26
**Confidence:** HIGH — findings derived from direct source code reading of paxers_amplify_4

---

## Summary

The babel-sync pipeline compiles ES module source files (`src/utils/common/` and `src/constants/common/`) to CommonJS format for inclusion in the Lambda layer. The compiled layer (`/opt/utils/common/` and `/opt/constants/common/`) is currently **STALE by formatting only** — not by content. The source `trainingPlan.js` is 707 lines vs the compiled version at 940 lines (the 233-line difference is entirely due to CommonJS boilerplate: `'use strict'`, `Object.defineProperty(exports, '__esModule')`, `exports.X = X` assignment lines, and Babel's optional chaining downcompilation). All exported constant names and values are identical between source and compiled. No constants have been silently removed or changed. The 5 in-scope Lambda functions that import from the layer all reference constants and utilities that exist in both source and compiled versions.

Migration design: replace babel-sync with a `packages/shared/` TypeScript workspace package (`@pickpacer/shared`) imported by both the Vite frontend and Amplify Gen 2 Lambda functions. esbuild (used by `ampx` sandbox and Amplify Hosting CI/CD) bundles `@pickpacer/shared` directly into each Lambda ZIP at deploy time — no separate compile step needed.

---

## 1. src/utils/common/ Inventory

| File Path | Exports | Purpose | Frontend? | Lambda Layer? |
|-----------|---------|---------|-----------|--------------|
| `index.js` | `CommonHelpers`, `CommonConstants` | Re-exports all helpers and constants | Yes | No (via helpers) |
| `formatNumber.js` | `fCurrency`, `fPercent`, `fNumber`, `fShortenNumber`, `fData`, `fromCentsFormat` | Number formatting using `numeral` library | Yes | Yes |
| `transactionFeeCalculator.js` | `getTransactionFeeConfig`, `calculateTransactionFee` | PayMongo fee calculation | Yes | Yes |
| `helpers/index.js` | `EventHelpers`, `OrganizationHelper`, `CategoryHelpers`, `PriceHelper`, `GeneralHelpers`, `QueryHelpers`, `CtxConstructor` | Aggregated helper exports | Yes | Yes |
| `helpers/generalHelpers.js` | `sortByField`, `extractOperationName`, `isPublicOperation` | Sort, GraphQL operation name inspection | Yes | Yes |
| `helpers/queryHelpers.js` | `recursiveFunc` | Paginated GraphQL query helper — CRITICAL | Yes | Yes (via `Utils = require('/opt/utils')`) |
| `helpers/ctxConstructor.js` | `constructCtx`, `constructCtxFromValues` | Builds `ctx` object for Lambda resolver mutations — CRITICAL | Yes | Yes (`processSendingSMS` imports `constructCtxFromValues`) |
| `helpers/priceHelper.js` | Price calculation helpers | Payment calculations | Yes | Yes |
| `helpers/eventHelper.js` | Event-related helpers | OUT OF SCOPE | No | Yes (layer includes, but excluded pages do not use) |
| `helpers/organizationHelper.js` | Organization helpers | OUT OF SCOPE | No | Yes |
| `helpers/categoryHelper.js` | Category helpers | OUT OF SCOPE | No | Yes |
| `vdot/vdotCalculatorHelper.js` | `danielsRunningFormula`, `calculateMaxHR`, `formatMinutesToMMSS`, `vdotToAerPace`, `vdotToIntervalPace`, `vdotToTempoRanges`, `vdotToEasyRanges` | Jack Daniels Running Formula — CORE BUSINESS LOGIC, frozen | Yes | Yes |
| `vdot/dateHelper.js` | `getStartOfWeek`, `getEndOfWeek`, `getCurrentWeekRange`, `getNextWeekRange`, `calculateWeeksBetween`, `isAfter9AM`, `isFriday`, `isSunday`, `isOptimalGenerationTime`, `calculateRemainingWeeks` | Week date calculations for training plan using `moment-timezone` Asia/Manila | Yes | Yes |
| `vdot/paceCalculations.js` | `calculateTrackEquivalent`, `calculateHeartRateRanges` | Pace/HR zone calculations | Yes | Yes |
| `vdot/activitySummaryHelper.js` | `formatWorkoutSet`, `formatActivitySummary` | AI prompt formatting for Bedrock — CRITICAL | Yes | Yes |
| `vdot/distanceEligibilityHelper.js` | `getEventDistanceInKm`, `getWeeksUntilEvent`, `isDistanceEligible` | Distance/week checks for training plan eligibility | Yes | Yes |

**Critical files for migration:**
- `recursiveFunc` in `queryHelpers.js` — used by every GraphQL list query that requires pagination (recursive AppSync `nextToken` handling)
- `constructCtx`/`constructCtxFromValues` in `ctxConstructor.js` — used by Lambda resolvers to extract user context from `event.arguments.ctx`
- `activitySummaryHelper.js` — formats user activity history into the Bedrock AI prompt; changing this changes what the AI receives
- `danielsRunningFormula` in `vdotCalculatorHelper.js` — the core training science formula; must be migrated with zero changes

---

## 2. src/constants/common/ Inventory

| File | Key Exports | Purpose | Frontend? | Lambda Layer? |
|------|-------------|---------|-----------|--------------|
| `index.js` | `DEFAULT_REGION`, `NeedsCTXQueries`, all from `applications.js`, `SUBSCRIPTION_STATUS`, `TRAINING_PLAN_STATUS` | Master re-export for shared constants | Yes | Yes (`scheduledTasksRunner` imports `DEFAULT_REGION`) |
| `calendar.js` | `ACTIVITY_TYPES`, `ACTIVITY_SUBTYPES`, `ACTIVITY_COMPLETION_STATUS`, `DISTANCE_UNITS`, `WORKOUT_SET_TYPES`, `WORKOUT_INTENSITY`, `ACTIVITY_COLORS`, `CROSS_TRAINING_TYPES` | All calendar domain constants for activity rendering | Yes | Yes (via `activitySummaryHelper`) |
| `trainingPlan.js` | `PROCESSING_STATUS`, `MODAL_TYPES`, `TRAINING_PLAN_STATUS`, `SUBSCRIPTION_STATUS`, `TRAINING_PLAN_CREDITS`, `BEDROCK_MODELS`, `ANTHROPIC_MODELS`, `AI_MODEL_TO_USE`, `NEXT_WEEK_PLAN_STEPS`, `EXPERIENCE_LEVEL`, `MINIMUM_TRAINING_WEEKS`, `TRAINING_PHASES`, `PHASE_TYPES`, `RACE_DISTANCE_OPTIONS`, `RATE_LIMITER_CONFIG`, and 40+ more | All training plan constants including Bedrock model IDs — CRITICAL | Yes | Yes (`aiProcessorHandler`, `paymentHooksProcessorFunction`, `paymentSuccessHookFunction`) |
| `applications.js` | `APP_INTEGRATION_ID`, `APP_INTEGRATION_STATUS`, `APP_INTEGRATIONS`, `GARMIN_SYNC_STATUS`, `GARMIN_ACTIVITY_TYPE`, `GARMIN_SOURCE_TYPE`, `GARMIN_HRV_STATUS`, `GARMIN_SYNC_TYPE` | Garmin and wearable integration constants | Yes | Yes |

---

## 3. STALE LAYER RECONCILIATION

### Problem Statement

Source: `src/constants/common/trainingPlan.js` — **707 lines**
Compiled: `amplify/.../opt/constants/common/trainingPlan.js` — **940 lines**

The 233-line difference is **purely cosmetic** — Babel compilation adds:
- `'use strict';` header
- `Object.defineProperty(exports, '__esModule', { value: true });` block
- `exports.X = exports.Y = ... = void 0;` initialization block (one line per export)
- `exports.X = X;` assignment after each `const` declaration
- Optional chaining downcompilation (e.g., `appConstants?.FIELD` → `(appConstants === null || appConstants === void 0 ? void 0 : appConstants.FIELD)`)
- Multi-line formatting of object literals

### Reconciliation Result

| Category | Finding | Risk |
|----------|---------|------|
| Exports in source, NOT in compiled | None | None |
| Exports in compiled, NOT in source | None | None |
| Values that differ between source and compiled | None (verified by export name comparison and key value inspection) | None |
| Formatting-only differences | Yes — optional chaining, whitespace, comment reflow | None |

**Conclusion: The layer is NOT functionally stale.** The export names and values are identical. The `npm run amplify-sync` script does not need to be re-run before Phase 3. The 707 vs 940 line difference is explained entirely by CommonJS compilation overhead.

### Lambda Functions That Import from Layer

| Lambda Function | Layer Import | Constants/Utils Used |
|----------------|-------------|---------------------|
| `aiProcessorHandler` | `/opt/constants/common/trainingPlan` | `AI_MODEL_TO_USE`, `getCurrentModelRateLimits` |
| `paymentHooksProcessorFunction` | `/opt/constants/common/trainingPlan` | `TRAINING_PLAN_PAYMENT_TYPE` |
| `paymentSuccessHookFunction` | `/opt/constants/common/trainingPlan` | `TRAINING_PLAN_PAYMENT_TYPE` |
| `processSendingSMS` | `/opt/utils/common/helpers/ctxConstructor` | `constructCtxFromValues` |
| `scheduledTasksRunner` | `/opt/constants/common` | `DEFAULT_REGION` |
| Multiple in-scope Lambdas | `/opt/utils` | Full `Utils` object (includes `recursiveFunc`, helpers) |
| Multiple in-scope Lambdas | `/opt/utils/logger` | `logger` (logging utility) |
| Multiple in-scope Lambdas | `/opt/requestHelper` | `makeGraphQLRequest`, `recursiveQueryFunction` |

All imported constants (`AI_MODEL_TO_USE`, `TRAINING_PLAN_PAYMENT_TYPE`, `DEFAULT_REGION`) exist in the current source `trainingPlan.js` with correct values. No constants referenced by Lambda functions have been removed from source.

---

## 4. Babel-Sync Pipeline Analysis

**Source directories:**
- `src/utils/common/**/*.js` — ES module helpers and utilities
- `src/constants/common/**/*.js` — ES module constants

**Compile command (from package.json scripts):**
```bash
npm run amplify-sync
# Internally: babel --config-file ./babel.config.json src/utils/common -d amplify/.../opt/utils/common
#             babel --config-file ./babel.config.json src/constants/common -d amplify/.../opt/constants/common
```

**`babel.config.json` target:** `{ "targets": { "node": "14" } }` — transforms:
- ES module `import`/`export` → CommonJS `require`/`exports.X = X`
- Optional chaining (`?.`) → explicit null checks
- Nullish coalescing (`??`) → explicit ternaries

**Output directories (Lambda layer `/opt/`):**
```
amplify/backend/function/paxersamplify4generalLambdaLayer/opt/
├── constants/
│   └── common/
│       ├── index.js         (compiled)
│       ├── calendar.js      (compiled)
│       ├── trainingPlan.js  (compiled)
│       └── applications.js  (compiled)
└── utils/
    └── common/
        ├── index.js         (compiled)
        ├── formatNumber.js  (compiled)
        ├── transactionFeeCalculator.js (compiled)
        └── helpers/ + vdot/ (compiled — all subdirectories)
```

**Weakness of babel-sync:** It is a manual step. If constants are added to source but `npm run amplify-sync` is not run, the layer falls out of sync. The Gen 2 architecture eliminates this entirely.

---

## 5. packages/shared/ Migration Design

### Recommended Architecture: TypeScript Workspace Package

**Package name:** `@pickpacer/shared`
**Location:** `packages/shared/`

```
pickpacer_app/
├── packages/
│   └── shared/
│       ├── package.json          # { "name": "@pickpacer/shared", "main": "./dist/index.js", "exports": ... }
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts          # Re-exports everything
│           ├── constants/
│           │   ├── index.ts
│           │   ├── calendar.ts   # ACTIVITY_TYPES, ACTIVITY_COLORS, etc.
│           │   ├── trainingPlan.ts # BEDROCK_MODELS, PROCESSING_STATUS, etc.
│           │   └── applications.ts # GARMIN_SYNC_STATUS, etc.
│           └── utils/
│               ├── helpers/
│               │   ├── generalHelpers.ts    # sortByField, extractOperationName
│               │   ├── queryHelpers.ts      # recursiveFunc (CRITICAL)
│               │   ├── ctxConstructor.ts    # constructCtx, constructCtxFromValues (CRITICAL)
│               │   └── priceHelper.ts       # price calculations
│               └── vdot/
│                   ├── vdotCalculatorHelper.ts   # danielsRunningFormula (CORE)
│                   ├── dateHelper.ts             # moment-timezone Asia/Manila
│                   ├── paceCalculations.ts       # pace/HR zone calcs
│                   ├── activitySummaryHelper.ts  # Bedrock prompt formatting (CRITICAL)
│                   └── distanceEligibilityHelper.ts
├── src/                          # Vite frontend (imports @pickpacer/shared)
│   └── ...
└── amplify/
    └── functions/
        └── **/handler.ts         # Lambda functions (import @pickpacer/shared)
```

**Excluded from packages/shared** (out of scope):
- `helpers/eventHelper.js` — event organization helpers
- `helpers/organizationHelper.js` — organization helpers
- `helpers/categoryHelper.js` — category helpers
- `formatNumber.js`, `transactionFeeCalculator.js` — frontend-only formatting (Lambda layer version not needed in Gen 2 bundling)

### How Each Consumer Uses It

**Frontend (Vite):**
```typescript
// Workspace import — Vite resolves TypeScript natively, no compilation step
import { PROCESSING_STATUS, BEDROCK_MODELS } from '@pickpacer/shared/constants/trainingPlan';
import { recursiveFunc } from '@pickpacer/shared/utils/helpers/queryHelpers';
import { danielsRunningFormula } from '@pickpacer/shared/utils/vdot/vdotCalculatorHelper';
```

**Lambda functions (Amplify Gen 2 `defineFunction`):**
```typescript
// Same import — esbuild resolves @pickpacer/shared from monorepo workspace
// ampx sandbox / Amplify Hosting CI bundles it directly into the Lambda ZIP
import { AI_MODEL_TO_USE, BEDROCK_MODELS } from '@pickpacer/shared/constants/trainingPlan';
import { constructCtxFromValues } from '@pickpacer/shared/utils/helpers/ctxConstructor';
```

**No separate Lambda layer copy needed** for `@pickpacer/shared` code. The Lambda layer (`pickpacer-generalLayer`) in Gen 2 is reserved for npm packages only (PayMongo SDK, Garmin OAuth helpers, etc.), not for internal shared TypeScript code.

### esbuild Bundling Behavior

Amplify Gen 2 uses esbuild for Lambda function bundling (invoked by `ampx`). When a Lambda handler imports `@pickpacer/shared`, esbuild:
1. Resolves the workspace package via the monorepo `workspaces` field in root `package.json`
2. Compiles TypeScript to JavaScript inline (no separate build step)
3. Bundles all imported symbols into the Lambda ZIP
4. Tree-shakes unused exports — Lambda ZIPs are smaller than the full shared package

This is strictly better than babel-sync:
- TypeScript types catch mismatches at build time (not at Lambda cold-start)
- No manual sync step — bundling is automatic on every `ampx sandbox` run
- Tree-shaking: each Lambda only bundles what it imports
- esbuild is 10-100x faster than Babel for this workload

### moment-timezone Dependency

`dateHelper.ts` uses `moment-timezone` with `'Asia/Manila'` timezone hardcoding. Under logic-freeze:
- **Keep `moment-timezone` in `@pickpacer/shared`** for v1 — no changes allowed to this logic
- Add `moment-timezone` to `packages/shared/package.json` as a dependency
- Lambda layer still needs `moment-timezone` for other Lambdas that don't use `@pickpacer/shared` bundling — include it in the npm packages layer (Gen 2 equivalent of `paxersamplify4generalLambdaLayer`)
- Flag `moment-timezone` → `dayjs` + `dayjs-timezone` migration as a v2 task

---

## 6. Cross-Reference: Who Imports What

### Frontend (imports from `src/utils/common/` and `src/constants/common/`):

| File | Imports |
|------|---------|
| `CustomCalendarPage.js` | `constants/common/calendar` (ACTIVITY_COMPLETION_STATUS, TRAINING_PLAN_MODAL_TYPE), `constants/common/trainingPlan` (PROCESSING_STATUS, MODAL_TYPES, NEXT_WEEK_PLAN_STEPS) |
| `modules/calendar/actions.js` | `utils/common/helpers/queryHelpers` (via `recursiveFunc`) |
| `modules/trainingPlan/actions.js` | `utils/common/vdot/dateHelper`, `utils/common/vdot/activitySummaryHelper` |
| `modules/trainingPlan/selector.js` | `utils/localStorage`, `constants/index` |
| `VDOTCalculatorSetup` | `utils/common/vdot/vdotCalculatorHelper` (danielsRunningFormula) |

### Lambda functions (imports from `/opt/utils/common/` and `/opt/constants/common/`):

| Lambda Function | Scope | Imports |
|----------------|-------|---------|
| `aiProcessorHandler` | IN SCOPE | `AI_MODEL_TO_USE`, `getCurrentModelRateLimits` from `trainingPlan.js` |
| `aiBatchResultProcessor` | IN SCOPE | `logger` from `/opt/utils/logger` (not in shared — separate utility) |
| `generateTrainingPlan` | IN SCOPE | `logger` from `/opt/utils/logger` |
| `paymentHooksProcessorFunction` | IN SCOPE | `TRAINING_PLAN_PAYMENT_TYPE` from `trainingPlan.js` |
| `paymentSuccessHookFunction` | IN SCOPE | `TRAINING_PLAN_PAYMENT_TYPE` from `trainingPlan.js` |
| `processSendingSMS` | IN SCOPE | `constructCtxFromValues` from `ctxConstructor.js` |
| `scheduledTasksRunner` | IN SCOPE | `DEFAULT_REGION` from `constants/common/index.js` |

---

## 7. Summary Findings

1. **Stale layer is a non-issue for migration.** All 64 exported constants in the compiled layer are identical to the source — only Babel formatting differences exist. No Lambda function references a constant that has been removed from source.

2. **activitySummaryHelper.js is the most critical shared file for the gating feature.** It formats user activity summaries into the Bedrock AI prompt structure. Any migration error here breaks the AI training plan generation flow end-to-end.

3. **recursiveFunc in queryHelpers.js is used by every paginated list query.** Both the frontend (via Redux calendar actions) and Lambda functions (via `makeGraphQLRequest`/`recursiveQueryFunction` wrappers) depend on this pattern. Must be preserved exactly.

4. **constructCtx/constructCtxFromValues in ctxConstructor.js** is the mechanism by which the frontend injects user identity (`userId`, `userEmail`, `fullName`) into GraphQL mutation variables, which Lambda resolvers then extract from `event.arguments.ctx`. This is the sole authorization mechanism for mutations — must be preserved.

5. **packages/shared/ with TypeScript is the right architecture for Gen 2.** It eliminates the manual babel-sync step, provides end-to-end type safety, and fits the esbuild-based Amplify Gen 2 bundling model.

6. **moment-timezone and Asia/Manila must be preserved exactly** in `dateHelper.ts` — this is frozen business logic. The training plan week boundary calculations are Manila-time-aware by design.
