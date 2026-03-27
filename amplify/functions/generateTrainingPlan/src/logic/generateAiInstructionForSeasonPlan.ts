/**
 * Main orchestrator for season plan generation
 * Migrated from generateAiInstructionForSeasonPlan.js
 * 1. Initializes training plan data in DynamoDB
 * 2. Generates AI instruction prompt for season planning
 * Based on Jack Daniel's Running Formula Season Planning methodology
 */

import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import { logger } from '/opt/utils/logger';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import { PROCESSING_STATUS } from '../constants';
import { initializeTrainingPlanData, rollbackTrainingPlanData } from './initializeTrainingPlanData';
import { buildSeasonPlanPrompt } from './buildSeasonPlanPrompt';
import { getDynamoUserByEmail } from '../helper/utils/getDynamoUserByEmail';
import { upsertSeasonPlanGeneration } from '../helper/mutationHelper';

dayjs.extend(timezone);

const sqsClient = new SQSClient({ region: process.env.AWS_REGION ?? 'ap-southeast-1' });

export interface SeasonPlanInput {
  plannedEvents?: {
    events?: Array<{
      name?: string;
      date?: string;
      distance?: string;
      customDistance?: string;
    }>;
  };
  runnerBackground?: {
    experienceLevel?: string;
    weeklyMileage?: number | string;
  };
  runnerInfo?: {
    height?: number;
    weight?: number;
    gender?: string;
    dateOfBirth?: string;
  };
  currentFitness?: {
    vdot?: number;
    trainingPaces?: {
      recovery?: string;
      easyAerobic?: string;
      moderateAerobic?: string;
      marathonPace?: string;
      threshold?: string;
      interval?: string;
      repetition?: string;
    };
    racePredictions?: Record<string, unknown>;
    hasNoRecentRace?: boolean;
  };
  trainingPaces?: Record<string, unknown>;
  recentTrainingHistory?: {
    selectedItems?: unknown[];
  };
  generatedFromTimezone?: string;
  forceDate?: string;
  runnerPreferences?: {
    previousInjuries?: string;
    injuryDetails?: string;
  };
  trainingPlanConsents?: Record<string, boolean>;
  [key: string]: unknown;
}

export async function generateAiInstructionForSeasonPlan(
  ctx: any,
  data: SeasonPlanInput,
  _Parameters: null
): Promise<any> {
  let initResult: any = null;
  let userId: string | null = null;

  try {
    logger.info(ctx, 'Starting season plan generation orchestration...');

    const userEmail = ctx?.user?.userEmail;
    if (!userEmail) {
      throw new Error('User email is required from context');
    }

    const dynamoUser = await getDynamoUserByEmail(ctx, userEmail);
    if (!dynamoUser && !dynamoUser?.id) {
      throw new Error(`User not found in DynamoDB with email: ${userEmail}`);
    }

    logger.info(ctx, 'Successfully fetched user from DynamoDB');
    userId = dynamoUser?.id;

    if (!data || typeof data !== 'object') {
      throw new Error('Invalid training plan data provided');
    }

    // Admin check for forceDate
    if (data.forceDate) {
      const isAdmin = !!(ctx?.user?.adminEmail);
      if (isAdmin) {
        logger.info(ctx, `[ADMIN] forceDate override applied: ${data.forceDate}`);
      } else {
        logger.warn(ctx, 'forceDate ignored: user is not an admin');
        data = { ...data, forceDate: null };
      }
    }

    // STEP 1: Initialize training plan data
    logger.info(ctx, 'Step 1: Initializing training plan data in DynamoDB...');
    initResult = await initializeTrainingPlanData(ctx, userId, data);

    if (!initResult || !initResult.success) {
      throw new Error(`Failed to initialize training plan data: ${initResult?.error || 'Unknown error'}`);
    }

    logger.info(ctx, 'Training plan data initialized successfully');
    logger.info(ctx, 'Initialization result:', JSON.stringify(initResult));

    const trainingPlanId = initResult.data?.trainingPlan?.id;
    const athleteProfileId = initResult.data?.athleteProfile?.trainingPlanId;
    const seasonPlanGenerationId = initResult.data?.seasonPlanGeneration?.id;
    const subscriptionId = initResult.data?.subscription?.id;

    if (!trainingPlanId || !seasonPlanGenerationId) {
      throw new Error('Missing required IDs from initialization result');
    }

    // STEP 2: Generate AI instruction prompt
    logger.info(ctx, 'Step 2: Generating AI instruction prompt for season planning...');
    const promptResult = await buildSeasonPlanPrompt(ctx, data, {
      trainingPlanId,
      athleteProfileId,
      seasonPlanGenerationId,
      subscriptionId,
    });

    if (!promptResult || !promptResult.success) {
      throw new Error(`Failed to generate AI prompt: ${promptResult?.error || 'Unknown error'}`);
    }

    logger.info(ctx, 'AI prompt generated successfully');

    // STEP 3: Save the generated prompt to SeasonPlanGeneration
    logger.info(ctx, 'Step 3: Saving prompt to SeasonPlanGeneration...');

    try {
      const updateResult = await upsertSeasonPlanGeneration(ctx, {
        id: seasonPlanGenerationId,
        promptInput: promptResult.prompt,
      });

      if (!updateResult || !updateResult.success) {
        logger.error(
          ctx,
          `Failed to update SeasonPlanGeneration with prompt: ${updateResult?.error || 'Unknown error'}`
        );
      } else {
        logger.info(ctx, 'Successfully saved prompt to SeasonPlanGeneration');

        // STEP 4: Send message to SQS for AI processing
        logger.info(ctx, 'Step 4: Sending message to AI generation queue...');

        try {
          const QUEUE_URL = process.env.TRAINING_PLAN_QUEUE_URL;
          if (!QUEUE_URL) {
            logger.error(ctx, 'TRAINING_PLAN_QUEUE_URL environment variable not set');
            throw new Error('Queue URL not configured');
          }

          const messageBody = {
            seasonPlanGenerationId,
            trainingPlanId,
            userId,
            processingStatus: PROCESSING_STATUS.READY_TO_GENERATE,
            ctx,
            timestamp: dayjs().toISOString(),
            metadata: {
              totalWeeks: promptResult.metadata.totalWeeks,
              primaryRace: promptResult.metadata.primaryRace,
              experienceLevel: promptResult.metadata.experienceLevel,
            },
          };

          // MessageGroupId for FIFO queue - preserved from source
          const MessageGroupId = `${seasonPlanGenerationId}_${trainingPlanId}`;

          const sqsParams = {
            DelaySeconds: 0,
            MessageBody: JSON.stringify(messageBody),
            QueueUrl: QUEUE_URL,
            MessageGroupId,
            MessageDeduplicationId: `${seasonPlanGenerationId}_${Date.now()}`,
          };

          logger.info(ctx, 'Sending SQS message with MessageGroupId:', MessageGroupId);
          const sqsResult = await sqsClient.send(new SendMessageCommand(sqsParams));
          logger.info(ctx, 'Successfully sent message to AI generation queue. MessageId:', sqsResult.MessageId);
        } catch (sqsError) {
          logger.error(ctx, 'Error sending message to SQS:', sqsError);
          // Don't throw - generation was successful, SQS is just for async processing
        }
      }
    } catch (updateError) {
      logger.error(ctx, 'Error updating SeasonPlanGeneration with prompt:', updateError);
    }

    return {
      success: true,
      initialization: {
        trainingPlanId,
        athleteProfileId,
        seasonPlanGenerationId,
        subscriptionId,
      },
      prompt: promptResult.prompt,
      metadata: {
        ...promptResult.metadata,
        trainingPlanId,
        athleteProfileId,
        seasonPlanGenerationId,
        generatedAt: dayjs().toISOString(),
      },
    };
  } catch (error: any) {
    logger.error(ctx, 'Error in season plan generation orchestration:', error);

    if (initResult?.success && userId) {
      logger.info(ctx, 'Attempting to rollback training plan data due to error...');
      const createdItems = {
        trainingPlanId: initResult.data?.trainingPlan?.id,
        seasonPlanGenerationId: initResult.data?.seasonPlanGeneration?.id,
        athleteProfileId: initResult.data?.athleteProfile?.trainingPlanId,
        vdotDataId: initResult.data?.vdotData?.id,
        events: (initResult.data?.events || []).map((event: any) => ({
          eventId: event.id,
          activityId: event.linkedActivityId,
        })),
      };
      await rollbackTrainingPlanData(ctx, userId, createdItems, initResult.data?.subscription?.id);
    }

    return {
      success: false,
      error: error.message || 'Unknown error occurred',
      errorDetails: {
        message: error.message,
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      },
      metadata: {
        generatedAt: dayjs().toISOString(),
      },
    };
  }
}
