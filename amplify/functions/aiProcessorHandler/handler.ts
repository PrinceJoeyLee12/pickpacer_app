/**
 * aiProcessorHandler Lambda
 * Node 24 TypeScript, AWS SDK v3
 *
 * SQS-triggered handler for AI training plan generation.
 * Receives records from pickpacer-trainingPlan-{env} FIFO queue.
 * Groups by seasonPlanRecords vs weekPlanRecords and dispatches to generateSeasonPlan or generateWeeklyTrainingPlan.
 * Returns batchItemFailures for partial SQS batch failure handling.
 *
 * SQS EventSourceMapping configured in backend.ts (Plan 04-03).
 */

import type { SQSEvent, SQSHandlerResult } from 'aws-lambda';
import { BEDROCK_CONFIG, AI_CONFIG } from './src/constants';
import { generateSeasonPlan } from './src/logic/generateSeasonPlan';
import { generateWeeklyTrainingPlan } from './src/logic/generateWeeklyTrainingPlan';

interface SQSContext {
  requestId?: string;
  env?: string;
  user?: {
    userId?: string;
    userEmail?: string;
    fullName?: string;
  };
}

interface ParsedRecord {
  body: {
    seasonPlanGenerationId?: string;
    weekPlanGenerationId?: string;
    trainingPlanId?: string;
    trainingPlanWeekId?: string;
    weekNumber?: number;
    userId?: string;
    ctx?: SQSContext;
    metadata?: Record<string, unknown>;
    processingStatus?: string;
  };
  messageId: string;
  ctx: SQSContext;
}

interface GroupedRecords {
  seasonPlanRecords: ParsedRecord[];
  weekPlanRecords: ParsedRecord[];
  invalidRecords: Array<{ record: ParsedRecord; reason: string }>;
}

/**
 * Group SQS records by type (season plan vs week plan)
 */
function groupRecordsByType(records: AWSLambda.SQS.Record[]): GroupedRecords {
  const seasonPlanRecords: ParsedRecord[] = [];
  const weekPlanRecords: ParsedRecord[] = [];
  const invalidRecords: Array<{ record: ParsedRecord; reason: string }> = [];

  for (const record of records) {
    let body: any;
    try {
      body = JSON.parse(record.body);
    } catch {
      invalidRecords.push({
        record: record as any,
        reason: 'Failed to parse JSON body',
      });
      continue;
    }

    const ctx = body?.ctx || {
      requestId: record.messageId,
      env: process.env.ENV,
      user: null,
    };

    const parsedRecord: ParsedRecord = {
      body,
      messageId: record.messageId,
      ctx,
    };

    if (body.seasonPlanGenerationId) {
      seasonPlanRecords.push(parsedRecord);
    } else if (body.weekPlanGenerationId) {
      weekPlanRecords.push(parsedRecord);
    } else {
      invalidRecords.push({
        record: parsedRecord,
        reason: 'No seasonPlanGenerationId or weekPlanGenerationId found in record body',
      });
    }
  }

  return { seasonPlanRecords, weekPlanRecords, invalidRecords };
}

/**
 * Chunk array into batches of max size
 */
function chunkArray<T>(array: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize));
  }
  return chunks;
}

export const handler = async (event: SQSEvent): Promise<SQSHandlerResult> => {
  const ctx = {
    requestId: event.Records?.[0]?.messageId || 'local',
    env: process.env.ENV,
    user: null,
  };

  console.info(`[aiProcessorHandler] EVENT: ${JSON.stringify(event)}`);
  console.info(`[aiProcessorHandler] AI Processing Mode: NON-BATCHING`);
  console.info(`[aiProcessorHandler] AI Model: ${BEDROCK_CONFIG.PRIMARY_MODEL_ID}`);

  try {
    if (!event.Records || !Array.isArray(event.Records) || event.Records.length === 0) {
      console.info('[aiProcessorHandler] No SQS records received');
      return {
        statusCode: 200,
        body: JSON.stringify({ totalRecords: 0 }),
      };
    }

    console.info(`[aiProcessorHandler] Received ${event.Records.length} SQS records`);

    const { seasonPlanRecords, weekPlanRecords, invalidRecords } = groupRecordsByType(event.Records);

    console.info(
      `[aiProcessorHandler] Grouped records - Season: ${seasonPlanRecords.length}, Week: ${weekPlanRecords.length}, Invalid: ${invalidRecords.length}`
    );

    const allResults = {
      processedRecords: [] as any[],
      failedRecords: [] as any[],
    };

    // Process season plan records
    if (seasonPlanRecords.length > 0) {
      const seasonPlanChunks = chunkArray(seasonPlanRecords, AI_CONFIG.MAX_BATCH_SIZE);
      console.info(`[aiProcessorHandler] Processing ${seasonPlanChunks.length} batch(es) of season plans`);

      for (let i = 0; i < seasonPlanChunks.length; i++) {
        const chunk = seasonPlanChunks[i];
        const batchCtx = chunk[0]?.ctx || ctx;

        console.info(
          `[aiProcessorHandler] Processing season plan batch ${i + 1}/${seasonPlanChunks.length} with ${chunk.length} items`
        );

        try {
          const batchResult = await generateSeasonPlan.processBatch(batchCtx, chunk);
          allResults.processedRecords.push({
            batchIndex: i + 1,
            type: 'seasonPlan',
            result: batchResult,
          });

          if (batchResult.deferredItems && batchResult.deferredItems.length > 0) {
            batchResult.deferredItems.forEach((item: any) => {
              allResults.failedRecords.push({
                messageId: item.messageId,
                seasonPlanGenerationId: item.seasonPlanGenerationId,
                reason: item.reason,
                shouldRetry: true,
                user: item.user,
              });
            });
          }
        } catch (error: any) {
          console.error(`[aiProcessorHandler] Error processing season plan batch ${i + 1}:`, error.message);
          allResults.failedRecords.push({
            batchIndex: i + 1,
            type: 'seasonPlan',
            error: error.message,
            itemCount: chunk.length,
          });
        }
      }
    }

    // Process week plan records
    if (weekPlanRecords.length > 0) {
      const weekPlanChunks = chunkArray(weekPlanRecords, AI_CONFIG.MAX_BATCH_SIZE);
      console.info(`[aiProcessorHandler] Processing ${weekPlanChunks.length} batch(es) of week plans`);

      for (let i = 0; i < weekPlanChunks.length; i++) {
        const chunk = weekPlanChunks[i];
        const batchCtx = chunk[0]?.ctx || ctx;

        console.info(
          `[aiProcessorHandler] Processing week plan batch ${i + 1}/${weekPlanChunks.length} with ${chunk.length} items`
        );

        try {
          const batchResult = await generateWeeklyTrainingPlan.processBatch(batchCtx, chunk);
          allResults.processedRecords.push({
            batchIndex: i + 1,
            type: 'weekPlan',
            result: batchResult,
          });

          if (batchResult.deferredItems && batchResult.deferredItems.length > 0) {
            batchResult.deferredItems.forEach((item: any) => {
              allResults.failedRecords.push({
                messageId: item.messageId,
                weekPlanGenerationId: item.weekPlanGenerationId,
                reason: item.reason,
                shouldRetry: true,
                user: item.user,
              });
            });
          }
        } catch (error: any) {
          console.error(`[aiProcessorHandler] Error processing week plan batch ${i + 1}:`, error.message);
          allResults.failedRecords.push({
            batchIndex: i + 1,
            type: 'weekPlan',
            error: error.message,
            itemCount: chunk.length,
          });
        }
      }
    }

    // Collect batch item failures for SQS retry
    const batchItemFailures: Array<{ itemIdentifier: string }> = [];

    allResults.failedRecords.forEach((failure) => {
      if (failure.messageId && failure.shouldRetry) {
        batchItemFailures.push({ itemIdentifier: failure.messageId });
      }
    });

    console.info(
      `[aiProcessorHandler] Batch processing complete. Processed: ${allResults.processedRecords.length}, ` +
        `Failed: ${allResults.failedRecords.length}, Will retry via SQS: ${batchItemFailures.length}`
    );

    return {
      statusCode: 200,
      batchItemFailures,
      body: JSON.stringify({
        totalRecords: event.Records.length,
        seasonPlanBatches:
          seasonPlanRecords.length > 0 ? Math.ceil(seasonPlanRecords.length / AI_CONFIG.MAX_BATCH_SIZE) : 0,
        weekPlanBatches:
          weekPlanRecords.length > 0 ? Math.ceil(weekPlanRecords.length / AI_CONFIG.MAX_BATCH_SIZE) : 0,
        processedRecords: allResults.processedRecords.length,
        failedRecords: allResults.failedRecords.length,
        batchItemFailures: batchItemFailures.length,
        details: allResults,
      }),
    };
  } catch (error: any) {
    console.error('[aiProcessorHandler] Error:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error.message }),
    };
  }
};
