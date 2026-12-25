import { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { dayInZone, formatDuration, zonedTime } from '@ofalltradzz/schemas';
import { bookingErrorMessage } from '@/lib/booking';
import { useBookingActions, useBusinessTimeZone, useServices, useSlots } from '@/lib/use-booking';
import { useProviderClients } from '@/lib/use-invites';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Chip, Header, Overline } from '@/ui/record';
import { addDays, DayStrip, formatDay, formatTime, sameDay, zoneNote } from '@/ui/booking';
import { useTheme } from '@/ui/theme';

const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Provider books a client from their list. Open times are suggested; any free time works. */
export default function NewAppointment() {
  const t = useTheme();
  const router = useRouter();
  const clients = useProviderClients();
  const services = useServices();
  const { timeZone, ready } = useBusinessTimeZone();
  const today = useMemo(() => dayInZone(new Date(), timeZone), [timeZone]);
  const days = useMemo(() => Array.from({ length: 21 }, (_, i) => addDays(today, i)), [today]);
  const params = useLocalSearchParams<{ pc?: string; date?: string }>();
  const initialDay = useMemo(() => {
    const m = params.date?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return today;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return days.find((x) => sameDay(x, d)) ?? today;
  }, [params.date, days, today]);
  const [clientId, setClientId] = useState<string | null>(params.pc ?? null);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [picked, setDay] = useState<Date | null>(null);
  const day = picked ?? initialDay;
  const sending = useRef(false);
  const [pick, setPick] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const slots = useSlots(ready && serviceId ? serviceId : undefined, today, 21);
  const { providerBook } = useBookingActions();
  const daySlots = (slots.data ?? []).filter((s) => sameDay(dayInZone(s.start, timeZone), day));

  async function submit() {
    setError(null);
    if (!clientId || !serviceId) return setError('Pick a client and a service.');
    let startsAt = pick;
    if (custom) {
      if (!hhmm.test(custom)) return setError('Enter the time as HH:MM, like 14:30.');
      const [h, m] = custom.split(':').map(Number) as [number, number];
      startsAt = zonedTime(day, h * 60 + m, timeZone).toISOString();
    }
    if (!startsAt) return setError('Pick a time.');
    if (sending.current) return;
    sending.current = true;
    try {
      const a = await providerBook.mutateAsync({ providerClientId: clientId, serviceId, startsAt, note: note.trim() || null });
      router.replace({ pathname: '/appointment/[id]', params: { id: a.id, as: 'provider' } });
    } catch (e) {
      sending.current = false;
      setError(bookingErrorMessage(e));
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="New appointment" />
        <Overline>Client</Overline>
        {(clients.data ?? []).length === 0 ? <Text tone="secondary">Your client list is empty. Import clients or add them from the Clients tab first.</Text> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(clients.data ?? []).map((c) => <Chip key={c.id} label={c.name} selected={clientId === c.id} onPress={() => setClientId(c.id)} />)}
        </View>
        <Overline>Service</Overline>
        {(services.data ?? []).length === 0 ? <Text tone="secondary">Add a service in Studio first.</Text> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(services.data ?? []).map((s) => <Chip key={s.id} label={`${s.name} · ${formatDuration(s.durationMinutes)}`} selected={serviceId === s.id} onPress={() => { setServiceId(s.id); setPick(null); }} />)}
        </View>
        <Overline>Day</Overline>
        <DayStrip days={days} selected={day} onSelect={(d) => { setDay(d); setPick(null); }} />
        <Overline>Time on {formatDay(day)}{zoneNote(zonedTime(day, 12 * 60, timeZone), timeZone)}</Overline>
        {serviceId && daySlots.length === 0 ? <Text tone="secondary">No open times inside your hours. Enter a time below.</Text> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {daySlots.map((s) => <Chip key={s.start} label={formatTime(s.start, timeZone)} selected={pick === s.start && !custom} onPress={() => { setPick(s.start); setCustom(''); }} />)}
        </View>
        <TextField label="Or another time (HH:MM)" value={custom} onChangeText={setCustom} maxLength={5} placeholder="14:30" />
        <TextField label="Note (optional)" value={note} onChangeText={setNote} maxLength={500} />
        {error ? <Banner tone="danger">{error}</Banner> : null}
        <Button label="Book client" loading={providerBook.isPending} onPress={submit} />
      </ScrollView>
    </SafeAreaView>
  );
}
