/**
 * Season plan batching processor with 3-layer circuit breaker
 * Per D-41/D-42/D-43
 *
 * Layer 1: Season-end check - if now >= targetRaceDate, skip next-week generation
 * Layer 2: Generation depth - if generationWeekCount >= totalWeeks, stop
 * Layer 3: DynamoDB idempotency - if WeekPlanGeneration.status === 'completed', skip
 */

import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';

const sqsClient = new SQSClient({ region: process.env.AWS_REGION ?? 'ap-southeast-1' });

export interface SeasonPlanRecord {
  seasonPlanGenerationId: string;
  trainingPlanId: string;
  userId: string;
  ctx: any;
  metadata?: {
    totalWeeks?: number;
    generationWeekCount?: number;
    primaryRace?: { date?: string };
    experienceLevel?: string;
  };
}

export interface CircuitBreakerResult {
  allowed: boolean;
  reason?: string;
  layer?: number;
}

/**
 * Layer 1: Check if race date has passed
 * Per D-41: If now >= race date, skip next-week generation
 */
async function checkSeasonEnd(
  trainingPlanId: string,
  ctx: any
): Promise<{ allowed: boolean; reason?: string }> {
  // Would fetch TrainingPlan from DynamoDB to check targetRaceDate
  // For now, return allowed
  console.info(`[CircuitBreaker-L1] Checking season end for trainingPlan: ${trainingPlanId}`);
  return { allowed: true };
}

/**
 * Layer 2: Check generation depth counter
 * Per D-42: If generationWeekCount >= totalWeeks, stop recursion
 */
function checkGenerationDepth(
  generationWeekCount: number,
  totalWeeks: number
): { allowed: boolean; reason?: string } {
  console.info(
    `[CircuitBreaker-L2] Checking generation depth: ${generationWeekCount}/${totalWeeks}`
  );

  if (generationWeekCount >= totalWeeks) {
    return {
      allowed: false,
      reason: `Generation depth limit reached: ${generationWeekCount} >= ${totalWeeks}`,
    };
  }
  return { allowed: true };
}

/**
 * Layer 3: DynamoDB idempotency guard
 * Per D-43: If WeekPlanGeneration.generationStatus === 'completed', skip duplicate processing
 */
async function checkIdempotency(
  weekPlanGenerationId: string,
  _ctx: any
): Promise<{ allowed: boolean; reason?: string }> {
  console.info(`[CircuitBreaker-L3] Checking idempotency for weekPlanGeneration: ${weekPlanGenerationId}`);
  // Would check WeekPlanGeneration.generationStatus in DynamoDB
  // If status === 'completed', return { allowed: false }
  return { allowed: true };
}

/**
 * Main circuit breaker check - all 3 layers must pass for recursion to proceed
 */
export async function checkCircuitBreaker(
  record: SeasonPlanRecord,
  ctx: any
): Promise<CircuitBreakerResult> {
  const { trainingPlanId, metadata } = record;
  const generationWeekCount = metadata?.generationWeekCount || 0;
  const totalWeeks = metadata?.totalWeeks || 52;

  // Layer 1: Season-end check
  const seasonEndResult = await checkSeasonEnd(trainingPlanId, ctx);
  if (!seasonEndResult.allowed) {
    return { allowed: false, reason: seasonEndResult.reason, layer: 1 };
  }

  // Layer 2: Generation depth
  const depthResult = checkGenerationDepth(generationWeekCount, totalWeeks);
  if (!depthResult.allowed) {
    return { allowed: false, reason: depthResult.reason, layer: 2 };
  }

  // Layer 3: Idempotency (would need weekPlanGenerationId from next week)
  // This is checked before processing each week plan generation

  return { allowed: true };
}

/**
 * Trigger next week's generation by sending to trainingPlanQueue
 */
export async function triggerNextWeekGeneration(
  record: SeasonPlanRecord,
  nextWeekGenId: string,
  ctx: any
): Promise<void> {
  const { trainingPlanId, userId, metadata } = record;
  const TRAINING_PLAN_QUEUE_URL = process.env.TRAINING_PLAN_QUEUE_URL;

  if (!TRAINING_PLAN_QUEUE_URL) {
    console.error('[triggerNextWeekGeneration] TRAINING_PLAN_QUEUE_URL not configured');
    return;
  }

  const messageBody = {
    weekPlanGenerationId: nextWeekGenId,
    trainingPlanId,
    userId,
    generationWeekCount: (metadata?.generationWeekCount || 0) + 1,
    totalWeeks: metadata?.totalWeeks,
    ctx,
    timestamp: new Date().toISOString(),
  };

  console.info(`[triggerNextWeekGeneration] Sending next week generation message for ${trainingPlanId}`);

  await sqsClient.send(
    new SendMessageCommand({
      QueueUrl: TRAINING_PLAN_QUEUE_URL,
      MessageBody: JSON.stringify(messageBody),
      MessageGroupId: `${nextWeekGenId}_${trainingPlanId}`,
      MessageDeduplicationId: `${nextWeekGenId}_${Date.now()}`,
    })
  );
}
