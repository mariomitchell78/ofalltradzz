/**
 * Provider themes (Rio chose "provider theme", 2026-12-14): a provider picks one of these for
 * their own public profile and booking page. The rest of the app keeps the OFALLTRADZZ brand.
 * Presets only, so every pair passes contrast (tokens.test.ts checks them).
 *
 * - accent / onAccent: Book buttons and their text.
 * - panel / panelText / panelMuted: the header panel with the business name.
 * - link: links and "See more" drawn on the panel.
 * - panel null means "use the normal app card" (the default OFALLTRADZZ look).
 */
export type ProviderThemeKey = 'teal' | 'blue' | 'plum' | 'rose' | 'gold' | 'forest';
export type ProviderTheme = {
  key: ProviderThemeKey;
  label: string;
  accent: string;
  onAccent: string;
  panel: string | null;
  panelText: string;
  panelMuted: string;
  link: string;
};

export const providerThemes: readonly ProviderTheme[] = [
  { key: 'teal', label: 'OFALLTRADZZ teal', accent: '#44E5C2', onAccent: '#06231C', panel: null, panelText: '#F4F5F7', panelMuted: '#A3ACC0', link: '#44E5C2' },
  { key: 'blue', label: 'Blue on slate', accent: '#367ABA', onAccent: '#FFFFFF', panel: '#363B41', panelText: '#FFFFFF', panelMuted: '#D5DAE3', link: '#8CC4F2' },
  { key: 'plum', label: 'Plum', accent: '#8A4FB3', onAccent: '#FFFFFF', panel: '#3A3442', panelText: '#FFFFFF', panelMuted: '#DCD3E6', link: '#D2B3EC' },
  { key: 'rose', label: 'Rose', accent: '#B8456A', onAccent: '#FFFFFF', panel: '#41353A', panelText: '#FFFFFF', panelMuted: '#E6D5DB', link: '#F2AFC4' },
  { key: 'gold', label: 'Gold', accent: '#E3B04B', onAccent: '#231A06', panel: '#3F3A30', panelText: '#FFFFFF', panelMuted: '#E3DDD0', link: '#F0CD84' },
  { key: 'forest', label: 'Forest', accent: '#2E7D55', onAccent: '#FFFFFF', panel: '#2F3A35', panelText: '#FFFFFF', panelMuted: '#D3E0D8', link: '#9FDCB9' },
];

export const providerThemeKeys = providerThemes.map((t) => t.key);

/** The theme for a stored key; unknown or empty falls back to the OFALLTRADZZ look. */
export function providerTheme(key: string | null | undefined): ProviderTheme {
  return providerThemes.find((t) => t.key === key) ?? providerThemes[0]!;
}
