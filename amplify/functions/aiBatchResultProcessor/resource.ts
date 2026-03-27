import { defineFunction } from '@aws-amplify/backend';
import { backend } from '../../../backend';

export const aiBatchResultProcessor = defineFunction({
  name: 'aiBatchResultProcessor',
  runtime: 24,
  layers: [backend.outputs.custom.generalLayerArn],
  environment: {
    AI_BATCH_QUEUE_URL: backend.outputs.custom.aiBatchQueueUrl,
    SMS_TOPIC_ARN: backend.outputs.custom.smsNotificationTopicArn,
    EMAIL_TOPIC_ARN: backend.outputs.custom.emailNotificationTopicArn,
    TRAINING_PLAN_NOTIFICATIONS_TOPIC_ARN: backend.outputs.custom.trainingPlanNotificationsTopicArn,
    AWS_REGION: process.env.AWS_REGION ?? 'ap-southeast-1',
  },
});
