/**
 * DynamoDB Helper — Shared Lambda Layer Module
 * Provides get, put, query, and batchWrite helpers using SDK v3 DocumentClient.
 * Node 24 compatible — uses @aws-sdk/lib-dynamodb (NOT v2).
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, BatchWriteCommand } from '@aws-sdk/lib-dynamodb';

const ddbClient = new DynamoDBClient({ region: process.env.AWS_REGION ?? 'ap-southeast-1' });
const docClient = DynamoDBDocumentClient.from(ddbClient);

/**
 * Get a single item from DynamoDB.
 * @param tableName - DynamoDB table name
 * @param key - Primary key object { id: string }
 * @returns The item or null if not found
 */
export async function getItem<T = Record<string, unknown>>(
  tableName: string,
  key: Record<string, unknown>
): Promise<T | null> {
  const result = await docClient.send(new GetCommand({ TableName: tableName, Key: key }));
  return (result.Item as T) ?? null;
}

/**
 * Put a single item into DynamoDB.
 * @param tableName - DynamoDB table name
 * @param item - The item to put (must include primary key)
 * @returns The item that was written
 */
export async function putItem<T = Record<string, unknown>>(
  tableName: string,
  item: T
): Promise<T> {
  await docClient.send(new PutCommand({ TableName: tableName, Item: item }));
  return item;
}

/**
 * Query items from DynamoDB using a key condition expression.
 * @param tableName - DynamoDB table name
 * @param params - Query params (keyConditionExpression, expressionAttributeValues, etc.)
 * @returns Array of items matching the query
 */
export async function queryItems<T = Record<string, unknown>>(
  tableName: string,
  params: {
    indexName?: string;
    keyConditionExpression: string;
    expressionAttributeValues?: Record<string, unknown>;
    expressionAttributeNames?: Record<string, string>;
    filterExpression?: string;
    limit?: number;
    scanIndexForward?: boolean;
  }
): Promise<T[]> {
  const result = await docClient.send(new QueryCommand({
    TableName: tableName,
    IndexName: params.indexName,
    KeyConditionExpression: params.keyConditionExpression,
    ExpressionAttributeValues: params.expressionAttributeValues,
    ExpressionAttributeNames: params.expressionAttributeNames,
    FilterExpression: params.filterExpression,
    Limit: params.limit,
    ScanIndexForward: params.scanIndexForward,
  }));
  return (result.Items as T[]) ?? [];
}

/**
 * Batch write up to 25 items to DynamoDB (Put or Delete).
 * Automatically chunks into groups of 25 (DynamoDB limit).
 * @param tableName - DynamoDB table name
 * @param items - Array of { PutRequest: { Item } } or { DeleteRequest: { Key } }
 * @returns Unprocessed items (empty if all succeeded)
 */
export async function batchWriteItems(
  tableName: string,
  items: Array<{ PutRequest?: { Item: Record<string, unknown> }; DeleteRequest?: { Key: Record<string, unknown> } }>
): Promise<Array<{ PutRequest?: { Item: Record<string, unknown> }; DeleteRequest?: { Key: Record<string, unknown> } }>> {
  const CHUNK_SIZE = 25;
  const chunks: typeof items[] = [];
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    chunks.push(items.slice(i, i + CHUNK_SIZE));
  }

  let unprocessed: typeof items = [];
  for (const chunk of chunks) {
    const result = await docClient.send(new BatchWriteCommand({
      RequestItems: { [tableName]: chunk },
    }));
    unprocessed = [...(result.UnprocessedItems?.[tableName] ?? [])];
  }
  return unprocessed;
}
