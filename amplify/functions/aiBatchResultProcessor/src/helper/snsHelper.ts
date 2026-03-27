/**
 * SNS Helper for aiBatchResultProcessor
 * Publishes notifications to SMS, email, and trainingPlanNotifications SNS topics
 * Per D-38/D-39/D-40
 */

import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';

const snsClient = new SNSClient({ region: process.env.AWS_REGION ?? 'ap-southeast-1' });

export interface SeasonPlanCompletedData {
  trainingPlanId: string;
  seasonPlanId: string;
  userEmail: string;
  runnerOverview?: string;
}

export interface WeekPlanGeneratedData {
  trainingPlanId: string;
  weekPlanId: string;
  weekNumber: number;
  userEmail: string;
  trainingPlanWeekId: string;
}

/**
 * Publish message to SNS topic with envelope format { ctx, type, data, timestamp }
 * Per D-38: snsHelper.publishToSNS envelope format
 */
async function publishToSNS(
  topicArn: string,
  ctx: any,
  messageType: string,
  data: Record<string, unknown>
): Promise<void> {
  if (!topicArn) {
    console.warn('[publishToSNS] No topic ARN provided, skipping');
    return;
  }

  const params = {
    TopicArn: topicArn,
    Message: JSON.stringify({
      ctx,
      type: messageType,
      data,
      timestamp: new Date().toISOString(),
    }),
    Subject: messageType,
  };

  try {
    const result = await snsClient.send(new PublishCommand(params));
    console.info(`[publishToSNS] Successfully published ${messageType} to SNS: ${result.MessageId}`);
  } catch (error: any) {
    console.error(`[publishToSNS] Error publishing to SNS:`, error.message);
    throw error;
  }
}

/**
 * Publish season plan completed notification
 * Publishes to all 3 SNS topics: SMS, email, trainingPlanNotifications
 */
export async function publishSeasonPlanCompleted(
  ctx: any,
  data: SeasonPlanCompletedData
): Promise<void> {
  const SMS_TOPIC_ARN = process.env.SMS_TOPIC_ARN;
  const EMAIL_TOPIC_ARN = process.env.EMAIL_TOPIC_ARN;
  const TRAINING_PLAN_NOTIFICATIONS_TOPIC_ARN = process.env.TRAINING_PLAN_NOTIFICATIONS_TOPIC_ARN;

  // Publish to email topic
  if (EMAIL_TOPIC_ARN) {
    await publishToSNS(EMAIL_TOPIC_ARN, ctx, 'SEASON_PLAN_GENERATED', data);
  }

  // Publish to SMS topic
  if (SMS_TOPIC_ARN) {
    await publishToSNS(SMS_TOPIC_ARN, ctx, 'SEASON_PLAN_GENERATED', {
      ...data,
      message: `Your Pickpacer season training plan is ready!`,
    });
  }

  // Publish to training plan notifications topic (for mobile push)
  if (TRAINING_PLAN_NOTIFICATIONS_TOPIC_ARN) {
    await publishToSNS(TRAINING_PLAN_NOTIFICATIONS_TOPIC_ARN, ctx, 'SEASON_PLAN_GENERATED', data);
  }
}

/**
 * Publish week plan generated notification
 */
export async function publishWeekPlanGenerated(
  ctx: any,
  data: WeekPlanGeneratedData
): Promise<void> {
  const SMS_TOPIC_ARN = process.env.SMS_TOPIC_ARN;
  const EMAIL_TOPIC_ARN = process.env.EMAIL_TOPIC_ARN;
  const TRAINING_PLAN_NOTIFICATIONS_TOPIC_ARN = process.env.TRAINING_PLAN_NOTIFICATIONS_TOPIC_ARN;

  if (EMAIL_TOPIC_ARN) {
    await publishToSNS(EMAIL_TOPIC_ARN, ctx, 'TRAINING_PLAN_WEEK_GENERATED', data);
  }

  if (SMS_TOPIC_ARN) {
    await publishToSNS(SMS_TOPIC_ARN, ctx, 'TRAINING_PLAN_WEEK_GENERATED', {
      ...data,
      message: `Your Pickpacer week ${data.weekNumber} training plan is ready!`,
    });
  }

  if (TRAINING_PLAN_NOTIFICATIONS_TOPIC_ARN) {
    await publishToSNS(TRAINING_PLAN_NOTIFICATIONS_TOPIC_ARN, ctx, 'TRAINING_PLAN_WEEK_GENERATED', data);
  }
}
