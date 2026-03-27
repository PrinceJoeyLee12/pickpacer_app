/**
 * processSendingSMS SNS Event Handler
 * Node 24 TypeScript — AWS SDK v3
 *
 * Parses SNS envelope: { ctx, type, data: { userId, phoneNumber, planId, ... }, timestamp }
 * Dispatches by type; SEASON_PLAN_GENERATED triggers SMS via Movider.
 *
 * Movider API key fetched via layer's getSecret() from secretsCache.ts.
 */
import type { SNSEvent, SNSEventRecord } from 'aws-lambda';
import { getSecret } from '/opt/secretsCache';
import { sendSMSViaMovider } from './src/movidersHelper';

const MOVIDER_SECRET_NAME = 'pickpacer/moviders/api-key';

/**
 * Build SMS text for season plan notification.
 */
const buildSeasonPlanSMS = (data: SeasonPlanData): string => {
  const planName = data.planName || 'your training plan';
  const weekNumber = data.weekNumber || '1';
  return `Your Pickpacer training plan for ${planName} is ready! Open the app to view your week ${weekNumber} activities.`;
};

interface SNSMessage {
  ctx?: Record<string, unknown>;
  type: string;
  data: Record<string, unknown>;
  timestamp: string;
}

interface SeasonPlanData {
  userId?: string;
  phoneNumber?: string;
  planId?: string;
  planName?: string;
  weekNumber?: string | number;
  smsMessage?: string;
  forceSend?: boolean;
}

/**
 * Create system context for SNS event processing.
 */
const createSystemContext = (event: SNSEvent) => ({
  requestId: event.Records?.[0]?.Sns?.MessageId || 'sns-sms-event',
  env: process.env.ENV,
  user: {
    userId: 'SYSTEM',
    userEmail: 'system@pickpacer.com',
    fullName: 'System SMS Processor',
  },
});

/**
 * Parse SNS record into { ctx, type, data, timestamp }.
 */
const parseSNSEvent = (record: SNSEventRecord): SNSMessage => {
  if (record.EventSource === 'aws:sns') {
    return JSON.parse(record.Sns.Message) as SNSMessage;
  }
  throw new Error(`Unknown event source: ${record.EventSource}`);
};

/**
 * Handle SEASON_PLAN_GENERATED — send SMS to user.
 */
const handleSeasonPlanGenerated = async (
  ctx: Record<string, unknown>,
  data: SeasonPlanData
): Promise<{ success: boolean; messageId?: string; error?: string }> => {
  const phoneNumber = data.phoneNumber;

  if (!phoneNumber) {
    console.error('No phone number in SEASON_PLAN_GENERATED message:', JSON.stringify(data));
    return { success: false, error: 'Missing phoneNumber in message data' };
  }

  const smsText = data.smsMessage || buildSeasonPlanSMS(data);

  try {
    const apiKey = await getSecret(MOVIDER_SECRET_NAME);
    const messageId = await sendSMSViaMovider(apiKey, phoneNumber, smsText);
    console.log(`SMS sent to ${phoneNumber}: ${messageId}`);
    return { success: true, messageId };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error(`Failed to send SMS to ${phoneNumber}:`, error);
    return { success: false, error };
  }
};

/**
 * Dispatch SNS message by type.
 */
const dispatchMessage = async (
  ctx: Record<string, unknown>,
  message: SNSMessage
): Promise<void> => {
  switch (message.type) {
    case 'SEASON_PLAN_GENERATED':
      await handleSeasonPlanGenerated(ctx, message.data as SeasonPlanData);
      break;
    case 'TRAINING_PLAN_WEEK_GENERATED':
      // Legacy type — also treated as SEASON_PLAN_GENERATED for now
      await handleSeasonPlanGenerated(ctx, message.data as SeasonPlanData);
      break;
    default:
      console.warn(`Unknown SMS message type: ${message.type}`);
  }
};

export const handler = async (event: SNSEvent): Promise<void> => {
  const ctx = createSystemContext(event);
  console.log('Received SMS SNS event:', JSON.stringify(event, null, 2));

  try {
    const apiKey = await getSecret(MOVIDER_SECRET_NAME);
    if (!apiKey) {
      throw new Error('Movider API key not found in Secrets Manager');
    }

    for (const record of event.Records) {
      if (record.EventSource === 'aws:sns') {
        const message = parseSNSEvent(record);
        console.log(`Processing SMS message type: ${message.type}`);
        await dispatchMessage(ctx, message);
      }
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('Error processing SMS SNS event:', errorMessage);
    throw error;
  }
};

// Export helpers for unit testing
export { buildSeasonPlanSMS };
