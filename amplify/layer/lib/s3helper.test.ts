import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => {
  const send = vi.fn();
  const getSignedUrl = vi.fn(() => Promise.resolve('https://presigned-url.example.com'));
  return { send, getSignedUrl };
});

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn(() => ({ send: mocks.send })),
  PutObjectCommand: vi.fn(),
  GetObjectCommand: vi.fn(),
  DeleteObjectCommand: vi.fn(),
}));

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: mocks.getSignedUrl,
}));

import { upload, getPresignedUrl, deleteObject } from './s3helper';

describe('s3helper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.send.mockReset();
    mocks.getSignedUrl.mockReturnValue(Promise.resolve('https://presigned-url.example.com'));
  });

  it('upload returns the key on success', async () => {
    mocks.send.mockResolvedValueOnce({});

    const result = await upload('test-bucket', 'test-key', Buffer.from('test'), 'text/plain');
    expect(result).toBe('test-key');
    expect(mocks.send).toHaveBeenCalled();
  });

  it('getPresignedUrl returns a presigned URL', async () => {
    const result = await getPresignedUrl('test-bucket', 'test-key', 3600);
    expect(result).toBe('https://presigned-url.example.com');
  });

  it('deleteObject returns the key on success', async () => {
    mocks.send.mockResolvedValueOnce({});

    const result = await deleteObject('test-bucket', 'test-key');
    expect(result).toBe('test-key');
  });
});
