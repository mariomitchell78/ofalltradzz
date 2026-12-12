import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useProviderClients } from '@/lib/use-invites';
import { useAppointments } from '@/lib/use-booking';
import { AppointmentRow, sameDay } from '@/ui/booking';
import { useProviderGrants } from '@/lib/use-sharing';
import { Button, Text } from '@/ui/components';
import { Overline, formatWhen } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/** Provider Today: requests waiting, today's schedule, who has shared with you now, and quick actions. */
export default function Today() {
  const t = useTheme();
  const router = useRouter();
  const grants = useProviderGrants();
  const roster = useProviderClients();
  const active = (grants.data ?? []).filter((g) => g.isActive);
  const joined = (roster.data ?? []).filter((c) => c.clientId).length;
  const invited = (roster.data ?? []).filter((c) => !c.clientId && c.invited).length;
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const appts = useAppointments('provider');
  const now = new Date();
  const todays = (appts.data ?? []).filter((a) => sameDay(new Date(a.startsAt), now) && a.status !== 'declined' && a.status !== 'cancelled');
  const pending = (appts.data ?? []).filter((a) => a.status === 'pending' && new Date(a.startsAt) > now);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <View>
          <Text tone="secondary">{today}</Text>
          <Text variant="title1" accessibilityRole="header">Today</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat label="Shared now" value={active.length} accent />
          <Stat label="On the app" value={joined} />
          <Stat label="Invited" value={invited} />
        </View>
        <Button label="Check in a client" onPress={() => router.push('/scan')} />
        {pending.length ? (
          <>
            <Overline>Requests waiting for you ({pending.length})</Overline>
            {pending.slice(0, 3).map((a) => <AppointmentRow key={a.id} a={a} as="provider" />)}
          </>
        ) : null}
        <Overline>Your schedule today</Overline>
        {todays.length === 0 ? <Text tone="secondary">Nothing booked today.</Text> : null}
        {todays.map((a) => <AppointmentRow key={a.id} a={a} as="provider" />)}
        <Overline>Shared with you now</Overline>
        {active.length === 0 ? <Text tone="secondary">When a client checks in with their code, their record appears here.</Text> : null}
        {active.map((g) => (
          <Pressable key={g.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/shared/[grant]', params: { grant: g.id } })}
            style={({ pressed }) => ({ padding: 14, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.accent.fill, opacity: pressed ? 0.85 : 1 })}>
            <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{g.otherName ?? 'Client'}</Text>
            <Text variant="footnote" tone="secondary">Shared {formatWhen(g.startsAt)}{g.expiresAt ? ` · until ${formatWhen(g.expiresAt)}` : ''}</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <Tag text="Record shared" tone="accent" />
              {g.sections.includes('sensitivities') ? <Tag text="Sensitivity flag" tone="warning" /> : null}
              {g.includePhotos ? <Tag text="Photos" tone="muted" /> : null}
            </View>
          </Pressable>
        ))}
        <View style={{ padding: 16, borderRadius: 20, backgroundColor: t.colors.surface[3], borderWidth: 1, borderColor: t.colors.border.strong }}>
          <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>Bring your clients with you</Text>
          <Text variant="footnote" tone="secondary" style={{ marginTop: 4 }}>Import your client list and invite them to claim their record. Imported clients can be booked from the Calendar.</Text>
          <View style={{ marginTop: 12 }}><Button label="Import clients" variant="secondary" onPress={() => router.push('/clients/import')} /></View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value, accent = false }: { label: string; value: number; accent?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, padding: 12, borderRadius: 16, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default }}>
      <Text variant="footnote" tone="secondary">{label}</Text>
      <Text variant="title2" style={{ marginTop: 4, fontFamily: fontFiles.display, color: accent ? t.colors.accent.text : t.colors.text.primary }}>{value}</Text>
    </View>
  );
}

function Tag({ text, tone }: { text: string; tone: 'accent' | 'warning' | 'muted' }) {
  const t = useTheme();
  const c = tone === 'accent' ? { bg: t.colors.accent.tint, fg: t.colors.accent.text } : tone === 'warning' ? { bg: t.colors.warning.fill, fg: t.colors.warning.text } : { bg: t.colors.surface[4], fg: t.colors.text.secondary };
  return <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: c.bg }}><Text variant="caption" style={{ color: c.fg, fontFamily: fontFiles.bold }}>{text}</Text></View>;
}
