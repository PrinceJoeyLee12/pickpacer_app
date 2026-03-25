# Phase 1: Frontend & Shared-Code Research

**Researched:** 2026-03-25
**Focus:** Frontend page architecture, Redux state, shared utils/constants (babel-sync), API modules, package reuse
**Confidence:** HIGH — all findings derived from direct source code reading

---

## Summary

- CustomCalendarPage.js is the most complex page in the app (~1,700 lines). It orchestrates 7+ Redux slices, 15+ useState hooks, drag-and-drop event management, payment-redirect re-entry, FullCalendar rendering, and 8 modal types. It is the gating feature and requires the highest migration fidelity.
- Redux is classic (not Redux Toolkit) — uses `redux-actions` with `handleActions`, `redux-thunk-fsa`, and `reselect`. No slices, no RTK Query. Migration to RTK is a logic change (not recommended for v1).
- The babel-sync pipeline is the critical shared-code mechanism: `src/utils/common/` and `src/constants/common/` are ES module source files that get compiled to CommonJS via Babel and written to the Lambda layer. The compiled Lambda layer is currently STALE — the source has more exports than the compiled output (the sync has not been run since new constants were added).
- API fetching is done through a single `utils/fetch/index.js` wrapper that selects `AMAZON_COGNITO_USER_POOLS` or `API_KEY` auth mode based on whether the GraphQL operation is in the `publicQueries` list. All calls go through Amplify v4 `API.graphql()`.
- Package migration is significant: MUI v5 → v7, React 17 → 19, react-router-dom v5 → v7, redux + redux-actions → RTK (recommended but not required), aws-amplify v4 → v6, @fullcalendar v6 (stays), no Vite or TypeScript currently.

---

## 1. CustomCalendarPage Deep Dive

### What It Renders
Full-page activity calendar for runners. Two layouts:
- Desktop: `CustomCalendar` component (month/week view), `HeaderBreadcrumbs` with action buttons
- Mobile: same `CustomCalendar` + `DailyActivityList` below it + floating FAB for adding activity

Primary container wraps: `Page` > `Container` > `HeaderBreadcrumbs` + `Card(CustomCalendar)` + `DailyActivityList` (mobile only) + 8 modal components

### Redux Selectors Consumed
| Selector | Slice | What It Reads |
|----------|-------|---------------|
| `activitiesSelector` | calendar | Array of all user activities |
| `activitiesLoadingSelector` | calendar | isLoading boolean |
| `featureTogglesSelector` | app | Feature flags (RELEASE5, GENERATE_TRAINING_PLAN_IS_LIVE) |
| `isAuthSelector` | user | isAuth boolean |
| `isEmailConfirmedSelector` | user | isEmailVerified boolean |
| `userIdSelector` | user | user.data.id |
| `activeVdotSelector` | user | user.activeVdot (VDOT data object) |
| `hasActiveTrainingPlanSelector` | trainingPlan | whether any plan is active |
| `activeTrainingPlanSelector` | trainingPlan | the active plan object |
| `nextWeekPlanEligibilitySelector` | trainingPlan | { isEligible, reason } |
| `nextWeekPlanCurrentStepSelector` | trainingPlan | current modal step string |

### Redux Actions Dispatched
| Action | Module | Trigger |
|--------|--------|---------|
| `getActivities()` | calendar | onMount (if auth+confirmed) |
| `createActivity(data, vdotId, options)` | calendar | modal submit (new activity) |
| `updateActivity(id, data, options)` | calendar | modal submit (edit), event drag-drop |
| `deleteActivity(id)` | calendar | delete button in modal |
| `getApp()` | app | before opening generate plan modal |
| `getUserActiveTrainingPlan(bool)` | trainingPlan | generate plan button click |
| `checkBetaAccess(key)` | trainingPlan | feature-gated plan generation |
| `checkTrainingPlanCredits(userId)` | trainingPlan | after payment success |
| `processPaymentAndAddCredits({...})` | trainingPlan | URL param payment-redirect re-entry |
| `createAlert(type, message)` | alerts | error/success notifications |

### GraphQL Operations (indirect, via module actions)
- `runnerActivitiesByUserId` — custom query for activity list fetch (recursive pagination via `recursiveFunc`)
- `createRunnerActivityCustom`, `updateRunnerActivityCustom`, `deleteActivityCustom` — custom mutations
- Activity-type-specific mutations: `createWorkoutActivity`, `createEasyRunActivity`, `createRaceActivity`, `createCrossTrainingActivity`, `createRestDayActivity`, `createNoteActivity` (and their update variants)
- `generateInitialTrainingPlan`, `generateWeekTrainingPlan` — training plan generation
- `activePlansbyUserId`, `betaAccessByUserId`, `trainingPlansByUserIdWithSubscriptionInfo` — custom queries
- `fetchPaymentMethodsAvailable`, `createCreditPaymentIntent`, `processPaymentAndAddCredits` — payment mutations

### Key Imports from `/src/utils/` and `/src/constants/`
- `constants/common/calendar`: `ACTIVITY_COMPLETION_STATUS`, `TRAINING_PLAN_MODAL_TYPE`
- `constants/common/trainingPlan`: `PROCESSING_STATUS`, `MODAL_TYPES`, `NEXT_WEEK_PLAN_STEPS`
- `constants/index`: `FeatureToggle`, `QueryParams`, `Routes`, `BetaFeatureKeys`, `DISTANCE_UNITS`
- `utils/localStorage`: `getLocalStorageItem`, `setLocalStorageItem`, `removeLocalStorageItem`, `LOCAL_STORAGE`
- `utils/timer`: `hasPendingGeneration`
- `utils/index`: `getPath`
- `utils/common/helpers/queryHelpers`: `recursiveFunc` (via calendar actions)

### Component Tree (top-level)
```
CustomCalendarPage
├── Page (title="Activity Calendar")
├── HeaderBreadcrumbs (action buttons: Training Paces, Generate Plan, Add Activity)
├── Card
│   ├── CustomCalendar (the actual calendar widget — separate file)
│   └── LoadingOverlay (x2: activities loading, payment processing)
├── DailyActivityList (mobile only, shows activities for focused date)
├── FAB (mobile only — Add Activity)
├── RunnerActivityModal (create/edit activity)
├── RequiredVdotModal (no VDOT yet)
├── GenerateWeekPlanModal (initial season plan)
├── NextWeekPlanModal (subsequent weeks)
├── SeasonPlanGenerationModal (loading/progress)
├── WeekPlanGenerationModal (loading/progress)
├── GenerationFailureModal
├── OfflineErrorModal
├── NotReadyForNextWeekModal
└── PlanGenerationTimerModal
```

### Data Load Pattern
1. `useEffect([isAuthAndConfirmed])` → `dispatch(getActivities())` — loads all activities on mount
2. Activities arrive via Redux → `useEffect([activities])` → `mapActivitiesToEvents()` → local `events` state
3. Payment-redirect re-entry: reads URL params (`paymentStatus`, `modalType`, `paymentIntentId`) → opens appropriate modal → calls `processPaymentAndAddCredits` → cleans URL via `window.history.replaceState`
4. Pending generation check: `hasPendingGeneration()` (reads localStorage) → opens timer modal

### Notable Patterns
- Optimistic UI updates for drag-drop: updates local `events` state immediately, then debounces API call 500ms
- Mobile/desktop responsive branching: `useResponsive('up', 'sm')` drives layout decisions throughout
- `isMountedRef` used consistently to prevent state updates after unmount
- Uses `moment-timezone` (not `dayjs`) for all date operations — this is intentional (frozen logic, moment is in the layer)
- `toCalendarUTCDate()` — normalizes activity dates to noon UTC to avoid DST shifts across timezones

---

## 2. UserAccount Page Deep Dive

### What It Renders
Tab-based account settings page. URL params (`?tab=xxx`) or location state can pre-select the active tab.

### Active Tabs
| Tab Value | Component | Purpose |
|-----------|-----------|---------|
| `general` | `AccountGeneral` | Profile info, avatar upload |
| `running-calendar` | `CurrentVDOTDisplay` | VDOT/paces history and display |
| `change_password` | `AccountChangePassword` | Password change form |
| `apps` | `AppConnections` | Garmin/COROS integration toggles |

### Redux State Consumed
None directly in `UserAccount.js`. All Redux access is inside child components (`AccountGeneral`, `CurrentVDOTDisplay`, etc.).

### Hooks Used
- `useTabs('general')` — manages `currentTab`, `onChangeTab`, `setCurrentTab`
- `useSettings()` — `themeStretch` layout setting
- `useLocation()` — reads URL `?tab=` param to pre-select tab on deep link

### No GraphQL Calls
`UserAccount.js` itself makes no API calls. All data fetching is in child components.

### Component Tree
```
UserAccount
├── Page (title="User: Account Settings")
├── Container
│   ├── Tabs (scrollable)
│   │   └── Tab[] (general, running-calendar, change_password, apps)
│   └── Box (renders active tab's component)
│       ├── AccountGeneral (active VDOT calculation, avatar upload)
│       ├── CurrentVDOTDisplay (training paces, VDOT history)
│       ├── AccountChangePassword (password form)
│       └── AppConnections (Garmin OAuth connect/disconnect)
```

### Commented-Out Tabs (OUT OF SCOPE)
- `billing` (`AccountBilling`) — commented out
- `notifications` (`AccountNotifications`) — commented out
- `social_links` (`AccountSocialLinks`) — commented out

---

## 3. CalculatorPage Deep Dive

### What It Renders
Thin wrapper around the `VDOTCalculatorSetup` component, displayed standalone (not embedded in UserAccount).

### Props Passed to VDOTCalculatorSetup
- `hideBirthdayForMaxHr` — hides birthday field for max HR calculation
- `hideSaving` — disables the "Save" button (calculator only, no save)
- `autoSwitchTab={false}` — prevents automatic tab switching after calculation

### Redux State Consumed
None directly in `CalculatorPage.js`.

### Imports
- `Page` — title wrapper
- `Routes` constant — used with `getRouteTitle(Routes.CALCULATOR)` for page title
- `VDOTCalculatorSetup` — from `sections/@dashboard/user/account/VDOTCalculatorSetup`
- `getRouteTitle` — from `utils/routes`

### Component Tree
```
CalculatorPage
├── Page (title from route)
└── Container
    └── Stack (heading row)
        └── VDOTCalculatorSetup (hideBirthdayForMaxHr, hideSaving, autoSwitchTab=false)
```

### Business Logic Location
All calculator logic lives in `VDOTCalculatorSetup` and `danielsRunningFormula()` (in `src/utils/common/vdot/vdotCalculatorHelper.js`). This is the frozen business logic that must be preserved exactly.

---

## 4. Redux State Architecture

### Store Configuration
- `src/store.js`: classic `createStore` (NOT Redux Toolkit's `configureStore`)
- Middleware: `routerMiddleware(history)`, `reduxThunkFsa` (thunk FSA variant), `redux-promise`
- DevTools: `composeWithDevTools` (redux-devtools-extension)
- History: `createBrowserHistory` from `history` v4 + `connected-react-router`

### Root Reducer Shape
```
state {
  router          // connected-react-router
  app             // feature toggles, constants, admin state
  user            // auth, profile, VDOT data, subscriptions, beta access
  organization    // (out of scope)
  event           // (out of scope)
  events          // (out of scope)
  races           // (out of scope)
  alerts          // notification toasts
  registration    // (out of scope)
  results         // (out of scope)
  calendar        // activities array, loading, current activity
  trainingPlan    // form data, next week plan, active plan, credits, beta access
  applications    // Garmin/COROS connection state
  promoCodes      // promo code state
  scheduledTask   // (minor)
}
```

### Module Pattern (consistent across all slices)
Each module directory contains:
- `actions.js` — thunk actions using `createAction` from `redux-actions`
- `types.js` — action type string constants
- `selector.js` — `reselect` selectors
- `index.js` — the reducer using `handleActions` from `redux-actions`
- `constants.js` (optional) — module-specific constants
- `helper.js` (optional) — pure helper functions

### Key Slices for Migration

**calendar slice:**
- `state.calendar.activities` — all activities array (loaded once on mount)
- `state.calendar.currentActivity` — currently selected activity
- `state.calendar.isLoading` — loading flag
- `state.calendar.view` — 'month'/'week'/'day'

**trainingPlan slice:**
- `state.trainingPlan.formData` — wizard form data (mirrors localStorage `PICK_PACER.TRAINING_PLAN_FORM_DATA`)
- `state.trainingPlan.nextWeekPlan` — next week modal wizard state (mirrors localStorage)
- `state.trainingPlan.activeTrainingPlan` — the active plan object
- `state.trainingPlan.userTrainingPlans` — array of all training plans
- `state.trainingPlan.credits` — credits balance, subscription status
- `state.trainingPlan.betaAccess` — per-feature beta access map
- `state.trainingPlan.creditPaymentIntent` — PayMongo payment intent
- `state.trainingPlan.paymentOptions` — available PayMongo methods

**user slice (key fields):**
- `state.user.isAuth` — authentication status
- `state.user.data` — user profile (id, userId, email, firstName, lastName, isEmailVerified, profilePhoto)
- `state.user.activeVdot` — current active VDOT record
- `state.user.vdotData` — all VDOT records
- `state.user.subscription` — subscription info
- `state.user.betaAccessList` — beta features list

### Async Pattern
Thunk actions use `createAction(TYPE, async (dispatch, getState) => { ... })` pattern from `redux-thunk-fsa`. NOT saga, NOT RTK Query.

**IMPORTANT:** Migrating to RTK or RTK Query would be a logic change. For v1, the safe path is to keep the same action/selector/reducer structure and update imports to use aws-amplify v6 and AWS SDK v3 inside the action thunks.

### localStorage Bridge Pattern
`trainingPlan` and `user` selectors have a fallback pattern: read Redux state first, then fall back to `localStorage` if Redux is empty. This ensures wizard step data survives page refreshes. This pattern must be preserved exactly.

---

## 5. Shared Code (Babel-Sync) — Architecture Analysis

### File Inventory: `src/utils/common/`

| File/Directory | Exports | Purpose | Lambda Layer? |
|----------------|---------|---------|---------------|
| `index.js` | `CommonHelpers`, `CommonConstants` | Re-exports helpers and constants | No (via helpers) |
| `formatNumber.js` | `fCurrency`, `fPercent`, `fNumber`, `fShortenNumber`, `fData`, `fromCentsFormat` | Number formatting with `numeral` | Yes |
| `transactionFeeCalculator.js` | `getTransactionFeeConfig`, `calculateTransactionFee` | PayMongo fee calculation | Yes |
| `helpers/index.js` | `EventHelpers`, `OrganizationHelper`, `CategoryHelpers`, `PriceHelper`, `GeneralHelpers`, `QueryHelpers`, `CtxConstructor` | Aggregated helper exports | Yes |
| `helpers/generalHelpers.js` | `sortByField`, `extractOperationName`, `isPublicOperation` | Sort, GraphQL operation inspection | Yes |
| `helpers/queryHelpers.js` | `recursiveFunc` | Paginated GraphQL query helper | Yes (CRITICAL — used by calendar actions) |
| `helpers/ctxConstructor.js` | `constructCtx`, `constructCtxFromValues` | Build ctx object for Lambda mutations | Yes (CRITICAL — used by Lambda resolvers) |
| `helpers/eventHelper.js` | (event-related helpers) | (out of scope) | Yes |
| `helpers/organizationHelper.js` | (org helpers) | (out of scope) | Yes |
| `helpers/categoryHelper.js` | (category helpers) | (out of scope) | Yes |
| `helpers/priceHelper.js` | (price helpers) | Used for payment calculations | Yes |
| `vdot/vdotCalculatorHelper.js` | `danielsRunningFormula`, `calculateMaxHR`, `formatMinutesToMMSS`, etc. | Jack Daniels running formula — CORE BUSINESS LOGIC | Yes |
| `vdot/dateHelper.js` | `getStartOfWeek`, `getEndOfWeek`, `getCurrentWeekRange`, `getNextWeekRange`, `calculateWeeksBetween`, `isAfter9AM`, `isFriday`, `isSunday`, `isOptimalGenerationTime`, `calculateRemainingWeeks` | Week date calculations for training plan | Yes (used by trainingPlan actions) |
| `vdot/paceCalculations.js` | `calculateTrackEquivalent`, `calculateHeartRateRanges` | Pace/HR zone calculations | Yes |
| `vdot/activitySummaryHelper.js` | `formatWorkoutSet`, `formatActivitySummary` | AI prompt formatting for activities | Yes (CRITICAL — used by Lambda for Bedrock prompts) |
| `vdot/distanceEligibilityHelper.js` | `getEventDistanceInKm`, `getWeeksUntilEvent`, `isDistanceEligible` | Distance/week checks for plan generation | Yes |

### File Inventory: `src/constants/common/`

| File | Key Exports | Purpose | Lambda Layer? |
|------|-------------|---------|---------------|
| `index.js` | `DEFAULT_REGION`, `NeedsCTXQueries`, all from `applications.js`, `SUBSCRIPTION_STATUS`, `TRAINING_PLAN_STATUS` | Master re-export | Yes |
| `calendar.js` | `ACTIVITY_TYPES`, `ACTIVITY_SUBTYPES`, `ACTIVITY_COMPLETION_STATUS`, `DISTANCE_UNITS`, `WORKOUT_SET_TYPES`, `WORKOUT_INTENSITY`, `ACTIVITY_COLORS`, `CROSS_TRAINING_TYPES`, training plan modal data | All calendar domain constants | Yes |
| `trainingPlan.js` | `PROCESSING_STATUS`, `MODAL_TYPES`, `TRAINING_PLAN_STATUS`, `SUBSCRIPTION_STATUS`, `TRAINING_PLAN_CREDITS`, `BEDROCK_MODELS`, `ANTHROPIC_MODELS`, `AI_MODEL_TO_USE`, `NEXT_WEEK_PLAN_STEPS`, `EXPERIENCE_LEVEL`, `MINIMUM_TRAINING_WEEKS`, `TRAINING_PHASES`, `PHASE_TYPES`, `RACE_DISTANCE_OPTIONS`, `RATE_LIMITER_CONFIG` | All training plan constants including Bedrock model IDs | Yes (CRITICAL) |
| `applications.js` | `APP_INTEGRATION_ID`, `APP_INTEGRATION_STATUS`, `APP_INTEGRATIONS`, `GARMIN_SYNC_STATUS`, `GARMIN_ACTIVITY_TYPE`, `GARMIN_SOURCE_TYPE`, `GARMIN_HRV_STATUS`, `GARMIN_SYNC_TYPE` | Garmin and integration constants | Yes |

### Babel-Sync Pipeline Analysis

**Mechanism:**
```
src/utils/common/**/*.js  (ES modules, modern JS)
    ↓  babel --config-file ./babel.config.json
amplify/.../opt/utils/common/**/*.js  (CommonJS: "use strict", exports.X = ...)
```

**babel.config.json target:** `"node": "14"` — transforms to Node 14 compatible CommonJS

**Critical finding: The compiled layer is STALE.**
- `src/constants/common/trainingPlan.js`: 707 lines (source)
- `amplify/.../opt/constants/common/trainingPlan.js`: 940 lines (compiled — older version with more content)

This means the last `npm run amplify-sync` was run before several constants were deleted/refactored from `trainingPlan.js`. The compiled Lambda layer has constants that no longer exist in the frontend source. This creates a divergence risk: Lambda functions may be using constants that the frontend no longer exports, or using different values.

**Action required for migration:** Run `npm run amplify-sync` against the source and compare the diff before migrating to understand exactly which constants diverged.

### Design Proposal: TypeScript Shared Package for New Stack

**Option A: Shared TypeScript package (`packages/shared/`) — RECOMMENDED**

Structure:
```
pickpacer_app/
├── packages/
│   └── shared/
│       ├── package.json          # { "name": "@pickpacer/shared", "exports": ... }
│       ├── tsconfig.json
│       └── src/
│           ├── constants/        # calendar.ts, trainingPlan.ts, applications.ts
│           └── utils/
│               ├── helpers/      # generalHelpers.ts, queryHelpers.ts, ctxConstructor.ts
│               └── vdot/         # vdotCalculatorHelper.ts, dateHelper.ts, paceCalculations.ts
├── src/                          # Vite frontend (imports @pickpacer/shared)
└── amplify/
    └── functions/
        └── **/handler.ts         # Lambdas (also import @pickpacer/shared)
```

Frontend (Vite): imports `@pickpacer/shared` as a workspace package — Vite handles TypeScript natively, no compilation step needed.

Lambda functions (Amplify Gen 2 `defineFunction`): the bundler (esbuild, invoked by `ampx`) resolves `@pickpacer/shared` and bundles the TypeScript directly into the Lambda ZIP. No separate Babel compile step needed.

**Why this beats Option B (adapted babel-sync):**
- TypeScript types flow end-to-end — catch type mismatches at build time
- esbuild (used by Amplify Gen 2) is faster than Babel and handles TypeScript natively
- No separate sync script to remember to run — bundling is automatic at deploy time
- Monorepo structure is idiomatic for Next.js/Vite projects

**Why this beats Option C (split utils):**
- Calendar constants (`calendar.ts`) are used by BOTH the frontend (rendering) AND Lambda (`activitySummaryHelper` builds Bedrock prompts using the same constants). Splitting would require duplicating them.
- `BEDROCK_MODELS`, `PROCESSING_STATUS`, `NEXT_WEEK_PLAN_STEPS` — all in `trainingPlan.ts` — are referenced by both `trainingPlan/actions.js` (frontend) and Lambda functions.

**Implementation note:** Amplify Gen 2 uses esbuild for Lambda bundling. A TypeScript monorepo workspace package is bundled at deploy time — no separate Lambda layer copy needed for the shared code. The Lambda layer (`pickpacer-generalLayer`) is reserved for npm packages (PayMongo, Garmin SDK, etc.), not for internal shared code.

**`moment-timezone` dependency in shared code:** `dateHelper.js` and `generalHelpers.js` use `moment-timezone`. Since logic freeze applies, keep `moment-timezone` in the shared package for v1. The Lambda layer already includes `moment-timezone`.

---

## 6. Modules (API Fetching Patterns)

### Module Directory Structure
```
src/modules/
├── alerts/       # createAlert action
├── app/          # getApp, feature toggles, constants
├── applications/ # Garmin connect/disconnect
├── calendar/     # getActivities, createActivity, updateActivity, deleteActivity
├── event/        # (out of scope)
├── events/       # (out of scope)
├── organization/ # (out of scope)
├── promoCodes/   # promo code validation
├── races/        # (out of scope)
├── registration/ # (out of scope)
├── results/      # (out of scope)
├── scheduledTask/# scheduled task management
├── trainingPlan/ # plan generation, credits, beta access, payment
└── user/         # auth, profile, VDOT
```

### API Fetch Pattern
All GraphQL calls go through `src/utils/fetch/index.js`:

```javascript
// Source: /home/lenovo/paxers_amplify_4/src/utils/fetch/index.js
import { API } from 'aws-amplify'; // Amplify v4

export default {
  graphql: async (request, options = {}) =>
    new Promise((resolve, reject) =>
      (async () => {
        const isPublicOps = options?.isPublicOps || isPublicOperation(request, publicQueries);
        return await API.graphql({
          ...request,
          authMode: isPublicOps ? 'API_KEY' : 'AMAZON_COGNITO_USER_POOLS',
          variables: {
            ...request?.variables,
            ...(requestQueryNeedsCTX ? ctxConstructor() : {}),
          },
        })
      })()
    ),
};
```

Key characteristics:
1. Single fetch wrapper for all GraphQL calls (no REST calls from frontend)
2. Auth mode selection: `publicQueries` list → `API_KEY`, everything else → `AMAZON_COGNITO_USER_POOLS`
3. CTX injection: `NeedsCTXQueries` list → injects `{ ctx: { user: { userId, userEmail, fullName } } }` into variables (for Lambda resolver context)
4. Error propagation: throws on GraphQL errors (modules handle them in try/catch)

### Gen 2 Migration Pattern for `utils/fetch`

The new fetch wrapper must:
```typescript
// Gen 2 equivalent
import { generateClient } from 'aws-amplify/data';
import { fetchAuthSession } from 'aws-amplify/auth';

// For typed queries from generated schema:
const client = generateClient<Schema>();
const result = await client.models.RunnerActivity.list();

// For custom queries/mutations (AppSync JS resolvers):
const result = await client.graphql({
  query: customQuery,
  variables: { input: {...} }
});
```

Auth mode in Gen 2 is set per-client or per-call via `authMode` parameter. The `NeedsCTXQueries`/`publicQueries` dispatch mechanism must be replicated in the Gen 2 wrapper.

### Error Handling Pattern
All module actions use try/catch and dispatch `createAlert('CUSTOM_ERROR', message)` on failure. This pattern is preserved in migration.

---

## 7. Package Reuse Analysis

### REUSE (same or upgraded version)
| Package | Old Version | New Version | Notes |
|---------|------------|-------------|-------|
| `@fullcalendar/core` | ^6.1.17 | ^6.1.17 | Calendar stays — no v7 breaking changes for this use case |
| `@fullcalendar/daygrid` | ^6.1.17 | ^6.1.17 | Same |
| `@fullcalendar/interaction` | ^6.1.17 | ^6.1.17 | Needed for drag-drop |
| `@fullcalendar/react` | ^6.1.17 | ^6.1.17 | Same |
| `@fullcalendar/timegrid` | ^6.1.17 | ^6.1.17 | For week view |
| `@fullcalendar/list` | ^6.1.17 | ^6.1.17 | For list view |
| `@fullcalendar/timeline` | ^6.1.17 | ^6.1.17 | Optional |
| `@hookform/resolvers` | ^2.x | ^3.x | Upgrade for RHF v7 compat |
| `@iconify/react` | ^3.2.1 | ^5.2.1 | Template uses v5 — upgrade |
| `apexcharts` | ^3.35.0 | ^4.5.0 | Template uses v4 — upgrade |
| `react-apexcharts` | ^1.4.0 | ^1.7.0 | Template uses v1.7 |
| `dayjs` | ^1.11.10 | ^1.11.13 | Keep for new date work |
| `react-hook-form` | ^7.33.0 | ^7.x latest | Keep |
| `react-dropzone` | ^14.2.1 | ^14.x | Keep for avatar upload |
| `yup` | ^0.32.11 | ^1.x | Consider upgrading |
| `lodash` | ^4.17.21 | ^4.17.21 | Keep |
| `numeral` | ^2.0.6 | ^2.0.6 | Needed by formatNumber.js |
| `moment-timezone` | ^0.5.34 | ^0.5.x | KEEP — frozen logic, in Lambda layer |
| `uuid` | ^8.3.2 | ^9.x | Upgrade |
| `react-beautiful-dnd` | ^13.1.1 | ^13.1.1 | Used for drag-drop in calendar |
| `@dnd-kit/core` | ^6.0.8 | ^6.x | Keep |
| `@dnd-kit/sortable` | ^7.0.2 | ^7.x | Keep |
| `@dnd-kit/utilities` | ^3.2.1 | ^3.x | Keep |
| `simplebar-react` | ^2.3.6 | ^3.3.0 | Template uses v3 — upgrade |
| `react-number-format` | ^5.4.2 | ^5.x | Keep for pace input |
| `change-case` | ^4.1.2 | ^5.x | Used by UserAccount for tab labels |
| `date-fns` | ^2.28.0 | ^2.x or ^3.x | Used by distanceEligibilityHelper |
| `notistack` | ^2.0.5 | ^3.x | Notification snackbars |
| `react-markdown` | ^8.0.3 | ^9.x | Keep for notes rendering |
| `react-phone-input-2` | ^2.15.0 | ^2.x | Profile page |
| `select-philippines-address` | ^1.0.6 | ^1.x | Profile address |
| `papaparse` | ^5.4.1 | ^5.x | CSV export |

### REPLACE (must find Gen 2 equivalent)
| Old Package | Reason | Replacement |
|-------------|--------|-------------|
| `aws-amplify` v4 | Gen 1 Amplify client | `aws-amplify` v6 (modular API) |
| `@aws-amplify/ui-react` v1 | Old UI components | `@aws-amplify/ui-react` v6 (or drop — use MUI v7) |
| `connected-react-router` | react-router v5 specific | Drop — react-router-dom v7 has built-in history |
| `history` v4 | Peer dep of connected-react-router | Drop |
| `react-router-dom` v5 | Old routing API (`useHistory`, `Switch`, `Route`) | `react-router-dom` v7 (`useNavigate`, `Routes`, `Route`) |
| `react-scripts` v5 | CRA build toolchain | Vite 6 + `@vitejs/plugin-react-swc` |

### DROP (not needed in new stack)
| Package | Reason |
|---------|--------|
| `redux` + `redux-actions` + `redux-devtools-extension` | If migrating to RTK; keep if preserving classic Redux |
| `redux-promise` | Replace with RTK Query or keep with thunks |
| `redux-thunk-fsa` | Replace with standard RTK thunks if migrating |
| `reselect` | RTK includes reselect; keep if not migrating |
| `aws-sdk` v2 | Frontend should never have this — remove entirely |
| `bcryptjs` | Password hashing belongs in Lambda, not frontend |
| `fs` v0.0.1-security | Dummy package, remove |
| `prop-types` | Not needed with TypeScript |
| `react-jsx-runtime` | Provided by React — remove duplicate |
| `framer-motion` v6 | MUI v7 does not use framer-motion — verify usage |
| `autosuggest-highlight` | Only used for autocomplete UX — verify usage |
| `highlight.js` | Code highlighting — verify if used in v1 scope |
| `react-image-lightbox` | Unmaintained — verify usage |
| `react-lazyload` | Verify if needed with React 19 |
| `react-slick` | Carousel — not in v1 scope |
| `react-spreadsheet-import` | Only for event org import — out of scope |
| `xlsx` | Only for event/org export — out of scope |
| `export-from-json` | Only for event/org export — out of scope |
| `json-2-csv` | Only for event/org — out of scope |
| `jose` | JWT decode — Cognito user pools handled by Amplify |
| `react-i18next` | i18n — not in v1 scope |
| `react-lazyload` | Verify |
| `react-input-mask` | Phone input — check if react-phone-input-2 replaces |
| `rehype-raw` | With react-markdown — keep if markdown is kept |
| `react-quill` | Rich text editor — only for notes; verify usage |
| `stylis` + `stylis-plugin-rtl` | RTL support — not needed for this app |

### Key Upgrade Risks
- **`react-router-dom` v5 → v7**: `useHistory()` → `useNavigate()`, `<Switch>` → `<Routes>`, `<Redirect>` → `<Navigate>`. CustomCalendarPage uses `useHistory` for routing to profile. This must be updated.
- **`connected-react-router`**: The Redux router middleware must be dropped. React Router v7 manages its own history. CustomCalendarPage uses `history.push(...)` — must be replaced with `navigate(...)`.
- **MUI v5 → v7**: Most components have direct equivalents but the `@mui/styles` package (JSS-based) is completely removed in v7. Any `makeStyles`/`withStyles` usage must be converted to `sx` prop or `styled()`. The source does not appear to use `makeStyles` in these pages (uses `sx` props throughout).

### New Stack Additions (not in source)
| Package | Purpose | Reason |
|---------|---------|--------|
| `@aws-amplify/backend` | Amplify Gen 2 backend definition | Gen 2 IaC |
| `@aws-amplify/backend-cli` | `ampx` CLI | Gen 2 sandbox |
| `@capacitor/core` ~7.x | iOS/Android bridge | Mobile build |
| `@capacitor/ios`, `@capacitor/android` | Platforms | Mobile build |
| `typescript` ~5.8 | Type safety | New stack requirement |
| `vite` ~6.x | Build tool | Replaces react-scripts |
| `@vitejs/plugin-react-swc` | React transform | Vite plugin |
| `es-toolkit` | Utility functions | Template uses instead of lodash |
| `minimal-shared` | Minimal UI helpers | Template uses |

---

## 8. MUI Template Reference

**Location:** `/home/lenovo/material-kit-react/`
**MUI Version:** `@mui/material` ^7.0.1
**React Version:** ^19.1.0
**Router:** `react-router-dom` ^7.4.1

### Template Structure
```
src/
├── _mock/          # Mock data (can be removed for production)
├── app.tsx         # Root app component
├── components/     # Shared components (Page, Iconify wrappers, etc.)
├── config-global.ts# Global config
├── layouts/        # Layout components (dashboard, auth)
├── main.tsx        # Entry point
├── pages/          # Page-level components
├── routes/         # React Router v7 route definitions
├── sections/       # Feature sections (dashboard sections)
├── theme/          # MUI v7 theme config
└── utils/          # Utility functions
```

### Template Key Patterns
- Uses `@iconify/react` v5 (same icon set — no icon migration needed)
- Uses `apexcharts` v4 (upgrade from v3 in source)
- Uses `es-toolkit` as lodash replacement (verify compatibility)
- Uses `minimal-shared` package for shared hooks/utilities
- Uses `simplebar-react` v3 (upgrade from v2 in source)
- No Redux — uses React context and local state. Redux must be ADDED.
- No Amplify — must be added.
- No FullCalendar — must be added for CustomCalendarPage.

### CustomCalendarPage → MUI v7 Mapping
| Source Component | MUI v7 Equivalent | Notes |
|-----------------|-------------------|-------|
| `Card`, `Button`, `Container`, `Box`, `Stack`, `Typography` | Same — direct port | MUI v7 API is backwards compatible for these |
| `LoadingButton` | `@mui/lab` — same | Still in lab |
| `LinearProgress`, `CircularProgress`, `Skeleton` | Same | Direct port |
| `Dialog*` components | Same | Direct port |
| `Fab` | Same | Direct port |
| `Fade` | Same | Direct port |
| `useTheme`, `alpha` | `@mui/material/styles` — same | Direct port |
| Custom `setColor.main` theming | `theme.vars` in MUI v7 CSS vars | May need update |
| `customShadows.z1`, `customShadows.z8` | Custom theme extension — must port | Not built-in |

### UserAccount → MUI v7 Mapping
| Source Component | MUI v7 Equivalent | Notes |
|-----------------|-------------------|-------|
| `Tabs`, `Tab` | Same | Direct port |
| `capitalCase` from `change-case` | Same — upgrade to v5 API | |
| `useTabs` custom hook | Must port or replace | Check if `minimal-shared` has equivalent |

---

## 9. Capacitor Readiness Flags

### CustomCalendarPage Flags

| Pattern | Issue | Severity | Fix |
|---------|-------|----------|-----|
| `useHistory()` from react-router-dom v5 | `useHistory` does not exist in RRD v7 | HIGH | Replace with `useNavigate()` |
| `window.history.replaceState()` | Works in WebView | LOW | Fine for Capacitor |
| `window.location.search` for URL params | Works in WebView | LOW | Fine for Capacitor |
| `BrowserRouter` (implied by source routing) | Must use `HashRouter` or `MemoryRouter` in Capacitor WebView | HIGH | See MOBILE-02 in REQUIREMENTS.md |
| `document.head.appendChild(styleEl)` for DnD CSS | Works in WebView | LOW | Fine |
| Drag-and-drop via `react-beautiful-dnd` | Touch support exists in rbd | MEDIUM | Test on mobile — may conflict with mobile scrolling |
| `isDesktop = useResponsive('up', 'sm')` | Good — already has mobile layout | LOW | No change needed |
| FAB with fixed positioning | Works but may conflict with bottom nav | MEDIUM | Adjust `bottom` offset for bottom nav bar (MOBILE-08) |
| `getLocalStorageItem`/`setLocalStorageItem` | localStorage works in WebView but has eviction risk on iOS | MEDIUM | See MOBILE-07 — must use Capacitor Preferences for timer/training plan state |

### UserAccount Page Flags

| Pattern | Issue | Severity | Fix |
|---------|-------|----------|-----|
| `useLocation()` for tab detection | Works in Capacitor | LOW | No change |
| Garmin OAuth tab (`AppConnections`) | OAuth redirect must use `@capacitor/browser` | HIGH | See MOBILE-06 — `signInWithRedirect` issue applies here |

### CalculatorPage Flags
No Capacitor issues — pure UI form, no web-only APIs.

### General Flags Across All Pages
| Pattern | Issue | Severity | Fix |
|---------|-------|----------|-----|
| `@fullcalendar/react` | No mobile-specific issues; drag-drop may need touch tuning | MEDIUM | Test on iOS/Android |
| `moment-timezone` (frozen) | No Capacitor issue | NONE | Fine |
| Avatar/file upload via presigned URLs | Works but must ensure CORS includes Capacitor origin | MEDIUM | INFRA-04 covers CORS |
| `react-beautiful-dnd` touch events | rbd has touch support but it can conflict with native scroll | MEDIUM | Test mobile specifically |

---

## RESEARCH COMPLETE

**Phase:** 1 (supplemental frontend & shared-code research)
**Confidence:** HIGH

### Key Findings
1. CustomCalendarPage is ~1,700 lines with 11+ Redux selectors, 15+ useState hooks, drag-drop, 8 modal types, and payment-redirect re-entry — it is the highest complexity migration target.
2. Redux is classic (not RTK) using `redux-actions` + `redux-thunk-fsa` + `reselect`. Migrating to RTK would be a logic change; v1 should preserve the action/selector/reducer pattern and only update the Amplify client calls inside thunks.
3. The babel-sync compiled layer is STALE — the source `trainingPlan.js` is 233 lines shorter than the compiled version, meaning ~64 constants have been removed from source but not re-synced to the layer. Run `npm run amplify-sync` and diff before migrating.
4. The recommended shared-code architecture for the new TypeScript stack is a workspace package (`packages/shared/`) imported by both the Vite frontend and Amplify Gen 2 Lambda functions — esbuild bundles it automatically at deploy time, replacing the babel-sync script.
5. `react-router-dom` v5 → v7 is the most breaking frontend change: `useHistory` → `useNavigate`, `<Switch>` → `<Routes>`, `BrowserRouter` → `HashRouter` for Capacitor. CustomCalendarPage must be updated for this.

### Files Created
`/home/lenovo/pickpacer_app/.planning/phases/01-pre-planning-audits/01-RESEARCH-FRONTEND.md`

### Confidence Assessment
| Area | Level | Reason |
|------|-------|--------|
| Page Architecture | HIGH | Read all 3 pages line-by-line |
| Redux State | HIGH | Read store.js, rootReducers.js, all 3 relevant slices |
| Shared Code (babel-sync) | HIGH | Read all source files + compiled output + ran diff |
| API Fetching | HIGH | Read fetch/index.js and action files |
| Package Reuse | MEDIUM | Based on package.json analysis + template comparison; actual compat verification at execution time |
| Capacitor Readiness | MEDIUM | Static analysis — runtime testing required |

### Open Questions
1. Does `useTabs` in `UserAccount.js` come from the Minimal UI template? If so it may already be in `minimal-shared`. Verify before re-implementing.
2. `react-beautiful-dnd` is archived/unmaintained — the source uses it for drag-drop reordering within calendar days. For v1 (logic freeze), keep it as-is. Flag for v2.
3. The compiled Lambda layer has constants that no longer exist in the source. Identify which Lambda functions depend on the removed constants before the sync is re-run to avoid breaking those Lambdas.
4. `moment-timezone` is hardcoded to `'Asia/Manila'` in `dateHelper.js`. This is intentional business logic (training plan generation is Manila-time-aware). Preserve exactly.
5. `framer-motion` is in `package.json` but MUI v7 no longer uses it. Verify if any custom components in the source use it directly before dropping.
