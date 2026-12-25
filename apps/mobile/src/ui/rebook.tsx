import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { addWeeksYmd, dayInZone, timeZoneAbbr } from '@ofalltradzz/schemas';
import { bookingApi, type Appointment } from '@/lib/booking';
import { messagingApi, messagingErrorMessage } from '@/lib/messaging';
import { useAuth } from '@/lib/auth';
import { useClientExtras, useSaveClientExtras } from '@/lib/use-pro-tools';
import { Banner, Button, Text } from './components';
import { Card, Chip, Overline } from './record';
import { formatDay, formatTime } from './booking';
import { formatYmd, parseYmd } from './pro';

/** Open times as a short message, so a client can reply with one. */
export function openTimesMessage(serviceName: string, slots: { start: string }[], timeZone: string): string {
  if (!slots.length) return `Time for your next ${serviceName}. I don't have open times that week yet, reply and we'll find one.`;
  const lines = slots.map((s) => `• ${formatDay(s.start, timeZone)} at ${formatTime(s.start, timeZone)} ${timeZoneAbbr(s.start, timeZone)}`).join('\n');
  return `Time for your next ${serviceName}. I have these open:\n${lines}\nReply with the one you want, or book in the app.`;
}

/** After a completed visit: set when the client should come back, then book or send open times. */
export function RebookCard({ a }: { a: Appointment }) {
  const router = useRouter();
  const { user } = useAuth();
  const extras = useClientExtras();
  const save = useSaveClientExtras();
  const due = a.providerClientId ? extras.data?.[a.providerClientId]?.rebookDueOn ?? null : null;
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  if (!a.providerClientId) return null;

  const set = async (w: number) => {
    setMsg(null);
    try {
      await save.mutateAsync({ pcId: a.providerClientId!, patch: { rebookDueOn: addWeeksYmd(dayInZone(a.startsAt, a.timezone), w) } });
    } catch (e) {
      setMsg({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not save.' });
    }
  };
  const sendTimes = async () => {
    if (!a.clientId || !a.serviceId || !due || !user) return;
    setSending(true);
    setMsg(null);
    try {
      const today = dayInZone(new Date(), a.timezone);
      const from = parseYmd(due) < today ? today : parseYmd(due);
      const slots = (await bookingApi.slots(a.serviceId, from, 7)).filter((_, i, all) => i === 0 || new Date(all[i]!.start).getTime() - new Date(all[i - 1]!.start).getTime() >= 3 * 3600_000).slice(0, 3);
      const conv = await messagingApi.open(user.id, a.clientId, 'provider');
      await messagingApi.send(user.id, conv, { body: openTimesMessage(a.serviceName, slots, a.timezone) });
      router.push({ pathname: '/thread/[id]', params: { id: conv } });
    } catch (e) {
      setMsg({ tone: 'danger', text: messagingErrorMessage(e) });
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <Overline>Next visit</Overline>
      <Card>
        <View style={{ gap: 10 }}>
          <Text>{due ? `Due back ${formatYmd(due)}.` : 'When should they come back?'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[2, 4, 6, 8, 12].map((w) => <Chip key={w} label={`${w} wks`} selected={due === addWeeksYmd(dayInZone(a.startsAt, a.timezone), w)} onPress={() => set(w)} />)}
          </View>
          {due ? (
            <>
              <Button label="Book their next visit" onPress={() => router.push({ pathname: '/new-appointment', params: { pc: a.providerClientId!, date: due } })} />
              {a.clientId && a.serviceId ? <Button label="Message them open times" variant="secondary" loading={sending} onPress={sendTimes} /> : null}
            </>
          ) : null}
          {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        </View>
      </Card>
    </View>
  );
}
