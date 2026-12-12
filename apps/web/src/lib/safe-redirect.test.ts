import { describe, expect, it } from 'vitest';
import { safeNext } from './safe-redirect';

describe('safeNext', () => {
  it('keeps same-site paths', () => expect(safeNext('/onboarding')).toBe('/onboarding'));
  it.each(['https://evil.test', '//evil.test', '/\\evil.test', 'javascript:alert(1)', ''])('rejects %s', (v) =>
    expect(safeNext(v)).toBe('/account'),
  );
});
