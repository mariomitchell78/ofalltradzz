import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAppointments } from '@/lib/use-booking';
import { Button, Text } from '@/ui/components';
import { Overline } from '@/ui/record';
import { addDays, AppointmentRow, DayStrip, formatDay, sameDay, startOfDay } from '@/ui/booking';
import { useTheme } from '@/ui/theme';

/** Provider calendar: a day picker for the next three weeks and that day's agenda. */
export default function Calendar() {
  const t = useTheme();
  const router = useRouter();
  const appts = useAppointments('provider');
  const today = useMemo(() => startOfDay(new Date()), []);
  const days = useMemo(() => Array.from({ length: 28 }, (_, i) => addDays(today, i)), [today]);
  const [day, setDay] = useState(today);
  const all = appts.data ?? [];
  const live = all.filter((a) => a.status !== 'declined' && a.status !== 'cancelled');
  const onDay = all.filter((a) => sameDay(new Date(a.startsAt), day));
  const pending = all.filter((a) => a.status === 'pending' && new Date(a.startsAt).getTime() > Date.now());

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Text variant="title1" accessibilityRole="header">Calendar</Text>
        <DayStrip days={days} selected={day} onSelect={setDay} marks={(d) => live.some((a) => sameDay(new Date(a.startsAt), d))} />
        <Button label="New appointment" onPress={() => router.push('/new-appointment')} />
        {pending.length ? (
          <>
            <Overline>Waiting for you ({pending.length})</Overline>
            {pending.map((a) => <AppointmentRow key={a.id} a={a} as="provider" />)}
          </>
        ) : null}
        <Overline>{sameDay(day, today) ? 'Today' : formatDay(day)}</Overline>
        {onDay.length === 0 ? <Text tone="secondary">Nothing booked this day.</Text> : null}
        <View style={{ gap: 10 }}>{onDay.map((a) => <AppointmentRow key={a.id} a={a} as="provider" />)}</View>
      </ScrollView>
    </SafeAreaView>
  );
}
