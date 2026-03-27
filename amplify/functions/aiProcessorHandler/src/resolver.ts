/**
 * Resolver dispatcher for aiProcessorHandler
 * Routes to generateSeasonPlan or generateWeeklyTrainingPlan based on record type
 */

import { generateSeasonPlan } from './logic/generateSeasonPlan';
import { generateWeeklyTrainingPlan } from './logic/generateWeeklyTrainingPlan';

export interface ResolverContext {
  requestId?: string;
  env?: string;
  user?: {
    userId?: string;
    userEmail?: string;
    fullName?: string;
  };
}

export async function resolver(
  ctx: ResolverContext,
  data: {
    seasonPlanGenerationId?: string;
    weekPlanGenerationId?: string;
    trainingPlanId?: string;
    userId?: string;
    apiKey?: string;
  }
): Promise<any> {
  if (data.seasonPlanGenerationId) {
    return generateSeasonPlan(ctx, data);
  } else if (data.weekPlanGenerationId) {
    return generateWeeklyTrainingPlan(ctx, data);
  }
  throw new Error('No valid generation ID found in resolver call');
}
