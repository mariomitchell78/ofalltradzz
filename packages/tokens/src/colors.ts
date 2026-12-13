/**
 * Brand colors.
 *
 * `source: 'prototype'` values were extracted verbatim from the approved prototype CSS
 * (index.html, commit cd2ceb1). They are provisional until checked against the master
 * logo file (Phase 0 decision D2).
 * `source: 'derived'` values are new, computed for light mode or accessibility, and were
 * approved with the Phase 0 baseline on 2026-12-11 (D3) or are proposals marked below.
 */
export const brand = {
  teal: '#44E5C2', // prototype
  onTeal: '#06231C', // prototype: text on teal, 10.46:1
  tealText: '#117D66', // derived: same hue (167°) at 5.06:1 on white, light-mode text/links (D3)
} as const;

export type ColorScheme = {
  bg: { page: string; screen: string };
  surface: { 1: string; 2: string; 3: string; 4: string };
  /** control: outlines of inputs, switches and checkboxes; 3:1 on every surface (WCAG 1.4.11, Rio approved 2026-12-13). */
  border: { subtle: string; default: string; strong: string; control: string };
  text: { primary: string; secondary: string; tertiary: string; inverse: string; link: string };
  accent: { fill: string; onFill: string; tint: string; text: string };
  info: { fill: string; text: string };
  warning: { fill: string; text: string };
  danger: { fill: string; text: string };
  success: { fill: string; text: string };
  focus: string;
};

/** Dark is the default, prototype-approved theme. */
export const dark: ColorScheme = {
  bg: { page: '#06080D', screen: '#0A0D14' },
  surface: { 1: '#0E131D', 2: '#121826', 3: '#141A27', 4: '#1A2233' },
  border: { subtle: '#1E2636', default: '#252D3D', strong: '#343E52', control: '#6B7488' },
  text: { primary: '#F4F5F7', secondary: '#A3ACC0', tertiary: '#8D97AD', inverse: '#0A0D14', link: brand.teal },
  accent: { fill: brand.teal, onFill: brand.onTeal, tint: 'rgba(68,229,194,0.12)', text: brand.teal },
  info: { fill: 'rgba(123,155,255,0.15)', text: '#C5D2FF' },
  warning: { fill: 'rgba(245,181,74,0.14)', text: '#F8C870' },
  danger: { fill: 'rgba(255,138,138,0.14)', text: '#FF8A8A' },
  success: { fill: 'rgba(68,229,194,0.12)', text: brand.teal },
  focus: brand.teal,
};

/**
 * Light mode. Neutrals reuse prototype hexes where they pass contrast on white
 * (#0A0D14, #4F5869, #6F7A90 come from the prototype). Status text colors marked
 * PROPOSED are derived and need design sign-off before launch.
 */
export const light: ColorScheme = {
  bg: { page: '#F4F5F7', screen: '#FFFFFF' },
  surface: { 1: '#FFFFFF', 2: '#F7F8FA', 3: '#F0F2F5', 4: '#E9ECF1' },
  border: { subtle: '#E9ECF1', default: '#D7DBE5', strong: '#A3ACC0', control: '#6F7A90' },
  text: { primary: '#0A0D14', secondary: '#4F5869', tertiary: '#5C6679', inverse: '#F4F5F7', link: brand.tealText },
  // Tint alpha 0.08 (was 0.16) so teal text on a tinted tag passes AA on cards too (Phase 6 slice 5).
  accent: { fill: brand.teal, onFill: brand.onTeal, tint: 'rgba(68,229,194,0.08)', text: brand.tealText },
  info: { fill: 'rgba(123,155,255,0.15)', text: '#3550C4' }, // PROPOSED
  warning: { fill: 'rgba(245,181,74,0.18)', text: '#875300' }, // PROPOSED
  danger: { fill: 'rgba(255,138,138,0.18)', text: '#B42323' }, // PROPOSED
  success: { fill: 'rgba(68,229,194,0.08)', text: brand.tealText },
  focus: brand.tealText,
};

export const schemes = { dark, light } as const;
