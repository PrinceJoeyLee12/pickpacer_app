import { resolvers } from './src/resolvers';

export const handler = async (event: {
  typeName?: string;
  fieldName?: string;
  arguments?: {
    ctx?: unknown;
    args?: Record<string, unknown>;
  };
}) => {
  const ctx = event?.arguments?.ctx;
  const data = event?.arguments?.args;
  console.info('Event:', JSON.stringify(event));
  const Parameters = null;

  const typeHandler = resolvers[event.typeName as keyof typeof resolvers];
  if (typeHandler) {
    const resolver = typeHandler[event.fieldName as keyof typeof typeHandler];
    if (resolver) {
      return await resolver(ctx as any, data as Record<string, unknown>, Parameters);
    }
  }
  throw new Error('Resolver not found.');
};
