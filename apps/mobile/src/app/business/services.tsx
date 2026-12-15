import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatServicePrice, formatServiceTime, parsePrice, sectionByKey, serviceCategories, serviceSchema, type RecordSectionKey } from '@ofalltradzz/schemas';
import type { Service } from '@/lib/booking';
import { useDeleteService, useSaveService, useServices } from '@/lib/use-booking';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Card, Chip, Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

type Form = { id?: string; name: string; description: string; category: RecordSectionKey | null; duration: string; buffer: string; price: string; priceMax: string; priceFrom: boolean; durationVaries: boolean; active: boolean; prep: string };
const empty: Form = { name: '', description: '', category: null, duration: '60', buffer: '0', price: '', priceMax: '', priceFrom: false, durationVaries: false, active: true, prep: '' };
const toForm = (s: Service): Form => ({
  id: s.id, name: s.name, description: s.description ?? '', prep: s.prepNote ?? '', category: s.category, duration: String(s.durationMinutes), buffer: String(s.bufferMinutes),
  price: s.priceCents == null ? '' : String(s.priceCents / 100), priceMax: s.priceMaxCents == null ? '' : String(s.priceMaxCents / 100), priceFrom: s.priceFrom, durationVaries: !!s.durationVaries, active: s.active,
});

/** Services a provider offers. Prices are displayed only; no payments in the pilot. */
export default function Services() {
  const t = useTheme();
  const services = useServices(undefined, true);
  const save = useSaveService();
  const del = useDeleteService();
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSave() {
    if (!form) return;
    setError(null);
    const price = parsePrice(form.price);
    if (price === undefined) return setError('Enter a price like 85 or 85.50, or leave it empty.');
    const priceMax = parsePrice(form.priceMax);
    if (priceMax === undefined) return setError('Enter the top of the range like 200, or leave it empty.');
    const parsed = serviceSchema.safeParse({
      name: form.name, description: form.description || undefined, category: form.category,
      durationMinutes: Number(form.duration), bufferMinutes: Number(form.buffer || 0), priceCents: price, priceFrom: form.priceFrom, priceMaxCents: priceMax, durationVaries: form.durationVaries,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the details.');
    try {
      const v = parsed.data;
      await save.mutateAsync({ id: form.id, name: v.name, description: v.description ?? null, category: v.category ?? null, durationMinutes: v.durationMinutes, bufferMinutes: v.bufferMinutes, priceCents: v.priceCents ?? null, priceFrom: v.priceFrom, priceMaxCents: v.priceMaxCents ?? null, durationVaries: v.durationVaries, active: form.active, prepNote: form.prep.trim() || null });
      setForm(null);
    } catch (e) {
      setError(`We could not save the service. (${(e as Error).message})`);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Services" />
        {form ? (
          <Card>
            <View style={{ gap: 12 }}>
              <Text variant="title3" style={{ fontFamily: fontFiles.display }}>{form.id ? 'Edit service' : 'New service'}</Text>
              <TextField label="Service name" value={form.name} onChangeText={(name) => setForm({ ...form, name })} maxLength={80} placeholder="e.g. Silk press" />
              <TextField label="Description (shown to clients)" value={form.description} onChangeText={(description) => setForm({ ...form, description })} maxLength={500} multiline placeholder="What is included, who it suits, anything to know before booking" />
              <TextField label="Before you come (optional)" value={form.prep} onChangeText={(prep) => setForm({ ...form, prep })} maxLength={300} multiline placeholder="e.g. Come with hair washed and fully dry." />
              <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>Category</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {serviceCategories.map((k) => <Chip key={k} label={sectionByKey[k].label} selected={form.category === k} onPress={() => setForm({ ...form, category: form.category === k ? null : k })} />)}
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}><TextField label="Minutes" value={form.duration} onChangeText={(duration) => setForm({ ...form, duration: duration.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={3} /></View>
                <View style={{ flex: 1 }}><TextField label="Buffer after" value={form.buffer} onChangeText={(buffer) => setForm({ ...form, buffer: buffer.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={3} /></View>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}><TextField label="Price ($)" value={form.price} onChangeText={(price) => setForm({ ...form, price })} keyboardType="decimal-pad" placeholder="Empty = on request" /></View>
                <View style={{ flex: 1 }}><TextField label="Up to ($, optional)" value={form.priceMax} onChangeText={(priceMax) => setForm({ ...form, priceMax })} keyboardType="decimal-pad" placeholder="For a range" /></View>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip label="Starting price" selected={form.priceFrom} onPress={() => setForm({ ...form, priceFrom: !form.priceFrom })} />
                <Chip label="Can run longer (2 hr+)" selected={form.durationVaries} onPress={() => setForm({ ...form, durationVaries: !form.durationVaries })} />
                <Chip label={form.active ? 'Offered' : 'Not offered'} selected={form.active} onPress={() => setForm({ ...form, active: !form.active })} />
              </View>
              {error ? <Banner tone="danger">{error}</Banner> : null}
              <Button label="Save service" loading={save.isPending} onPress={onSave} />
              <Button label="Cancel" variant="secondary" onPress={() => { setForm(null); setError(null); }} />
              {form.id ? <Button label="Delete service" variant="secondary" onPress={async () => { await del.mutateAsync(form.id!); setForm(null); }} /> : null}
            </View>
          </Card>
        ) : (
          <Button label="Add a service" onPress={() => setForm(empty)} />
        )}
        <Overline>Your services</Overline>
        {(services.data ?? []).length === 0 ? <Text tone="secondary">No services yet. Add what you offer so clients can book it.</Text> : null}
        {(services.data ?? []).map((s) => (
          <Card key={s.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{s.name}</Text>
                <Text variant="footnote" tone="secondary">{formatServicePrice(s)} · {formatServiceTime(s)}{s.active ? '' : ' · Not offered'}</Text>
                {s.description ? <Text variant="footnote" style={{ marginTop: 6 }}>{s.description}</Text> : <Text variant="footnote" tone="secondary" style={{ marginTop: 6 }}>No description yet. Tap Edit to tell clients what's included.</Text>}
              </View>
              <Button label="Edit" variant="secondary" onPress={() => setForm(toForm(s))} />
            </View>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
