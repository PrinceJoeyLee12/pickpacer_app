import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as events from 'aws-cdk-lib/aws-events';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as cdk from 'aws-cdk-lib';

const backend = defineBackend({ auth, data });

// Per D-03: Override Cognito password policy to match source pool
// Source pool: min 8 chars, NO character class requirements
// Strong policy (SCHEMA-04/SEC-07) deferred to Phase 10 per D-04
const { cfnUserPool } = backend.auth.resources.cfnResources;
cfnUserPool.policies = {
  passwordPolicy: {
    minimumLength: 8,
    requireLowercase: false,
    requireNumbers: false,
    requireSymbols: false,
    requireUppercase: false,
    temporaryPasswordValidityDays: 7,
  },
};

// Environment suffix: 'dev' for sandbox, branch name for CI/CD
const env = process.env.AWS_BRANCH ?? 'dev';

// CDK PickpacerInfraStack (Plan 02-02): SQS queues + DLQs, SNS topics, S3 buckets, EventBridge
const infraStack = backend.createStack('PickpacerInfraStack');

// =============================================================================
// TASK 1: 5 Migrated FIFO Queues with DLQs (INFRA-03)
// =============================================================================

// Queue 1: pickpacer-aiBatch-{env}.fifo (migrated from ai-queue, D-12)
const aiBatchDlq = new sqs.Queue(infraStack, 'AiBatchDlq', {
  fifo: true,
  queueName: `pickpacer-aiBatch-${env}-dlq.fifo`,
  retentionPeriod: cdk.Duration.days(14),
  contentBasedDeduplication: true,
});
const aiBatchQueue = new sqs.Queue(infraStack, 'AiBatchQueue', {
  fifo: true,
  queueName: `pickpacer-aiBatch-${env}.fifo`,
  visibilityTimeout: cdk.Duration.seconds(600), // D-12: preserve 600s for Bedrock
  receiveMessageWaitTime: cdk.Duration.seconds(20), // Long poll from source
  contentBasedDeduplication: true,
  deadLetterQueue: {
    queue: aiBatchDlq,
    maxReceiveCount: 3, // D-13
  },
});

// Queue 2: pickpacer-notifications-{env}.fifo (migrated from emails-queue, D-12)
const notificationsDlq = new sqs.Queue(infraStack, 'NotificationsDlq', {
  fifo: true,
  queueName: `pickpacer-notifications-${env}-dlq.fifo`,
  retentionPeriod: cdk.Duration.days(14),
  contentBasedDeduplication: true,
});
const notificationsQueue = new sqs.Queue(infraStack, 'NotificationsQueue', {
  fifo: true,
  queueName: `pickpacer-notifications-${env}.fifo`,
  receiveMessageWaitTime: cdk.Duration.seconds(20), // Long poll from source
  contentBasedDeduplication: true,
  deadLetterQueue: {
    queue: notificationsDlq,
    maxReceiveCount: 3, // D-13
  },
});

// Queue 3: pickpacer-paymentWebhook-{env}.fifo (migrated from payment-chargeable-queue, D-12)
const paymentWebhookDlq = new sqs.Queue(infraStack, 'PaymentWebhookDlq', {
  fifo: true,
  queueName: `pickpacer-paymentWebhook-${env}-dlq.fifo`,
  retentionPeriod: cdk.Duration.days(14),
  contentBasedDeduplication: true,
});
const paymentWebhookQueue = new sqs.Queue(infraStack, 'PaymentWebhookQueue', {
  fifo: true,
  queueName: `pickpacer-paymentWebhook-${env}.fifo`,
  contentBasedDeduplication: true,
  deadLetterQueue: {
    queue: paymentWebhookDlq,
    maxReceiveCount: 3, // D-13
  },
});

// Queue 4: pickpacer-paymentFail-{env}.fifo (migrated from payment-fail-queue, D-12)
const paymentFailDlq = new sqs.Queue(infraStack, 'PaymentFailDlq', {
  fifo: true,
  queueName: `pickpacer-paymentFail-${env}-dlq.fifo`,
  retentionPeriod: cdk.Duration.days(14),
  contentBasedDeduplication: true,
});
const paymentFailQueue = new sqs.Queue(infraStack, 'PaymentFailQueue', {
  fifo: true,
  queueName: `pickpacer-paymentFail-${env}.fifo`,
  contentBasedDeduplication: true,
  deadLetterQueue: {
    queue: paymentFailDlq,
    maxReceiveCount: 3, // D-13
  },
});

// Queue 5: pickpacer-paymentSuccess-{env}.fifo (migrated from payment-success-queue, D-12)
const paymentSuccessDlq = new sqs.Queue(infraStack, 'PaymentSuccessDlq', {
  fifo: true,
  queueName: `pickpacer-paymentSuccess-${env}-dlq.fifo`,
  retentionPeriod: cdk.Duration.days(14),
  contentBasedDeduplication: true,
});
const paymentSuccessQueue = new sqs.Queue(infraStack, 'PaymentSuccessQueue', {
  fifo: true,
  queueName: `pickpacer-paymentSuccess-${env}.fifo`,
  contentBasedDeduplication: true,
  deadLetterQueue: {
    queue: paymentSuccessDlq,
    maxReceiveCount: 3, // D-13
  },
});

// =============================================================================
// TASK 2: 3 New Queues + 3 SNS Topics (INFRA-03, INFRA-06)
// =============================================================================

// Queue 6: pickpacer-trainingPlan-{env}.fifo (NEW, D-09 — FIFO for per-user ordering)
const trainingPlanDlq = new sqs.Queue(infraStack, 'TrainingPlanDlq', {
  fifo: true,
  queueName: `pickpacer-trainingPlan-${env}-dlq.fifo`,
  retentionPeriod: cdk.Duration.days(14),
  contentBasedDeduplication: true,
});
const trainingPlanQueue = new sqs.Queue(infraStack, 'TrainingPlanQueue', {
  fifo: true,
  queueName: `pickpacer-trainingPlan-${env}.fifo`,
  receiveMessageWaitTime: cdk.Duration.seconds(20),
  contentBasedDeduplication: true,
  deadLetterQueue: {
    queue: trainingPlanDlq,
    maxReceiveCount: 3, // D-13
  },
});

// Queue 7: pickpacer-scheduledTasks-{env} (NEW, D-10 — Standard, EventBridge is idempotent)
const scheduledTasksDlq = new sqs.Queue(infraStack, 'ScheduledTasksDlq', {
  queueName: `pickpacer-scheduledTasks-${env}-dlq`,
  retentionPeriod: cdk.Duration.days(14),
});
const scheduledTasksQueue = new sqs.Queue(infraStack, 'ScheduledTasksQueue', {
  queueName: `pickpacer-scheduledTasks-${env}`,
  deadLetterQueue: {
    queue: scheduledTasksDlq,
    maxReceiveCount: 3, // D-13
  },
});

// Queue 8: pickpacer-wearableSync-{env} (NEW, D-11 — Standard, sync events are idempotent)
const wearableSyncDlq = new sqs.Queue(infraStack, 'WearableSyncDlq', {
  queueName: `pickpacer-wearableSync-${env}-dlq`,
  retentionPeriod: cdk.Duration.days(14),
});
const wearableSyncQueue = new sqs.Queue(infraStack, 'WearableSyncQueue', {
  queueName: `pickpacer-wearableSync-${env}`,
  deadLetterQueue: {
    queue: wearableSyncDlq,
    maxReceiveCount: 3, // D-13
  },
});

// 3 SNS Topics (D-14 — topic creation only, subscriptions deferred to Phase 4/5)
const emailNotificationTopic = new sns.Topic(infraStack, 'EmailNotificationTopic', {
  topicName: `pickpacer-emailNotification-${env}`,
  displayName: 'Pickpacer Email Notifications',
});
const trainingPlanNotificationsTopic = new sns.Topic(infraStack, 'TrainingPlanNotificationsTopic', {
  topicName: `pickpacer-trainingPlanNotifications-${env}`,
  displayName: 'Pickpacer Training Plan Notifications',
});
const smsNotificationTopic = new sns.Topic(infraStack, 'SmsNotificationTopic', {
  topicName: `pickpacer-smsNotification-${env}`,
  displayName: 'Pickpacer SMS Notifications',
});

// =============================================================================
// TASK 3: S3 Buckets + EventBridge Rule + CDK Outputs (INFRA-04, INFRA-05)
// =============================================================================

// Bucket 1: Assets bucket (D-15)
const assetsBucket = new s3.Bucket(infraStack, 'AssetsBucket', {
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  removalPolicy: cdk.RemovalPolicy.RETAIN,
  cors: [{
    allowedMethods: [
      s3.HttpMethods.GET,
      s3.HttpMethods.PUT,
      s3.HttpMethods.POST,
      s3.HttpMethods.DELETE,
      s3.HttpMethods.HEAD,
    ],
    allowedOrigins: [
      'http://localhost:5173',
      'https://pickpacer.com',
      'capacitor://localhost',
      'http://localhost',
    ],
    allowedHeaders: ['*'],
    maxAge: 3000,
  }],
});

// Bucket 2: Training Plans bucket (D-15 — SSE-KMS + versioning)
const trainingPlansBucket = new s3.Bucket(infraStack, 'TrainingPlansBucket', {
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  versioned: true,
  encryption: s3.BucketEncryption.KMS_MANAGED,
  removalPolicy: cdk.RemovalPolicy.RETAIN,
  cors: [{
    allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.PUT, s3.HttpMethods.POST],
    allowedOrigins: [
      'http://localhost:5173',
      'https://pickpacer.com',
      'capacitor://localhost',
      'http://localhost',
    ],
    allowedHeaders: ['*'],
    maxAge: 3000,
  }],
});

// Bucket 3: Exports bucket (D-15 — 30-day lifecycle)
const exportsBucket = new s3.Bucket(infraStack, 'ExportsBucket', {
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  removalPolicy: cdk.RemovalPolicy.DESTROY,
  autoDeleteObjects: true,
  lifecycleRules: [{
    expiration: cdk.Duration.days(30),
    enabled: true,
  }],
  cors: [{
    allowedMethods: [s3.HttpMethods.GET],
    allowedOrigins: [
      'http://localhost:5173',
      'https://pickpacer.com',
      'capacitor://localhost',
      'http://localhost',
    ],
    allowedHeaders: ['*'],
    maxAge: 3000,
  }],
});

// Bucket 4: Lambda Artifacts bucket (D-15 — no CORS, Lambda-to-Lambda internal)
const lambdaArtifactsBucket = new s3.Bucket(infraStack, 'LambdaArtifactsBucket', {
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
  enforceSSL: true,
  removalPolicy: cdk.RemovalPolicy.DESTROY,
  autoDeleteObjects: true,
});

// EventBridge rule (INFRA-05 — D-16: 30-minute interval from source scheduledTasksRunner)
// Target Lambda wired in Phase 4/5 when pickpacer-scheduledTasksRunner-{env} is defined
const scheduledTasksRule = new events.Rule(infraStack, 'ScheduledTasksRule', {
  ruleName: `pickpacer-scheduledTasksRule-${env}`,
  schedule: events.Schedule.rate(cdk.Duration.minutes(30)),
  description: `Triggers pickpacer-scheduledTasksRunner-${env} Lambda every 30 minutes`,
});
// NOTE: No targets added — target Lambda is defined in Phase 4/5

// =============================================================================
// TASK 4: Lambda Layer (LAYER-01, LAYER-04 — D-19: layer in PickpacerInfraStack)
// Node 24 runtime, sharp ^0.33.x rebuilt for 24.x, all baseline packages retained
// =============================================================================
const generalLayer = new lambda.LayerVersion(infraStack, 'GeneralLayer', {
  layerVersionName: `pickpacer-generalLayer-${env}`,
  description: 'Shared Lambda layer for Pickpacer — Node 24, sharp 0.33.x, all baseline packages',
  code: lambda.Code.fromAsset('amplify/layer'),
  compatibleRuntimes: [lambda.Runtime.NODE_24_X],
});

// =============================================================================
// CDK Outputs via backend.addOutput (for downstream Lambda phases)
// =============================================================================
backend.addOutput({
  custom: {
    // SQS Queue URLs
    aiBatchQueueUrl: aiBatchQueue.queueUrl,
    aiBatchQueueArn: aiBatchQueue.queueArn,
    notificationsQueueUrl: notificationsQueue.queueUrl,
    notificationsQueueArn: notificationsQueue.queueArn,
    paymentWebhookQueueUrl: paymentWebhookQueue.queueUrl,
    paymentWebhookQueueArn: paymentWebhookQueue.queueArn,
    paymentFailQueueUrl: paymentFailQueue.queueUrl,
    paymentFailQueueArn: paymentFailQueue.queueArn,
    paymentSuccessQueueUrl: paymentSuccessQueue.queueUrl,
    paymentSuccessQueueArn: paymentSuccessQueue.queueArn,
    trainingPlanQueueUrl: trainingPlanQueue.queueUrl,
    trainingPlanQueueArn: trainingPlanQueue.queueArn,
    scheduledTasksQueueUrl: scheduledTasksQueue.queueUrl,
    scheduledTasksQueueArn: scheduledTasksQueue.queueArn,
    wearableSyncQueueUrl: wearableSyncQueue.queueUrl,
    wearableSyncQueueArn: wearableSyncQueue.queueArn,
    // SNS Topic ARNs
    emailNotificationTopicArn: emailNotificationTopic.topicArn,
    trainingPlanNotificationsTopicArn: trainingPlanNotificationsTopic.topicArn,
    smsNotificationTopicArn: smsNotificationTopic.topicArn,
    // S3 Bucket Names
    assetsBucketName: assetsBucket.bucketName,
    trainingPlansBucketName: trainingPlansBucket.bucketName,
    exportsBucketName: exportsBucket.bucketName,
    lambdaArtifactsBucketName: lambdaArtifactsBucket.bucketName,
    // Lambda Layer ARN
    generalLayerArn: generalLayer.layerVersionArn,
  },
});

// =============================================================================
// PHASE 4: CDK Event Source Wiring for AI Pipeline Lambdas
// =============================================================================

// Get Lambda CDK objects for event source wiring
// Note: defineFunction creates CDK lambda.Function objects accessible via backend.resources.lambda.get()
const aiProcessorFn = backend.resources.lambda.get('aiProcessorHandler');
const aiBatchResultProcessorFn = backend.resources.lambda.get('aiBatchResultProcessor');
const processSendingSMSFn = backend.resources.lambda.get('processSendingSMS');
const emailProcessorFunctionFn = backend.resources.lambda.get('emailProcessorFunction');

// SQS EventSourceMapping: aiProcessorHandler -> pickpacer-trainingPlan-{env}
// batchSize=1 for FIFO (per-user ordering per D-09)
new lambda.EventSourceMapping(infraStack, 'AiProcessorHandlerSqsTrigger', {
  target: aiProcessorFn,
  batchSize: 1,
  eventSourceArn: trainingPlanQueue.queueArn,
  reportBatchItemFailures: true, // Enable partial batch failure reporting
});

// SQS EventSourceMapping: aiBatchResultProcessor -> pickpacer-aiBatch-{env}
// batchSize=1 for FIFO
new lambda.EventSourceMapping(infraStack, 'AiBatchResultProcessorSqsTrigger', {
  target: aiBatchResultProcessorFn,
  batchSize: 1,
  eventSourceArn: aiBatchQueue.queueArn,
  reportBatchItemFailures: true,
});

// SNS subscriptions: processSendingSMS -> pickpacer-smsNotification-{env}
new sns.Subscription(infraStack, 'SmsNotificationSubscription', {
  topic: sns.Topic.fromTopicArn(infraStack, 'SmsTopic',
    backend.outputs.custom.smsNotificationTopicArn),
  endpoint: processSendingSMSFn.functionArn,
  protocol: sns.SubscriptionProtocol.LAMBDA,
});

// SNS subscriptions: emailProcessorFunction -> pickpacer-emailNotification-{env}
new sns.Subscription(infraStack, 'EmailNotificationSubscription', {
  topic: sns.Topic.fromTopicArn(infraStack, 'EmailTopic',
    backend.outputs.custom.emailNotificationTopicArn),
  endpoint: emailProcessorFunctionFn.functionArn,
  protocol: sns.SubscriptionProtocol.LAMBDA,
});
