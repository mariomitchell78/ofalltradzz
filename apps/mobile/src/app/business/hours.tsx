import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { clocksDiffer, dayInZone, deviceTimeZone, hoursSchema, timeZoneLabel, usTimeZones, weekdays, zonedTime, type HoursBlock } from '@ofalltradzz/schemas';
import { useAddTimeOff, useHours, useProviderProfile, useRemoveTimeOff, useSetHours, useTimeOff } from '@/lib/use-booking';
import { Banner, Button, Loading, Text, TextField } from '@/ui/components';
import { Card, Chip, Header, Overline } from '@/ui/record';
import { formatDay, formatTime } from '@/ui/booking';
import { fontFiles, useTheme } from '@/ui/theme';
import { DatePicker, ymdLocal } from '@/ui/pro';
import { PillButton } from '@/ui/record';

type Block = { start: string; end: string };
type Day = { on: boolean; blocks: Block[] };
const defaults = (): Day[] => weekdays.map((_, i) => ({ on: i >= 2 && i <= 6, blocks: [{ start: '09:00', end: '17:00' }] }));
const ymd = /^\d{4}-\d{2}-\d{2}$/;
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Weekly hours (one or more blocks per day, for split shifts) and blocked time. Times are in the business time zone, which only the provider changes. */
export default function Hours() {
  const t = useTheme();
  const hours = useHours();
  const profile = useProviderProfile();
  const setHours = useSetHours();
  const timeOff = useTimeOff();
  const addOff = useAddTimeOff();
  const removeOff = useRemoveTimeOff();
  // A first set-up starts from where the phone is, on show and easy to change. After that the
  // saved zone stands, wherever the phone goes.
  const phone = deviceTimeZone();
  const stored = profile.data?.timezone;
  const saved = stored && (hours.data?.length || stored !== 'America/Los_Angeles') ? stored : phone;
  const [pickedZone, setPickedZone] = useState<string | null>(null);
  const zone = pickedZone ?? saved;
  const zones = [...new Set([...usTimeZones.map((z) => z.id as string), saved, phone])];
  const [days, setDays] = useState<Day[]>(defaults);
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [offDate, setOffDate] = useState('');
  const [offFrom, setOffFrom] = useState('');
  const [offTo, setOffTo] = useState('');
  const [offError, setOffError] = useState<string | null>(null);
  const [offNote, setOffNote] = useState('');

  useEffect(() => {
    if (!hours.data || loaded) return;
    if (hours.data.length) {
      const next: Day[] = weekdays.map(() => ({ on: false, blocks: [] }));
      for (const b of hours.data) next[b.weekday] = { on: true, blocks: [...next[b.weekday]!.blocks, { start: b.start, end: b.end }] };
      for (const d of next) if (!d.blocks.length) d.blocks = [{ start: '09:00', end: '17:00' }];
      setDays(next);
    }
    setLoaded(true);
  }, [hours.data, loaded]);

  async function saveHours() {
    setMsg(null);
    const blocks: HoursBlock[] = days.flatMap((d, i) => (d.on ? d.blocks.map((b) => ({ weekday: i, start: b.start, end: b.end })) : []));
    const parsed = hoursSchema.safeParse(blocks);
    if (!parsed.success) return setMsg({ tone: 'danger', text: parsed.error.issues[0]?.message ?? 'Check the times.' });
    try {
      await setHours.mutateAsync({ blocks: parsed.data, timezone: zone });
      setMsg({ tone: 'success', text: blocks.length ? 'Hours saved.' : 'Hours cleared. Clients cannot book until you add hours.' });
    } catch (e) {
      setMsg({ tone: 'danger', text: `We could not save your hours. (${(e as Error).message})` });
    }
  }

  async function saveOff() {
    setOffError(null);
    if (!ymd.test(offDate)) return setOffError('Pick a date.');
    if ((offFrom && !hhmm.test(offFrom)) || (offTo && !hhmm.test(offTo))) return setOffError('Enter times as HH:MM, or leave both empty for the whole day.');
    const [y, m, d] = offDate.split('-').map(Number) as [number, number, number];
    const at = (s: string) => { const [h, mi] = s.split(':').map(Number) as [number, number]; return zonedTime(new Date(y, m - 1, d), h * 60 + mi, zone); };
    const start = at(offFrom || '00:00');
    const end = offTo ? at(offTo) : zonedTime(new Date(y, m - 1, d + 1), 0, zone);
    if (end <= start) return setOffError('The end must be after the start.');
    try {
      await addOff.mutateAsync({ startsAt: start.toISOString(), endsAt: end.toISOString(), note: offNote.trim() || null });
      setOffDate(''); setOffFrom(''); setOffTo(''); setOffNote('');
    } catch (e) {
      setOffError(`We could not add that time off. (${(e as Error).message})`);
    }
  }

  const update = (i: number, patch: Partial<Day>) => setDays((all) => all.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const setBlock = (i: number, k: number, patch: Partial<Block>) => setDays((all) => all.map((d, j) => (j === i ? { ...d, blocks: d.blocks.map((b, m) => (m === k ? { ...b, ...patch } : b)) } : d)));

  if (hours.isPending || profile.isPending) return <Loading />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Hours" />
        <Text tone="secondary">Clients can book inside these hours. You can still book clients yourself at any free time.</Text>
        <Card>
          <View accessibilityRole="radiogroup" accessibilityLabel="Business time zone" style={{ gap: 10 }}>
            <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>Business time zone: {timeZoneLabel(zone)}</Text>
            <Text variant="footnote" tone="secondary">
              {clocksDiffer(new Date(), zone, phone) ? `Your phone is on ${timeZoneLabel(phone)} time. Your hours and bookings stay on ${timeZoneLabel(zone)} time.` : 'Your hours, blocked time and bookings use this zone, even when you travel.'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {zones.map((z) => <Chip key={z} role="radio" label={timeZoneLabel(z)} selected={zone === z} onPress={() => setPickedZone(z)} />)}
            </View>
            {pickedZone && pickedZone !== saved ? <Text variant="footnote">Saving moves your open hours to {timeZoneLabel(zone)} time. Visits already booked keep their moment, so their clock time changes.</Text> : null}
          </View>
        </Card>
        {days.map((d, i) => (
          <Card key={weekdays[i]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{weekdays[i]}</Text>
              <Chip label={d.on ? 'Open' : 'Closed'} selected={d.on} onPress={() => update(i, { on: !d.on })} />
            </View>
            {d.on ? (
              <View style={{ gap: 10, marginTop: 10 }}>
                {d.blocks.map((b, k) => (
                  <View key={k} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
                    <View style={{ flex: 1 }}><TextField label={k === 0 ? `${weekdays[i]} opens` : `${weekdays[i]} opens again`} value={b.start} onChangeText={(start) => setBlock(i, k, { start })} maxLength={5} placeholder="09:00" /></View>
                    <View style={{ flex: 1 }}><TextField label={k === 0 ? `${weekdays[i]} closes` : `${weekdays[i]} closes again`} value={b.end} onChangeText={(end) => setBlock(i, k, { end })} maxLength={5} placeholder="17:00" /></View>
                    {k > 0 ? <PillButton label="Remove" onPress={() => update(i, { blocks: d.blocks.filter((_, m) => m !== k) })} /> : null}
                  </View>
                ))}
                {d.blocks.length < 4 ? <PillButton label="Add a second block" onPress={() => update(i, { blocks: [...d.blocks, { start: d.blocks.at(-1)?.end ?? '13:00', end: '19:00' }] })} /> : null}
              </View>
            ) : null}
          </Card>
        ))}
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        <Button label="Save hours" loading={setHours.isPending} onPress={saveHours} />

        <Overline>Time off and blocked time</Overline>
        <Text variant="footnote" tone="secondary">Block a whole day off, or a few hours for lunch or a personal appointment. Clients can't book blocked time.</Text>
        <Card>
          <View style={{ gap: 10 }}>
            <DatePicker label="Date to block" value={offDate || null} min={ymdLocal(dayInZone(new Date(), zone))} onChange={setOffDate} />
            <Text variant="footnote" tone="secondary">{offDate ? `Blocking ${new Date(offDate + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}` : 'Pick a date above.'}</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><TextField label="From (optional)" value={offFrom} onChangeText={setOffFrom} placeholder="HH:MM" maxLength={5} /></View>
              <View style={{ flex: 1 }}><TextField label="To (optional)" value={offTo} onChangeText={setOffTo} placeholder="HH:MM" maxLength={5} /></View>
            </View>
            <TextField label="Label (optional)" value={offNote} onChangeText={setOffNote} maxLength={200} placeholder="Lunch, school pickup, vacation" />
            {offError ? <Banner tone="danger">{offError}</Banner> : null}
            <Button label="Block this time" variant="secondary" loading={addOff.isPending} onPress={saveOff} />
          </View>
        </Card>
        {(timeOff.data ?? []).map((o) => (
          <Card key={o.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <Text variant="callout" style={{ flex: 1 }}>{formatDay(o.startsAt, zone)} {formatTime(o.startsAt, zone)} to {formatDay(o.endsAt, zone) === formatDay(o.startsAt, zone) ? '' : `${formatDay(o.endsAt, zone)} `}{formatTime(o.endsAt, zone)}{o.note ? ` · ${o.note}` : ''}</Text>
              <Button label="Remove" variant="secondary" onPress={() => removeOff.mutate(o.id)} />
            </View>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
