/**
 * Bedrock configuration constants for aiProcessorHandler
 * Per D-44/D-45/D-46: exponential backoff params and fallback chain
 */
export const BEDROCK_CONFIG = {
  PRIMARY_MODEL_ID: 'global.anthropic.claude-sonnet-4-6',
  FALLBACK_MODEL_ID: 'global.anthropic.claude-sonnet-4-5-20250929-v1:0',
  REGION: process.env.BEDROCK_REGION ?? 'ap-southeast-1',
  SEASON_PLAN_MAX_TOKENS: 64000,
  WEEK_PLAN_MAX_TOKENS: 32000,
  TEMPERATURE: 0.7,
  TOP_K: 250,
};

/**
 * AI processing configuration
 * MAX_BATCH_SIZE: Maximum items per batch request to avoid rate limits
 */
export const AI_CONFIG = {
  MAX_BATCH_SIZE: 200,
};

/**
 * Exponential backoff parameters per D-44
 * baseDelay=1000ms, maxDelay=32000ms, exponentialFactor=2, jitter=random(0,baseDelay)
 */
export const BACKOFF_CONFIG = {
  BASE_DELAY_MS: 1000,
  MAX_DELAY_MS: 32000,
  EXPONENTIAL_FACTOR: 2,
  MAX_RETRIES: 5,
};

/**
 * SQS visibility timeout - must match queue's visibility timeout (600s from Phase 2)
 */
export const SQS_CONFIG = {
  VISIBILITY_TIMEOUT: 600,
};
