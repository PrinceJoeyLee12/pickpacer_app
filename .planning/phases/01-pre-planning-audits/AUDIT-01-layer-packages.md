# AUDIT-01: Lambda Layer Package Node 24 Compatibility

**Source:** `/home/lenovo/paxers_amplify_4/amplify/backend/function/paxersamplify4generalLambdaLayer/lib/nodejs/package.json`
**Audited:** 2026-03-26
**Feeds:** Phase 3 — LAYER-01, LAYER-02, LAYER-04

---

## Summary

The Lambda layer has two hard blockers that must be resolved before Phase 3 can begin. First, the `sharp` package has an install script that specifies `--target=10.15.0`, which targets Node 14 binaries — this must be updated to a Node 24 LTS target (e.g., `24.0.0` or latest 24.x at Phase 3 execution time) before the layer can be rebuilt. Second, the layer `engines` field is pinned to `"node": "14.x"` and must change to `"node": "24.x"` (tracked as LAYER-04). Three packages require additional developer confirmation before migration: `odoo-await` is actively imported by the in-scope `emailProcessorFunction` in `src/logic/invoicingSending.js` (Odoo ERP invoicing logic) and cannot be dropped without first confirming whether that path is exercised by live runner-facing email flows; `aws-serverless-express` and `@nlbridge/express` are only referenced by the excluded `aiChatSupportResolver` Lambda and can almost certainly be dropped, but developer confirmation is required before removing them. On the positive side, the `abort-controller` package is dead weight on Node 24 — `AbortController` has been native since Node 18 and this polyfill has no logic impact, making it a safe removal. All AWS SDK packages in the layer are already v3 (`@aws-sdk/client-bedrock-runtime`, `@aws-sdk/credential-provider-node`, `@aws-sdk/signature-v4`), so no SDK v2 migration is needed in the layer itself. The `moment` and `moment-timezone` packages are functionally compatible with Node 24 but are deprecated; they are retained for v1 per decision D-09 because migrating to `dayjs` would require touching Lambda date logic, which is frozen during this migration.

---

## Dependencies Table

| Package | Current Version | Node 24 Status | Notes |
|---------|----------------|----------------|-------|
| `@anthropic-ai/sdk` | ^0.70.0 | Compatible | AWS SDK v3 compatible; verify latest version at Phase 3 execution time |
| `@aws-crypto/sha256-js` | ^5.2.0 | Compatible | Pure JavaScript implementation; no native bindings; Node 24 safe |
| `@aws-sdk/client-bedrock-runtime` | 3.565.0 | Compatible | Already AWS SDK v3; confirm latest patch version at Phase 3 execution |
| `@aws-sdk/credential-provider-node` | ^3.374.0 | Compatible | AWS SDK v3; no issues |
| `@aws-sdk/signature-v4` | ^3.374.0 | Compatible | AWS SDK v3; no issues |
| `@flow-js/garmin-connect` | ^1.6.7 | Verify | No `engines` field declared in its package.json. Used by in-scope Lambdas `garminAuthResolver` and `garminSyncResolver`. Verify no Node 14-specific API usage before Phase 3 layer rebuild |
| `abort-controller` | ^3.0.0 | Replace (dead weight) | `AbortController` is natively available since Node 18 (stable in Node 24). This package is a polyfill and has no logic impact. No in-scope Lambda imports it directly — the layer provides it passively. Safe to remove with no downstream effect |
| `aws-serverless-express` | ^3.4.0 | FLAG — verify if used | Only reference found in `aiChatSupportResolver`, which is an EXCLUDED Lambda. No in-scope Lambda imports this package. Flag for developer confirmation before dropping (per D-07) |
| `body-parser` | ^1.20.2 | Compatible | No native bindings; Node 24 safe |
| `cors` | ^2.8.5 | Compatible | No native bindings; Node 24 safe |
| `express` | ^4.19.2 | Compatible | No native bindings; Node 24 safe. Primary consumer is `aiChatSupportResolver` (excluded Lambda) |
| `form-data` | ^4.0.0 | Compatible | Node 24 safe |
| `jsonwebtoken` | ^9.0.2 | Compatible | Node 24 safe; used by in-scope `userFunction` for JWT verification |
| `moment` | ^2.29.4 | Compatible (deprecated) | Functionally compatible with Node 24. deprecated but retained for v1 per D-09 — migrating to `dayjs` would require touching Lambda date logic, which is frozen during this migration |
| `moment-timezone` | ^0.5.43 | Compatible (deprecated) | Same as `moment` — functionally compatible with Node 24. deprecated but retained for v1 per D-09 |
| `@nlbridge/express` | ^0.3.10 | FLAG — verify if used | Only references found in `aiChatSupportResolver` (EXCLUDED Lambda) and the layer's own `src/index.js`. No in-scope Lambda imports this package. Flag for developer confirmation before dropping (per D-07) |
| `node-fetch` | ^2.7.0 | Compatible | Version 2 uses CommonJS and is compatible with Node 24 CommonJS Lambdas. Node 24 has stable native `fetch`, but v2 can coexist without conflict. Retain unless explicitly removed in Phase 3 |
| `numeral` | ^2.0.6 | Compatible | No native bindings; Node 24 safe |
| `odoo-await` | ^3.4.0 | FLAG — verify if used | Actively imported in `emailProcessorFunction/src/logic/invoicingSending.js`, which is part of an in-scope Lambda. This is Odoo ERP invoicing integration. Developer must confirm: (a) Is `invoicingSending.js` called on live runner-facing email paths? (b) If yes, retain and verify Node 24 compatibility of `odoo-await`. If no, drop (per D-07). Cannot be removed without explicit confirmation |
| `sharp` | ^0.32.6 | Replace (install script + version) | Node 24 support requires `sharp` ^0.33.x (the ^0.32.x series does not declare Node 24 in its engine range). Upgrade to latest ^0.33.x and update the install script `--target=10.15.0` to the Node 24 LTS target (e.g., `24.0.0` or latest 24.x at Phase 3 execution time). `--arch=x64 --platform=linux` flags remain correct for Lambda |

---

## devDependencies

| Package | Version | Note |
|---------|---------|------|
| `@types/aws-lambda` | ^8.10.121 | Development only; no runtime impact on Node 24 |

---

## Layer Configuration Blockers

The following configuration items in the layer `package.json` are hard blockers for Phase 3 and must be resolved in LAYER-04 before any Lambda can be tested against the new layer:

**1. Engine field (LAYER-04)**
The `engines` field currently specifies `"node": "14.x"`. This must be changed to `"node": "24.x"` to declare compatibility with the Node 24 Lambda runtime.

**2. Sharp install script + version (LAYER-02)**
The `scripts.install` field currently runs `npm install --arch=x64 --platform=linux --target=10.15.0 sharp`. Two changes required: (a) upgrade `sharp` from ^0.32.x to ^0.33.x (Node 24 support), and (b) update the `--target=10.15.0` flag to the Node 24 LTS target (e.g., `24.0.0` or the latest Node 24 LTS at Phase 3 execution time). The `--arch=x64` and `--platform=linux` flags remain correct for Lambda.

---

## Status Summary

| Status | Count | Packages |
|--------|-------|---------|
| Compatible | 12 | `@anthropic-ai/sdk`, `@aws-crypto/sha256-js`, `@aws-sdk/client-bedrock-runtime`, `@aws-sdk/credential-provider-node`, `@aws-sdk/signature-v4`, `body-parser`, `cors`, `express`, `form-data`, `jsonwebtoken`, `node-fetch`, `numeral` |
| Compatible (deprecated) | 2 | `moment`, `moment-timezone` |
| Verify | 1 | `@flow-js/garmin-connect` |
| FLAG | 3 | `aws-serverless-express`, `@nlbridge/express`, `odoo-await` |
| Replace (dead weight) | 1 | `abort-controller` |
| Replace (install script + version) | 1 | `sharp` |

**Total assessed: 20 packages** (19 runtime dependencies + 1 devDependency)
