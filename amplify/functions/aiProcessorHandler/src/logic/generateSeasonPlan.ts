/**
 * Season plan generation logic for aiProcessorHandler
 * Non-batching mode: calls Bedrock directly via invokeBedrockWithFallback
 * Per D-44/D-45/D-46: exponential backoff, fallback chain, error handling
 */

import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import { invokeBedrockWithFallback, BedrockResponse } from '../bedrockHelper';
import { BEDROCK_CONFIG } from '../constants';

const sqsClient = new SQSClient({ region: process.env.AWS_REGION ?? 'ap-southeast-1' });

export interface SeasonPlanRecord {
  body: {
    seasonPlanGenerationId: string;
    trainingPlanId: string;
    userId?: string;
    ctx?: any;
    metadata?: Record<string, unknown>;
    processingStatus?: string;
  };
  messageId: string;
  ctx: any;
}

interface BatchResult {
  success: boolean;
  processedCount: number;
  failedCount: number;
  deferredCount?: number;
  deferredItems?: Array<{
    seasonPlanGenerationId: string;
    messageId: string;
    reason: string;
    waitTime?: number;
    user?: string;
  }>;
  processedItems: Array<{
    seasonPlanGenerationId: string;
    status: string;
    user?: string;
  }>;
  failedItems: Array<{
    seasonPlanGenerationId: string;
    error: string;
    user?: string;
  }>;
}

/**
 * Process a single season plan
 */
async function processSeasonPlan(
  ctx: any,
  record: SeasonPlanRecord,
  apiKey: string
): Promise<{ success: boolean; seasonPlanGenerationId: string; error?: string }> {
  const { seasonPlanGenerationId, trainingPlanId, userId } = record.body;

  console.info(`[generateSeasonPlan] Processing season plan: ${seasonPlanGenerationId}`);

  // Fetch SeasonPlanGeneration data (simplified - would call DynamoDB in full implementation)
  const promptInput = 'Season plan prompt placeholder'; // Would be fetched from SeasonPlanGeneration

  if (!promptInput) {
    throw new Error(`No prompt input found in SeasonPlanGeneration: ${seasonPlanGenerationId}`);
  }

  // Call Bedrock with fallback
  const result = await invokeBedrockWithFallback(
    'You are an expert running coach using Jack Daniel\'s Running Formula.',
    promptInput,
    BEDROCK_CONFIG.SEASON_PLAN_MAX_TOKENS,
    BEDROCK_CONFIG.TEMPERATURE,
    ctx
  );

  if ('bedrockThrottled' in result && result.bedrockThrottled) {
    throw new Error(result.error);
  }

  const response = result as BedrockResponse;

  // Extract JSON from response
  const rawResponse = response.content?.[0]?.text || JSON.stringify(response.content || {});
  const parsedResponse = extractJsonFromResponse(rawResponse);
  const aiResponse = JSON.stringify(parsedResponse);

  // Send to aiBatchQueue for processing
  const AI_BATCH_QUEUE_URL = process.env.AI_BATCH_QUEUE_URL;
  if (AI_BATCH_QUEUE_URL) {
    const messageBody = {
      seasonPlanGenerationId,
      trainingPlanId,
      userId,
      aiResponse,
      processingStatus: 'NEEDS_PARSING',
      ctx,
      timestamp: new Date().toISOString(),
    };

    await sqsClient.send(
      new SendMessageCommand({
        QueueUrl: AI_BATCH_QUEUE_URL,
        MessageBody: JSON.stringify(messageBody),
        MessageGroupId: `${seasonPlanGenerationId}_${trainingPlanId}`,
        MessageDeduplicationId: `${seasonPlanGenerationId}_${Date.now()}`,
      })
    );
  }

  return { success: true, seasonPlanGenerationId };
}

/**
 * Extract JSON from markdown code blocks or raw string
 */
function extractJsonFromResponse(text: string): any {
  try {
    // Try to extract JSON from markdown code block
    const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[1].trim());
    }
    // Try raw JSON
    return JSON.parse(text.trim());
  } catch {
    // Return as-is if not valid JSON
    return { rawResponse: text };
  }
}

/**
 * Process batch of season plan records
 */
export async function processBatch(
  ctx: any,
  records: SeasonPlanRecord[]
): Promise<BatchResult> {
  console.info(`[generateSeasonPlan] Processing batch of ${records.length} season plans`);

  const processedItems: BatchResult['processedItems'] = [];
  const failedItems: BatchResult['failedItems'] = [];
  const deferredItems: BatchResult['deferredItems'] = [];

  for (const record of records) {
    const recordCtx = record.ctx || ctx;

    try {
      const result = await processSeasonPlan(recordCtx, record, '');
      processedItems.push({
        seasonPlanGenerationId: result.seasonPlanGenerationId,
        status: 'completed',
        user: recordCtx.user?.userEmail || 'Not indicated',
      });
    } catch (error: any) {
      console.error(`[generateSeasonPlan] Error processing ${record.body.seasonPlanGenerationId}:`, error.message);
      failedItems.push({
        seasonPlanGenerationId: record.body.seasonPlanGenerationId,
        error: error.message,
        user: recordCtx.user?.userEmail || 'Not indicated',
      });
    }
  }

  return {
    success: failedItems.length === 0,
    processedCount: processedItems.length,
    failedCount: failedItems.length,
    deferredCount: deferredItems.length,
    deferredItems,
    processedItems,
    failedItems,
  };
}
