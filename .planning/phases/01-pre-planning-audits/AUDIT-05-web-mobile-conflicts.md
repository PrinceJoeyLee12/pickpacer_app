# AUDIT-05: Web vs Mobile Conflict Matrix

**Source:** REQUIREMENTS.md (AUDIT-05 row, MOBILE-01 through MOBILE-08), CONTEXT.md, research on Capacitor 8 behavior
**Produced:** 2026-03-26

Seven conflict areas exist between the web (React + Vite + React Router v7) and Capacitor 8 mobile builds. **Note:** Capacitor 8 raises the iOS minimum to iOS 16+ and defaults to SPM (not CocoaPods) for iOS native project setup. Four are rated HIGH risk: OAuth redirects for Garmin (different redirect URI per platform), push notification registration (FCM/APNs infrastructure does not exist in source), deep link handling (Capacitor WebView needs `appUrlOpen` event routing), and routing (BrowserRouter vs HashRouter/MemoryRouter). One additional HIGH-risk conflict applies specifically to Amplify `signInWithRedirect` — on Capacitor, the Hosted UI flow requires a `@capacitor/browser` workaround (MOBILE-06); email/password auth is unaffected. One MEDIUM risk: keyboard and safe area handling on iOS (virtual keyboard pushes layout; home indicator obscures bottom nav). Two LOW risks: file storage (S3 presigned URLs work identically in browser and Capacitor WebView — CORS update only) and camera (no current camera feature; low priority). All conflicts have documented resolution directions mapped to specific MOBILE-* requirement IDs that gate Phase 9.

---

## Conflict Matrix

| Conflict Area | Risk Level | Web Behavior | Capacitor Behavior | Core Issue | Resolution Direction | Requirement ID(s) |
|--------------|------------|-------------|-------------------|-----------|---------------------|-------------------|
| OAuth redirects (Garmin) | HIGH | Browser redirect URI: `https://domain/callback`. Garmin OAuth 1 sends callback to a registered URL; web registration uses HTTPS domain | Deep link URI: `pickpacer://garmin/callback`. Garmin OAuth 1 sends callback to deep link; mobile registration requires a separate app registration with the deep link URI | Different redirect URIs per platform; Garmin allows only one callback URL per app registration — web and mobile need separate Garmin developer app registrations or conditional redirect URI handling in the Lambda | iOS URL scheme (`CFBundleURLTypes` in `Info.plist`) + Android intent filter (`AndroidManifest.xml` with `android.intent.action.VIEW`). Separate Garmin app registrations for web and mobile, or conditional redirect URI in Lambda based on platform header | MOBILE-05, WEAR-01, WEAR-03 |
| Push notification registration | HIGH | No push notifications in web browser (browser push not implemented in source app) | FCM (Android) + APNs (iOS) via `@capacitor/push-notifications`. Each device must register at app launch and store the device token server-side for targeting | Mobile-only feature; push token storage and targeting infrastructure does not exist in source app at all | Install `@capacitor/push-notifications` plugin; register token at app launch; store token in DynamoDB per user record; build notification Lambda to send to device token via FCM/APNs | MOBILE-04, NOTIF-03 |
| Deep links | HIGH | No deep link concept in web browser — all navigation via URL bar | Capacitor WebView needs `appUrlOpen` event listener via `@capacitor/app` to intercept OAuth callbacks returned from external browser. Both iOS (`CFBundleURLTypes`) and Android (`intent-filter` with `android.intent.action.VIEW`) must register the `pickpacer://` URL scheme | Without deep link registration and listener, OAuth callbacks from Garmin/COROS/Strava will open in a new browser tab or fail entirely — the app will not receive the auth code | Register `pickpacer://` URL scheme on iOS and Android native projects; add `@capacitor/app` listener for `appUrlOpen` events in the React app; route captured deep link URLs to the correct OAuth callback handler | MOBILE-05 |
| Routing | HIGH | React Router v7 with `BrowserRouter` uses `window.history.pushState` — works correctly in browser. URL bar shows full path (e.g., `/calendar`, `/profile`) | Capacitor WebView loads the app as a local file (`capacitor://localhost/`). `BrowserRouter` with `pushState` can fail on some Android devices and iOS WebViews because the WebView does not process history state changes the same as a browser. URL bar is not visible in Capacitor | `BrowserRouter` may cause blank screens or navigation failures in Capacitor WebView on some devices — particularly Android | Migrate from `BrowserRouter` to `HashRouter` or `MemoryRouter` in the React app. Update all `<Link>`, `useNavigate`, `redirect()`, and deep link routing calls to match the new router. Test on real iOS and Android devices | MOBILE-02 |
| Keyboard / safe area | MEDIUM | Standard browser keyboard behavior — page reflows automatically. No safe area concerns on desktop or most mobile browsers | iOS virtual keyboard pushes the Capacitor WebView viewport up, overlapping fixed bottom navigation. Home indicator (bottom swipe area on iPhone X+) can permanently obscure the bottom navigation bar. Status bar overlaps the app at top on some configurations | CSS `env(safe-area-inset-*)` variables are required for all layout containers. Capacitor WebView on iOS does not auto-handle keyboard resize for fixed-position elements | Apply `padding-bottom: env(safe-area-inset-bottom)` to all fixed bottom containers; apply `padding-top: env(safe-area-inset-top)` to app root. Use `@capacitor/status-bar` to control status bar appearance. Test specifically with the iOS home indicator and software keyboard | MOBILE-03, MOBILE-08 |
| File storage / S3 presigned URLs | LOW | `fetch(presignedUrl)` works directly in browser. CORS for presigned URLs is configured for web domain origins | Capacitor WebView also uses `fetch` — the same presigned URL fetch code works without modification. The only difference is the request origin: Capacitor on iOS uses `capacitor://localhost`, on Android uses `http://localhost` | Minimal conflict — code is identical. Only CORS configuration must include Capacitor origins to avoid CORS rejections in the Capacitor WebView | Add `capacitor://localhost` and `http://localhost` to S3 bucket CORS allowed origins in Phase 2 (INFRA-04). No Capacitor-specific code change required in the React app | INFRA-04 |
| Camera | LOW | No camera feature in current source app. If added in future, browser uses `<input type="file" accept="image/*">` for photo selection | Capacitor uses `@capacitor/camera` plugin for camera capture. Gallery selection also available via plugin. `@capacitor/camera` works identically to file input for picking from gallery | Low priority — avatar upload via presigned URL is camera-agnostic (user picks photo from gallery, uploads via presigned PUT URL). The upload mechanism is identical whether from browser file input or Capacitor camera plugin | No immediate action needed. `@capacitor/camera` plugin is available if camera capture (not just gallery) is required in a future version. PROF-01 avatar upload works without camera plugin | PROF-01 |
| Amplify signInWithRedirect (Hosted UI) | HIGH | Opens Cognito Hosted UI in same browser tab; Amplify handles the redirect back to the app URL after authentication automatically. Email/password (`signIn`) is unaffected by this conflict | On Capacitor, `signInWithRedirect` opens the Cognito Hosted UI in the system browser (not the WebView). The Hosted UI must redirect back to the app via a deep link after authentication. Amplify does not automatically handle this in Capacitor context | Amplify's `signInWithRedirect` assumes browser context and uses `window.location`. In Capacitor, the return redirect lands in the system browser, not the app — the user is not returned to the app unless `@capacitor/browser` handles the redirect and the deep link is registered | Use `@capacitor/browser` to open the Hosted UI; listen for `appUrlOpen` deep link events on return; pass the authorization code back to Amplify's `handleAuthRedirectCode`. Email/password auth via `signIn()` is entirely unaffected | MOBILE-06 |

---

## Risk Summary

| Risk Level | Count | Conflict Areas |
|-----------|-------|---------------|
| HIGH | 5 | OAuth redirects (Garmin), push notification registration, deep links, routing, Amplify signInWithRedirect |
| MEDIUM | 1 | Keyboard / safe area |
| LOW | 2 | File storage / S3 presigned URLs, camera |
| **Total** | **8** | 7 defined in REQUIREMENTS.md + 1 additional (signInWithRedirect) |

---

## Phase 9 Dependency Map

All HIGH and MEDIUM conflicts must be resolved before Phase 9 mobile build completes. Each maps to specific MOBILE-* requirements:

| Requirement | Conflict Resolved |
|-------------|-----------------|
| MOBILE-02 | Routing — BrowserRouter to HashRouter/MemoryRouter migration |
| MOBILE-03 | Keyboard / safe area — CSS `env(safe-area-inset-*)` variables applied to all layout containers |
| MOBILE-04 | Push notification registration — FCM/APNs token stored per user in DynamoDB |
| MOBILE-05 | OAuth redirects + deep links — `pickpacer://` URL scheme registered on both platforms; `@capacitor/app` `appUrlOpen` listener routes callbacks |
| MOBILE-06 | Amplify `signInWithRedirect` — replaced with `@capacitor/browser` + deep link return |
| MOBILE-08 | Bottom navigation bar safe area — home indicator safe area inset applied to bottom nav |
| INFRA-04 | File storage CORS — Capacitor origins added to S3 CORS config (Phase 2, not Phase 9) |
| PROF-01 | Camera — no immediate action; `@capacitor/camera` available if needed for future avatar capture |

**Note:** MOBILE-07 (offline cache via Capacitor Preferences) and MOBILE-01 (Capacitor 8 integration setup) are Phase 9 requirements but do not correspond to a specific web/mobile conflict identified in this matrix — they are new mobile-only capabilities. **Capacitor 8 setup note:** iOS native project uses SPM (Swift Package Manager) by default — no CocoaPods `pod install` needed. iOS 16+ minimum deployment target applies.
