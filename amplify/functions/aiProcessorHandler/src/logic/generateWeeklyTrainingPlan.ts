/**
 * Weekly training plan generation logic for aiProcessorHandler
 * Non-batching mode: calls Bedrock directly via invokeBedrockWithFallback
 */

import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import { invokeBedrockWithFallback, BedrockResponse } from '../bedrockHelper';
import { BEDROCK_CONFIG } from '../constants';

const sqsClient = new SQSClient({ region: process.env.AWS_REGION ?? 'ap-southeast-1' });

export interface WeekPlanRecord {
  body: {
    weekPlanGenerationId: string;
    trainingPlanId: string;
    trainingPlanWeekId: string;
    weekNumber: number;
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
    weekPlanGenerationId: string;
    messageId: string;
    reason: string;
    waitTime?: number;
    user?: string;
  }>;
  processedItems: Array<{
    weekPlanGenerationId: string;
    status: string;
    user?: string;
  }>;
  failedItems: Array<{
    weekPlanGenerationId: string;
    error: string;
    user?: string;
  }>;
}

/**
 * Process a single weekly training plan
 */
async function processWeekPlan(
  ctx: any,
  record: WeekPlanRecord,
  _apiKey: string
): Promise<{ success: boolean; weekPlanGenerationId: string; error?: string }> {
  const { weekPlanGenerationId, trainingPlanId, trainingPlanWeekId, weekNumber } = record.body;

  console.info(`[generateWeeklyTrainingPlan] Processing week plan: ${weekPlanGenerationId}`);

  // Fetch WeekPlanGeneration data (simplified - would call DynamoDB in full implementation)
  const promptInput = `Weekly training plan prompt for week ${weekNumber}`;

  if (!promptInput) {
    throw new Error(`No prompt input found in WeekPlanGeneration: ${weekPlanGenerationId}`);
  }

  // Call Bedrock with fallback
  const result = await invokeBedrockWithFallback(
    'You are an expert running coach using Jack Daniel\'s Running Formula.',
    promptInput,
    BEDROCK_CONFIG.WEEK_PLAN_MAX_TOKENS,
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
      weekPlanGenerationId,
      trainingPlanId,
      trainingPlanWeekId,
      weekNumber,
      aiResponse,
      processingStatus: 'NEEDS_PARSING',
      ctx,
      timestamp: new Date().toISOString(),
    };

    await sqsClient.send(
      new SendMessageCommand({
        QueueUrl: AI_BATCH_QUEUE_URL,
        MessageBody: JSON.stringify(messageBody),
        MessageGroupId: `${weekPlanGenerationId}_${trainingPlanId}`,
        MessageDeduplicationId: `${weekPlanGenerationId}_${Date.now()}`,
      })
    );
  }

  return { success: true, weekPlanGenerationId };
}

/**
 * Extract JSON from markdown code blocks or raw string
 */
function extractJsonFromResponse(text: string): any {
  try {
    const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[1].trim());
    }
    return JSON.parse(text.trim());
  } catch {
    return { rawResponse: text };
  }
}

/**
 * Process batch of week plan records
 */
export async function processBatch(
  ctx: any,
  records: WeekPlanRecord[]
): Promise<BatchResult> {
  console.info(`[generateWeeklyTrainingPlan] Processing batch of ${records.length} week plans`);

  const processedItems: BatchResult['processedItems'] = [];
  const failedItems: BatchResult['failedItems'] = [];
  const deferredItems: BatchResult['deferredItems'] = [];

  for (const record of records) {
    const recordCtx = record.ctx || ctx;

    try {
      const result = await processWeekPlan(recordCtx, record, '');
      processedItems.push({
        weekPlanGenerationId: result.weekPlanGenerationId,
        status: 'completed',
        user: recordCtx.user?.userEmail || 'Not indicated',
      });
    } catch (error: any) {
      console.error(`[generateWeeklyTrainingPlan] Error processing ${record.body.weekPlanGenerationId}:`, error.message);
      failedItems.push({
        weekPlanGenerationId: record.body.weekPlanGenerationId,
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
