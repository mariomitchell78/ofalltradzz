import { describe, expect, it } from 'vitest';
import { roleSelectionSchema, signUpSchema } from './index.js';

describe('signUpSchema', () => {
  const valid = { displayName: 'Mario', email: ' Mario@Example.com ', password: 'correct horse', acceptTerms: true };
  it('normalizes email', () => {
    expect(signUpSchema.parse(valid).email).toBe('mario@example.com');
  });
  it('rejects short passwords', () => {
    expect(signUpSchema.safeParse({ ...valid, password: 'short' }).success).toBe(false);
  });
  it('requires accepting terms', () => {
    expect(signUpSchema.safeParse({ ...valid, acceptTerms: false }).success).toBe(false);
  });
});

describe('roleSelectionSchema', () => {
  it('allows client and provider only', () => {
    expect(roleSelectionSchema.safeParse({ role: 'client' }).success).toBe(true);
    expect(roleSelectionSchema.safeParse({ role: 'provider' }).success).toBe(true);
    expect(roleSelectionSchema.safeParse({ role: 'admin' }).success).toBe(false);
  });
});
