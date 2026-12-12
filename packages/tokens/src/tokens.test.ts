import { describe, expect, it } from 'vitest';
import { brand, contrast, dark, light, typography } from './index.js';

const AA = 4.5;

describe('brand colors', () => {
  it('keeps the prototype teal and on-teal exactly', () => {
    expect(brand.teal).toBe('#44E5C2');
    expect(brand.onTeal).toBe('#06231C');
  });
  it('button text on teal passes AA', () => {
    expect(contrast(brand.onTeal, brand.teal)).toBeGreaterThanOrEqual(AA);
  });
});

describe.each([
  ['dark', dark],
  ['light', light],
] as const)('%s scheme contrast', (_name, s) => {
  const backgrounds = [s.bg.screen, s.surface[1], s.surface[2]];
  it.each(['primary', 'secondary', 'tertiary', 'link'] as const)('text.%s passes AA on screen and cards', (key) => {
    for (const bg of backgrounds) expect(contrast(s.text[key], bg)).toBeGreaterThanOrEqual(AA);
  });
  it('accent text passes AA on screen', () => {
    expect(contrast(s.accent.text, s.bg.screen)).toBeGreaterThanOrEqual(AA);
  });
  it('status text passes AA on screen', () => {
    for (const t of [s.info.text, s.warning.text, s.danger.text, s.success.text])
      expect(contrast(t, s.bg.screen)).toBeGreaterThanOrEqual(AA);
  });
});

describe('typography', () => {
  it('never goes below 12 px', () => {
    for (const style of Object.values(typography)) expect(style.fontSize).toBeGreaterThanOrEqual(12);
  });
});
