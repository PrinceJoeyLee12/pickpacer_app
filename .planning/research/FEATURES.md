# Feature Landscape

**Domain:** AI-powered running training plan app (migration + mobile expansion)
**Project:** Pickpacer (migrating from paxers_amplify_4)
**Researched:** 2026-03-25
**Overall confidence:** HIGH (source code verified, supplemented with WebSearch + official docs)

---

## Context: Migration, Not New Development

This is a migration of a live production app with 100-1,000 active users. The existing app already implements all in-scope features and they are working. The goal is:

1. Preserve all business logic exactly (logic is frozen)
2. Upgrade runtime (Node 14/16 → Node 20), framework (Amplify Gen 1 → Gen 2), language (JS → TS)
3. Add Capacitor mobile (web-only → web + iOS + Android)
4. Polish UI under the Minimal UI Free TypeScript template
5. Replace `paxers` branding with `pickpacer`

The question for each feature is not "should we build it?" but "what polish or mobile additions does this feature need?"

---

## Table Stakes

Features that users of a running training plan app expect as baseline. Missing or broken = users leave.

| Feature | Why Expected | Current State | Migration Risk |
|---------|--------------|---------------|----------------|
| AI training plan generation | Core product promise; it's the app's reason to exist | Working (SQS + Bedrock + batch processor) | HIGH — most complex flow; must work end-to-end before anything ships |
| Training calendar view | Users need to see their plan on a calendar | Working (CustomCalendar with dnd-kit) | MEDIUM — custom implementation, no third-party calendar dependency |
| Activity detail view | Users need to see what each workout actually entails | Working (ActivityDetailPage) | LOW |
| User profile + VDOT calculator | Required for AI plan personalization; users expect to set their fitness level | Working (CalculatorPage + UserProfile) | LOW |
| Wearable sync (Garmin) | Runners expect their watch data to reflect in the app | Working (garminAuthResolver + garminSyncResolver) | MEDIUM — Garmin OAuth 1 retires 12/31/2026; migration needed before deadline |
| Subscription / payment wall | Training plan generation is credit-based; payment blocks must work | Working (PayMongo webhooks, credit system) | MEDIUM — webhook signature validation must be added if not already present |
| Push + email + SMS notifications | Users expect confirmation when their plan is ready; async generation requires it | Working (emailProcessorFunction, processSendingSMS) | LOW — Node 20 package compatibility check needed |
| Plan generation status feedback | Async SQS flow means users must see a "generating" state, not a blank screen | Working (PlanGenerationTimerModal, GenerationFailureModal) | LOW |
| Settings page | Users expect to manage their account, notifications, subscription | Working | LOW |
| Bug reporting page | Existing feature; keep as-is | Working (ReportBugPage) | LOW |

---

## Differentiators

Features that are not industry baseline but represent Pickpacer's competitive advantage. Runna (acquired by Strava, ~$15.99/month), TrainingPeaks, and Garmin Coach are the competitive frame of reference.

| Feature | Value Proposition | Competitive Context | Notes |
|---------|-------------------|---------------------|-------|
| Season plan generation (multi-week) | Full season arc, not just a single week; rare in this tier | Runna does this; Garmin Coach does not at the same depth | Sacred flow; frozen; do not touch logic |
| SQS-backed async Bedrock generation | Bedrock latency can be 30-90 seconds; async+polling is better UX than timeout error | Most direct-API competitors have timeout issues | Architecture advantage; keep |
| Master + slave activity distinction | AI plan is preserved intact (master); user can work with their actual execution copy (slave); this prevents plan corruption | TrainingPeaks does something similar with "planned" vs "completed" | Documented below in Architecture Patterns |
| COROS integration | COROS is popular in Southeast Asia (app's primary market: ap-southeast-1) | Runna supports COROS; most smaller apps don't | Existing integration; migrate as-is |
| Strava integration | Social layer; users want Strava to receive their completed runs | Near-universal expectation; table stakes for serious runners | Existing integration; migrate as-is |
| PayMongo (Philippines market) | Enables local Philippine payment methods; Stripe doesn't cover all of them | Local advantage for ph market | Migrate with signature validation hardened |
| Promo codes | Reduces acquisition friction; growth lever | Common but not universal | Migrate as-is |
| Weekly totals modal | Quick summary view of weekly volume | Nice UX touch | Migrate as-is |
| Token usage tracking | Cost accounting for Bedrock usage per user | Backend only; no user-visible impact | Migrate as-is |

---

## Anti-Features

Things to deliberately NOT build in this migration. These are out of scope and must stay out of scope.

| Anti-Feature | Why Excluded | What Happens If Someone Asks |
|--------------|--------------|------------------------------|
| Events page | Permanently excluded per project spec | Refuse; cite PROJECT.md |
| Event organization pages | Permanently excluded | Refuse |
| Race registration flow | Permanently excluded | Refuse |
| Organization management | Permanently excluded | Refuse |
| Garmin Workout Push to device | `garminWorkoutPushResolver` is in excluded Lambda list | Refuse; this is a separate push-to-watch flow, not the sync-from-watch flow |
| AI Chat Support | `aiChatSupportResolver` excluded | Refuse |
| Amplify Gen 2 AI Kit integration | Deferred to future milestone (Phase 12 placeholder only) | Defer; do not implement |
| Rebuilding business logic | Logic freeze is absolute | Any logic change needs explicit confirmation with documented justification |
| GPS background tracking | Not in scope for the mobile build; app is calendar + plan viewer | Reject unless explicitly added to scope |
| Live workout tracking screen | Not in scope | Reject |
| In-app social/community feed | Not in scope; Strava handles social | Reject |

---

## AI Training Plan Generation: Patterns and Pitfalls

### How the Existing Flow Works (Verified from Source Code)

```
User triggers GenerateWeekPlanModal or NextWeekPlanModal
  → generateTrainingPlan Lambda
    → builds Bedrock prompt (season plan vs week plan uses different prompts)
    → submits to SQS
      → aiProcessorHandler consumes SQS message
        → calls Anthropic Batch API (batchId stored in record)
          → aiBatchResultProcessor (scheduled/triggered)
            → getBatchStatus(batchId) — skip if not 'ended'
            → getBatchResults(batchId) — find result by custom_id
            → extractJsonFromResponse(text) — strip markdown fences, parse JSON
            → creates master RunnerActivity (isPartOfTrainingPlan=true)
            → creates slave RunnerActivity (isPartOfTrainingPlan=false, plannedSourceActivityId=masterActivityId)
            → creates TrainingPlanActivity, cross-links to master via linkedActivityId
            → sends notifications (SNS → email/SMS/push)
            → tracks token usage (AITokenUsage record)
```

The `extractJsonFromResponse` utility in `utils.js` handles markdown code fence stripping, then tries `JSON.parse` directly, then falls back to a regex extraction of the first `{...}` or `[...]` block. This is the existing validation pattern.

### Critical Pitfalls for AI Training Plan Generation

**Pitfall 1: Missing JSON structure validation before DynamoDB write**
What goes wrong: Bedrock returns a valid JSON envelope but the training plan object inside is missing required fields (no `activities` array, wrong activity type strings). These get written to DynamoDB and the calendar renders incorrectly.
Prevention: Add schema validation between `extractJsonFromResponse` and activity creation. Use a lightweight validator (Zod or ajv) against a TypeScript interface. Fail the batch item, set `processingStatus=FAILED`, and trigger an SNS notification to the user.
Migration note: The existing code does NOT have explicit schema validation beyond JSON.parse success. This is a hardening opportunity in the Node 20 migration.

**Pitfall 2: Partial batch failures silently produce incomplete weeks**
What goes wrong: A batch of 7 days processes 6 successfully; day 7 fails silently. The user gets a 6-day plan with no indication that Monday is missing.
Prevention: After processing all batch items, count expected vs created activities. If count mismatch, flag the week plan as PARTIAL_FAILURE and notify. The existing DLQ handles repeated failures, but the partial-success case is not handled.
Migration note: Add a completeness check in `aiBatchResultProcessor` after processing all activities for a week.

**Pitfall 3: Bedrock model version drift**
What goes wrong: `global.claude-sonnet-4-6` is the primary model. If Anthropic deprecates a model version, the Lambda silently uses the wrong one or errors with a non-obvious message.
Prevention: Use the explicit model ID from Secrets Manager, not hardcoded. Log the model used per request. Fallback to `global.claude-sonnet-4-5` is already designed in; ensure the fallback path is actually tested.

**Pitfall 4: Anthropic Batch API latency vs Lambda timeout**
What goes wrong: `aiBatchResultProcessor` polls `getBatchStatus`; if the batch is not done, it skips. But if the scheduled trigger fires too infrequently, users wait a long time for their plan.
Prevention: Batch API typically returns within 1-60 minutes (per Anthropic docs). The scheduled trigger interval must be tuned. The existing pattern of "skip if not ended" is correct; the scheduling frequency is the only knob.

**Pitfall 5: Amazon Bedrock Structured Outputs (new capability, Feb 2026)**
What is it: Amazon Bedrock now supports structured outputs (JSON Schema enforcement) for Claude 4.5 models in the Converse API. This eliminates the need for `extractJsonFromResponse` entirely — Bedrock guarantees the output conforms to the schema.
Status: `claude-sonnet-4-6` (the target primary model) is listed as supported. However, this is a NEW capability (announced Feb 2026, per AWS docs). The migration's logic-freeze rule means the existing `extractJsonFromResponse` pattern must be preserved as-is; Structured Outputs adoption is a future optimization, NOT a migration task.
Source: https://aws.amazon.com/about-aws/whats-new/2026/02/structured-outputs-available-amazon-bedrock/ (HIGH confidence, official AWS announcement)

---

## Master/Slave Activity Pattern: Documentation

This is a proprietary pattern in the existing app, not a standard named UX pattern. It is documented here for clarity.

### What It Is

Two `RunnerActivity` records are created together for each AI-generated training item:

| Record | `isPartOfTrainingPlan` | `plannedSourceActivityId` | `linkedActivityId` | Who controls it |
|--------|------------------------|--------------------------|-------------------|-----------------|
| Master | `true` | `null` | TrainingPlanActivity.id | System only (AI) |
| Slave | `false` | Master's ID | `null` | User (edit/delete allowed) |

- Master = the AI's intent. Locked. The calendar renders it as the "plan" view. Users cannot edit or delete it.
- Slave = the user's copy. The calendar renders it as the "actual" or "scheduled" view. User can edit fields, swap it, delete it.
- The master preserves the original AI recommendation even if the user modifies their execution plan.

### Closest Industry Analogues

- TrainingPeaks "planned" vs "completed" workout: planned = coach-set, completed = athlete-logged
- Fitbod adaptive AI: generates a workout (locked recommendation) but lets users swap exercises (slave behavior)
- Garmin Coach: planned workout is pushed to watch (locked); athlete can deviate and record differently

None of these use exactly the same two-record model in the database. The master/slave pair approach is Pickpacer's specific pattern and must be preserved exactly.

### Calendar UX Implications

The calendar must visually distinguish:
1. Master activity (locked): render with a "plan" visual indicator (color, icon, no drag handle or edit button)
2. Slave activity (user-editable): render with drag handle, edit affordances
3. Both on the same day: show both inline with clear visual separation

From the source code (`CustomCalendar.js`), the existing implementation uses:
- `@dnd-kit/core` and `@dnd-kit/sortable` for drag-and-drop
- `DndContext`, `useDroppable`, `useSortable` for droppable day cells
- `TouchSensor` and `PointerSensor` for mobile support (already present)
- Performance CSS injected for smoother drag: `will-change: transform`, `pointer-events: none` during drag
- `ACTIVITY_COMPLETION_STATUS` enum drives rendering state
- Custom styled-components in `CustomCalendarStyles.js` (not FullCalendar)

The existing implementation does NOT use FullCalendar or react-big-calendar — it is a fully custom week/month grid. This is intentional for control over the master/slave rendering distinction.

### Calendar UX Best Practices to Apply During Migration

- Locked (master) activities: disable drag handle, show a lock icon or "AI Plan" badge, grey out or use a distinct border style
- Editable (slave) activities: show drag handle on hover/touch, allow inline edit via click/tap
- Touch targets on mobile: minimum 44x44px per Apple HIG (the existing `TouchSensor` already handles touch drag)
- Swipe navigation: already implemented via `detectSwipe` in `calendarUtils.js` — preserve in migration
- Weekly totals: already in `WeeklyTotalsModal` — preserve

---

## Wearable OAuth Flows

### Garmin

**CRITICAL: OAuth 1.0 retirement deadline 12/31/2026.**

The existing `connectGarminAccount` uses OAuth 1.0a (the `loginToGarmin` helper uses username/password + OAuth 1 SSO scraping, NOT the standard OAuth 2 redirect flow). This is documented in the source code: "SSO html-scraping does not work from Lambda (blocked by Garmin's Cloudflare protection on AWS IPs)." The current workaround is JWT-encrypted token storage.

Migration impact:
- The existing Garmin auth is NOT standard OAuth 2 and will need to be redesigned before 12/31/2026
- For this migration phase, preserve the existing auth pattern exactly (logic freeze)
- Flag as a known forward-breaking issue that must be addressed in a future milestone before the Garmin deadline

**Standard Garmin OAuth 2 flow (for future reference, not for this migration):**
```
1. Client redirects user to Garmin authorization URL with client_id, redirect_uri, scope
2. User authenticates at Garmin Connect
3. Garmin redirects to redirect_uri with authorization code
4. Server exchanges code for access token + refresh token
5. Access tokens expire every 3 months; use refresh token to renew
6. User ID (not access token) is the stable identifier in PING/PUSH notifications
```

**Garmin sync pattern (PING/Pull):**
```
1. Garmin sends PING notification (POST to your callback URL) when new data available
2. PING body contains callbackURL with the actual data endpoint
3. Your server MUST respond 200 to the PING within 30 seconds BEFORE making the callback
4. Call the callbackURL asynchronously (after closing the PING connection)
5. NEVER hold the PING connection open while fetching data — will cause timeouts and data loss
```

Source: https://developer.garmin.com/gc-developer-program/health-api/ (MEDIUM confidence — site access blocked, derived from documented behavior)

### Strava

**Standard OAuth 2 flow:**
```
1. User redirected to https://www.strava.com/oauth/authorize with client_id, redirect_uri, scope
2. User grants permissions
3. Strava redirects to redirect_uri with authorization code
4. Server POSTs to /oauth/token to exchange code for access_token + refresh_token
5. Access tokens are short-lived; refresh token is long-lived
```

**Webhook pattern (single subscription, all users):**
```
1. Register ONE webhook subscription per Strava application (callback URL)
2. Strava sends GET challenge to callback URL during registration — must echo back hub.challenge within 2 seconds
3. All authenticated user events flow through this single subscription
4. Each event payload includes owner_id to identify which user triggered it
5. Webhook delivers: activity create, update, delete; athlete deauthorization
6. On webhook event: fetch full activity data using owner's stored access_token
7. Token management: store (access_token, refresh_token) per user; refresh when expired
```

Source: https://developers.strava.com/docs/webhooks/ (HIGH confidence — official docs)

### COROS

COROS API access requires a formal application to the developer program. Documentation is not public. Known patterns:
- Standard OAuth 2 redirect flow (per developer portal fragments)
- Sandbox and production are separate environments
- Integration platforms (Terra API, Spike API) offer unified wrappers if direct integration is too complex

For this migration: preserve the existing COROS integration exactly (logic freeze). The COROS Lambda is in scope but must be audited for Node 20 compatibility.

Source: https://developers.coro.net/developer-portal/authentication/ (LOW confidence — page 404'd; derived from third-party integration docs)

---

## PayMongo Webhook Signature Validation

**Current gap (verified by code structure):** The existing `paymentHooksProcessorFunction` may not validate the `Paymongo-Signature` header. This must be added in the migration as a security hardening step.

**Standard PayMongo webhook signature validation:**
```
1. Extract the raw request body (not parsed JSON — the raw bytes)
2. Concatenate: webhookId + "." + rawBody
3. HMAC-SHA256 the string using your webhook secret key
4. Compare result to the value in the Paymongo-Signature header
5. If mismatch: return 400, discard request
6. Timestamp comparison optional but recommended (replay attack prevention)
```

**Event prefixes:** `li_` for live mode, `te_` for test mode.

Source: https://developers.paymongo.com/docs/webhooks (HIGH confidence — official docs)

---

## Mobile-Specific Features (Capacitor)

### Context

The existing app is web-only (React, runs in browser). The migration adds Capacitor to wrap it as iOS and Android apps. Capacitor runs the web app in a WebView and provides a bridge to native APIs.

### Features the Web App Already Has That Will Work on Mobile

- Calendar view (custom, no native dependency) — works in WebView as-is
- Training plan generation flow — all server-side; works as-is
- Auth (Cognito) — works in WebView as-is
- Wearable OAuth redirects — require deep link handling (see below)

### Mobile-Specific Features Needed

| Feature | Priority | Implementation | Notes |
|---------|----------|----------------|-------|
| Push notifications (native) | HIGH — users need to know when plan is ready | `@capacitor/push-notifications` + FCM token | Required for the async SQS flow; web push is unreliable on mobile |
| Deep links / App Links | HIGH — OAuth redirect callbacks from Garmin/Strava/COROS | Capacitor App plugin + Universal Links (iOS) / App Links (Android) | Without this, OAuth redirects open in browser, not in the app |
| Haptic feedback | LOW | `@capacitor/haptics` | Nice on drag-and-drop; not critical |
| Status bar styling | LOW | `@capacitor/status-bar` | UI polish |
| Splash screen | LOW | `@capacitor/splash-screen` | Required for App Store submission |
| Offline calendar view | MEDIUM — users may want to view their plan without connectivity | Capacitor Preferences + read-only cache of current week activities | See offline section below |
| Network status detection | MEDIUM — show offline banner when disconnected | `@capacitor/network` | Drives offline UX; already has `OfflineErrorModal` |
| Keyboard handling | MEDIUM — calculator and form inputs | Capacitor Keyboard plugin | Prevents virtual keyboard from covering inputs on iOS |

### Minimum Viable Mobile Feature Set

For the Capacitor build to be releasable on App Store / Play Store:

1. Push notifications (native) — async plan generation requires this
2. Deep links — OAuth callbacks must return to app, not browser
3. Splash screen — App Store requirement
4. Status bar configuration — iOS visual polish requirement
5. Keyboard handling — input usability on iOS

Everything else (haptics, background sync, GPS) is out of scope for this migration.

### Known Capacitor + React/Vite Conflicts to Watch

1. **Android WebView performance:** Chromium WebView on older Android devices can be slow for complex CSS animations. The existing drag-and-drop uses `will-change: transform` which is already optimized.
2. **iOS Safari WebKit restrictions:** IndexedDB on iOS WebView (WKWebView) is subject to OS eviction when storage is low or app is inactive. Do NOT use IndexedDB for data that must survive app restart.
3. **HTTP vs HTTPS:** Capacitor on Android requires HTTPS for all API calls. Amplify-generated endpoints are HTTPS; no action needed.
4. **`window.location.href` navigation:** React Router `BrowserRouter` does not work natively in Capacitor; must use `HashRouter` or `MemoryRouter`, or configure Capacitor's server to handle SPA routing. This is a known conflict that must be in the web/mobile conflict matrix.
5. **Cookie-based auth:** Cognito's hosted UI uses cookies. On mobile WebView, cookie handling is different. The app uses Amplify Auth (token-based with Cognito UserPool), not cookies — likely fine, but must be verified during Capacitor setup.

Source: https://capacitorjs.com/docs/android/troubleshooting (MEDIUM confidence); React/Vite + Capacitor community patterns (MEDIUM confidence)

---

## Offline Cache Strategy

### What to Cache

Running apps offline primarily need: the training calendar (current + next week). Users do NOT need to generate plans offline — that requires Bedrock. Users DO need to VIEW their plan when on a trail without cellular.

| Data | Cache Strategy | Storage | Invalidation |
|------|---------------|---------|-------------|
| Current week's activities | Cache on load, refresh on reconnect | Capacitor Preferences (small, persistent) | On new plan generation; on reconnect |
| Next week's activities | Cache on load | Capacitor Preferences | Same |
| User profile | Cache on load | Capacitor Preferences | On profile update |
| Training plan metadata | Cache on load | Capacitor Preferences | On new plan generation |
| Activity details (expanded) | On-demand cache | Capacitor Preferences | On edit |

### Why Capacitor Preferences (Not IndexedDB)

- Capacitor Preferences uses native `UserDefaults` (iOS) and `SharedPreferences` (Android) — 100% persistent, not evicted by OS
- IndexedDB on iOS WKWebView is subject to eviction; cannot be relied on for production data
- SQLite would be more powerful but adds complexity; the data volume (2-4 weeks of activities) is small enough for key-value storage
- Limitation: Preferences stores strings only — serialize/deserialize with `JSON.stringify` / `JSON.parse`

### Offline UX Behavior

The existing `OfflineErrorModal` already handles the case where the user is offline and tries to trigger an action. Extend this for mobile:

```
On app launch:
  1. Check network (Capacitor Network plugin)
  2. If offline: load from Capacitor Preferences cache
  3. Show read-only calendar (no generate, no edit)
  4. Show "Offline — showing cached plan" banner

On reconnect:
  1. Capacitor Network fires 'networkStatusChange' event
  2. Trigger full refresh from API
  3. Update Preferences cache
  4. Hide offline banner
```

Source: https://ionic.io/blog/choosing-a-data-storage-solution-ionic-storage-capacitor-storage-sqlite-or-ionic-secure-storage (HIGH confidence — official Ionic docs)

---

## Feature Migration Priority Matrix

This maps each feature to its migration effort and risk level.

| Feature | Migration Effort | Risk | UX Polish Needed | Notes |
|---------|-----------------|------|-----------------|-------|
| Training plan generation (SQS → Bedrock) | HIGH | HIGH | No — logic is sacred | First priority; gating feature |
| Custom calendar (master/slave) | HIGH | MEDIUM | YES — mobile touch targets | Core UX; dnd-kit already has TouchSensor |
| Garmin auth + sync | MEDIUM | HIGH (OAuth 1 retirement) | No | Must flag OAuth 2 migration as future work |
| Strava integration | MEDIUM | LOW | No | Webhook pattern is well-understood |
| COROS integration | MEDIUM | LOW-MEDIUM | No | Node 20 compatibility audit required |
| PayMongo webhooks | MEDIUM | MEDIUM | No | Add signature validation as hardening |
| Email + SMS notifications | LOW | LOW | No | Node 20 package audit |
| Push notifications (mobile) | MEDIUM | MEDIUM | No | New for mobile; FCM setup required |
| User profile + calculator | LOW | LOW | YES — Minimal UI template | Logic unchanged; just UI migration |
| Settings page | LOW | LOW | YES — Minimal UI template | Logic unchanged |
| Bug reporting page | LOW | LOW | No | Migrate as-is |
| Promo codes | LOW | LOW | No | Migrate as-is |
| Subscription management | MEDIUM | MEDIUM | No | Integrate with PayMongo hardening |

---

## Features Fine As-Is vs Needing UX Polish

### Fine As-Is (Migrate with Zero UI Changes)

These features have no user-visible UX issues and should be migrated with logic preserved:

- Training plan generation flow (modals, timer, failure handling)
- Plan generation status feedback (PlanGenerationTimerModal, GenerationFailureModal, OfflineErrorModal)
- Weekly totals modal
- NotReadyForNextWeekModal
- Bug reporting page
- Promo code application
- Token usage tracking (backend only)

### Needs UX Polish Under Minimal UI Template

These features touch UI that benefits from the new template:

- Custom calendar: adopt Minimal UI color palette, typography, card styles — but preserve all calendar logic
- User profile page: full re-skin under template; no logic changes
- Calculator page: full re-skin; preserve calculation logic exactly
- Settings page: full re-skin; preserve all settings logic
- Activity detail page: re-skin; add mobile touch affordances (larger tap targets)
- Auth pages: adopt Amplify Gen 2 Auth UI components styled to Minimal UI

### Needs Mobile-Specific Additions

- Calendar: add deep link handling for OAuth returns
- Plan generation modals: test on small screens (375px wide); ensure modals don't overflow
- Calculator: keyboard dismiss on blur (Capacitor Keyboard plugin)
- Any page with OAuth flow: deep link configuration for redirect URIs

---

## Competitive Positioning Summary

Pickpacer competes primarily against:

- **Runna** (acquired by Strava, ~$16/month): highly polished, strong Garmin sync, season plans, coach-quality plans but expensive
- **Garmin Coach**: free but locked to Garmin hardware, no season depth, no COROS
- **TrainingPeaks**: coach-facing, complex for self-coached runners, no AI generation

Pickpacer's defensible position:
- AI-generated plans (not template-based)
- Season + week plan modes (depth of planning)
- Multi-device: Garmin + COROS + Strava (not device-locked)
- Philippines market: PayMongo + local pricing
- Mobile app (Capacitor adds this)

The migration does not change any of these competitive advantages. It upgrades the platform underneath them.

---

## Sources

- Source code: `/home/lenovo/paxers_amplify_4/` — direct inspection of Lambda functions, calendar implementation, and OAuth patterns (HIGH confidence)
- Strava Webhooks: https://developers.strava.com/docs/webhooks/ (HIGH confidence — official docs)
- Amazon Bedrock Structured Outputs: https://docs.aws.amazon.com/bedrock/latest/userguide/structured-output.html (HIGH confidence — official AWS docs)
- Amazon Bedrock Structured Outputs announcement: https://aws.amazon.com/about-aws/whats-new/2026/02/structured-outputs-available-amazon-bedrock/ (HIGH confidence — official AWS)
- PayMongo Webhooks: https://developers.paymongo.com/docs/webhooks (HIGH confidence — official docs)
- Capacitor Storage Guide: https://ionic.io/blog/choosing-a-data-storage-solution-ionic-storage-capacitor-storage-sqlite-or-ionic-secure-storage (HIGH confidence — official Ionic)
- Capacitor Push Notifications: https://capacitorjs.com/docs/apis/push-notifications (HIGH confidence — official docs)
- Garmin OAuth migration: https://github.com/stoufa06/php-garmin-connect-api/issues/23 and Garmin Developer Program docs (MEDIUM confidence — developer community + official reference)
- Garmin PING pattern: https://docs.openwearables.io/api-reference/garmin-webhooks/garmin-ping-notification (MEDIUM confidence — third-party documentation)
- Competitive landscape (Runna, TrainingPeaks, Garmin Coach): https://runwithrachel.co.uk/runna-coach-vs-garmin-a-review-of-my-marathon-training-experience/ and https://www.mymottiv.com/compare/trainingpeaks-vs-garmin-connect (MEDIUM confidence — review sites)
- COROS API: https://nango.dev/docs/integrations/all/coros (LOW confidence — third-party integration platform; COROS official docs are private)
- LLM training plan pitfalls: https://pmc.ncbi.nlm.nih.gov/articles/PMC12492345/ (MEDIUM confidence — PMC research article)
