import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View, type TextInputProps, type TextProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useId, type ReactNode } from 'react';
import { fontFiles, useTheme } from './theme';

type Variant = 'display' | 'title1' | 'title2' | 'title3' | 'body' | 'callout' | 'footnote' | 'caption' | 'overline';

export function Text({ variant = 'body', tone = 'primary', style, ...props }: TextProps & { variant?: Variant; tone?: 'primary' | 'secondary' | 'link' | 'danger' }) {
  const t = useTheme();
  const ty = t.typography[variant];
  const color = tone === 'secondary' ? t.colors.text.secondary : tone === 'link' ? t.colors.text.link : tone === 'danger' ? t.colors.danger.text : t.colors.text.primary;
  const family = ty.fontFamily === 'Space Grotesk' ? fontFiles.display : ty.fontWeight === '700' ? fontFiles.bold : fontFiles.regular;
  return <RNText maxFontSizeMultiplier={2} style={[{ color, fontFamily: family, fontSize: ty.fontSize, lineHeight: ty.lineHeight, letterSpacing: ty.letterSpacing }, style]} {...props} />;
}

export function Screen({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      {/* Scrolls when the content is taller than the phone (Studio was cut off on iPhone). */}
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: t.space[6], paddingBottom: 96, gap: t.space[4] }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </SafeAreaView>
  );
}

export function Button({ label, onPress, variant = 'primary', loading = false, disabled = false }: { label: string; onPress: () => void; variant?: 'primary' | 'secondary'; loading?: boolean; disabled?: boolean }) {
  const t = useTheme();
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { minHeight: t.minTouchTarget + 4, borderRadius: t.radius.pill, backgroundColor: primary ? t.colors.accent.fill : 'transparent', borderColor: primary ? 'transparent' : t.colors.border.strong, opacity: disabled ? 0.55 : pressed ? 0.85 : 1 },
      ]}
    >
      {loading ? <ActivityIndicator color={primary ? t.colors.accent.onFill : t.colors.text.primary} /> : (
        <Text variant="title3" style={{ color: primary ? t.colors.accent.onFill : t.colors.text.primary, fontSize: 16 }}>{label}</Text>
      )}
    </Pressable>
  );
}

export function TextField({ label, error, style, ...props }: TextInputProps & { label: string; error?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.colors.text.tertiary}
        {...props}
        // Callers add to the base style (height, alignment); they never lose the colors.
        style={[{ minHeight: 48, paddingHorizontal: 14, borderRadius: t.radius.md, borderWidth: 1, borderColor: error ? t.colors.danger.text : t.colors.border.control, backgroundColor: t.colors.surface[1], color: t.colors.text.primary, fontFamily: fontFiles.regular, fontSize: 16 }, style]}
      />
      {error ? <Text variant="footnote" tone="danger" accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

export function Banner({ tone = 'info', children }: { tone?: 'info' | 'warning' | 'danger' | 'success'; children: ReactNode }) {
  const t = useTheme();
  const c = t.colors[tone];
  return (
    <View accessibilityRole={tone === 'danger' ? 'alert' : undefined} style={{ backgroundColor: c.fill, borderRadius: t.radius.md, padding: 12 }}>
      <Text variant="callout" style={{ color: c.text }}>{children}</Text>
    </View>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: { label: string; onPress: () => void } }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: t.space[2], padding: t.space[6] }}>
      <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: t.colors.accent.tint, marginBottom: t.space[2] }} />
      <Text variant="title2" style={{ textAlign: 'center' }}>{title}</Text>
      <Text tone="secondary" style={{ textAlign: 'center' }}>{body}</Text>
      {action ? <Button label={action.label} variant="secondary" onPress={action.onPress} /> : null}
    </View>
  );
}

export function Loading() {
  const t = useTheme();
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.bg.screen }}><ActivityIndicator color={t.colors.accent.fill} accessibilityLabel="Loading" /></View>;
}

const styles = StyleSheet.create({ button: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22, borderWidth: 1 } });

/**
 * A labelled on/off row. The whole row is the touch target (at least 48 pt tall)
 * and one switch for screen readers, with the detail read as a hint.
 */
export function SwitchRow({ label, detail, value, onValueChange, disabled = false, bold = false, labelLines }: {
  label: string; detail?: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; bold?: boolean; labelLines?: number;
}) {
  const t = useTheme();
  const detailId = useId();
  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={value}
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={label}
      accessibilityHint={detail}
      // The web has no hint, and the label hides the text inside, so point at the detail.
      {...(detail ? { 'aria-describedby': detailId } : null)}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, opacity: disabled ? 0.6 : 1 }}
    >
      <View style={{ flex: 1 }}>
        <Text variant="callout" numberOfLines={labelLines} style={bold ? { fontFamily: fontFiles.bold } : undefined}>{label}</Text>
        {detail ? <Text nativeID={detailId} variant="footnote" tone="secondary">{detail}</Text> : null}
      </View>
      <View style={{ width: 51, height: 31, borderRadius: 16, padding: 3, borderWidth: value ? 0 : 1, borderColor: t.colors.border.control,
        backgroundColor: value ? t.colors.accent.fill : t.colors.surface[4], alignItems: value ? 'flex-end' : 'flex-start', justifyContent: 'center' }}>
        <View style={{ width: 25, height: 25, borderRadius: 13, backgroundColor: value ? t.colors.accent.onFill : t.colors.text.secondary }} />
      </View>
    </Pressable>
  );
}
