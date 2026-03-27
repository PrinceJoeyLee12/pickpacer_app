import { getItem } from '/opt/dynamodbhelper';

export async function getDynamoUserByEmail(ctx: any, email: string): Promise<any> {
  const result = await getItem(ctx, 'User', { email });
  return result;
}
