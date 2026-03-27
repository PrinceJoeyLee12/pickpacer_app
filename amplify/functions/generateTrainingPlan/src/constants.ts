/**
 * Training plan processing status values
 * Mirrors /opt/constants/common/trainingPlan PROCESSING_STATUS
 */
export const PROCESSING_STATUS = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  GENERATING: 'GENERATING',
  NEEDS_PARSING: 'NEEDS_PARSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  READY_TO_GENERATE: 'READY_TO_GENERATE',
} as const;

export type ProcessingStatus = typeof PROCESSING_STATUS[keyof typeof PROCESSING_STATUS];
