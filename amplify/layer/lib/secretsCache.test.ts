import { describe, it, expect, vi, beforeEach } from 'vitest';

// Use vi.hoisted so mocks are available when vi.mock is hoisted to top
const { mockSend, mockSecretsManagerClient, mockGetSecretValueCommand } = vi.hoisted(() => {
  const send = vi.fn();
  return {
    mockSend: send,
    mockSecretsManagerClient: vi.fn(() => ({ send })),
    mockGetSecretValueCommand: vi.fn(),
  };
});

vi.mock('@aws-sdk/client-secrets-manager', () => ({
  SecretsManagerClient: mockSecretsManagerClient,
  GetSecretValueCommand: mockGetSecretValueCommand,
}));

import { getSecret, clearSecretCache } from './secretsCache';

describe('secretsCache', () => {
  beforeEach(() => {
    clearSecretCache(); // Clear cache between tests
    vi.clearAllMocks();
    mockSend.mockReset();
  });

  it('getSecret fetches from SM on first call', async () => {
    mockSend.mockResolvedValueOnce({ SecretString: 'my-secret-value' });

    const result = await getSecret('test-secret');
    expect(result).toBe('my-secret-value');
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('getSecret returns cached value on subsequent calls within TTL', async () => {
    mockSend.mockResolvedValueOnce({ SecretString: 'cached-secret' });

    await getSecret('test-secret');
    await getSecret('test-secret');
    await getSecret('test-secret');

    // Only one SM call despite 3 invocations
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('clearSecretCache removes specific secret', async () => {
    mockSend.mockResolvedValue({ SecretString: 'secret' });

    await getSecret('secret1');
    clearSecretCache('secret1');
    await getSecret('secret1');

    expect(mockSend).toHaveBeenCalledTimes(2);
  });

  it('clearSecretCache without argument clears all secrets', async () => {
    mockSend.mockResolvedValue({ SecretString: 'secret' });

    await getSecret('secret1');
    await getSecret('secret2');
    clearSecretCache();
    await getSecret('secret1');

    expect(mockSend).toHaveBeenCalledTimes(3); // 2 initial + 1 after clear
  });
});
