import { defineFunction } from '@aws-amplify/backend';
import { backend } from '../../../backend';

export const generateTrainingPlan = defineFunction({
  name: 'generateTrainingPlan',
  runtime: 24,
  layers: [backend.outputs.custom.generalLayerArn],
  environment: {
    TRAINING_PLAN_QUEUE_URL: backend.outputs.custom.trainingPlanQueueUrl,
    AWS_REGION: process.env.AWS_REGION ?? 'ap-southeast-1',
  },
});
