import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { statusLabel, type Appointment, type AppointmentStatus } from '@/lib/booking';
import { Text } from './components';
import { fontFiles, useTheme } from './theme';

export const formatTime = (iso: string | Date) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const formatDay = (d: string | Date) => new Date(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function StatusTag({ status }: { status: AppointmentStatus }) {
  const t = useTheme();
  const tone =
    status === 'confirmed' || status === 'completed'
      ? { bg: t.colors.accent.tint, fg: t.colors.accent.text }
      : status === 'pending'
        ? { bg: t.colors.warning.fill, fg: t.colors.warning.text }
        : { bg: t.colors.surface[3], fg: t.colors.text.secondary };
  return (
    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: tone.bg }}>
      <Text variant="footnote" style={{ color: tone.fg, fontFamily: fontFiles.bold }}>{statusLabel[status]}</Text>
    </View>
  );
}

/** One appointment in a list. Shows the other person for the viewer's role. */
export function AppointmentRow({ a, as }: { a: Appointment; as: 'client' | 'provider' }) {
  const t = useTheme();
  const router = useRouter();
  const who = as === 'client' ? a.providerName : a.clientName;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${a.serviceName} with ${who}, ${formatDay(a.startsAt)} at ${formatTime(a.startsAt)}, ${statusLabel[a.status]}`}
      onPress={() => router.push({ pathname: '/appointment/[id]', params: { id: a.id, as } })}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 14, padding: 14, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: a.status === 'pending' ? 'rgba(245,181,74,0.45)' : t.colors.border.default, opacity: pressed ? 0.85 : 1 })}
    >
      <View style={{ width: 64 }}>
        <Text variant="callout" style={{ fontFamily: fontFiles.display }}>{formatTime(a.startsAt)}</Text>
        <Text variant="footnote" tone="secondary">{formatDay(a.startsAt).split(',')[0]}</Text>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{a.serviceName}</Text>
        <Text variant="footnote" tone="secondary">{as === 'client' ? 'with ' : ''}{who}</Text>
        <StatusTag status={a.status} />
      </View>
    </Pressable>
  );
}

/** Horizontal list of days to pick from. */
export function DayStrip({ days, selected, onSelect, marks }: { days: Date[]; selected: Date; onSelect: (d: Date) => void; marks?: (d: Date) => boolean }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {days.map((d) => {
        const on = sameDay(d, selected);
        const label = d.toLocaleDateString(undefined, { weekday: 'short' });
        return (
          <Pressable
            key={d.toDateString()}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            // Starts with the visible text ("Sat 12") so voice control can say what it sees.
            accessibilityLabel={`${label} ${d.getDate()}, ${d.toLocaleDateString(undefined, { month: 'long' })}${marks?.(d) ? ', has bookings' : ''}`}
            onPress={() => onSelect(d)}
            style={{ width: 56, paddingVertical: 10, borderRadius: 16, alignItems: 'center', backgroundColor: on ? t.colors.accent.fill : t.colors.surface[2], borderWidth: 1, borderColor: on ? 'transparent' : t.colors.border.default }}
          >
            <Text variant="footnote" style={{ color: on ? t.colors.accent.onFill : t.colors.text.secondary }}>{label}</Text>
            <Text variant="title3" style={{ color: on ? t.colors.accent.onFill : t.colors.text.primary, fontFamily: fontFiles.display }}>{d.getDate()}</Text>
            <View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 2, backgroundColor: marks?.(d) ? (on ? t.colors.accent.onFill : t.colors.accent.fill) : 'transparent' }} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
