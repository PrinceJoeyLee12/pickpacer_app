import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';

const backend = defineBackend({ auth, data });

// Per D-03: Override Cognito password policy to match source pool
// Source pool: min 8 chars, NO character class requirements
// Strong policy (SCHEMA-04/SEC-07) deferred to Phase 10 per D-04
const { cfnUserPool } = backend.auth.resources.cfnResources;
cfnUserPool.policies = {
  passwordPolicy: {
    minimumLength: 8,
    requireLowercase: false,
    requireNumbers: false,
    requireSymbols: false,
    requireUppercase: false,
    temporaryPasswordValidityDays: 7,
  },
};

// CDK PickpacerInfraStack added in Plan 02 (02-02-PLAN)
