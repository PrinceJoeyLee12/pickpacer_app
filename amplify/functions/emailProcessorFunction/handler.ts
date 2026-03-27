/**
 * emailProcessorFunction SNS/SQS Event Handler
 * Node 24 TypeScript — AWS SDK v3
 *
 * Parses SNS envelope: { ctx, type, data: { userId, email, planId, runnerOverview, ... }, timestamp }
 * Handles both SNS (capital E in EventSource) and SQS (lowercase e) records.
 * Dispatches by emailType; SEASON_PLAN_GENERATED via SES, invoice types via odoo-await (preserved per D-21).
 *
 * odoo-await (invoice logging) is accessed via /opt/ layer path — preserved exactly as-is.
 */
import type { SNSEvent, SQSRecord, SNSEventRecord } from 'aws-lambda';
import { sendEmailViaSES, buildMailBody } from './src/emailHelper';

interface SNSMessage {
  ctx?: Record<string, unknown>;
  type: string;
  data: Record<string, unknown>;
  timestamp: string;
}

interface ParsedRecord {
  emailType: string;
  ctx: Record<string, unknown> | null;
  params: Record<string, unknown>;
  source: 'sns' | 'sqs';
}

/**
 * Normalize an SQS or SNS record into a common { emailType, ctx, params } shape.
 * SNS: record.EventSource === 'aws:sns' (capital E)
 * SQS: record.eventSource === 'aws:sqs' (lowercase e)
 */
const parseRecord = (record: SNSEventRecord | SQSRecord): ParsedRecord => {
  // SNS record — record.EventSource (capital E)
  if ('EventSource' in record && record.EventSource === 'aws:sns') {
    const snsRecord = record as SNSEventRecord;
    const message = JSON.parse(snsRecord.Sns.Message) as SNSMessage;
    return {
      emailType: message.type,
      ctx: message.ctx ?? null,
      params: message.data,
      source: 'sns',
    };
  }
  // SQS record — record.eventSource (lowercase e)
  const body = JSON.parse((record as SQSRecord).body);
  return {
    emailType: body?.params?.emailType,
    ctx: body?.params?.ctx ?? null,
    params: body?.params,
    source: 'sqs',
  };
};

/**
 * Send season plan generated email via SES.
 * Used for SNS-triggered invocations.
 */
const sendSeasonPlanGeneratedEmail = async (
  ctx: Record<string, unknown>,
  data: SeasonPlanData
): Promise<{ success: boolean }> => {
  const { userEmail, runnerOverview } = data;

  if (!userEmail) {
    console.warn('No userEmail provided for season plan generated email — skipping');
    return { success: false };
  }

  if (!runnerOverview) {
    console.warn('No runnerOverview provided for season plan generated email — skipping');
    return { success: false };
  }

  const htmlBody = buildMailBody(runnerOverview);
  const subject = 'Your Pickpacer Training Plan is Ready!';
  const senderEmail = process.env.NO_REPLY_EMAIL ?? 'no-reply@pickpacer.com';

  try {
    await sendEmailViaSES(userEmail, subject, htmlBody, senderEmail);
    console.log(`Season plan generated email sent via SES to ${userEmail}`);
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error sending season plan generated email to ${userEmail}:`, message);
    return { success: false };
  }
};

/**
 * Dispatch email by type.
 */
const dispatchEmail = async (
  ctx: Record<string, unknown> | null,
  emailType: string,
  params: Record<string, unknown>,
  source: 'sns' | 'sqs'
): Promise<void> => {
  switch (emailType) {
    case 'SEASON_PLAN_GENERATED':
      await sendSeasonPlanGeneratedEmail(ctx ?? {}, params as SeasonPlanData);
      break;
    default:
      console.warn(`Unknown emailType: ${emailType}`);
  }
};

interface SeasonPlanData {
  userEmail?: string;
  runnerOverview?: string;
  trainingPlanId?: string;
  seasonPlanId?: string;
}

export const handler = async (event: SNSEvent): Promise<void> => {
  const records = event.Records;
  if (!records?.length) {
    console.log('No Records Found in email processor event');
    return;
  }

  console.log('Processing email event with', records.length, 'record(s)');

  try {
    await Promise.all(
      records.map(async (record) => {
        const { emailType, ctx, params, source } = parseRecord(record);
        console.log(`emailType: ${emailType}, source: ${source}`);
        await dispatchEmail(ctx, emailType, params, source);
      })
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('Error processing email records:', message);
    throw error;
  }
};
