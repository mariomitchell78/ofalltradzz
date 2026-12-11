import { describe, expect, it } from 'vitest';
import { assertPublishableKey, homeFor, rolesFromAccessToken } from './index.js';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwt = (payload: object) => `${b64({ alg: 'HS256' })}.${b64(payload)}.sig`;

describe('assertPublishableKey', () => {
  it('rejects service_role JWT keys', () => {
    expect(() => assertPublishableKey(jwt({ role: 'service_role' }))).toThrow(/service_role/);
  });
  it('rejects new-format secret keys', () => {
    expect(() => assertPublishableKey('sb_secret_abc')).toThrow(/secret/);
  });
  it('accepts anon and publishable keys', () => {
    expect(() => assertPublishableKey(jwt({ role: 'anon' }))).not.toThrow();
    expect(() => assertPublishableKey('sb_publishable_abc')).not.toThrow();
  });
});

describe('rolesFromAccessToken', () => {
  it('reads known roles and drops unknown ones', () => {
    expect(rolesFromAccessToken(jwt({ app_roles: ['client', 'superuser'] }))).toEqual(['client']);
  });
  it('returns [] for missing or malformed tokens', () => {
    expect(rolesFromAccessToken(undefined)).toEqual([]);
    expect(rolesFromAccessToken('not-a-jwt')).toEqual([]);
  });
});

describe('homeFor', () => {
  it('routes by role', () => {
    expect(homeFor([])).toBe('onboarding');
    expect(homeFor(['client'])).toBe('client');
    expect(homeFor(['client', 'provider'])).toBe('provider');
  });
});
