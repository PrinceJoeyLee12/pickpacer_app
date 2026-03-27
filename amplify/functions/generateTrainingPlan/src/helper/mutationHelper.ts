import { putItem } from '/opt/dynamodbhelper';
import { logger } from '/opt/utils/logger';

/**
 * Upsert SeasonPlanGeneration record
 */
export async function upsertSeasonPlanGeneration(
  ctx: any,
  input: {
    id: string;
    trainingPlanId?: string;
    processingStatus?: string;
    promptInput?: string;
    aiResponse?: string;
    batchId?: string;
    completedAt?: string;
    processingErrors?: string;
    tokenUsageId?: string;
  }
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const item = {
      ...input,
      updatedAt: new Date().toISOString(),
    };
    await putItem(ctx, 'SeasonPlanGeneration', item);
    return { success: true, data: { id: input.id } };
  } catch (error: any) {
    logger.error(ctx, 'Error upsertSeasonPlanGeneration:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Upsert TrainingPlan record
 */
export async function upsertTrainingPlan(
  ctx: any,
  input: Record<string, unknown>
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const item = {
      ...input,
      updatedAt: new Date().toISOString(),
    };
    await putItem(ctx, 'TrainingPlan', item);
    return { success: true, data: { id: input.id } };
  } catch (error: any) {
    logger.error(ctx, 'Error upsertTrainingPlan:', error);
    return { success: false, error: error.message };
  }
}
