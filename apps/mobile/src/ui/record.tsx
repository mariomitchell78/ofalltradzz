import { Pressable, View, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Text } from './components';
import { fontFiles, useTheme } from './theme';

/** Shared building blocks for record screens, matching the prototype's cards and pills. */
export function Card({ children, style, tone = 'default' }: { children: ReactNode; style?: ViewStyle; tone?: 'default' | 'warning' }) {
  const t = useTheme();
  const warning = tone === 'warning';
  return (
    <View style={[{ padding: 16, borderRadius: 18, borderWidth: 1, backgroundColor: warning ? t.colors.warning.fill : t.colors.surface[2], borderColor: warning ? 'rgba(245,181,74,0.45)' : t.colors.border.default }, style]}>
      {children}
    </View>
  );
}

/**
 * A pill that is on or off. Pick the role that says how it behaves: 'checkbox' when several
 * can be on, 'radio' when one of a group is, 'tab' to switch views. The web needs the aria-*
 * props: React Native Web ignores accessibilityState.
 */
export function Chip({ label, selected, onPress, tone = 'accent', role = 'button' }: { label: string; selected: boolean; onPress: () => void; tone?: 'accent' | 'warning'; role?: 'button' | 'tab' | 'checkbox' | 'radio' }) {
  const t = useTheme();
  const checkable = role === 'checkbox' || role === 'radio';
  const on = tone === 'warning' ? { bg: t.colors.warning.fill, fg: t.colors.warning.text } : { bg: t.colors.accent.fill, fg: t.colors.accent.onFill };
  return (
    <Pressable
      accessibilityRole={role}
      aria-selected={role === 'tab' ? selected : undefined}
      aria-checked={checkable ? selected : undefined}
      {...(role === 'button' ? { 'aria-pressed': selected } : null)}
      accessibilityState={checkable ? { checked: selected } : { selected }}
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: selected ? 'transparent' : t.colors.border.default, backgroundColor: selected ? on.bg : t.colors.surface[2], opacity: pressed ? 0.85 : 1 })}
    >
      <Text variant="callout" style={{ color: selected ? on.fg : t.colors.text.secondary, fontFamily: fontFiles.bold }}>{label}</Text>
    </Pressable>
  );
}

export function Tile({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1, padding: 14, borderRadius: 16, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default }}>
      <Text variant="footnote" tone="secondary">{label}</Text>
      <Text variant="title3" style={{ marginTop: 4, fontFamily: fontFiles.display }} numberOfLines={3}>{value}</Text>
    </View>
  );
}

export function Overline({ children }: { children: ReactNode }) {
  return <Text variant="overline" tone="secondary" style={{ marginBottom: 2 }}>{children}</Text>;
}

export function Header({ title, right }: { title: string; right?: ReactNode }) {
  const t = useTheme();
  const router = useRouter();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.surface[3] }}>
        <Text variant="title2" style={{ marginTop: -2 }}>‹</Text>
      </Pressable>
      <Text variant="title3" accessibilityRole="header" style={{ fontFamily: fontFiles.display }}>{title}</Text>
      <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

/** accessibilityLabel: when the visible label alone doesn't say what it acts on. Start it with the visible label. */
export function PillButton({ label, onPress, accessibilityLabel = label }: { label: string; onPress: () => void; accessibilityLabel?: string }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => ({ height: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: t.colors.border.default, justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
      <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{label}</Text>
    </Pressable>
  );
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Date, plus the time when it is within two days (useful for short shares). */
export function formatWhen(iso: string) {
  const d = new Date(iso);
  const soon = Math.abs(d.getTime() - Date.now()) < 2 * 24 * 3600_000;
  return soon ? d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : formatDate(iso);
}
