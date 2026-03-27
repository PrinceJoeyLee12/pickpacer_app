/**
 * Mutation helper for aiBatchResultProcessor
 * Creates master and slave RunnerActivity records via AppSync with authMode: 'iam'
 *
 * Per RESEARCH.md Pattern 4: Lambda execution role must have appsync:GraphQL IAM permissions.
 * Auth mode must be 'iam' (not 'userPool') since Lambda has no Cognito session.
 *
 * Master activity: isPartOfTrainingPlan=true, plannedSourceActivityId=undefined
 * Slave activity: isPartOfTrainingPlan=false, plannedSourceActivityId=masterActivityId
 */

import { generateClient } from '@aws-amplify/data';
import type { Schema } from '../../../../data/resource';

// Generate client with IAM auth mode (Lambda has IAM execution role, not Cognito token)
const client = generateClient<Schema>({ authMode: 'iam' });

export interface RunnerActivityInput {
  userId: string;
  date: string;
  title: string;
  type: string;
  isPartOfTrainingPlan: boolean;
  plannedSourceActivityId?: string;
  trainingPlanId?: string;
  trainingPlanWeekId?: string;
  distance?: string;
  duration?: number;
  [key: string]: unknown;
}

/**
 * Create master and slave RunnerActivity records
 * Master is the primary planned activity; slaves are alternatives (e.g., treadmill vs outdoor)
 *
 * @returns { masterActivityId, slaveActivityId } if both created, or just masterActivityId
 */
export async function upsertRunnerActivity(
  ctx: any,
  input: RunnerActivityInput
): Promise<{ masterActivityId: string; slaveActivityId?: string }> {
  const {
    userId,
    date,
    title,
    type,
    isPartOfTrainingPlan,
    plannedSourceActivityId,
    trainingPlanId,
    trainingPlanWeekId,
    distance,
    duration,
    ...rest
  } = input;

  console.info(`[upsertRunnerActivity] Creating activity for user ${userId}: ${title}`);

  // Create master activity
  const masterActivity = await client.models.RunnerActivity.create(
    {
      userId,
      date,
      title,
      type,
      isPartOfTrainingPlan: true,
      plannedSourceActivityId: undefined, // master has no source
      trainingPlanId,
      trainingPlanWeekId,
      distance,
      duration,
      ...rest,
    },
    { authMode: 'iam' }
  );

  if (!masterActivity.data) {
    throw new Error(`Failed to create master activity: ${JSON.stringify(masterActivity.errors)}`);
  }

  const masterActivityId = masterActivity.data.id;
  console.info(`[upsertRunnerActivity] Created master activity: ${masterActivityId}`);

  // Create slave activity if plannedSourceActivityId was provided (meaning this is an alternative)
  if (plannedSourceActivityId) {
    const slaveActivity = await client.models.RunnerActivity.create(
      {
        userId,
        date,
        title: `${title} (alternative)`,
        type,
        isPartOfTrainingPlan: false,
        plannedSourceActivityId, // references the master
        trainingPlanId,
        trainingPlanWeekId,
        distance,
        duration,
        ...rest,
      },
      { authMode: 'iam' }
    );

    if (!slaveActivity.data) {
      console.warn(`[upsertRunnerActivity] Failed to create slave activity: ${JSON.stringify(slaveActivity.errors)}`);
    } else {
      console.info(`[upsertRunnerActivity] Created slave activity: ${slaveActivity.data.id}`);
      return { masterActivityId, slaveActivityId: slaveActivity.data.id };
    }
  }

  return { masterActivityId };
}

/**
 * Update SeasonPlanGeneration status
 */
export async function updateSeasonPlanGeneration(
  ctx: any,
  input: {
    id: string;
    processingStatus?: string;
    aiResponse?: string;
    completedAt?: string;
    processingErrors?: string;
  }
): Promise<void> {
  console.info(`[updateSeasonPlanGeneration] Updating ${input.id} to status: ${input.processingStatus}`);

  const updateData: Record<string, unknown> = {};
  if (input.processingStatus) updateData.generationStatus = input.processingStatus;
  if (input.aiResponse) updateData.aiResponse = input.aiResponse;
  if (input.completedAt) updateData.completedAt = input.completedAt;
  if (input.processingErrors) updateData.processingErrors = input.processingErrors;

  await client.models.SeasonPlanGeneration.update(
    { id: input.id, ...updateData },
    { authMode: 'iam' }
  );
}

/**
 * Update WeekPlanGeneration status
 */
export async function updateWeekPlanGeneration(
  ctx: any,
  input: {
    id: string;
    processingStatus?: string;
    aiResponse?: string;
    completedAt?: string;
    processingErrors?: string;
  }
): Promise<void> {
  console.info(`[updateWeekPlanGeneration] Updating ${input.id} to status: ${input.processingStatus}`);

  const updateData: Record<string, unknown> = {};
  if (input.processingStatus) updateData.generationStatus = input.processingStatus;
  if (input.aiResponse) updateData.aiResponse = input.aiResponse;
  if (input.completedAt) updateData.completedAt = input.completedAt;
  if (input.processingErrors) updateData.processingErrors = input.processingErrors;

  await client.models.WeekPlanGeneration.update(
    { id: input.id, ...updateData },
    { authMode: 'iam' }
  );
}

/**
 * Update TrainingPlan status
 */
export async function updateTrainingPlan(
  ctx: any,
  input: { id: string; status?: string; lastGeneratedWeek?: number }
): Promise<void> {
  console.info(`[updateTrainingPlan] Updating ${input.id}`);

  const updateData: Record<string, unknown> = {};
  if (input.status) updateData.status = input.status;
  if (input.lastGeneratedWeek !== undefined) updateData.lastGeneratedWeek = input.lastGeneratedWeek;

  await client.models.TrainingPlan.update(
    { id: input.id, ...updateData },
    { authMode: 'iam' }
  );
}
