import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useProviderClients } from '@/lib/use-invites';
import { firstSeenMap, useAppointments, useBusinessTimeZone, useClientStats, useHours } from '@/lib/use-booking';
import { dashboardStats, dayInZone, pct, rebookState } from '@ofalltradzz/schemas';
import { isUpcoming } from '@/lib/booking';
import { useClientExtras } from '@/lib/use-pro-tools';
import { StatCard, Tag as ProTag, formatYmd } from '@/ui/pro';
import { PillButton } from '@/ui/record';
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
  const { timeZone } = useBusinessTimeZone();
  const today = new Date().toLocaleDateString(undefined, { timeZone, weekday: 'long', month: 'short', day: 'numeric' });
  const appts = useAppointments('provider');
  const now = new Date();
  const todays = (appts.data ?? []).filter((a) => sameDay(dayInZone(a.startsAt, timeZone), dayInZone(now, timeZone)) && a.status !== 'declined' && a.status !== 'cancelled');
  const pending = (appts.data ?? []).filter((a) => a.status === 'pending' && new Date(a.startsAt) > now);
  const hours = useHours();
  const clientStats = useClientStats();
  const extras = useClientExtras();
  const [range, setRange] = useState<'week' | 'last'>('week');
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const from = range === 'week' ? monday : new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7);
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
  const stat = (appts.data ?? []).map((a) => ({ clientKey: a.providerClientId ?? a.clientId ?? a.id, startsAt: a.startsAt, endsAt: a.endsAt, status: a.status }));
  const s = dashboardStats(stat, hours.data ?? [], from, to, firstSeenMap(clientStats.data));
  const due = (roster.data ?? []).map((c) => {
    const upcoming = (appts.data ?? []).some((a) => (a.providerClientId === c.id || (!!c.clientId && a.clientId === c.clientId)) && isUpcoming(a));
    const on = extras.data?.[c.id]?.rebookDueOn ?? null;
    return { c, on, state: rebookState(on, upcoming) };
  }).filter((x) => x.state === 'due' || x.state === 'overdue').sort((a, b) => (a.on ?? '').localeCompare(b.on ?? ''));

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
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Overline>{range === 'week' ? 'This week' : 'Last week'}</Overline>
          <PillButton label={range === 'week' ? 'Show last week' : 'Show this week'} onPress={() => setRange(range === 'week' ? 'last' : 'week')} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <StatCard label="Bookings" value={String(s.bookings)} hint={`${s.completed} completed`} accent />
          <StatCard label="Chair use" value={pct(s.chairUse)} hint={s.openMinutes ? `${Math.round(s.bookedMinutes / 60)} of ${Math.round(s.openMinutes / 60)} open hours` : 'Set your hours'} />
          <StatCard label="New clients" value={String(s.newClients)} hint={`${s.returningClients} returning`} />
          <StatCard label="Rebooked" value={pct(s.rebookRate)} hint="of completed visits" />
          <StatCard label="No-shows" value={pct(s.noShowRate)} hint={`${s.noShows} this ${range === 'week' ? 'week' : 'past week'}`} />
          <StatCard label="Cancelled" value={String(s.cancelled)} hint="or declined" />
        </View>
        <PillButton label="Earnings (estimated)" onPress={() => router.push('/business/revenue')} />
        {due.length ? (
          <>
            <Overline>Due to rebook ({due.length})</Overline>
            {due.slice(0, 5).map(({ c, on, state }) => (
              <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`${c.name}, due ${on ? formatYmd(on) : ''}`} onPress={() => router.push({ pathname: '/clients/[id]', params: { id: c.id } })}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderRadius: 16, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, opacity: pressed ? 0.85 : 1 })}>
                <View>
                  <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{c.name}</Text>
                  <Text variant="footnote" tone="secondary">Due {on ? formatYmd(on) : ''}</Text>
                </View>
                <ProTag text={state === 'overdue' ? 'Overdue' : 'Due soon'} tone={state === 'overdue' ? 'warning' : 'accent'} />
              </Pressable>
            ))}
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
