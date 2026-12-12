import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { formatPrice, parsePrice, revenueBuckets, revenueEntrySchema, revenueKindLabel, revenueKinds, type RevenueKindKey } from '@ofalltradzz/schemas';
import { toolsErrorMessage } from '@/lib/pro-tools';
import { useAppointments } from '@/lib/use-booking';
import { useRevenue, useRevenueActions } from '@/lib/use-pro-tools';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Card, Chip, Header, Overline, PillButton } from '@/ui/record';
import { DatePicker, StatCard, formatYmd, ymdLocal } from '@/ui/pro';
import { fontFiles, useTheme } from '@/ui/theme';

const money = (c: number) => formatPrice(c);

/**
 * Estimated earnings. Completed visits count at the price listed when they were
 * booked; tips and cash are what the provider records. No money moves in the app.
 */
export default function Revenue() {
  const t = useTheme();
  const params = useLocalSearchParams<{ add?: string; appt?: string }>();
  const [bucket, setBucket] = useState<'week' | 'month'>('week');
  const count = bucket === 'week' ? 8 : 6;
  const since = ymdLocal(new Date(Date.now() - (bucket === 'week' ? 8 * 7 : 6 * 31) * 86_400_000));
  const appts = useAppointments('provider');
  const entries = useRevenue(since);
  const { add, remove } = useRevenueActions();
  const [kind, setKind] = useState<RevenueKindKey>(params.add === 'tip' ? 'tip' : 'cash');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(ymdLocal(new Date()));
  const [note, setNote] = useState('');
  const [showForm, setShowForm] = useState(!!params.add);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const stat = (appts.data ?? []).map((a) => ({ clientKey: a.providerClientId ?? a.clientId ?? a.id, startsAt: a.startsAt, endsAt: a.endsAt, status: a.status, priceCents: a.priceCents }));
  const buckets = revenueBuckets(stat, entries.data ?? [], bucket, count);
  const current = buckets.at(-1)!;
  const prev = buckets.at(-2);
  const max = Math.max(1, ...buckets.map((b) => b.total));
  const unpriced = buckets.reduce((n, b) => n + b.unpriced, 0);

  async function submit() {
    setMsg(null);
    const cents = parsePrice(amount);
    const parsed = revenueEntrySchema.safeParse({ kind, amountCents: cents ?? undefined, occurredOn: date, note: note.trim() || undefined });
    if (!parsed.success) return setMsg({ tone: 'danger', text: parsed.error.issues[0]?.message ?? 'Check the amount.' });
    try {
      await add.mutateAsync({ ...parsed.data, appointmentId: params.appt ?? null });
      setAmount(''); setNote('');
      setMsg({ tone: 'success', text: `${revenueKindLabel[kind]} of ${money(parsed.data.amountCents)} recorded.` });
    } catch (e) {
      setMsg({ tone: 'danger', text: toolsErrorMessage(e) });
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Earnings" />
        <Banner tone="info">This is an estimate from your listed prices and what you record. OFALLTRADZZ does not take payments yet.</Banner>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="Weekly" selected={bucket === 'week'} onPress={() => setBucket('week')} />
          <Chip label="Monthly" selected={bucket === 'month'} onPress={() => setBucket('month')} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <StatCard label={bucket === 'week' ? 'This week' : 'This month'} value={money(current.total)} hint={prev ? `${money(prev.total)} the ${bucket} before` : undefined} accent />
          <StatCard label="Completed visits" value={String(current.visits)} hint={current.unpriced ? `${current.unpriced} with no listed price` : undefined} />
          <StatCard label="Services" value={money(current.services)} />
          <StatCard label="Tips" value={money(current.tips)} />
        </View>

        <Overline>{bucket === 'week' ? 'Last 8 weeks' : 'Last 6 months'}</Overline>
        <Card>
          <View style={{ gap: 8 }} accessibilityLabel="Earnings by period">
            {buckets.map((b) => (
              <View key={b.label} accessible accessibilityLabel={`${b.label}: ${money(b.total)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text variant="footnote" tone="secondary" style={{ width: 72 }}>{b.label}</Text>
                <View style={{ flex: 1, height: 14, borderRadius: 7, backgroundColor: t.colors.surface[3], overflow: 'hidden' }}>
                  <View style={{ width: `${(b.total / max) * 100}%`, height: '100%', backgroundColor: t.colors.accent.fill }} />
                </View>
                <Text variant="footnote" style={{ width: 72, textAlign: 'right', fontFamily: fontFiles.bold }}>{money(b.total)}</Text>
              </View>
            ))}
          </View>
        </Card>
        {unpriced ? <Text variant="footnote" tone="secondary">{unpriced} completed visit{unpriced === 1 ? ' has' : 's have'} no listed price and {unpriced === 1 ? 'is' : 'are'} not in the totals. Add prices in Services.</Text> : null}

        <Overline>Tips, cash and product sales</Overline>
        {!showForm ? <Button label="Record an amount" variant="secondary" onPress={() => setShowForm(true)} /> : (
          <Card>
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {revenueKinds.map((k) => <Chip key={k} label={revenueKindLabel[k]} selected={kind === k} onPress={() => setKind(k)} />)}
              </View>
              <TextField label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="$20" maxLength={10} />
              <Text variant="footnote" tone="secondary">Date: {formatYmd(date)}</Text>
              <DatePicker label="Date" value={date} max={ymdLocal(new Date())} onChange={setDate} />
              <TextField label="Note (optional)" value={note} onChangeText={setNote} maxLength={200} />
              {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
              <Button label="Save" loading={add.isPending} onPress={submit} />
            </View>
          </Card>
        )}
        {(entries.data ?? []).map((e) => (
          <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ flex: 1 }}>{formatYmd(e.occurredOn)} · {revenueKindLabel[e.kind]} · {money(e.amountCents)}{e.note ? ` · ${e.note}` : ''}</Text>
            <PillButton label="Delete" onPress={() => remove.mutate(e.id)} />
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
