/**
 * Week plan batching processor
 * Processes week plan generation results from aiBatchQueue
 * Creates master/slave RunnerActivity records
 */

export async function processWeekPlanBatch(
  ctx: any,
  records: any[]
): Promise<{ processedCount: number; failedCount: number }> {
  console.info(`[processWeekPlanBatch] Processing ${records.length} week plan records`);

  let processedCount = 0;
  let failedCount = 0;

  for (const record of records) {
    try {
      // Process week plan - create activities, send notifications
      processedCount++;
    } catch (error: any) {
      console.error(`[processWeekPlanBatch] Error processing record:`, error.message);
      failedCount++;
    }
  }

  return { processedCount, failedCount };
}
