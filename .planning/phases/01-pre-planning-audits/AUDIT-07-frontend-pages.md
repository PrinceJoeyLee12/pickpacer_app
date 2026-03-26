# AUDIT-07: Frontend Pages — CustomCalendarPage, UserAccount, CalculatorPage

**Phase:** 1 — Pre-Planning Audits
**Produced:** 2026-03-26
**Confidence:** HIGH — findings derived from direct source code reading of paxers_amplify_4

---

## Summary

Three frontend pages are in scope for v1 migration. CustomCalendarPage is the most complex page in the entire app (~1,700 lines, 11+ Redux selectors, 15+ useState hooks, 8 modal types, drag-drop, and payment-redirect re-entry). It is the gating feature and requires the highest migration fidelity of any UI component. UserAccount is a tab-based settings page (4 active tabs: general, running-calendar, change_password, apps) with low intrinsic complexity, but its Garmin OAuth tab needs Capacitor-specific attention for the `@capacitor/browser` redirect flow. CalculatorPage is the simplest page in scope — a thin wrapper around `VDOTCalculatorSetup` with no Redux, no GraphQL, and no Capacitor issues. All three pages are targets for Phase 7 (calendar + profile migration).

---

## 1. CustomCalendarPage

**Source:** `/home/lenovo/paxers_amplify_4/src/pages/user/calendar/CustomCalendarPage.js`
**Lines:** ~1,700
**Relationship to Calendar.js:** `Calendar.js` in `src/pages/dashboard/` is the route-level wrapper that lazy-loads `CustomCalendarPage`. It applies layout and authorization guards. The actual logic lives entirely in `CustomCalendarPage.js`.

### 1.1 Component Tree

```
CustomCalendarPage
├── Page (title="Activity Calendar")
├── HeaderBreadcrumbs
│   └── Action Buttons: [Training Paces, Generate Plan, Add Activity]
├── Card
│   ├── CustomCalendar (FullCalendar month/week/day view — separate file)
│   └── LoadingOverlay (x2: activities loading, payment processing)
├── DailyActivityList (mobile only — shows activities for focused date)
├── FAB (mobile only — Add Activity floating action button)
├── RunnerActivityModal (create/edit activity)
├── RequiredVdotModal (no VDOT on file — blocks plan generation)
├── GenerateWeekPlanModal (initial season plan wizard)
├── NextWeekPlanModal (subsequent week generation wizard)
├── SeasonPlanGenerationModal (loading/progress for season plan)
├── WeekPlanGenerationModal (loading/progress for week plan)
├── GenerationFailureModal (error state after plan generation fails)
├── OfflineErrorModal (network offline error)
├── NotReadyForNextWeekModal (ineligibility notification)
└── PlanGenerationTimerModal (countdown timer during generation)
```

### 1.2 Redux Selectors Consumed

| Selector | Slice | What It Reads |
|----------|-------|---------------|
| `activitiesSelector` | calendar | Array of all user activities |
| `activitiesLoadingSelector` | calendar | `isLoading` boolean |
| `featureTogglesSelector` | app | Feature flags (`RELEASE5`, `GENERATE_TRAINING_PLAN_IS_LIVE`) |
| `isAuthSelector` | user | `isAuth` boolean |
| `isEmailConfirmedSelector` | user | `isEmailVerified` boolean |
| `userIdSelector` | user | `user.data.id` |
| `activeVdotSelector` | user | `user.activeVdot` (VDOT data object) |
| `hasActiveTrainingPlanSelector` | trainingPlan | Whether any plan is currently active |
| `activeTrainingPlanSelector` | trainingPlan | The active plan object |
| `nextWeekPlanEligibilitySelector` | trainingPlan | `{ isEligible, reason }` |
| `nextWeekPlanCurrentStepSelector` | trainingPlan | Current modal wizard step string |

All selectors are accessed via `useSelector` at the top of the component. The `trainingPlan` selectors fall back to `localStorage` if Redux state is empty (see localStorage bridge pattern in AUDIT-08).

### 1.3 Redux Actions Dispatched

| Action | Module | Trigger |
|--------|--------|---------|
| `getActivities()` | calendar | `onMount` (if `isAuth && isEmailConfirmed`) |
| `createActivity(data, vdotId, options)` | calendar | Modal submit (new activity) |
| `updateActivity(id, data, options)` | calendar | Modal submit (edit), event drag-drop |
| `deleteActivity(id)` | calendar | Delete button in activity modal |
| `getApp()` | app | Before opening generate plan modal |
| `getUserActiveTrainingPlan(bool)` | trainingPlan | Generate plan button click |
| `checkBetaAccess(key)` | trainingPlan | Feature-gated plan generation |
| `checkTrainingPlanCredits(userId)` | trainingPlan | After payment success |
| `processPaymentAndAddCredits({...})` | trainingPlan | URL param payment-redirect re-entry |
| `createAlert(type, message)` | alerts | Error/success notifications |

### 1.4 GraphQL Operations

All calls are indirect (via Redux module actions through `utils/fetch/index.js`):

**Activity queries/mutations:**
- `runnerActivitiesByUserId` — custom query for activity list fetch (recursive pagination via `recursiveFunc`)
- `createRunnerActivityCustom`, `updateRunnerActivityCustom`, `deleteActivityCustom` — custom mutations
- Activity-type-specific mutations: `createWorkoutActivity`, `createEasyRunActivity`, `createRaceActivity`, `createCrossTrainingActivity`, `createRestDayActivity`, `createNoteActivity` (and their `update*` variants)

**Training plan queries/mutations:**
- `generateInitialTrainingPlan`, `generateWeekTrainingPlan` — training plan generation triggers
- `activePlansbyUserId`, `betaAccessByUserId`, `trainingPlansByUserIdWithSubscriptionInfo` — custom queries

**Payment queries/mutations:**
- `fetchPaymentMethodsAvailable`, `createCreditPaymentIntent`, `processPaymentAndAddCredits` — PayMongo payment flow

### 1.5 Key Imports from utils/constants

- `constants/common/calendar`: `ACTIVITY_COMPLETION_STATUS`, `TRAINING_PLAN_MODAL_TYPE`
- `constants/common/trainingPlan`: `PROCESSING_STATUS`, `MODAL_TYPES`, `NEXT_WEEK_PLAN_STEPS`
- `constants/index`: `FeatureToggle`, `QueryParams`, `Routes`, `BetaFeatureKeys`, `DISTANCE_UNITS`
- `utils/localStorage`: `getLocalStorageItem`, `setLocalStorageItem`, `removeLocalStorageItem`, `LOCAL_STORAGE`
- `utils/timer`: `hasPendingGeneration`
- `utils/index`: `getPath`
- `utils/common/helpers/queryHelpers`: `recursiveFunc` (via calendar module actions)

### 1.6 Data Load Pattern

4-step initialization:
1. `useEffect([isAuthAndConfirmed])` → `dispatch(getActivities())` — loads all activities on mount
2. Activities arrive via Redux → `useEffect([activities])` → `mapActivitiesToEvents()` → local `events` state
3. Payment-redirect re-entry: reads URL params (`paymentStatus`, `modalType`, `paymentIntentId`) → opens appropriate modal → calls `processPaymentAndAddCredits` → cleans URL via `window.history.replaceState`
4. Pending generation check: `hasPendingGeneration()` (reads `localStorage`) → opens `PlanGenerationTimerModal`

### 1.7 Notable Patterns

- **Optimistic UI drag-drop**: Updates local `events` state immediately, then debounces API call 500ms via `updateActivity`
- **Mobile/desktop branching**: `useResponsive('up', 'sm')` drives layout throughout — mobile shows `DailyActivityList` + FAB, desktop does not
- **`isMountedRef`**: Used consistently to prevent state updates after unmount
- **`moment-timezone`**: Used for all date operations (not `dayjs`) — frozen logic, must be preserved exactly
- **`toCalendarUTCDate()`**: Normalizes activity dates to noon UTC to avoid DST shifts across timezones — CRITICAL business logic

### 1.8 Capacitor Risk Flags

| Pattern | Issue | Severity | Fix |
|---------|-------|----------|-----|
| `useHistory()` from react-router-dom v5 | `useHistory` does not exist in RRD v7 | HIGH | Replace with `useNavigate()` in Phase 7 |
| `BrowserRouter` (implied by source routing) | Must use `HashRouter` or `MemoryRouter` in Capacitor WebView | HIGH | See MOBILE-02 — configure at app root level |
| `react-beautiful-dnd` touch events | rbd has touch support but can conflict with native mobile scroll | MEDIUM | Test on iOS/Android in Phase 10 |
| FAB with fixed positioning | May conflict with bottom navigation bar | MEDIUM | Adjust `bottom` offset for bottom nav (MOBILE-08) |
| `getLocalStorageItem`/`setLocalStorageItem` | localStorage works in WebView but has eviction risk on iOS | MEDIUM | Use `@capacitor/preferences` for timer/training plan state (MOBILE-07) |
| `window.history.replaceState()` for URL cleanup | Works in WebView | LOW | Fine for Capacitor |
| `window.location.search` for URL params | Works in WebView | LOW | Fine for Capacitor |
| `document.head.appendChild(styleEl)` for DnD CSS | Works in WebView | LOW | Fine |
| `isDesktop = useResponsive('up', 'sm')` | Already has mobile layout | LOW | No change needed |

---

## 2. UserAccount

**Source:** `/home/lenovo/paxers_amplify_4/src/pages/dashboard/UserAccount.js`

### 2.1 Component Tree

```
UserAccount
├── Page (title="User: Account Settings")
├── Container
│   ├── Tabs (scrollable, value=currentTab, onChange=onChangeTab)
│   │   ├── Tab (value="general", label="General")
│   │   ├── Tab (value="running-calendar", label="Running Calendar")
│   │   ├── Tab (value="change_password", label="Change Password")
│   │   └── Tab (value="apps", label="Apps")
│   └── Box (renders active tab's component)
│       ├── AccountGeneral (active VDOT calc, avatar upload, profile form)
│       ├── CurrentVDOTDisplay (training paces, VDOT history)
│       ├── AccountChangePassword (password change form)
│       └── AppConnections (Garmin/COROS OAuth connect/disconnect)
```

### 2.2 Active Tabs

| Tab Value | Component | Purpose |
|-----------|-----------|---------|
| `general` | `AccountGeneral` | Profile info, avatar upload, active VDOT display |
| `running-calendar` | `CurrentVDOTDisplay` | VDOT and training paces history |
| `change_password` | `AccountChangePassword` | Password change form |
| `apps` | `AppConnections` | Garmin/COROS integration OAuth toggles |

### 2.3 Commented-Out Tabs (Out of Scope)

- `billing` (`AccountBilling`) — commented out in source
- `notifications` (`AccountNotifications`) — commented out in source
- `social_links` (`AccountSocialLinks`) — commented out in source

### 2.4 Hooks Used

- `useTabs('general')` — manages `currentTab`, `onChangeTab`, `setCurrentTab` (custom hook from Minimal UI template)
- `useSettings()` — `themeStretch` layout setting
- `useLocation()` — reads URL `?tab=` param to pre-select tab on deep link

### 2.5 No Direct Redux / No Direct GraphQL

`UserAccount.js` itself has no `useSelector`, `useDispatch`, or GraphQL calls. All Redux access and API calls are inside child components (`AccountGeneral`, `CurrentVDOTDisplay`, `AppConnections`, etc.).

### 2.6 Capacitor Risk Flags

| Pattern | Issue | Severity | Fix |
|---------|-------|----------|-----|
| Garmin OAuth tab (`AppConnections`) | OAuth redirect must use `@capacitor/browser` for native in-app browser | HIGH | See MOBILE-06 — `signInWithRedirect` issue; use `Browser.open()` + `appUrlOpen` deep link |
| `useLocation()` for tab detection | Works in Capacitor WebView | LOW | No change needed |

---

## 3. CalculatorPage

**Source:** `/home/lenovo/paxers_amplify_4/src/pages/CalculatorPage.js`

### 3.1 Component Tree

```
CalculatorPage
├── Page (title from Routes.CALCULATOR via getRouteTitle())
└── Container
    └── Stack (heading row)
        └── VDOTCalculatorSetup
                hideBirthdayForMaxHr={true}
                hideSaving={true}
                autoSwitchTab={false}
```

### 3.2 Props Passed to VDOTCalculatorSetup

- `hideBirthdayForMaxHr` — hides birthday field (calculator-only mode, not profile save)
- `hideSaving` — disables the "Save" button (calculator only, no persistence)
- `autoSwitchTab={false}` — prevents automatic tab switching after calculation

### 3.3 Business Logic Location

All VDOT calculator logic lives in:
- `VDOTCalculatorSetup` component — UI shell and form state
- `danielsRunningFormula()` in `src/utils/common/vdot/vdotCalculatorHelper.js` — core Jack Daniels Running Formula business logic (FROZEN — migrate exactly as-is)

### 3.4 No Redux, No GraphQL, No Capacitor Issues

`CalculatorPage.js` has no Redux selectors, no dispatched actions, and no GraphQL calls. `VDOTCalculatorSetup` may internally use Redux/GraphQL for the "Save VDOT" flow, but the `hideSaving` prop disables that path in this context.

---

## 4. Migration Risk Summary

| Page | Complexity | Risk Level | Key Concerns |
|------|-----------|------------|-------------|
| CustomCalendarPage | Very High | HIGH | 8 modals, 11 Redux selectors, drag-drop (react-beautiful-dnd), payment re-entry, `useHistory` → `useNavigate`, `BrowserRouter` → `HashRouter`, `moment-timezone` frozen logic |
| UserAccount | Medium | MEDIUM | Garmin OAuth tab needs `@capacitor/browser` redirect handling; child components have Redux + GraphQL; `useTabs` hook needs verification against `minimal-shared` |
| CalculatorPage | Low | LOW | Pure UI wrapper; all business logic in `vdotCalculatorHelper.js` (frozen); migrate with zero changes to underlying formula |

---

## 5. Migration Notes for Phase 7

1. **CustomCalendarPage** must be the first component built in Phase 7 — it unblocks the gating feature (AI training plan → calendar view).
2. **`useHistory` → `useNavigate`** is a non-optional breaking change when upgrading to react-router-dom v7. Update every call site in `CustomCalendarPage` and its modal children.
3. **`BrowserRouter` → `HashRouter`** at the app root level resolves all Capacitor routing issues at once — not a page-level change.
4. **`useTabs`** in `UserAccount` may already exist in `minimal-shared` (Minimal UI template helper package). Verify before re-implementing.
5. **`react-beautiful-dnd`** is archived but functional — use as-is for v1. Flag for v2 replacement with `@dnd-kit`.
6. **`moment-timezone`** must be preserved exactly in `dateHelper.js` including the `'Asia/Manila'` timezone hardcoding — this is intentional business logic for training plan week calculations.
