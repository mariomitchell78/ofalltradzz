import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './components';
import { fontFiles, useTheme } from './theme';

/** Small building blocks for provider tools. */
export const ymdLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number) as [number, number, number]; return new Date(y, m - 1, d); };
export const formatYmd = (s: string) => parseYmd(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export function Tag({ text, tone = 'muted' }: { text: string; tone?: 'accent' | 'warning' | 'muted' | 'danger' }) {
  const t = useTheme();
  const c = tone === 'accent' ? { bg: t.colors.accent.tint, fg: t.colors.accent.text }
    : tone === 'warning' ? { bg: t.colors.warning.fill, fg: t.colors.warning.text }
    : tone === 'danger' ? { bg: t.colors.danger.fill, fg: t.colors.danger.text }
    : { bg: t.colors.surface[4], fg: t.colors.text.secondary };
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: c.bg }}>
      <Text variant="caption" style={{ color: c.fg, fontFamily: fontFiles.bold }}>{text}</Text>
    </View>
  );
}

export function StatCard({ label, value, hint, accent = false }: { label: string; value: string; hint?: string; accent?: boolean }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ''}`}
      style={{ flexBasis: '47%', flexGrow: 1, padding: 14, borderRadius: 16, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default }}>
      <Text variant="footnote" tone="secondary">{label}</Text>
      <Text variant="title2" style={{ marginTop: 4, fontFamily: fontFiles.display, color: accent ? t.colors.accent.text : t.colors.text.primary }}>{value}</Text>
      {hint ? <Text variant="caption" tone="secondary" style={{ marginTop: 2 }}>{hint}</Text> : null}
    </View>
  );
}

const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** A month grid date picker. Values are YYYY-MM-DD in this phone's time zone. */
export function DatePicker({ value, onChange, min, max, label }: { value: string | null; onChange: (v: string) => void; min?: string; max?: string; label: string }) {
  const t = useTheme();
  const start = value ? parseYmd(value) : min ? parseYmd(min) : new Date();
  const [month, setMonth] = useState(new Date(start.getFullYear(), start.getMonth(), 1));
  const first = month.getDay();
  const daysIn = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [...Array.from({ length: first }, () => null), ...Array.from({ length: daysIn }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  const canPrev = !min || new Date(month.getFullYear(), month.getMonth(), 0) >= parseYmd(min);
  const canNext = !max || new Date(month.getFullYear(), month.getMonth() + 1, 1) <= parseYmd(max);
  const nav = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const Arrow = ({ dir, on }: { dir: -1 | 1; on: boolean }) => (
    <Pressable accessibilityRole="button" accessibilityLabel={dir < 0 ? 'Previous month' : 'Next month'} accessibilityState={{ disabled: !on }} disabled={!on} onPress={() => nav(dir)}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.surface[3], opacity: on ? 1 : 0.35 }}>
      <Text variant="title3">{dir < 0 ? '‹' : '›'}</Text>
    </Pressable>
  );
  return (
    <View accessibilityLabel={label} style={{ padding: 12, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Arrow dir={-1} on={canPrev} />
        <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
        <Arrow dir={1} on={canNext} />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {WEEK.map((w, i) => <Text key={i} variant="caption" tone="secondary" style={{ flex: 1, textAlign: 'center' }}>{w}</Text>)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={{ width: `${100 / 7}%`, height: 44 }} />;
          const v = ymdLocal(d);
          const off = (min && v < min) || (max && v > max);
          const sel = v === value;
          return (
            <Pressable key={i} accessibilityRole="button" accessibilityLabel={d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} accessibilityState={{ selected: sel, disabled: !!off }}
              disabled={!!off} onPress={() => onChange(v)} style={{ width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: sel ? t.colors.accent.fill : 'transparent' }}>
                <Text variant="callout" style={{ color: sel ? t.colors.accent.onFill : off ? t.colors.text.tertiary : t.colors.text.primary, opacity: off ? 0.4 : 1, fontFamily: sel ? fontFiles.bold : undefined }}>{d.getDate()}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
