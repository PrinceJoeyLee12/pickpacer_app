---
phase: 04-training-plan-pipeline-gating
plan: "04-03"
---

# Phase 04-03: User Setup Required

External services require manual configuration before the AI pipeline Lambdas can execute in production.

## AWS Bedrock - Inference Profile Verification

**Why needed:** Verify global inference profile ARN for Bedrock model selection in aiProcessorHandler and aiBatchResultProcessor Lambdas.

**Dashboard task:**
Run the following AWS CLI command to verify the Bedrock inference profile:

```bash
aws bedrock get-inference-profile --region ap-southeast-1 --profile-id global.anthropic.claude-sonnet-4-6
```

**Expected result:** Returns an ARN like `arn:aws:bedrock:ap-southeast-1:...:inference-profile/...`

**Location:** AWS CLI or CloudShell

---

## AWS Secrets Manager - Movider API Key

**Why needed:** Store API keys for Movider SMS before processSendingSMS Lambda runs.

**Dashboard task:**
1. Open AWS Secrets Manager console
2. Navigate to Secrets -> Store new secret
3. Select "Other type of secret"
4. Add key-value pair:
   - **Key:** `api-key`
   - **Value:** `[Your Movider API key]`
5. Secret name: `pickpacer/moviders/api-key`
6. Click "Next" through remaining steps with defaults

**Verification:** After creation, run:
```bash
aws secretsmanager get-secret-value --region ap-southeast-1 --secret-id pickpacer/moviders/api-key
```

---

*Status: Incomplete - manual configuration required*
*Generated: 2026-03-27*
