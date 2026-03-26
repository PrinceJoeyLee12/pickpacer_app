# AUDIT-08: Redux State Architecture

**Phase:** 1 — Pre-Planning Audits
**Produced:** 2026-03-26
**Confidence:** HIGH — findings derived from direct source code reading of paxers_amplify_4

---

## Summary

The store uses classic `createStore` (NOT Redux Toolkit's `configureStore`) with `redux-actions` `handleActions` pattern. Every slice module follows the same four-file structure: `actions.js` (thunks using `createAction`), `types.js` (action type string constants), `selector.js` (reselect selectors), `index.js` (reducer with `handleActions`). Middleware chain: `routerMiddleware(history)`, `reduxThunkFsa`, `redux-promise`. There are 14 slices in total, 7 in scope for v1. The `trainingPlan` and `user` selectors use a localStorage bridge pattern — selectors read Redux state first, then fall back to `localStorage` if Redux is empty (critical for wizard step persistence across page refreshes). **Migration Decision: preserve classic Redux for v1.** Migrating to RTK would be a business logic change (frozen logic rule applies). Only change inside thunks: replace `API.graphql()` (Amplify v4) with `generateClient()` (Amplify v6).

---

## 1. Store Configuration

**File:** `src/store.js`

```javascript
import { legacy_createStore as createStore, applyMiddleware } from 'redux';
import { routerMiddleware } from 'connected-react-router';
import { composeWithDevTools } from 'redux-devtools-extension';
import { createBrowserHistory } from 'history';
import reduxThunkFsa from 'redux-thunk-fsa';
import promiseMiddleware from 'redux-promise';
import createRootReducer from './rootReducers';

const history = createBrowserHistory();
const middlewares = [routerMiddleware(history), reduxThunkFsa, promiseMiddleware];
const store = createStore(createRootReducer(history), {}, composeWithDevTools(applyMiddleware(...middlewares)));

export { store, history };
```

Key details:
- Uses `legacy_createStore` (Redux v5 compatibility alias for `createStore`)
- `createBrowserHistory` from `history` v4 (peer dep of `connected-react-router`)
- `composeWithDevTools` from `redux-devtools-extension`
- Root reducer is a function that receives `history` and returns `combineReducers({...})`

---

## 2. Middleware Chain

| Middleware | Package | Purpose | Gen 2 Status |
|-----------|---------|---------|-------------|
| `routerMiddleware(history)` | `connected-react-router` | Syncs router state to Redux; enables `history.push()` from actions | **DROP** — react-router-dom v7 manages its own history; remove from middleware chain |
| `reduxThunkFsa` | `redux-thunk-fsa` | FSA-compliant thunk dispatch; allows `createAction(TYPE, async (dispatch, getState) => {...})` pattern | **KEEP** — thunk pattern is preserved for v1 |
| `promiseMiddleware` | `redux-promise` | Automatically resolves promise-returning actions; dispatches fulfilled/rejected variants | **KEEP** — used throughout all async module actions |

---

## 3. Root Reducer Shape

**File:** `src/rootReducers.js`

```
state {
  router          // connected-react-router — DROP (react-router v7 handles own history)
  app             // feature toggles, getApp — IN SCOPE
  user            // auth, profile, VDOT data, subscriptions, beta access — IN SCOPE
  organization    // org management — OUT OF SCOPE (excluded per project spec)
  event           // single event — OUT OF SCOPE
  events          // events list — OUT OF SCOPE
  races           // race data — OUT OF SCOPE
  alerts          // notification toasts — IN SCOPE
  registration    // registration flow — OUT OF SCOPE
  results         // race results — OUT OF SCOPE
  calendar        // activities array, loading, current activity — IN SCOPE
  trainingPlan    // form data, next week plan, active plan, credits, beta access, payment — IN SCOPE
  applications    // Garmin/COROS connection state — IN SCOPE
  promoCodes      // promo code validation state — IN SCOPE
  scheduledTask   // scheduled task management — MINOR (migrate as-is, no page depends on it)
}
```

**In scope for v1:** `app`, `user`, `alerts`, `calendar`, `trainingPlan`, `applications`, `promoCodes`
**Out of scope:** `organization`, `event`, `events`, `races`, `registration`, `results` (and their corresponding module directories)
**Router slice:** `router` — drop; connected-react-router is removed in Gen 2 stack

---

## 4. Module Pattern

Every module directory contains (consistent across all 14 modules):

```
src/modules/{name}/
├── actions.js     # Thunk actions using createAction from redux-actions
├── types.js       # Action type string constants (e.g., 'GET_ACTIVITIES')
├── selector.js    # reselect selectors (createSelector)
├── index.js       # Reducer using handleActions from redux-actions
├── constants.js   # (optional) module-specific constants
└── helper.js      # (optional) pure helper functions
```

**Async pattern** (every in-scope action):
```javascript
import { createAction } from 'redux-actions';
export const getActivities = createAction('GET_ACTIVITIES', async (dispatch, getState) => {
  try {
    const result = await fetch.graphql({ query: runnerActivitiesByUserId, variables: {...} });
    return result.data;
  } catch (err) {
    dispatch(createAlert('CUSTOM_ERROR', err.message));
  }
});
```

This is the `redux-thunk-fsa` pattern. NOT saga, NOT RTK Query. All GraphQL calls go through `utils/fetch/index.js` wrapper.

---

## 5. Per-Slice Deep Dive

### 5.1 calendar slice

**State shape:**
```javascript
{
  activities: [],          // Array of all user's RunnerActivity objects (loaded once on mount)
  currentActivity: null,   // Currently selected/open activity
  isLoading: false,        // Loading flag for activities fetch
  errors: [],              // Error array
  view: 'month',           // FullCalendar view type: 'day' | 'week' | 'month'
}
```

**Actions:**

| Action | Type Constant | Description |
|--------|--------------|-------------|
| `getActivities()` | `GET_RUNNER_ACTIVITIES` | Paginated fetch via `recursiveFunc` + `runnerActivitiesByUserId` |
| `createActivity(data, vdotId, options)` | `CREATE_RUNNER_ACTIVITY` | Creates activity, returns updated activities |
| `updateActivity(id, data, options)` | `UPDATE_RUNNER_ACTIVITY` | Updates activity by id; used for drag-drop |
| `deleteActivity(id)` | `DELETE_RUNNER_ACTIVITY` | Removes activity from array |
| `setCurrentActivity(activity)` | `SET_CURRENT_ACTIVITY` | Opens activity detail |
| `clearCurrentActivity()` | `CLEAR_CURRENT_ACTIVITY` | Closes modal |

**Selectors:**

| Selector | Returns |
|----------|---------|
| `activitiesSelector` | `state.calendar.activities` array |
| `activitiesLoadingSelector` | `state.calendar.isLoading` |
| `currentActivitySelector` | `state.calendar.currentActivity` |
| `activitiesErrorSelector` | `state.calendar.errors` |
| `activityViewSelector` | `state.calendar.view` |
| `activitiesByDateSelector(date)` | Factory: filters activities by date (moment comparison) |
| `calendarEventsSelector` | Maps activities to FullCalendar event format with `ACTIVITY_COLORS` |

---

### 5.2 trainingPlan slice

**State shape:**
```javascript
{
  formData: {},              // Wizard form data (mirrors localStorage PICK_PACER.TRAINING_PLAN_FORM_DATA)
  nextWeekPlan: {},          // Next week modal wizard state (mirrors localStorage PICK_PACER.NEXT_WEEK_PLAN_DATA)
  activeTrainingPlan: null,  // The currently active plan object
  userTrainingPlans: [],     // Array of all user's training plans
  credits: {},               // { creditsAvailable, creditsUsed, subscriptionStatus, targetDate, remainingWeeks }
  betaAccess: {},            // Per-feature beta access map { [featureKey]: { hasAccess, ... } }
  creditPaymentIntent: null, // PayMongo payment intent object
  paymentOptions: [],        // Available PayMongo payment methods
  isLoading: false,
  weekPlanLoading: false,
  nextWeekPlanLoading: false,
  error: null,
}
```

**IMPORTANT — localStorage bridge pattern:**

The `trainingPlan` selectors fall back to `localStorage` if Redux state is empty. This ensures wizard step data survives page refreshes. Pattern example:

```javascript
export const formDataSelector = createSelector(
  (state) => state.trainingPlan.formData,
  (reduxFormData) => {
    if (reduxFormData && Object.keys(reduxFormData).length > 0) return reduxFormData;
    const localStorageData = getLocalStorageItem(TRAINING_PLAN_FORM_DATA_KEY, LOCAL_STORAGE.PICK_PACER);
    return localStorageData || {};
  }
);
```

All step-specific selectors (`formDataSelector`, `nextWeekPlanDataSelector`, `nextWeekPlanCurrentStepSelector`, etc.) follow this pattern. **Must be preserved exactly in migration.**

**Key selectors for CustomCalendarPage:**

| Selector | Returns |
|----------|---------|
| `hasActiveTrainingPlanSelector` | Boolean — whether any plan has `isActive === true` |
| `activeTrainingPlanSelector` | `state.trainingPlan.activeTrainingPlan` |
| `nextWeekPlanEligibilitySelector` | `{ isEligible: bool, reason: string }` — complex logic |
| `nextWeekPlanCurrentStepSelector` | Current wizard step string (with localStorage fallback) |
| `trainingPlanCreditsSelector` | Credits object |
| `creditsAvailableSelector` | Credits balance number |
| `creditPaymentIntentSelector` | PayMongo payment intent |
| `paymentOptionsAvailableSelector` | Filtered payment method list |

---

### 5.3 user slice

**State shape:**
```javascript
{
  isAuth: false,             // Authentication status
  data: {                    // User profile object
    id: string,              // DynamoDB record id
    userId: string,          // Cognito sub (different from id!)
    email: string,
    firstName: string,
    lastName: string,
    isEmailVerified: boolean,
    profilePhoto: object,    // { key, bucket, region }
    phoneNumber: string,
    birthDate: string,
    address: { primaryAddress, billingShippingAddress }
  },
  activeVdot: null,          // Current VDOT record
  vdotData: [],              // All VDOT records
  subscription: null,        // Subscription info
  betaAccessList: [],        // Beta features list
  isLoading: false,
  isSuccess: false,
  errors: [],
}
```

**Key selectors:**

| Selector | Returns |
|----------|---------|
| `isAuthSelector` | `state.user.isAuth` |
| `isEmailConfirmedSelector` | `state.user.data.isEmailVerified` |
| `userIdSelector` | `state.user.data.id` (DynamoDB id, NOT Cognito sub) |
| `userSubIdSelector` | `state.user.data.userId` (Cognito sub) |
| `activeVdotSelector` | `state.user.activeVdot` |
| `vdotDataSelector` | `state.user.vdotData` |
| `userSubscriptionSelector` | `state.user.subscription` |
| `userBetaAccessListSelector` | `state.user.betaAccessList` |
| `isAuthAndConfirmedSelector` | `isAuth && isEmailVerified` |

**CRITICAL:** `userIdSelector` returns `state.user.data.id` (the DynamoDB RunnerUser record id) — NOT the Cognito user sub. `userSubIdSelector` returns `state.user.data.userId` (the Cognito sub). Lambda resolvers use the Cognito sub for owner-based access; the DynamoDB id is used for direct record lookup. Preserve this distinction exactly.

---

### 5.4 app slice

**State shape:**
```javascript
{
  featureToggles: {},   // Feature flag map { RELEASE5: bool, GENERATE_TRAINING_PLAN_IS_LIVE: bool, ... }
  constants: {},        // App-level constants from DynamoDB (overrides hardcoded TRAINING_PLAN_CREDITS values)
}
```

**Actions:**

| Action | Description |
|--------|-------------|
| `getApp()` | Fetches feature toggles and app constants from AppSync |

**Selectors:**

| Selector | Returns |
|----------|---------|
| `featureTogglesSelector` | `state.app.featureToggles` map |

---

### 5.5 applications slice

**State shape:**
```javascript
{
  garminConnection: null,   // Garmin connection status
  corosConnection: null,    // COROS connection status
  isLoading: false,
}
```

**Actions:** `connectGarmin`, `disconnectGarmin`, `connectCoros`, `disconnectCoros`, `getAppConnections`

---

### 5.6 alerts slice

**State shape:**
```javascript
{
  alerts: [],   // Array of active toast notifications
}
```

**Actions:**

| Action | Signature | Description |
|--------|-----------|-------------|
| `createAlert(type, message)` | `createAlert('CUSTOM_ERROR', 'Something went wrong')` | Creates toast notification; dispatched from every module on error |

---

### 5.7 promoCodes slice

**State shape:**
```javascript
{
  promoCode: null,        // Validated promo code object
  isLoading: false,
  error: null,
}
```

**Actions:** `validatePromoCode(code)`, `clearPromoCode()`

---

## 6. State Consumed by Page

| Page | Slices | Selectors Used | Actions Dispatched |
|------|--------|---------------|-------------------|
| CustomCalendarPage | calendar, trainingPlan, user, app, alerts | 11 (see AUDIT-07 Section 1.2) | 10 (see AUDIT-07 Section 1.3) |
| UserAccount | none directly | none (all via child components) | none directly |
| CalculatorPage | none | none | none |

---

## 7. Package Versions (from package.json)

| Package | Version | Gen 2 Decision |
|---------|---------|----------------|
| `redux` | ^4.2.0 | KEEP for v1 |
| `redux-actions` | ^2.6.5 | KEEP for v1 — `handleActions` + `createAction` pattern preserved |
| `reselect` | ^4.1.6 | KEEP for v1 |
| `redux-thunk-fsa` | ^1.0.0 | KEEP for v1 |
| `redux-promise` | ^0.6.0 | KEEP for v1 |
| `redux-devtools-extension` | ^2.13.9 | KEEP for development |
| `connected-react-router` | ^8.0.1 | **DROP** — react-router v7 manages own history |
| `history` | ^4.10.1 | **DROP** — peer dep of connected-react-router |

---

## 8. Migration Decision

**Preserve classic Redux for v1.** Migrating to RTK or RTK Query requires changing:
- The `handleActions` reducer pattern → `createSlice`
- `createAction` from redux-actions → RTK `createAction` (different API)
- `createSelector` from reselect stays (RTK re-exports it)
- All async thunks → `createAsyncThunk` (different dispatch pattern)
- redux-thunk-fsa idiom → standard redux-thunk

These are logic changes, not compatible with the logic-freeze constraint. RTK migration is explicitly a v2 task.

**Only changes inside thunks for Gen 2:**
1. `API.graphql()` → `generateClient<Schema>().graphql()` or `client.models.X.list()` in `utils/fetch/index.js`
2. `Auth.currentAuthenticatedUser()` → `getCurrentUser()` from `aws-amplify/auth`
3. Remove `connected-react-router` middleware from Redux chain
4. Replace `history.push(path)` with `navigate(path)` (inside components, not Redux actions)
5. `import { API } from 'aws-amplify'` → `import { generateClient } from 'aws-amplify/data'`

The `localStorage` bridge pattern must be preserved exactly — it is business logic that ensures wizard state survives page refreshes in both the training plan form and next week plan modal.

---

## 9. Async Pattern Reference

All in-scope thunks follow this exact pattern:

```javascript
// src/modules/calendar/actions.js
import { createAction } from 'redux-actions';
import fetch from 'utils/fetch';
import { createAlert } from 'modules/alerts/actions';
import { runnerActivitiesByUserId } from 'graphql/queries';

export const getActivities = createAction('GET_RUNNER_ACTIVITIES', () => async (dispatch, getState) => {
  try {
    const state = getState();
    const userId = state.user.data.id;
    const result = await fetch.graphql({ query: runnerActivitiesByUserId, variables: { userId } });
    return { data: result.data.runnerActivitiesByUserId.items };
  } catch (err) {
    dispatch(createAlert('CUSTOM_ERROR', err.message));
  }
});
```

Gen 2 migration inside this thunk:
- Replace `fetch.graphql({ query: runnerActivitiesByUserId, ... })` with `client.graphql({ query: runnerActivitiesByUserId, ... })` where `client = generateClient<Schema>()`
- The outer `createAction` + `redux-thunk-fsa` pattern stays unchanged
