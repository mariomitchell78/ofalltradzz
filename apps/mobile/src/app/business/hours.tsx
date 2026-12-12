import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { hoursSchema, weekdays, type HoursBlock } from '@ofalltradzz/schemas';
import { useAddTimeOff, useHours, useRemoveTimeOff, useSetHours, useTimeOff } from '@/lib/use-booking';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Card, Chip, Header, Overline } from '@/ui/record';
import { formatDay, formatTime } from '@/ui/booking';
import { fontFiles, useTheme } from '@/ui/theme';

type Day = { on: boolean; start: string; end: string };
const defaults = (): Day[] => weekdays.map((_, i) => ({ on: i >= 2 && i <= 6, start: '09:00', end: '17:00' }));
const ymd = /^\d{4}-\d{2}-\d{2}$/;
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Weekly hours (one block per day) and time off. Times are in this phone's time zone. */
export default function Hours() {
  const t = useTheme();
  const hours = useHours();
  const setHours = useSetHours();
  const timeOff = useTimeOff();
  const addOff = useAddTimeOff();
  const removeOff = useRemoveTimeOff();
  const [days, setDays] = useState<Day[]>(defaults);
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [offDate, setOffDate] = useState('');
  const [offFrom, setOffFrom] = useState('');
  const [offTo, setOffTo] = useState('');
  const [offError, setOffError] = useState<string | null>(null);

  useEffect(() => {
    if (!hours.data || loaded) return;
    if (hours.data.length) {
      const next: Day[] = weekdays.map(() => ({ on: false, start: '09:00', end: '17:00' }));
      for (const b of hours.data) next[b.weekday] = { on: true, start: b.start, end: b.end };
      setDays(next);
    }
    setLoaded(true);
  }, [hours.data, loaded]);

  async function saveHours() {
    setMsg(null);
    const blocks: HoursBlock[] = days.flatMap((d, i) => (d.on ? [{ weekday: i, start: d.start, end: d.end }] : []));
    const parsed = hoursSchema.safeParse(blocks);
    if (!parsed.success) return setMsg({ tone: 'danger', text: parsed.error.issues[0]?.message ?? 'Check the times.' });
    try {
      await setHours.mutateAsync(parsed.data);
      setMsg({ tone: 'success', text: blocks.length ? 'Hours saved.' : 'Hours cleared. Clients cannot book until you add hours.' });
    } catch (e) {
      setMsg({ tone: 'danger', text: `We could not save your hours. (${(e as Error).message})` });
    }
  }

  async function saveOff() {
    setOffError(null);
    if (!ymd.test(offDate)) return setOffError('Enter the date as YYYY-MM-DD.');
    if ((offFrom && !hhmm.test(offFrom)) || (offTo && !hhmm.test(offTo))) return setOffError('Enter times as HH:MM, or leave both empty for the whole day.');
    const [y, m, d] = offDate.split('-').map(Number) as [number, number, number];
    const at = (s: string) => { const [h, mi] = s.split(':').map(Number) as [number, number]; return new Date(y, m - 1, d, h, mi); };
    const start = offFrom ? at(offFrom) : new Date(y, m - 1, d);
    const end = offTo ? at(offTo) : new Date(y, m - 1, d + 1);
    if (end <= start) return setOffError('The end must be after the start.');
    try {
      await addOff.mutateAsync({ startsAt: start.toISOString(), endsAt: end.toISOString(), note: null });
      setOffDate(''); setOffFrom(''); setOffTo('');
    } catch (e) {
      setOffError(`We could not add that time off. (${(e as Error).message})`);
    }
  }

  const update = (i: number, patch: Partial<Day>) => setDays((all) => all.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Hours" />
        <Text tone="secondary">Clients can book inside these hours. You can still book clients yourself at any free time.</Text>
        {days.map((d, i) => (
          <Card key={weekdays[i]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{weekdays[i]}</Text>
              <Chip label={d.on ? 'Open' : 'Closed'} selected={d.on} onPress={() => update(i, { on: !d.on })} />
            </View>
            {d.on ? (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                <View style={{ flex: 1 }}><TextField label={`${weekdays[i]} opens`} value={d.start} onChangeText={(start) => update(i, { start })} maxLength={5} placeholder="09:00" /></View>
                <View style={{ flex: 1 }}><TextField label={`${weekdays[i]} closes`} value={d.end} onChangeText={(end) => update(i, { end })} maxLength={5} placeholder="17:00" /></View>
              </View>
            ) : null}
          </Card>
        ))}
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        <Button label="Save hours" loading={setHours.isPending} onPress={saveHours} />

        <Overline>Time off</Overline>
        <Card>
          <View style={{ gap: 10 }}>
            <TextField label="Date" value={offDate} onChangeText={setOffDate} placeholder="YYYY-MM-DD" maxLength={10} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><TextField label="From (optional)" value={offFrom} onChangeText={setOffFrom} placeholder="HH:MM" maxLength={5} /></View>
              <View style={{ flex: 1 }}><TextField label="To (optional)" value={offTo} onChangeText={setOffTo} placeholder="HH:MM" maxLength={5} /></View>
            </View>
            {offError ? <Banner tone="danger">{offError}</Banner> : null}
            <Button label="Add time off" variant="secondary" loading={addOff.isPending} onPress={saveOff} />
          </View>
        </Card>
        {(timeOff.data ?? []).map((o) => (
          <Card key={o.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <Text variant="callout" style={{ flex: 1 }}>{formatDay(o.startsAt)} {formatTime(o.startsAt)} to {formatDay(o.endsAt) === formatDay(o.startsAt) ? '' : `${formatDay(o.endsAt)} `}{formatTime(o.endsAt)}</Text>
              <Button label="Remove" variant="secondary" onPress={() => removeOff.mutate(o.id)} />
            </View>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
