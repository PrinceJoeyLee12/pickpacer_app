/**
 * aiBatchResultProcessor Lambda
 * Node 24 TypeScript, AWS SDK v3
 *
 * SQS-triggered Lambda that processes AI-generated training plans.
 * Creates master/slave RunnerActivity records via AppSync mutations.
 * Publishes to SNS topics for SMS and email notifications.
 *
 * Also handles EventBridge scheduled invocations for batch result checking.
 *
 * SQS EventSourceMapping configured in backend.ts (Plan 04-03).
 */

import type { SQSEvent, SQSHandlerResult } from 'aws-lambda';
import { processAllBatches } from './src/logic/processAllBatches';

/**
 * Create system context for internal operations
 */
function createSystemContext() {
  return {
    requestId: 'batch-processor',
    env: process.env.ENV,
    user: {
      userId: 'SYSTEM',
      userEmail: 'system@pickpacer.com',
      fullName: 'System Batch Processor',
    },
  };
}

interface ProcessResult {
  success: boolean;
  summary?: {
    totalRecords: number;
    batching: any;
    nonBatching: any;
  };
  error?: string;
}

export const handler = async (event: SQSEvent | { source?: string }): Promise<SQSHandlerResult | any> => {
  const ctx = createSystemContext();

  console.info(`[aiBatchResultProcessor] EVENT: ${JSON.stringify(event)}`);

  try {
    // Handle EventBridge scheduled invocation
    if ('source' in event && event.source === 'aws.events') {
      console.info('[aiBatchResultProcessor] Processing scheduled batch result check');

      const result: ProcessResult = await processAllBatches(ctx, {});

      return {
        statusCode: 200,
        body: JSON.stringify(result),
      };
    }

    // Handle SQS event
    const sqsEvent = event as SQSEvent;
    if (!sqsEvent.Records || sqsEvent.Records.length === 0) {
      console.info('[aiBatchResultProcessor] No records in event');
      return {
        statusCode: 200,
        body: JSON.stringify({ message: 'No records found' }),
      };
    }

    console.info(`[aiBatchResultProcessor] Processing ${sqsEvent.Records.length} SQS record(s)`);

    const result: ProcessResult = await processAllBatches(ctx, {});

    // Collect batch item failures
    const batchItemFailures: Array<{ itemIdentifier: string }> = [];

    return {
      statusCode: 200,
      batchItemFailures,
      body: JSON.stringify(result),
    };
  } catch (error: any) {
    console.error('[aiBatchResultProcessor] Error in batch result processor:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: error.message,
        stack: process.env.ENV === 'dev' ? error.stack : undefined,
      }),
    };
  }
};
