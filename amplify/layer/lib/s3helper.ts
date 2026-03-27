/**
 * S3 Helper — Shared Lambda Layer Module
 * Provides upload, getPresignedUrl, and deleteObject helpers.
 * All S3 access via presigned URLs only — no public S3 per project constraint.
 * Uses AWS SDK v3 (Node 24 compatible).
 */
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const s3Client = new S3Client({ region: process.env.AWS_REGION ?? 'ap-southeast-1' });

/**
 * Upload a file to S3.
 * @param bucket - S3 bucket name
 * @param key - Object key (path/filename)
 * @param body - File content (Buffer, string, or Stream)
 * @param contentType - MIME type (e.g. 'image/jpeg')
 * @param options - Optional: expiresIn seconds for presigned upload URL (default 3600)
 * @returns The object key on success
 */
export async function upload(
  bucket: string,
  key: string,
  body: Buffer | string | NodeJS.ReadableStream,
  contentType: string,
  options: { expiresIn?: number } = {}
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: body,
    ContentType: contentType,
  });
  await s3Client.send(command);
  return key;
}

/**
 * Generate a presigned GET URL for an S3 object.
 * @param bucket - S3 bucket name
 * @param key - Object key
 * @param expiresIn - URL validity in seconds (default 3600, max 43200)
 * @returns Presigned URL string
 */
export async function getPresignedUrl(
  bucket: string,
  key: string,
  expiresIn: number = 3600
): Promise<string> {
  const command = new GetObjectCommand({ Bucket: bucket, Key: key });
  return getSignedUrl(s3Client, command, { expiresIn });
}

/**
 * Delete an object from S3.
 * @param bucket - S3 bucket name
 * @param key - Object key
 * @returns The deleted key on success
 */
export async function deleteObject(bucket: string, key: string): Promise<string> {
  const command = new DeleteObjectCommand({ Bucket: bucket, Key: key });
  await s3Client.send(command);
  return key;
}
