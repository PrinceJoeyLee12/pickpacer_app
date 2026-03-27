/**
 * Secrets Cache — Shared Lambda Layer Module
 * Caches AWS Secrets Manager values in Lambda memory to avoid repeated SM calls.
 * TTL-based cache invalidation per secret.
 */
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';

const smClient = new SecretsManagerClient({ region: process.env.AWS_REGION ?? 'ap-southeast-1' });

interface CacheEntry {
  value: string;
  expiresAt: number; // Unix timestamp ms
}

// In-memory cache: secretName -> CacheEntry
const cache = new Map<string, CacheEntry>();

// Default TTL: 5 minutes
const DEFAULT_TTL_MS = 5 * 60 * 1000;

/**
 * Fetch a secret from AWS Secrets Manager, with in-memory caching.
 * @param secretName - Name or ARN of the secret
 * @param options - Optional ttl override in milliseconds
 * @returns The secret value string
 * @throws Error if the secret cannot be retrieved
 */
export async function getSecret(
  secretName: string,
  options: { ttlMs?: number } = {}
): Promise<string> {
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const now = Date.now();

  const cached = cache.get(secretName);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const command = new GetSecretValueCommand({ SecretId: secretName });
  const result = await smClient.send(command);
  const value = result.SecretString ?? result.SecretBinary?.toString() ?? '';

  cache.set(secretName, {
    value,
    expiresAt: now + ttlMs,
  });

  return value;
}

/**
 * Clear a specific secret from the cache (forces next call to fetch fresh).
 * @param secretName - Name of the secret to clear
 */
export function clearSecretCache(secretName?: string): void {
  if (secretName) {
    cache.delete(secretName);
  } else {
    cache.clear();
  }
}
