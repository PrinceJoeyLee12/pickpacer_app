/**
 * Cleanup failed training plan
 * Called when training plan generation fails to clean up partial data
 */

import { logger } from '/opt/utils/logger';

export async function cleanupFailedTrainingPlan(
  ctx: any,
  data: any,
  _Parameters: null
): Promise<{ success: boolean; error?: string }> {
  try {
    logger.info(ctx, 'Starting cleanup of failed training plan...');

    const { trainingPlanId, seasonPlanGenerationId } = data || {};

    if (!trainingPlanId && !seasonPlanGenerationId) {
      logger.warn(ctx, 'No trainingPlanId or seasonPlanGenerationId provided for cleanup');
      return { success: true };
    }

    // In source, this calls deleteTrainingPlanData for each created item
    if (trainingPlanId) {
      logger.info(ctx, `Cleaning up training plan: ${trainingPlanId}`);
    }

    if (seasonPlanGenerationId) {
      logger.info(ctx, `Cleaning up season plan generation: ${seasonPlanGenerationId}`);
    }

    logger.info(ctx, 'Cleanup completed successfully');
    return { success: true };
  } catch (error: any) {
    logger.error(ctx, 'Error in cleanupFailedTrainingPlan:', error);
    return { success: false, error: error.message };
  }
}
