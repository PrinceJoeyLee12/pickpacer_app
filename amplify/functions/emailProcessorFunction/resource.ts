/**
 * emailProcessorFunction Lambda Resource Definition
 * Node 24 TypeScript, SNS-triggered via pickpacer-emailNotification-{env} topic.
 * SNS subscription wired in backend.ts (Plan 04-03).
 *
 * SES sender email verified in sandbox before prod deployment.
 */
import { defineFunction } from '@aws-amplify/backend';
import { backend } from '../../../backend';

export const emailProcessorFunction = defineFunction({
  name: 'emailProcessorFunction',
  runtime: 24,
  layers: [backend.outputs.custom.generalLayerArn],
  environment: {
    EMAIL_TOPIC_ARN: backend.outputs.custom.emailNotificationTopicArn,
    NO_REPLY_EMAIL: 'no-reply@pickpacer.com',
    AWS_REGION: process.env.AWS_REGION ?? 'ap-southeast-1',
  },
});
