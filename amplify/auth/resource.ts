import { defineAuth, secret } from '@aws-amplify/backend';

export const auth = defineAuth({
  loginWith: {
    email: true,
    externalProviders: {
      google: {
        clientId: secret('GOOGLE_CLIENT_ID'),
        clientSecret: secret('GOOGLE_CLIENT_SECRET'),
        scopes: ['email', 'profile', 'openid'],
        attributeMapping: {
          email: 'email',
          familyName: 'family_name',
          givenName: 'given_name',
        },
      },
      // callbackUrls and logoutUrls are siblings of google, NOT children
      // Per RESEARCH.md anti-pattern: do NOT place these inside the google object
      callbackUrls: [
        'http://localhost:5173/',           // Vite dev server
        'https://pickpacer.com/callback',   // Production web
        'myapp://callback',                 // Capacitor deep link (Phase 9)
      ],
      logoutUrls: [
        'http://localhost:5173/',
        'https://pickpacer.com/',
        'myapp://',
      ],
    },
  },
  groups: ['Admin', 'Organizers', 'Users'],
});
