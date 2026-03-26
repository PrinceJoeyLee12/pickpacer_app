# AUDIT-10: Package Reuse Analysis and API Modules Migration Map

**Phase:** 1 — Pre-Planning Audits
**Produced:** 2026-03-26
**Confidence:** HIGH — findings derived from direct paxers_amplify_4/package.json and source code reading

---

## Summary

The source app has ~90 npm dependencies. Of these: ~28 REUSE (keep with version upgrade), 6 REPLACE (swap for Gen 2 equivalents), ~40 DROP (not needed in new stack), plus 8 new additions for the Gen 2 stack. Most significant breaking changes: react-router-dom v5 → v7 (`useHistory` → `useNavigate`, `Switch` → `Routes`, `HashRouter` for Capacitor), aws-amplify v4 → v6 (modular API, `generateClient`), MUI v5 → v7 (`@mui/styles` removed). Redux packages (`redux`, `redux-actions`, `reselect`, `redux-thunk-fsa`, `redux-promise`) are NOT dropped — they are preserved per logic-freeze constraint. RTK migration is a v2 task.

All API calls go through a single `utils/fetch/index.js` wrapper that uses Amplify v4 `API.graphql()` with auth mode selection (`AMAZON_COGNITO_USER_POOLS` or `API_KEY`) and CTX injection for Lambda mutations. The Gen 2 replacement uses `generateClient<Schema>()` with the same auth mode and CTX injection logic preserved. There are 14 modules in `src/modules/`: 7 in scope, 6 out of scope, 1 minor.

---

## 1. Package REUSE Table

Packages to keep — same major version or compatible upgrade:

| Package | Old Version | New Version | Notes |
|---------|------------|-------------|-------|
| `@fullcalendar/core` | ^6.1.17 | ^6.1.17 | Calendar stays — no breaking changes for this use case |
| `@fullcalendar/daygrid` | ^6.1.17 | ^6.1.17 | Same |
| `@fullcalendar/interaction` | ^6.1.17 | ^6.1.17 | Needed for drag-drop |
| `@fullcalendar/react` | ^6.1.17 | ^6.1.17 | Same |
| `@fullcalendar/timegrid` | ^6.1.17 | ^6.1.17 | Week view |
| `@fullcalendar/list` | ^6.1.17 | ^6.1.17 | List view |
| `@fullcalendar/timeline` | ^6.1.17 | ^6.1.17 | Optional — included for compatibility |
| `@hookform/resolvers` | ^2.9.3 | ^3.x | Upgrade for RHF v7 compatibility |
| `@iconify/react` | ^3.2.1 | ^5.2.1 | Template uses v5 — upgrade |
| `apexcharts` | ^3.35.0 | ^4.5.0 | Template uses v4 — upgrade |
| `react-apexcharts` | ^1.4.0 | ^1.7.0 | Template uses v1.7 |
| `dayjs` | ^1.11.10 | ^1.11.13 | Keep for new date work (non-frozen logic) |
| `react-hook-form` | ^7.33.0 | ^7.x latest | Keep |
| `react-dropzone` | ^14.2.1 | ^14.x | Keep for avatar upload |
| `yup` | ^0.32.11 | ^1.x | Upgrade — v1 has breaking changes; verify form schemas |
| `lodash` | ^4.17.21 | ^4.17.21 | Keep — used throughout; es-toolkit is template's preference but not required |
| `numeral` | ^2.0.6 | ^2.0.6 | Needed by `formatNumber.js` |
| `moment-timezone` | ^0.5.34 | ^0.5.x | **KEEP — frozen logic** — in shared code and Lambda layer |
| `uuid` | ^8.3.2 | ^9.x | Upgrade — v9 is pure ESM; import pattern changes |
| `react-beautiful-dnd` | ^13.1.1 | ^13.1.1 | **KEEP** — archived but functional; used for calendar drag-drop. Flag for v2 migration to @dnd-kit |
| `@dnd-kit/core` | ^6.0.8 | ^6.x | Keep |
| `@dnd-kit/sortable` | ^7.0.2 | ^7.x | Keep |
| `@dnd-kit/utilities` | ^3.2.1 | ^3.x | Keep |
| `simplebar-react` | ^2.3.6 | ^3.3.0 | Template uses v3 — upgrade |
| `react-number-format` | ^5.4.2 | ^5.x | Keep for pace input fields |
| `change-case` | ^4.1.2 | ^5.x | Used by `UserAccount` for tab labels (`capitalCase`) |
| `date-fns` | ^2.28.0 | ^2.x or ^3.x | Used by `distanceEligibilityHelper`; verify API compat |
| `notistack` | ^2.0.5 | ^3.x | Notification snackbars — upgrade |
| `react-markdown` | ^8.0.3 | ^9.x | Keep for activity notes rendering |
| `react-phone-input-2` | ^2.15.0 | ^2.x | Profile page phone input |
| `select-philippines-address` | ^1.0.6 | ^1.x | Profile address fields |
| `papaparse` | ^5.4.1 | ^5.x | CSV export |
| **Redux stack (preserved for v1):** | | | |
| `redux` | ^4.2.0 | ^4.2.0 | KEEP — logic freeze, RTK migration is v2 |
| `redux-actions` | ^2.6.5 | ^2.6.5 | KEEP — `handleActions` + `createAction` pattern frozen |
| `redux-devtools-extension` | ^2.13.9 | ^2.x | KEEP — development tooling |
| `redux-thunk-fsa` | ^4.1.1 | ^4.1.1 | KEEP — FSA thunk pattern preserved |
| `redux-promise` | ^0.6.0 | ^0.6.0 | KEEP — async action pattern preserved |
| `reselect` | ^4.1.5 | ^4.x or ^5.x | KEEP — `createSelector` pattern preserved |
| `react-redux` | ^8.0.2 | ^9.x | Upgrade — v9 is RTK 2.0 era; verify `useSelector`/`useDispatch` compat |

---

## 2. Package REPLACE Table

Packages that must be swapped for Gen 2 equivalents:

| Old Package | Old Version | Reason | Replacement |
|-------------|------------|--------|-------------|
| `aws-amplify` | ^4.3.22 | Gen 1 Amplify client — monolithic API | `aws-amplify` ^6.x — modular API (`aws-amplify/auth`, `aws-amplify/data`, `aws-amplify/storage`) |
| `@aws-amplify/ui-react` | ^1.2.5 | Old UI components (Authenticator v1) | `@aws-amplify/ui-react` ^6.x — or drop entirely and use MUI v7 for auth UI |
| `connected-react-router` | ^6.9.2 | react-router v5 specific — syncs router to Redux | **DROP** — react-router-dom v7 manages its own history; no replacement needed |
| `history` | ^4.10.1 | Peer dep of `connected-react-router` | **DROP** — no longer needed |
| `react-router-dom` | ^5.3.3 | Old routing API (`useHistory`, `Switch`, `Route component=`) | `react-router-dom` ^7.4.1 — new API (`useNavigate`, `Routes`, `Route element=`) |
| `react-scripts` | ^5.0.0 | CRA build toolchain (Webpack-based) | `vite` ^6.x + `@vitejs/plugin-react-swc` ^3.x |

---

## 3. Package DROP Table

Packages not needed in the new stack:

| Package | Old Version | Reason |
|---------|------------|--------|
| `aws-sdk` | ^2.1164.0 | AWS SDK v2 — NOT available in Node 20 Lambda runtime; frontend should never use this |
| `bcryptjs` | ^2.4.3 | Password hashing belongs in Lambda, not frontend |
| `fs` | 0.0.1-security | Dummy npm package — remove |
| `prop-types` | ^15.8.1 | Not needed with TypeScript |
| `react-jsx-runtime` | ^1.0.0-alpha.1 | Provided by React — duplicate |
| `framer-motion` | ^6.3.15 | MUI v7 does not use framer-motion; verify no custom usage in in-scope pages |
| `autosuggest-highlight` | ^3.2.1 | Only for autocomplete UX — verify if used in v1 scope |
| `highlight.js` | ^11.5.0 | Code highlighting — not in v1 scope |
| `react-image-lightbox` | ^5.1.4 | Unmaintained — not in v1 scope |
| `react-lazyload` | ^3.2.0 | Verify if needed with React 19 (built-in lazy) |
| `react-slick` | ^0.29.0 | Carousel — not in v1 scope |
| `react-spreadsheet-import` | ^4.7.1 | Only for event org import — out of scope |
| `xlsx` | ^0.18.5 | Only for event/org export — out of scope |
| `export-from-json` | ^1.7.4 | Only for event/org export — out of scope |
| `json-2-csv` | ^5.5.5 | Only for event/org — out of scope |
| `jose` | ^4.8.3 | JWT decode — Cognito user pools handled by Amplify v6 |
| `react-i18next` | ^14.0.1 | i18n — not in v1 scope |
| `react-input-mask` | ^2.0.4 | Phone input — `react-phone-input-2` replaces |
| `rehype-raw` | ^6.1.1 | With react-markdown — keep if markdown is kept (verify) |
| `react-quill` | ^2.0.0 | Rich text editor — only for notes; verify if used in v1 |
| `stylis` | ^4.1.1 | RTL support — not needed |
| `stylis-plugin-rtl` | ^2.1.1 | RTL support — not needed |
| `@mui/styles` | ^5.16.4 | JSS-based MUI styling — completely removed in MUI v7 |
| `@mui/icons-material` | ^5.8.4 | MUI v5 icons — replaced by `@iconify/react` v5 in template |
| `@mui/x-date-pickers` | ^6.9.2 | MUI v5 date pickers — use `@mui/lab` v7 date pickers |
| `formik` | ^2.2.9 | Replaced by `react-hook-form` (already in use) |
| `@faker-js/faker` | ^6.1.2 | Dev/mock data — not needed in production build |
| `@testing-library/jest-dom` | ^5.x | CRA testing framework — replaced with Vitest |
| `@testing-library/react` | ^12.x | CRA testing framework — replaced with Vitest |
| `@testing-library/user-event` | ^13.x | CRA testing framework — replaced with Vitest |
| `web-vitals` | ^2.1.4 | CRA measurement — not needed with Vite |
| `nprogress` | ^0.2.0 | NProgress page loader — verify if Minimal UI uses equivalent |
| `react-lazy-load-image-component` | ^1.5.4 | Lazy image — verify if Minimal UI has equivalent |
| `react-copy-to-clipboard` | ^5.1.0 | Verify usage in v1 scope |
| `react-helmet-async` | ^1.3.0 | Document head — replaced by Vite's built-in HTML template |
| `buffer` | ^6.0.3 | Node.js Buffer polyfill for CRA — Vite handles natively |
| `path-to-regexp` | ^6.2.2 | URL matching — react-router v7 includes this |
| `@react-pdf/renderer` | ^3.0.1 | PDF generation — verify if used in v1 scope |
| `react-phone-input-material-ui` | ^2.18.1 | Duplicate of react-phone-input-2 |
| `react-phone-number-input` | ^3.2.2 | Duplicate of react-phone-input-2 |

---

## 4. New Stack Additions

Packages added in Gen 2 stack (not in source):

| Package | Version | Purpose | Why |
|---------|---------|---------|-----|
| `@aws-amplify/backend` | ~1.21.1 | Backend definition (`defineAuth`, `defineData`, `defineFunction`) | Core Gen 2 IaC |
| `@aws-amplify/backend-cli` | latest | `ampx` CLI for sandbox + deploy | Replaces `amplify` CLI |
| `@capacitor/core` | ~7.x | iOS + Android bridge | Mobile build — **use v7, NOT v8** (v8 requires Node 22+) |
| `@capacitor/ios` | ~7.x | iOS platform | Mobile build |
| `@capacitor/android` | ~7.x | Android platform | Mobile build |
| `@capacitor/app` | ~7.x | App lifecycle + deep links | OAuth redirect handling |
| `typescript` | ~5.8.2 | Type safety | Required for Gen 2 schema type inference |
| `vite` | ~6.2.5 | Build tool | Replaces react-scripts |
| `@vitejs/plugin-react-swc` | ~3.8.1 | React transform | SWC-based, faster than Babel |
| `es-toolkit` | latest | Utility functions | Template uses instead of lodash (optional) |
| `minimal-shared` | latest | Minimal UI helpers | Template's shared hooks/utilities (`useTabs`, etc.) |

---

## 5. Key Upgrade Risks

### react-router-dom v5 → v7 (CRITICAL)

Every routing call in the source must be updated:
- `useHistory()` → `useNavigate()` — `CustomCalendarPage` uses `useHistory` for navigation to profile
- `history.push(path)` → `navigate(path)`
- `history.replace(path)` → `navigate(path, { replace: true })`
- `Switch` → `Routes`
- `<Route component={Component}>` → `<Route element={<Component />}>`
- `<Redirect to="...">` → `<Navigate to="..." />`
- `match.params` → `useParams()` hook

For Capacitor mobile: `BrowserRouter` → `HashRouter` at app root (MOBILE-02). HashRouter prevents blank screens when Capacitor WebView cannot resolve `file:///` paths with BrowserRouter history.

### connected-react-router → removed

Drop entirely:
- Remove `routerMiddleware(history)` from Redux middleware chain in `src/store.js`
- Remove `connectRouter(history)` from `rootReducers.js`
- Remove `router` key from Redux state tree
- History instance (`createBrowserHistory`) no longer needed — react-router v7 manages its own
- Any `history.push()` calls in Redux action files → use `navigate()` from component context instead (cannot call navigate from outside React tree)

### MUI v5 → v7 (MEDIUM)

- `@mui/styles` (JSS `makeStyles`/`withStyles`) is completely removed in v7. Source appears to use `sx` prop throughout — minimal impact for in-scope pages.
- `@mui/icons-material` → `@iconify/react` v5 (already the template approach)
- CSS variables: MUI v7 uses `theme.vars.*` for CSS variable tokens. Custom theme colors (`customShadows.z1`, `customShadows.z8`) must be ported to theme extension pattern.
- `@mui/lab` version: `^7.0.0-beta.10` — beta but stable enough for `LoadingButton`, `TabContext`, `TabPanel`

### aws-amplify v4 → v6 (BREAKING)

- Monolithic import → modular: `import { Auth } from 'aws-amplify'` → `import { signIn, getCurrentUser } from 'aws-amplify/auth'`
- `API.graphql()` → `generateClient<Schema>().graphql()` (see Section 9 for full migration pattern)
- `Storage.get()` → `getUrl()` from `aws-amplify/storage`
- `Auth.currentAuthenticatedUser()` → `getCurrentUser()` from `aws-amplify/auth`
- `Auth.signIn()` → `signIn()` from `aws-amplify/auth`

---

## 6. react-router-dom v5 to v7 Breaking Change Checklist

- [ ] `useHistory()` → `useNavigate()` — update every component that calls `const history = useHistory()`
- [ ] `history.push(path)` → `navigate(path)`
- [ ] `history.replace(path)` → `navigate(path, { replace: true })`
- [ ] `<Switch>` → `<Routes>` — update route configuration files
- [ ] `<Route component={X}>` → `<Route element={<X />}>` — update all Route definitions
- [ ] `<Redirect to="...">` → `<Navigate to="..." replace />` — update auth guard redirects
- [ ] `match.params` → `useParams()` hook (if `withRouter` or `match` props are used)
- [ ] `BrowserRouter` → `HashRouter` (at app root — for Capacitor mobile, MOBILE-02)
- [ ] `connected-react-router` → remove entirely from Redux store setup
- [ ] `routerMiddleware(history)` → remove from Redux middleware array in `store.js`
- [ ] `connectRouter(history)` → remove from `rootReducers.js`
- [ ] `history` export from `store.js` → remove (no longer needed)
- [ ] `createBrowserHistory` from `history` package → remove (react-router v7 creates its own)

**Known `useHistory` locations in scope:**
- `CustomCalendarPage.js` — uses `useHistory` for navigation to profile after payment
- `modules/app/actions.js` — uses `createBrowserHistory` for route changes

---

## 7. Modules Inventory

| Module Directory | In Scope? | Purpose | Key Actions | Gen 2 Migration Pattern |
|-----------------|-----------|---------|------------|------------------------|
| `alerts` | IN SCOPE | Toast notifications | `createAlert(type, message)`, `removeAlert(id)`, `removeAllAlerts()` | No API calls — pure Redux dispatch; migrate as-is |
| `app` | IN SCOPE | Feature toggles, app constants | `getApp()`, `checkSubdomainRoute()`, `initializeApp()` | `API.graphql(listApps)` → `client.graphql({ query: listApps })` |
| `applications` | IN SCOPE | Garmin/COROS OAuth connect/disconnect | `connectGarminAccount()`, `disconnectGarminAccount()`, `syncGarminData()` | `fetch.graphql(mutation)` → `client.graphql({ query: mutation, variables })` |
| `calendar` | IN SCOPE | Activity CRUD + loading state | `getActivities()`, `createActivity()`, `updateActivity()`, `deleteActivity()` | `fetch.graphql(runnerActivitiesByUserId)` → `client.graphql(...)` with same `recursiveFunc` pagination |
| `event` | OUT OF SCOPE | Single event management | — | Exclude entirely from pickpacer |
| `events` | OUT OF SCOPE | Events list | — | Exclude entirely from pickpacer |
| `organization` | OUT OF SCOPE | Organization management | — | Exclude entirely from pickpacer |
| `promoCodes` | IN SCOPE | Promo code validation | `validatePromoCode(code)`, `submitPromoProof()` | `fetch.graphql(validatePromoCodeQuery)` → `client.graphql(...)` |
| `races` | OUT OF SCOPE | Race data | — | Exclude entirely from pickpacer |
| `registration` | OUT OF SCOPE | Registration flow | — | Exclude entirely from pickpacer |
| `results` | OUT OF SCOPE | Race results | — | Exclude entirely from pickpacer |
| `scheduledTask` | MINOR | Scheduled task management | `getScheduledTasks()`, `createScheduledTask()` | Migrate as-is; low usage, verify if any in-scope page depends on it |
| `trainingPlan` | IN SCOPE | Plan generation, credits, beta access, payment | `getUserActiveTrainingPlan()`, `checkBetaAccess()`, `checkTrainingPlanCredits()`, `processPaymentAndAddCredits()`, `generateInitialPlan()`, `generateNextWeekPlan()` | `fetch.graphql(trainingPlansByUserIdWithSubscriptionInfo)` → `client.graphql(...)` with same CTX injection |
| `user` | IN SCOPE | Auth, profile, VDOT data | `hydrateUser()`, `signIn()`, `signOut()`, `updateProfile()`, `getActiveVdot()`, `createVdotRecord()` | `Auth.currentAuthenticatedUser()` → `getCurrentUser()` from `aws-amplify/auth`; `API.graphql()` → `client.graphql()` |

**In-scope count:** 7 modules (alerts, app, applications, calendar, promoCodes, trainingPlan, user)
**Out-of-scope count:** 6 modules (event, events, organization, races, registration, results)
**Minor/verify:** 1 module (scheduledTask)

---

## 8. Modules Not Migrated

The following module directories are permanently excluded from pickpacer:
- `src/modules/event/` — single event detail (event pages excluded per spec)
- `src/modules/events/` — events list (event pages excluded)
- `src/modules/organization/` — organization management (permanently excluded)
- `src/modules/races/` — race data (permanently excluded)
- `src/modules/registration/` — race registration flow (permanently excluded)
- `src/modules/results/` — race results (permanently excluded)

Do NOT create these modules in the pickpacer app. Their reducers are excluded from `rootReducers.ts`.

---

## 9. API Fetch Pattern: Current and Gen 2 Migration

### Current Pattern (Amplify v4)

**File:** `src/utils/fetch/index.js`

```javascript
import { API } from 'aws-amplify'; // Amplify v4

export default {
  graphql: async (request, options = {}) => {
    const requestQueryNeedsCTX = NeedsCTXQueries.some((item) => request?.query?.includes(item));
    const isPublicOps = options?.isPublicOps || isPublicOperation(request, publicQueries);

    return API.graphql({
      ...request,
      authMode: isPublicOps ? 'API_KEY' : 'AMAZON_COGNITO_USER_POOLS',
      variables: {
        ...request?.variables,
        ...(requestQueryNeedsCTX ? ctxConstructor() : {}),
      },
    });
  },
};

// ctxConstructor reads from Redux store:
const ctxConstructor = () => ({
  ctx: {
    user: {
      userId: state.user.data.userId,     // Cognito sub
      userEmail: state.user.data.email,
      fullName: `${firstName} ${lastName}`,
    },
  },
});
```

Key characteristics:
1. Single wrapper for ALL GraphQL calls (no REST from frontend)
2. Auth mode: `publicQueries` list → `API_KEY`; everything else → `AMAZON_COGNITO_USER_POOLS`
3. CTX injection: `NeedsCTXQueries` list → injects user identity into GraphQL `variables` (for Lambda resolver authorization)
4. Error propagation: throws on GraphQL errors; modules handle in try/catch + dispatch `createAlert`

### Gen 2 Migration Pattern

**New file:** `src/utils/fetch/index.ts`

```typescript
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../../amplify/data/resource';
import { NeedsCTXQueries, publicQueries } from '@pickpacer/shared/constants';
import { isPublicOperation } from '@pickpacer/shared/utils/helpers/generalHelpers';
import { store } from 'store';

const client = generateClient<Schema>();

export default {
  graphql: async (request: any, options: { isPublicOps?: boolean } = {}) => {
    const requestQueryNeedsCTX = NeedsCTXQueries.some((item: string) => request?.query?.includes(item));
    const isPublicOps = options?.isPublicOps || isPublicOperation(request, publicQueries);

    return client.graphql({
      ...request,
      authMode: isPublicOps ? 'apiKey' : 'userPool',   // Note: v6 uses 'userPool' not 'AMAZON_COGNITO_USER_POOLS'
      variables: {
        ...request?.variables,
        ...(requestQueryNeedsCTX ? ctxConstructor() : {}),
      },
    });
  },
};

// ctxConstructor stays identical — still reads from Redux store
const ctxConstructor = () => {
  const state = store.getState();
  const userId = state?.user?.data?.userId;
  const userEmail = state?.user?.data?.email;
  const firstName = state?.user?.data?.firstName;
  const lastName = state?.user?.data?.lastName;
  const fullName = `${firstName || 'none'} ${lastName || 'none'}`;
  return { ctx: { user: { userId: userId || 'none', userEmail: userEmail || 'none', fullName } } };
};
```

**Auth mode string change** (breaking in v6): `'AMAZON_COGNITO_USER_POOLS'` → `'userPool'`, `'API_KEY'` → `'apiKey'`.

For typed queries using the Amplify Gen 2 schema (preferred where applicable):
```typescript
// Instead of custom GraphQL for CRUD on schema models:
const result = await client.models.RunnerActivity.list();
const newActivity = await client.models.RunnerActivity.create({ ...data });
```

Custom queries (AppSync JS resolvers) still use `client.graphql({ query, variables })` for operations that cannot be expressed as typed model operations.

---

## 10. Migration Decision Summary

| Area | Decision | Rationale |
|------|----------|-----------|
| redux-actions + handleActions | KEEP for v1 | Logic freeze — RTK migration is a v2 task |
| redux-thunk-fsa | KEEP for v1 | Logic freeze — same thunk pattern |
| reselect | KEEP for v1 | Logic freeze — same selector pattern |
| react-beautiful-dnd | KEEP for v1 | Archived but functional; replacing with @dnd-kit is a logic change |
| moment-timezone | KEEP for v1 | Frozen business logic — Manila timezone in dateHelper |
| connected-react-router | DROP immediately | react-router v7 manages own history; routerMiddleware must be removed |
| @mui/styles | DROP immediately | Completely removed in MUI v7 — verify no makeStyles/withStyles usage |
| aws-sdk v2 | DROP immediately | Not bundled in Node 20 Lambda; should never be on frontend |
| BrowserRouter → HashRouter | REQUIRED | Capacitor WebView cannot handle BrowserRouter file:// paths (MOBILE-02) |
| generateClient (v6) | REQUIRED | Replaces API.graphql() everywhere via utils/fetch/index.ts |
