# Phase 4: Training Plan Pipeline (Gating) - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-03-27
**Phase:** 04-training-plan-pipeline-gating
**Mode:** auto (--auto flag)

---

## Gray Areas Discussed

### [auto] Lambda Architecture
| Option | Description | Selected |
|--------|-------------|----------|
| defineFunction per Lambda | Each Lambda in amplify/functions/{name}/resource.ts | ✓ (recommended) |
| Shared base pattern | Common handler pattern via layer | (not selected) |

**[auto] Selected:** defineFunction per Lambda (recommended — matches Amplify Gen 2 idiomatic pattern, each Lambda self-contained)

### [auto] Notification Pattern
| Option | Description | Selected |
|--------|-------------|----------|
| SNS → separate Lambdas | aiBatchResultProcessor publishes to SNS → processSendingSMS/emailProcessorFunction triggered | ✓ (recommended) |
| Direct SNS/SES calls | aiBatchResultProcessor calls SNS/SES directly | (not selected) |

**[auto] Selected:** SNS → separate Lambdas (follows source app architecture)

### [auto] Recursion Circuit Breaker
| Option | Description | Selected |
|--------|-------------|----------|
| 3-layer guard | season-end check + SQS depth counter + DynamoDB idempotency | ✓ (recommended) |
| Only DynamoDB idempotency | Rely solely on DynamoDB conditional writes | (not selected) |

**[auto] Selected:** 3-layer guard (required by PIPELINE-06)

### [auto] Bedrock Error Handling
| Option | Description | Selected |
|--------|-------------|----------|
| Exponential backoff + jitter | baseDelay=1000ms, maxDelay=32000ms, jitter, max 5 retries | ✓ (recommended) |
| Simple retry | Fixed delay, no jitter | (not selected) |

**[auto] Selected:** Exponential backoff + jitter + fallback chain (industry standard, handles throttling)

---

## Claude's Discretion

The following were delegated to Claude's discretion during auto-execution:
- Folder structure under `amplify/functions/` — use source folder names as Lambda names
- Exact `max_tokens` value per-call — season plan vs week plan complexity
- `defineFunction` memory/size settings — match source Lambda configuration
- Idempotency key format in DynamoDB conditional write

## Deferred Ideas

- **Bedrock quota increase** — Manual AWS console action, flagged as pre-requisite for production deployment, not a code implementation task
