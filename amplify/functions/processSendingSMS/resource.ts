/**
 * processSendingSMS Lambda Resource Definition
 * Node 24 TypeScript, SNS-triggered via pickpacer-smsNotification-{env} topic.
 * SMS subscription wired in backend.ts (Plan 04-03).
 *
 * Secrets (Movider API key) fetched via layer's getSecret() from secretsCache.ts.
 */
import { defineFunction } from '@aws-amplify/backend';
import { backend } from '../../../backend';

export const processSendingSMS = defineFunction({
  name: 'processSendingSMS',
  runtime: 24,
  layers: [backend.outputs.custom.generalLayerArn],
  environment: {
    SMS_TOPIC_ARN: backend.outputs.custom.smsNotificationTopicArn,
    AWS_REGION: process.env.AWS_REGION ?? 'ap-southeast-1',
    MOVIDER_BASE_URL: 'https://www.movider.co/api/v1',
    SES_SENDER_EMAIL: 'no-reply@pickpacer.com',
  },
});
