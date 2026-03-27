/**
 * Error Factory — Shared Lambda Layer Module
 * Provides structured, typed errors for consistent Lambda error handling.
 * Error codes allow callers to distinguish error types without parsing messages.
 */
export enum ErrorCodes {
  // S3 errors
  S3_UPLOAD_FAILED = 'S3_UPLOAD_FAILED',
  S3_DELETE_FAILED = 'S3_DELETE_FAILED',
  S3_PRESIGNED_URL_FAILED = 'S3_PRESIGNED_URL_FAILED',

  // DynamoDB errors
  DDB_GET_FAILED = 'DDB_GET_FAILED',
  DDB_PUT_FAILED = 'DDB_PUT_FAILED',
  DDB_QUERY_FAILED = 'DDB_QUERY_FAILED',
  DDB_BATCH_WRITE_FAILED = 'DDB_BATCH_WRITE_FAILED',

  // Secrets Manager errors
  SECRETS_GET_FAILED = 'SECRETS_GET_FAILED',
  SECRETS_CACHE_MISS = 'SECRETS_CACHE_MISS',

  // Bedrock errors
  BEDROCK_INVOKE_FAILED = 'BEDROCK_INVOKE_FAILED',
  BEDROCK_THROTTLING = 'BEDROCK_THROTTLING',
  BEDROCK_TIMEOUT = 'BEDROCK_TIMEOUT',

  // Auth errors
  AUTH_TOKEN_INVALID = 'AUTH_TOKEN_INVALID',
  AUTH_TOKEN_EXPIRED = 'AUTH_TOKEN_EXPIRED',
  AUTH_GROUP_FORBIDDEN = 'AUTH_GROUP_FORBIDDEN',

  // Generic
  UNKNOWN = 'UNKNOWN',
}

export interface PickpacerError extends Error {
  code: ErrorCodes;
  statusCode: number;
  isRetryable: boolean;
  details?: unknown;
}

export function createError(
  code: ErrorCodes,
  message: string,
  options: {
    statusCode?: number;
    isRetryable?: boolean;
    details?: unknown;
  } = {}
): PickpacerError {
  const err = new Error(message) as PickpacerError;
  err.name = 'PickpacerError';
  err.code = code;
  err.statusCode = options.statusCode ?? 500;
  err.isRetryable = options.isRetryable ?? false;
  err.details = options.details;
  return err;
}
