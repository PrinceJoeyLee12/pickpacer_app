---
phase: 2
slug: amplify-gen-2-scaffold-infrastructure
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-26
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | None established — Phase 2 is infra-only (CDK + scaffold). TypeScript compiler is the primary automated gate. |
| **Config file** | `amplify/tsconfig.json` — Wave 0 creates this |
| **Quick run command** | `npx tsc --noEmit` |
| **Full suite command** | `npx tsc --noEmit && grep -r "paxers" amplify/ src/ package.json 2>/dev/null | grep -v ".git" | grep -v "node_modules"` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx tsc --noEmit`
- **After every plan wave:** Run full suite command + manual AWS console verification of provisioned resources
- **Before `/gsd:verify-work`:** Full suite green + all resources visible in AWS console ap-southeast-1 + `ampx sandbox` runs without errors + `amplify_outputs.json` committed
- **Max feedback latency:** ~5 seconds (TypeScript check)

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| INFRA-01 | TBD | 1 | INFRA-01 | smoke | `npx tsc --noEmit` + inspect `amplify_outputs.json` | ❌ W0 | ⬜ pending |
| INFRA-02 | TBD | 2 | INFRA-02 | manual | AWS Console: Amplify Hosting → Branches | manual-only | ⬜ pending |
| INFRA-03 | TBD | 2 | INFRA-03 | manual | `aws sqs list-queues --region ap-southeast-1` | manual-only | ⬜ pending |
| INFRA-04 | TBD | 2 | INFRA-04 | manual | `aws s3api list-buckets` + console bucket policy | manual-only | ⬜ pending |
| INFRA-05 | TBD | 2 | INFRA-05 | manual | AWS Console: EventBridge → Rules | manual-only | ⬜ pending |
| INFRA-06 | TBD | 2 | INFRA-06 | manual | `aws sns list-topics --region ap-southeast-1` | manual-only | ⬜ pending |
| AUTH-01 | TBD | 3 | AUTH-01 | manual | Browser: initiate Google sign-in via Hosted UI + email/password sign-in | manual-only | ⬜ pending |
| BRAND-01 | TBD | 1 | BRAND-01 | automated | `grep -r "paxers" amplify/ src/ package.json --include="*.ts" --include="*.json" 2>/dev/null` (must return empty) | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `amplify/tsconfig.json` — ESM module support for `amplify/` directory
- [ ] `amplify/package.json` with `"type": "module"` — required by Amplify Gen 2 backend entry point
- [ ] `@aws-amplify/backend-cli` installed as dev dependency — `npm install --save-dev @aws-amplify/backend-cli@latest`
- [ ] Brand check in full suite command — `grep -r "paxers"` must return empty in amplify/ and src/

*(Greenfield repo — no existing test infrastructure)*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Two branch environments (dev/prod) | INFRA-02 | Amplify Hosting branch config requires console or CLI setup; not verifiable from local files | AWS Console → Amplify → App → Hosting → confirm `develop` and `main` branches are connected |
| SQS queues + DLQs visible | INFRA-03 | CDK provisions to cloud; no local test can verify AWS resources exist | `aws sqs list-queues --queue-name-prefix pickpacer --region ap-southeast-1` — expect 16 queue URLs (8 + 8 DLQs) |
| S3 buckets exist, no public access | INFRA-04 | Cloud resource; must inspect AWS | `aws s3api list-buckets` + console: each bucket → Permissions → Block public access = ON |
| EventBridge rule schedule | INFRA-05 | Cloud resource | AWS Console → EventBridge → Rules → `pickpacer-scheduledTasksRunner-dev` rule exists with correct cron |
| SNS topics + subscriptions | INFRA-06 | Cloud resource | `aws sns list-topics --region ap-southeast-1` — expect 3 topics; console: each topic has Lambda subscription |
| Google OAuth + email/password | AUTH-01 | Requires real browser + Google account | Open Hosted UI URL, click "Sign in with Google" → completes OAuth flow; also test email/password login |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 10s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
