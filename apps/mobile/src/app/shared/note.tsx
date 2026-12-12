import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { recordSectionKeys, sectionByKey, visitNoteSchema, type RecordSectionKey, type SectionData } from '@ofalltradzz/schemas';
import { useSaveNote } from '@/lib/use-record';
import { useSharedRecord } from '@/lib/use-sharing';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Header, Overline, PillButton } from '@/ui/record';
import { useTheme } from '@/ui/theme';

type Product = { name: string; detail: string };

/** Provider: write (or correct) a structured visit note in a shared section. */
export default function VisitNote() {
  const t = useTheme();
  const router = useRouter();
  const { grant, section, entry } = useLocalSearchParams<{ grant: string; section: string; entry?: string }>();
  const key = (recordSectionKeys as readonly string[]).includes(section) ? (section as RecordSectionKey) : 'hair';
  const shared = useSharedRecord(grant);
  const existing = entry ? shared.data?.find((e) => e.id === entry) : undefined;
  const d = (existing?.data ?? {}) as { service?: string; summary?: string; products?: { name: string; detail?: string }[]; formula?: string; next_visit_weeks?: number };
  const [service, setService] = useState(d.service ?? '');
  const [summary, setSummary] = useState(d.summary ?? '');
  const [products, setProducts] = useState<Product[]>(d.products?.map((p) => ({ name: p.name, detail: p.detail ?? '' })) ?? [{ name: '', detail: '' }]);
  const [formula, setFormula] = useState(d.formula ?? '');
  const [weeks, setWeeks] = useState(d.next_visit_weeks ? String(d.next_visit_weeks) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useSaveNote();

  async function submit() {
    const draft = {
      service, summary,
      products: products.filter((p) => p.name.trim()).map((p) => (p.detail.trim() ? { name: p.name, detail: p.detail } : { name: p.name })),
      formula: formula.trim() || undefined,
      next_visit_weeks: weeks.trim() ? Number(weeks) : undefined,
    };
    if (!draft.products.length) delete (draft as { products?: unknown }).products;
    const parsed = visitNoteSchema.safeParse(draft);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0])] ??= i.message;
      return setErrors(e);
    }
    setErrors({});
    await save.mutateAsync({ grantId: grant, section: key, data: parsed.data as unknown as SectionData, entryId: entry });
    router.back();
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
          <Header title={entry ? 'Correct note' : 'Visit note'} />
          <Text tone="secondary">Goes into the client's {sectionByKey[key].label} record as provider-entered. They can see and hide it, but not change it.</Text>
          <TextField label="Service" value={service} onChangeText={setService} error={errors.service} maxLength={120} placeholder="For example: Retwist" />
          <TextField label="What you did and noticed" value={summary} onChangeText={setSummary} error={errors.summary} maxLength={1000} multiline style={{ minHeight: 110, textAlignVertical: 'top', paddingTop: 12 }} />
          <Overline>Products</Overline>
          {products.map((p, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 3 }}><TextField label={`Product ${i + 1}`} value={p.name} maxLength={80} onChangeText={(v) => setProducts(products.map((x, j) => (j === i ? { ...x, name: v } : x)))} /></View>
              <View style={{ flex: 2 }}><TextField label="Amount or note" value={p.detail} maxLength={120} onChangeText={(v) => setProducts(products.map((x, j) => (j === i ? { ...x, detail: v } : x)))} /></View>
            </View>
          ))}
          {products.length < 10 ? <View style={{ flexDirection: 'row' }}><PillButton label="Add product" onPress={() => setProducts([...products, { name: '', detail: '' }])} /></View> : null}
          <TextField label="Formula (optional)" value={formula} onChangeText={setFormula} maxLength={300} placeholder="For example: 6N + 20 vol, 35 min" />
          <TextField label="Come back in (weeks)" value={weeks} onChangeText={setWeeks} error={errors.next_visit_weeks} keyboardType="number-pad" maxLength={2} />
          {save.isError ? <Banner tone="danger">We could not save the note. The client may have turned off access.</Banner> : null}
          <Button label="Save note" onPress={submit} loading={save.isPending} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
