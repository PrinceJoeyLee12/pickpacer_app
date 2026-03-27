/**
 * Bedrock invocation helper with exponential backoff and fallback chain
 * Per D-44/D-45/D-46: primary model -> fallback model -> throw error
 *
 * Exponential backoff params: baseDelay=1000ms, maxDelay=32000ms,
 * exponentialFactor=2, jitter=random(0, baseDelay), maxRetries=5
 */

import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';
import { BEDROCK_CONFIG, BACKOFF_CONFIG } from './constants';

const bedrockClient = new BedrockRuntimeClient({ region: BEDROCK_CONFIG.REGION });

/**
 * Sleep for given milliseconds with jitter
 * jitter = random(0, baseDelay) per D-44
 */
function sleepWithJitter(baseDelayMs: number): Promise<void> {
  const jitter = Math.random() * baseDelayMs;
  return new Promise((resolve) => setTimeout(resolve, jitter));
}

/**
 * Calculate exponential delay with cap
 * delay = min(baseDelay * (factor ^ attempt), maxDelay)
 */
function calculateExponentialDelay(attempt: number): number {
  const delay = BACKOFF_CONFIG.BASE_DELAY_MS * Math.pow(BACKOFF_CONFIG.EXPONENTIAL_FACTOR, attempt);
  return Math.min(delay, BACKOFF_CONFIG.MAX_DELAY_MS);
}

/**
 * Check if error is a ThrottlingException or 429
 */
function isThrottlingError(error: any): boolean {
  return (
    error?.name === 'ThrottlingException' ||
    error?.name === 'ModelTimeoutException' ||
    error?.$metadata?.httpStatusCode === 429
  );
}

export interface BedrockResponse {
  content: Array<{ text: string }>;
  stop_reason: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
  _modelId: string;
}

/**
 * Invoke Bedrock model with InvokeModelCommand
 * Returns the Anthropic-shaped response
 */
async function invokeModel(
  modelId: string,
  systemMessage: string,
  prompt: string,
  maxTokens: number,
  temperature: number
): Promise<BedrockResponse> {
  const requestBody = {
    anthropic_version: 'bedrock-2023-05-31',
    max_tokens: maxTokens,
    messages: [{ role: 'user', content: prompt }],
    system: systemMessage,
    temperature,
    top_k: BEDROCK_CONFIG.TOP_K,
  };

  const command = new InvokeModelCommand({
    modelId,
    contentType: 'application/json',
    accept: 'application/json',
    body: Buffer.from(JSON.stringify(requestBody)),
  });

  const response = await bedrockClient.send(command);
  const result = JSON.parse(Buffer.from(response.body).toString('utf-8'));

  return {
    content: result.content,
    stop_reason: result.stop_reason,
    usage: {
      input_tokens: result.usage.input_tokens,
      output_tokens: result.usage.output_tokens,
      cache_creation_input_tokens: result.usage.cache_creation_input_tokens || 0,
      cache_read_input_tokens: result.usage.cache_read_input_tokens || 0,
    },
    _modelId: modelId,
  };
}

/**
 * Invoke Bedrock with primary model, falling back to fallback model on ThrottlingException.
 * Per D-45: ThrottlingException retries with backoff; ModelTimeoutException queues for retry.
 * Per D-46: Fallback chain PRIMARY -> FALLBACK -> throw (no further fallback).
 *
 * @returns Anthropic-shaped response on success
 * @returns { bedrockThrottled: true, error } if both models exhausted
 * @throws on non-throttling errors
 */
export async function invokeBedrockWithFallback(
  systemMessage: string,
  prompt: string,
  maxTokens: number,
  temperature: number,
  ctx: any
): Promise<BedrockResponse | { bedrockThrottled: boolean; error: string }> {
  const primaryModelId = BEDROCK_CONFIG.PRIMARY_MODEL_ID;
  const fallbackModelId = BEDROCK_CONFIG.FALLBACK_MODEL_ID;

  // Try primary model with exponential backoff retry
  let attempt = 0;
  while (attempt <= BACKOFF_CONFIG.MAX_RETRIES) {
    try {
      console.info(`[Bedrock] Calling primary model: ${primaryModelId} (attempt ${attempt})`);
      const response = await invokeModel(primaryModelId, systemMessage, prompt, maxTokens, temperature);
      console.info(
        `[Bedrock] Primary model success: ${primaryModelId}. Tokens: input=${response.usage.input_tokens} output=${response.usage.output_tokens}`
      );
      return response;
    } catch (primaryError: any) {
      if (!isThrottlingError(primaryError)) {
        console.error(`[Bedrock] Primary model error (non-throttling): ${primaryError.message}`);
        throw primaryError;
      }

      // ThrottlingException - retry with backoff
      if (attempt < BACKOFF_CONFIG.MAX_RETRIES) {
        const delay = calculateExponentialDelay(attempt);
        const jitter = Math.random() * BACKOFF_CONFIG.BASE_DELAY_MS;
        const totalDelay = delay + jitter;
        console.warn(
          `[Bedrock] Primary model throttled (${primaryModelId}). Retrying in ${Math.round(totalDelay)}ms (attempt ${attempt + 1}/${BACKOFF_CONFIG.MAX_RETRIES})`
        );
        await new Promise((resolve) => setTimeout(resolve, totalDelay));
        attempt++;
        continue;
      }

      // Max retries reached on primary - try fallback
      console.warn(
        `[Bedrock] Max retries reached on primary model (${primaryModelId}). Trying fallback: ${fallbackModelId}`
      );
      break;
    }
  }

  // Try fallback model
  try {
    // Add initial delay before fallback per D-45 (2s pause before fallback)
    await new Promise((resolve) => setTimeout(resolve, 2000));

    console.info(`[Bedrock] Calling fallback model: ${fallbackModelId}`);
    const fallbackResponse = await invokeModel(
      fallbackModelId,
      systemMessage,
      prompt,
      maxTokens,
      temperature
    );
    console.info(
      `[Bedrock] Fallback model success: ${fallbackModelId}. Tokens: input=${fallbackResponse.usage.input_tokens} output=${fallbackResponse.usage.output_tokens}`
    );
    return fallbackResponse;
  } catch (fallbackError: any) {
    const isFallbackThrottled = isThrottlingError(fallbackError);

    if (isFallbackThrottled) {
      console.error(
        `[Bedrock] Fallback model also throttled (${fallbackModelId}). Both models exhausted.`
      );
      return {
        bedrockThrottled: true,
        error: `Both Bedrock models throttled. Primary: ${primaryModelId}, Fallback: ${fallbackModelId}`,
      };
    }

    console.error(`[Bedrock] Fallback model error (non-throttling): ${fallbackError.message}`);
    throw fallbackError;
  }
}
