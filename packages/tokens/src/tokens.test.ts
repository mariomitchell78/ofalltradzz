import { describe, expect, it } from 'vitest';
import { brand, contrast, dark, light, providerTheme, providerThemes, typography } from './index.js';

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
  it('chip and tag text passes AA on its own tinted fill, on screen and cards (surface 1 and 2)', () => {
    // Tints are rgba; blend them over each background the way the phone draws them.
    const blend = (rgba: string, bg: string) => {
      const m = /rgba\((\d+),(\d+),(\d+),([\d.]+)\)/.exec(rgba)!;
      const a = Number(m[4]);
      const b = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
      return '#' + [1, 2, 3].map((i, k) => Math.round(Number(m[i]) * a + b[k]! * (1 - a)).toString(16).padStart(2, '0')).join('');
    };
    for (const bg of [s.bg.screen, s.surface[1], s.surface[2]]) {
      expect(contrast(s.accent.text, blend(s.accent.tint, bg))).toBeGreaterThanOrEqual(AA);
      for (const k of ['info', 'warning', 'danger', 'success'] as const) expect(contrast(s[k].text, blend(s[k].fill, bg))).toBeGreaterThanOrEqual(AA);
    }
  });
  it('input and switch outlines reach 3:1 on screen and cards (WCAG 1.4.11)', () => {
    for (const bg of [s.bg.screen, s.surface[1], s.surface[2]]) expect(contrast(s.border.control, bg)).toBeGreaterThanOrEqual(3);
  });
  it('status text passes AA on screen', () => {
    for (const t of [s.info.text, s.warning.text, s.danger.text, s.success.text])
      expect(contrast(t, s.bg.screen)).toBeGreaterThanOrEqual(AA);
  });
});

describe('provider themes', () => {
  it.each(providerThemes.map((t) => [t.key, t] as const))('%s passes AA for buttons and the panel', (_k, t) => {
    expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(AA);
    const panel = t.panel ?? dark.surface[2];
    expect(contrast(t.panelText, panel)).toBeGreaterThanOrEqual(AA);
    expect(contrast(t.panelMuted, panel)).toBeGreaterThanOrEqual(AA);
    expect(contrast(t.link, panel)).toBeGreaterThanOrEqual(AA);
    expect(contrast(t.accent, dark.bg.screen)).toBeGreaterThanOrEqual(3);
  });
  it('falls back to the OFALLTRADZZ teal', () => {
    expect(providerTheme('nope').accent).toBe(brand.teal);
    expect(providerTheme(null).onAccent).toBe(brand.onTeal);
  });
});

describe('typography', () => {
  it('never goes below 12 px', () => {
    for (const style of Object.values(typography)) expect(style.fontSize).toBeGreaterThanOrEqual(12);
  });
});
