/** 4-pt spacing scale. */
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

export const fontFamily = {
  body: 'Manrope',
  display: 'Space Grotesk',
} as const;

/**
 * Type scale. Floor is 12 px (caption); readable content is 13 px or more
 * (Phase 0 audit finding A4: prototype used 9-11 px text).
 */
export const typography = {
  display: { fontFamily: fontFamily.display, fontSize: 32, lineHeight: 38, fontWeight: '600', letterSpacing: -0.6 },
  title1: { fontFamily: fontFamily.display, fontSize: 26, lineHeight: 32, fontWeight: '600', letterSpacing: -0.4 },
  title2: { fontFamily: fontFamily.display, fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.2 },
  title3: { fontFamily: fontFamily.body, fontSize: 17, lineHeight: 24, fontWeight: '700', letterSpacing: 0 },
  body: { fontFamily: fontFamily.body, fontSize: 15, lineHeight: 22, fontWeight: '500', letterSpacing: 0 },
  bodyStrong: { fontFamily: fontFamily.body, fontSize: 15, lineHeight: 22, fontWeight: '700', letterSpacing: 0 },
  callout: { fontFamily: fontFamily.body, fontSize: 14, lineHeight: 20, fontWeight: '500', letterSpacing: 0 },
  footnote: { fontFamily: fontFamily.body, fontSize: 13, lineHeight: 18, fontWeight: '500', letterSpacing: 0 },
  caption: { fontFamily: fontFamily.body, fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.2 },
  overline: { fontFamily: fontFamily.display, fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 2.4 },
} as const;

export const shadow = {
  none: { offsetY: 0, blur: 0, opacity: 0 },
  card: { offsetY: 8, blur: 24, opacity: 0.25 },
  modal: { offsetY: 24, blur: 60, opacity: 0.45 },
} as const;

export const motion = {
  fast: 120,
  base: 200,
  slow: 320,
  easing: [0.2, 0, 0, 1] as const,
} as const;

/** Minimum touch target in points (WCAG 2.5.5 / platform guidance). */
export const minTouchTarget = 44;
