import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockSend, mockDocClientSend } = vi.hoisted(() => {
  const send = vi.fn();
  const docSend = vi.fn();
  return { mockSend: send, mockDocClientSend: docSend };
});

vi.mock('@aws-sdk/client-dynamodb', () => ({
  DynamoDBClient: vi.fn(() => ({ send: mockSend })),
}));

vi.mock('@aws-sdk/lib-dynamodb', () => ({
  DynamoDBDocumentClient: {
    from: vi.fn(() => ({ send: mockDocClientSend })),
  },
  GetCommand: vi.fn(),
  PutCommand: vi.fn(),
  QueryCommand: vi.fn(),
  BatchWriteCommand: vi.fn(),
}));

import { getItem, putItem, queryItems, batchWriteItems } from './dynamodbhelper';

describe('dynamodbhelper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSend.mockReset();
    mockDocClientSend.mockReset();
  });

  it('getItem returns null when item not found', async () => {
    mockDocClientSend.mockResolvedValueOnce({ Item: undefined });

    const result = await getItem('TestTable', { id: 'not-found' });
    expect(result).toBeNull();
  });

  it('getItem returns item when found', async () => {
    const testItem = { id: '123', name: 'test' };
    mockDocClientSend.mockResolvedValueOnce({ Item: testItem });

    const result = await getItem('TestTable', { id: '123' });
    expect(result).toEqual(testItem);
  });

  it('putItem returns the item that was written', async () => {
    mockDocClientSend.mockResolvedValueOnce({});

    const item = { id: '123', name: 'test' };
    const result = await putItem('TestTable', item);
    expect(result).toEqual(item);
  });

  it('queryItems returns array of items', async () => {
    const items = [{ id: '1' }, { id: '2' }];
    mockDocClientSend.mockResolvedValueOnce({ Items: items });

    const result = await queryItems('TestTable', {
      keyConditionExpression: 'userId = :uid',
      expressionAttributeValues: { ':uid': 'user-1' },
    });
    expect(result).toHaveLength(2);
  });

  it('queryItems returns empty array when no items', async () => {
    mockDocClientSend.mockResolvedValueOnce({ Items: undefined });

    const result = await queryItems('TestTable', {
      keyConditionExpression: 'userId = :uid',
      expressionAttributeValues: { ':uid': 'user-1' },
    });
    expect(result).toHaveLength(0);
  });

  it('batchWriteItems chunks items into groups of 25', async () => {
    mockDocClientSend.mockResolvedValue({ UnprocessedItems: {} });

    const items = Array.from({ length: 30 }, (_, i) => ({
      PutRequest: { Item: { id: String(i) } },
    }));
    const result = await batchWriteItems('TestTable', items);
    expect(result).toHaveLength(0); // All items processed
    expect(mockDocClientSend).toHaveBeenCalledTimes(2); // 2 chunks: 25 + 5
  });

  it('batchWriteItems returns unprocessed items on partial failure', async () => {
    mockDocClientSend
      .mockResolvedValueOnce({ UnprocessedItems: {} })
      .mockResolvedValueOnce({ UnprocessedItems: { TestTable: [{ PutRequest: { Item: { id: '25' } } }] } });

    const items = Array.from({ length: 30 }, (_, i) => ({
      PutRequest: { Item: { id: String(i) } },
    }));
    const result = await batchWriteItems('TestTable', items);
    expect(result).toHaveLength(1); // One item left unprocessed
  });
});
