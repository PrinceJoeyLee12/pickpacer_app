# Phase 1: Pre-Planning Audits - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-03-25
**Phase:** 01-pre-planning-audits
**Areas discussed:** Audit Format & Output, Lambda Quality Criteria, Suspicious Layer Packages, Schema Ambiguous Models

---

## Audit Format & Output

| Option | Description | Selected |
|--------|-------------|----------|
| 6 separate files | One markdown file per audit, easier to reference per-phase, cleaner git diffs | ✓ |
| 1 combined audit doc | All 6 in a single AUDITS.md with H2 sections | |
| 2 files: code + data | Lambda/layer audits + schema/infra audits split in two | |

**User's choice:** 6 separate files

---

| Option | Description | Selected |
|--------|-------------|----------|
| `.planning/phases/01-pre-planning-audits/` | Stays with phase artifacts, consistent with GSD workflow | ✓ |
| `.planning/audits/` | Separate top-level audits directory | |
| `docs/` in repo root | Committed alongside source code | |

**User's choice:** `.planning/phases/01-pre-planning-audits/`

---

| Option | Description | Selected |
|--------|-------------|----------|
| Structured tables + brief prose | Markdown table + summary paragraph highlighting riskiest items | ✓ |
| Tables only, no prose | Pure tabular format | |
| Prose-first with tables embedded | Narrative-first, tables embedded | |

**User's choice:** Structured tables + brief prose

---

## Lambda Quality Criteria

| Option | Description | Selected |
|--------|-------------|----------|
| Migration blockers only | Only flags Node 20 / SDK v3 breakage | ✓ |
| Migration + security gaps | Blockers + hardcoded credentials, missing JWT validation, etc. | |
| Full quality scan | Everything: migration, security, error handling, idempotency, naming, dead code | |

**User's choice:** Migration blockers only

---

| Option | Description | Selected |
|--------|-------------|----------|
| Describe only | Text description of what needs changing. No code. | ✓ |
| Include SDK v3 import examples | For SDK v2→v3 pattern, include the import snippet | |
| Full code snippets per issue | Before/after snippet for each issue | |

**User's choice:** Describe only

---

| Option | Description | Selected |
|--------|-------------|----------|
| Risk of breaking on Node 20 | Runtime risk based on packages, async patterns, SDK usage | ✓ |
| Risk of unintended logic change | Complexity of business logic | |
| Both — two separate columns | Node 20 runtime risk + logic complexity risk | |

**User's choice:** Risk of breaking on Node 20

---

## Suspicious Layer Packages

| Option | Description | Selected |
|--------|-------------|----------|
| Flag + ask developer | Mark as FLAG, note "verify if used before migrating", developer confirms | ✓ |
| Flag only, decide in Phase 3 | Mark suspicious, final call in Layer Migration phase | |
| Recommend removal immediately | Audit recommends dropping it with replacement listed | |

**User's choice:** Flag + ask developer

---

| Option | Description | Selected |
|--------|-------------|----------|
| All packages, every row | Every package gets a Node 20 status column | ✓ |
| Flag problematic only | Only rows where there's a known issue or risk | |
| Group by risk tier | Three groups: confirmed compatible / verify / must replace | |

**User's choice:** All packages, every row

---

| Option | Description | Selected |
|--------|-------------|----------|
| Leave as-is, flag for later | Moment works on Node 20; migrating to dayjs touches Lambda date logic (logic freeze) | ✓ |
| Replace with dayjs in the layer | dayjs is in the stack; drops deprecated dependency | |
| You decide | Note in AUDIT-01, leave decision open for Phase 3 | |

**User's choice:** Leave as-is, flag for later

---

## Schema Ambiguous Models

| Option | Description | Selected |
|--------|-------------|----------|
| FLAG until verified | Ambiguous models get FLAG with a note on what to verify; Phase 3 makes final call | ✓ |
| Read source code now and decide | Scan source app to determine which Lambdas reference each ambiguous type | |
| Default to REMOVE if event-linked | Any model appearing in event-scope relation gets REMOVE | |

**User's choice:** FLAG until verified

---

| Option | Description | Selected |
|--------|-------------|----------|
| @model types only | 30 total; embedded types follow their parent model | ✓ |
| @model + embedded types used by Lambdas | Include Lambda-referenced embedded types | |
| All types in the schema | Every type declaration (@model and non-@model) | |

**User's choice:** @model types only

---

| Option | Description | Selected |
|--------|-------------|----------|
| Direct relations only | One level: which @model types reference this via @hasMany / @belongsTo | ✓ |
| Full dependency chain | Trace all downstream references recursively | |
| Just flag if it touches a RETAIN model | Only note relation impact when REMOVE model is referenced by RETAIN | |

**User's choice:** Direct relations only

---

## Claude's Discretion

- AUDIT-02 custom services: column structure left to Claude based on resource type
- AUDIT-03 SQS/SNS: Claude reads CloudFormation templates to extract queue/topic parameters
- AUDIT-05 conflict matrix: risk rating (high/medium/low) per conflict area left to Claude

## Deferred Ideas

None.
