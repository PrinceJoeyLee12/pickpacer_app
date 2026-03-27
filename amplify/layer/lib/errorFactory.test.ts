import { describe, it, expect } from 'vitest';
import { createError, ErrorCodes, PickpacerError } from './errorFactory';

describe('errorFactory', () => {
  it('createError produces error with correct fields', () => {
    const err = createError(ErrorCodes.S3_UPLOAD_FAILED, 'Upload failed', { statusCode: 500, isRetryable: true });
    expect(err.code).toBe(ErrorCodes.S3_UPLOAD_FAILED);
    expect(err.message).toBe('Upload failed');
    expect(err.statusCode).toBe(500);
    expect(err.isRetryable).toBe(true);
    expect(err).toBeInstanceOf(Error);
  });

  it('createError uses defaults when options not provided', () => {
    const err = createError(ErrorCodes.UNKNOWN, 'Unknown error');
    expect(err.statusCode).toBe(500);
    expect(err.isRetryable).toBe(false);
  });

  it('ErrorCodes enum contains expected values', () => {
    expect(ErrorCodes.S3_UPLOAD_FAILED).toBe('S3_UPLOAD_FAILED');
    expect(ErrorCodes.DDB_GET_FAILED).toBe('DDB_GET_FAILED');
    expect(ErrorCodes.BEDROCK_INVOKE_FAILED).toBe('BEDROCK_INVOKE_FAILED');
    expect(ErrorCodes.AUTH_GROUP_FORBIDDEN).toBe('AUTH_GROUP_FORBIDDEN');
  });

  it('PickpacerError has all required fields', () => {
    const err = createError(ErrorCodes.SECRETS_GET_FAILED, 'Secret not found', {
      statusCode: 404,
      isRetryable: false,
      details: { secretName: 'my-secret' },
    });
    expect((err as PickpacerError).code).toBe(ErrorCodes.SECRETS_GET_FAILED);
    expect((err as PickpacerError).statusCode).toBe(404);
    expect((err as PickpacerError).isRetryable).toBe(false);
    expect((err as PickpacerError).details).toEqual({ secretName: 'my-secret' });
  });
});
