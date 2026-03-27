import { type ClientSchema, a, defineData } from '@aws-amplify/backend';

const schema = a.schema({
  // Placeholder - Phase 3 writes the full schema from AUDIT-04 RETAIN models
  // This minimal model exists only so ampx sandbox can deploy a valid AppSync API
  Todo: a.model({
    content: a.string(),
  }).authorization(allow => [allow.owner()]),
});

export type Schema = ClientSchema<typeof schema>;
export const data = defineData({ schema });
