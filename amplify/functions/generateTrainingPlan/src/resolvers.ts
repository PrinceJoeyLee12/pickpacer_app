import type { AppSyncResolverHandler } from 'aws-lambda';
import { generateAiInstructionForSeasonPlan } from './logic/generateAiInstructionForSeasonPlan';
import { generateAiInstructionForWeeklyTrainingPlan } from './logic/generateAiInstructionForWeeklyTrainingPlan';
import { cleanupFailedTrainingPlan } from './logic/cleanupFailedTrainingPlan';

export interface TrainingPlanResolverContext {
  requestId?: string;
  env?: string;
  user?: {
    userId?: string;
    userEmail?: string;
    adminEmail?: string;
    fullName?: string;
  };
}

export interface ResolverEvent {
  typeName?: string;
  fieldName?: string;
  arguments?: {
    ctx?: TrainingPlanResolverContext;
    args?: Record<string, unknown>;
    input?: Record<string, unknown>;
  };
}

type ResolverHandler = (
  ctx: TrainingPlanResolverContext,
  data: Record<string, unknown>,
  Parameters: null
) => Promise<unknown>;

type ResolverMap = {
  [typeName: string]: {
    [fieldName: string]: ResolverHandler;
  };
};

export const resolvers: ResolverMap = {
  Mutation: {
    generateInitialTrainingPlan: generateAiInstructionForSeasonPlan,
    generateWeekTrainingPlan: generateAiInstructionForWeeklyTrainingPlan,
    cleanupFailedTrainingPlan: cleanupFailedTrainingPlan,
  },
};
