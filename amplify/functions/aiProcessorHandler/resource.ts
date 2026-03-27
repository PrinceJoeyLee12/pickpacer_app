import { defineFunction } from '@aws-amplify/backend';
import { backend } from '../../../backend';

export const aiProcessorHandler = defineFunction({
  name: 'aiProcessorHandler',
  runtime: 24,
  layers: [backend.outputs.custom.generalLayerArn],
  environment: {
    AI_BATCH_QUEUE_URL: backend.outputs.custom.aiBatchQueueUrl,
    TRAINING_PLAN_QUEUE_URL: backend.outputs.custom.trainingPlanQueueUrl,
    AWS_REGION: process.env.AWS_REGION ?? 'ap-southeast-1',
    BEDROCK_REGION: process.env.BEDROCK_REGION ?? 'ap-southeast-1',
  },
});
