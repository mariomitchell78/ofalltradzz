import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAppointments, useServices, useTimeOff } from '@/lib/use-booking';
import { useWaitlist } from '@/lib/use-pro-tools';
import { Button, Text } from '@/ui/components';
import { Card, Chip, Overline } from '@/ui/record';
import { addDays, AppointmentRow, DayStrip, formatDay, formatTime, sameDay, startOfDay } from '@/ui/booking';
import { formatYmd } from '@/ui/pro';
import { fontFiles, useTheme } from '@/ui/theme';

/** Provider calendar: a day agenda or a week at a glance, blocked time, and the waitlist. */
export default function Calendar() {
  const t = useTheme();
  const router = useRouter();
  const appts = useAppointments('provider');
  const timeOff = useTimeOff();
  const waitlist = useWaitlist('provider');
  const services = useServices(undefined, true);
  const today = useMemo(() => startOfDay(new Date()), []);
  const days = useMemo(() => Array.from({ length: 28 }, (_, i) => addDays(today, i)), [today]);
  const [view, setView] = useState<'day' | 'week'>('day');
  const [day, setDay] = useState(today);
  const [weekStart, setWeekStart] = useState(today);
  const all = appts.data ?? [];
  const live = all.filter((a) => a.status !== 'declined' && a.status !== 'cancelled');
  const onDay = all.filter((a) => sameDay(new Date(a.startsAt), day));
  const pending = all.filter((a) => a.status === 'pending' && new Date(a.startsAt).getTime() > Date.now());
  const blockedOn = (d: Date) => (timeOff.data ?? []).filter((o) => new Date(o.startsAt) < addDays(d, 1) && new Date(o.endsAt) > d);
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const svcName = (id: string) => (services.data ?? []).find((s) => s.id === id)?.name ?? 'Service';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Text variant="title1" accessibilityRole="header">Calendar</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="Day" selected={view === 'day'} onPress={() => setView('day')} />
          <Chip label="Week" selected={view === 'week'} onPress={() => setView('week')} />
        </View>
        <Button label="New appointment" onPress={() => router.push('/new-appointment')} />
        {pending.length ? (
          <>
            <Overline>Waiting for you ({pending.length})</Overline>
            {pending.map((a) => <AppointmentRow key={a.id} a={a} as="provider" />)}
          </>
        ) : null}

        {view === 'day' ? (
          <>
            <DayStrip days={days} selected={day} onSelect={setDay} marks={(d) => live.some((a) => sameDay(new Date(a.startsAt), d))} />
            <Overline>{sameDay(day, today) ? 'Today' : formatDay(day)}</Overline>
            {blockedOn(day).map((o) => <Text key={o.id} variant="footnote" tone="secondary">Blocked {formatTime(o.startsAt)} to {formatTime(o.endsAt)}{o.note ? ` · ${o.note}` : ''}</Text>)}
            {onDay.length === 0 ? <Text tone="secondary">Nothing booked this day.</Text> : null}
            <View style={{ gap: 10 }}>{onDay.map((a) => <AppointmentRow key={a.id} a={a} as="provider" />)}</View>
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Chip label="‹ Earlier" selected={false} onPress={() => setWeekStart(addDays(weekStart, -7) < today ? today : addDays(weekStart, -7))} />
              <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{formatDay(week[0]!)} to {formatDay(week[6]!)}</Text>
              <Chip label="Later ›" selected={false} onPress={() => setWeekStart(addDays(weekStart, 7))} />
            </View>
            {week.map((d) => {
              const items = live.filter((a) => sameDay(new Date(a.startsAt), d));
              const blocked = blockedOn(d);
              return (
                <Pressable key={d.toISOString()} accessibilityRole="button" accessibilityLabel={`${formatDay(d)}, ${items.length} booked, open day`} onPress={() => { setDay(d); setView('day'); }}>
                  <Card>
                    <View style={{ gap: 4 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{sameDay(d, today) ? 'Today' : formatDay(d)}</Text>
                        <Text variant="footnote" tone="secondary">{items.length ? `${items.length} booked` : 'Free'}</Text>
                      </View>
                      {items.map((a) => <Text key={a.id} variant="footnote">{formatTime(a.startsAt)} {a.clientName} · {a.serviceName}{a.status === 'pending' ? ' (request)' : ''}</Text>)}
                      {blocked.map((o) => <Text key={o.id} variant="footnote" tone="secondary">Blocked {formatTime(o.startsAt)} to {formatTime(o.endsAt)}{o.note ? ` · ${o.note}` : ''}</Text>)}
                    </View>
                  </Card>
                </Pressable>
              );
            })}
          </>
        )}

        <Overline>Waitlist ({(waitlist.data ?? []).length})</Overline>
        {(waitlist.data ?? []).length === 0 ? <Text tone="secondary">Clients can join your waitlist when no time works. When a booking is cancelled, they are told in the app.</Text> : null}
        {(waitlist.data ?? []).map((w) => (
          <Text key={w.id} variant="footnote">{svcName(w.serviceId)}: {formatYmd(w.fromDate)} to {formatYmd(w.toDate)}{w.note ? ` · ${w.note}` : ''}{w.openedAt ? ' · told a time opened' : ''}</Text>
        ))}
        <Button label="Hours and blocked time" variant="secondary" onPress={() => router.push('/business/hours')} />
      </ScrollView>
    </SafeAreaView>
  );
}
