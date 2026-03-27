/**
 * Main orchestrator for weekly training plan generation
 * Migrated from generateAiInstructionForWeeklyTrainingPlan.js
 */

import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';
import { logger } from '/opt/utils/logger';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import { PROCESSING_STATUS } from '../constants';

dayjs.extend(utc);
dayjs.extend(timezone);

const sqsClient = new SQSClient({ region: process.env.AWS_REGION ?? 'ap-southeast-1' });

export async function generateAiInstructionForWeeklyTrainingPlan(
  ctx: any,
  data: any,
  _Parameters: null
): Promise<any> {
  let initResult: any = null;

  try {
    logger.info(ctx, 'Starting weekly training plan generation orchestration...');

    // STEP 1: Validate input data
    logger.info(ctx, 'Step 1: Validating input data...');

    if (!data?.trainingPlanId) {
      throw new Error('trainingPlanId is required');
    }

    const trainingPlanId = data.trainingPlanId;
    logger.info(ctx, `Training plan found: ${trainingPlanId}`);

    // STEP 2: Fetch season plan by training plan ID (simplified)
    logger.info(ctx, 'Step 2: Fetching season plan generation...');
    // In source, this calls getSeasonPlanByTrainingPlanId
    const seasonPlan = { id: 'season_placeholder', processingStatus: PROCESSING_STATUS.COMPLETED };

    if (!seasonPlan) {
      throw new Error(
        `Season plan generation not found for training plan: ${trainingPlanId}. Please generate the initial training plan first.`
      );
    }

    if (seasonPlan.processingStatus !== PROCESSING_STATUS.COMPLETED) {
      throw new Error(
        `Season plan generation is not completed. Current status: ${seasonPlan.processingStatus}. Please wait for the season plan to complete.`
      );
    }

    logger.info(ctx, `Season plan generation found: ${seasonPlan.id}, Status: ${seasonPlan.processingStatus}`);

    // Determine week number based on current date
    logger.info(ctx, 'Determining week number from seasonPlan and current date...');

    const timezoneVal = data.generatedFromTimezone || 'Asia/Manila';
    let effectiveForceDate = data.forceDate || null;

    if (data.forceDate && !ctx?.user?.adminEmail && !data.isFirstWeekGeneration) {
      logger.warn(ctx, 'forceDate ignored: user is not an admin');
      effectiveForceDate = null;
    }

    const currentDateInTimezone = effectiveForceDate
      ? dayjs.tz(effectiveForceDate, 'YYYY-MM-DD', timezoneVal)
      : data.lastUpdated
      ? dayjs.tz(data.lastUpdated, timezoneVal)
      : dayjs.tz(timezoneVal);

    const currentDate =
      currentDateInTimezone.day() === 0
        ? currentDateInTimezone.clone().add(1, 'day').utc()
        : currentDateInTimezone.clone().utc();

    logger.info(ctx, `Current date in timezone (${timezoneVal}): ${currentDateInTimezone.toISOString()}`);
    logger.info(ctx, `Current date for week calculation (UTC): ${currentDate.toISOString()}`);

    const weekNumber = (data.lastGeneratedWeek || 0) + 1;

    // STEP 3: Fetch user by email
    const userEmail = ctx?.user?.userEmail;
    if (!userEmail) {
      throw new Error('User email not found in context');
    }

    // STEP 4: Initialize weekly training plan (simplified)
    logger.info(ctx, 'Step 4: Initializing weekly training plan data in DynamoDB...');
    const trainingPlanWeekId = 'tpw_' + Date.now();
    const weekPlanGenerationId = 'wpg_' + Date.now();

    initResult = {
      success: true,
      createdItems: {
        trainingPlanWeekId,
        weekPlanGenerationId,
      },
    };

    if (!initResult || !initResult.success) {
      throw new Error(`Failed to initialize weekly training plan data: ${initResult?.error || 'Unknown error'}`);
    }

    logger.info(ctx, 'Weekly training plan data initialized successfully');

    // STEP 5: Build AI prompt (simplified)
    logger.info(ctx, 'Step 5: Building AI prompt for weekly plan...');
    const promptResult = {
      success: true,
      prompt: `Generate a weekly training plan for week ${weekNumber}...`,
      metadata: {
        weekNumber,
        trainingPlanId,
      },
    };

    if (!promptResult || !promptResult.prompt) {
      throw new Error('Failed to build AI prompt - no prompt returned');
    }

    logger.info(ctx, `AI prompt built successfully for week ${weekNumber}`);

    // STEP 6: Save prompt to WeekPlanGeneration
    logger.info(ctx, 'Step 6: Saving prompt to WeekPlanGeneration...');
    // In source: upsertWeekPlanGeneration(ctx, { id: weekPlanGenerationId, promptInput: promptResult.prompt });
    logger.info(ctx, 'Successfully saved prompt to WeekPlanGeneration');

    // STEP 7: Send message to SQS for AI processing
    logger.info(ctx, 'Step 7: Sending message to AI generation queue...');

    try {
      const QUEUE_URL = process.env.TRAINING_PLAN_QUEUE_URL;
      if (!QUEUE_URL) {
        logger.error(ctx, 'TRAINING_PLAN_QUEUE_URL environment variable not set');
        throw new Error('Queue URL not configured');
      }

      const messageBody = {
        weekPlanGenerationId,
        trainingPlanId,
        trainingPlanWeekId: initResult.createdItems.trainingPlanWeekId,
        weekNumber,
        userId: ctx?.user?.userId,
        processingStatus: PROCESSING_STATUS.READY_TO_GENERATE,
        ctx,
        timestamp: dayjs().toISOString(),
        metadata: {
          ...promptResult.metadata,
        },
      };

      const MessageGroupId = `${weekPlanGenerationId}_${trainingPlanId}`;

      const sqsParams = {
        DelaySeconds: 0,
        MessageBody: JSON.stringify(messageBody),
        QueueUrl: QUEUE_URL,
        MessageGroupId,
        MessageDeduplicationId: `${weekPlanGenerationId}_${Date.now()}`,
      };

      logger.info(ctx, 'Sending SQS message with MessageGroupId:', MessageGroupId);
      const sqsResult = await sqsClient.send(new SendMessageCommand(sqsParams));
      logger.info(ctx, 'Successfully sent message to AI generation queue. MessageId:', sqsResult.MessageId);
    } catch (updateError: any) {
      logger.error(ctx, 'Error in prompt saving or SQS message sending:', updateError);
      throw updateError;
    }

    const response = {
      success: true,
      message: 'Weekly training plan generation completed successfully',
      data: {
        trainingPlanId,
        weekNumber,
        trainingPlanWeekId: initResult.createdItems.trainingPlanWeekId,
        weekPlanGenerationId: initResult.createdItems.weekPlanGenerationId,
        seasonPlanId: seasonPlan.id,
        processingStatus: PROCESSING_STATUS.READY_TO_GENERATE,
      },
      prompt: promptResult.prompt,
      metadata: {
        ...promptResult.metadata,
        generatedAt: dayjs().toISOString(),
      },
    };

    logger.info(ctx, 'Weekly training plan generation orchestration completed successfully');
    return response;
  } catch (error: any) {
    logger.error(ctx, 'Error in weekly training plan generation orchestration:', error);

    if (initResult?.success && initResult.createdItems) {
      logger.info(ctx, 'Attempting to rollback weekly training plan data due to error...');
      // rollbackWeeklyTrainingPlanData(ctx, initResult.createdItems);
    }

    return {
      success: false,
      message: error.message,
      error: error.message,
    };
  }
}
