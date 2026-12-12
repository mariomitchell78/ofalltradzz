import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { allergens, formulaSchema, formulaWarnings, productCategories, productCategoryLabel, productSchema, type Allergen, type ProductCategoryKey } from '@ofalltradzz/schemas';
import { toolsErrorMessage, type FormulaItem } from '@/lib/pro-tools';
import { useProviderClients } from '@/lib/use-invites';
import { useAddProduct, useFormulas, useProducts, useSaveFormula } from '@/lib/use-pro-tools';
import { useProviderGrants, useSharedRecord } from '@/lib/use-sharing';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Card, Chip, Header, Overline, PillButton } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/**
 * Formula editor. Products come from the shared catalog (or are typed by hand).
 * Warnings come only from allergies the client has shared with this provider.
 */
export default function FormulaEditor() {
  const t = useTheme();
  const router = useRouter();
  const { pc: pcId, appt, from } = useLocalSearchParams<{ pc: string; appt?: string; from?: string }>();
  const clients = useProviderClients();
  const pc = (clients.data ?? []).find((c) => c.id === pcId);
  const grants = useProviderGrants();
  const grant = (grants.data ?? []).find((g) => g.isActive && g.otherId === pc?.clientId && g.sections.includes('sensitivities'));
  const shared = useSharedRecord(grant?.id);
  const allergies = grant
    ? (shared.data ?? []).filter((e) => e.section === 'sensitivities').flatMap((e) => (Array.isArray((e.data as Record<string, unknown>).allergies) ? ((e.data as Record<string, unknown>).allergies as string[]) : []))
    : null;
  const past = useFormulas(pcId);
  const [items, setItems] = useState<FormulaItem[]>([]);
  const [minutes, setMinutes] = useState('');
  const [notes, setNotes] = useState('');
  const [q, setQ] = useState('');
  const [custom, setCustom] = useState('');
  const [adding, setAdding] = useState(false);
  const [np, setNp] = useState<{ brand: string; name: string; category: ProductCategoryKey; contains: Allergen[] }>({ brand: '', name: '', category: 'color', contains: [] });
  const [error, setError] = useState<string | null>(null);
  const products = useProducts(q);
  const addProduct = useAddProduct();
  const save = useSaveFormula();
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    if (seeded || !from || !past.data) return;
    const f = past.data.find((x) => x.id === from);
    if (f) {
      setItems(f.items.map((i) => ({ ...i })));
      setMinutes(f.processingMinutes != null ? String(f.processingMinutes) : '');
      setNotes(f.notes ?? '');
    }
    setSeeded(true);
  }, [from, past.data, seeded]);

  const warnings = formulaWarnings(items, allergies);
  const unchecked = items.filter((i) => !i.productId).length;
  const update = (i: number, patch: Partial<FormulaItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function submit() {
    setError(null);
    const m = minutes.trim() ? Number(minutes) : null;
    if (m != null && (!Number.isInteger(m) || m < 0 || m > 600)) return setError('Processing time is whole minutes, up to 600.');
    const parsed = formulaSchema.safeParse({ items: items.map((i) => ({ productId: i.productId ?? null, label: i.label, amount: i.amount?.trim() || undefined })), processingMinutes: m, notes: notes.trim() || undefined });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the formula.');
    try {
      await save.mutateAsync({ pcId: pcId!, appointmentId: appt ?? null, formula: { ...parsed.data, items: items.map((i) => ({ ...i, label: i.label.trim(), amount: i.amount?.trim() || undefined })) } });
      router.back();
    } catch (e) {
      setError(toolsErrorMessage(e));
    }
  }

  async function createProduct() {
    setError(null);
    const parsed = productSchema.safeParse(np);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the product.');
    try {
      const p = await addProduct.mutateAsync(parsed.data);
      setItems([...items, { productId: p.id, label: `${p.brand} ${p.name}`, contains: p.contains }]);
      setNp({ brand: '', name: '', category: 'color', contains: [] });
      setAdding(false);
    } catch (e) {
      setError(toolsErrorMessage(e));
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title={from ? 'Reuse formula' : 'New formula'} />
        <Text tone="secondary">{pc ? `For ${pc.name}. ` : ''}Formulas are your working notes. The client does not see them.</Text>
        {grant ? (
          allergies?.length ? <Banner tone="warning">{pc?.name ?? 'This client'} shared these allergies: {allergies.join(', ')}.</Banner>
          : shared.isLoading ? null : <Text variant="footnote" tone="secondary">{pc?.name ?? 'This client'} shared their sensitivities and listed no allergies.</Text>
        ) : <Text variant="footnote" tone="secondary">This client has not shared their sensitivities with you, so products can't be checked against their allergies.</Text>}
        {warnings.length ? (
          <Banner tone="danger">{warnings.map((w) => `${w.label} contains ${w.allergen}`).join('. ')}. Check with the client before using it.</Banner>
        ) : null}

        <Overline>Products</Overline>
        {items.length === 0 ? <Text tone="secondary">Add the products you used.</Text> : null}
        {items.map((it, i) => (
          <Card key={i}>
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Text variant="callout" style={{ flex: 1, fontFamily: fontFiles.bold }}>{it.label}</Text>
                <PillButton label="Remove" onPress={() => setItems(items.filter((_, j) => j !== i))} />
              </View>
              {it.contains?.length ? <Text variant="footnote" tone="secondary">Contains {it.contains.join(', ')}</Text> : !it.productId ? <Text variant="footnote" tone="secondary">Typed by hand, not checked for allergens</Text> : null}
              <TextField label="Amount" value={it.amount ?? ''} onChangeText={(v) => update(i, { amount: v })} maxLength={40} placeholder="30 g, 1:2, 20 vol" />
            </View>
          </Card>
        ))}

        <TextField label="Find a product" value={q} onChangeText={setQ} placeholder="Brand or name" autoCapitalize="none" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(products.data ?? []).slice(0, 12).map((p) => (
            <Chip key={p.id} label={`${p.brand} ${p.name}`} selected={items.some((i) => i.productId === p.id)}
              onPress={() => !items.some((i) => i.productId === p.id) && setItems([...items, { productId: p.id, label: `${p.brand} ${p.name}`, contains: p.contains }])} />
          ))}
        </View>
        {q.trim() && (products.data ?? []).length === 0 && !products.isLoading ? <Text variant="footnote" tone="secondary">Not in the catalog yet. Add it below.</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <PillButton label={adding ? 'Close new product' : 'Add a product to the catalog'} onPress={() => setAdding(!adding)} />
        </View>
        {adding ? (
          <Card>
            <View style={{ gap: 10 }}>
              <Text variant="footnote" tone="secondary">Products you add are shared with every provider, so others can find them too.</Text>
              <TextField label="Brand" value={np.brand} onChangeText={(v) => setNp({ ...np, brand: v })} maxLength={60} />
              <TextField label="Product name" value={np.name} onChangeText={(v) => setNp({ ...np, name: v })} maxLength={80} />
              <Text variant="footnote" tone="secondary">Category</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {productCategories.map((c) => <Chip key={c} label={productCategoryLabel[c]} selected={np.category === c} onPress={() => setNp({ ...np, category: c })} />)}
              </View>
              <Text variant="footnote" tone="secondary">Contains (used for allergy warnings)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {allergens.map((a) => <Chip key={a} tone="warning" label={a} selected={np.contains.includes(a)} onPress={() => setNp({ ...np, contains: np.contains.includes(a) ? np.contains.filter((x) => x !== a) : [...np.contains, a] })} />)}
              </View>
              <Button label="Add product" variant="secondary" loading={addProduct.isPending} onPress={createProduct} />
            </View>
          </Card>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><TextField label="Or type a product" value={custom} onChangeText={setCustom} maxLength={140} /></View>
          <PillButton label="Add" onPress={() => { if (custom.trim()) { setItems([...items, { label: custom.trim() }]); setCustom(''); } }} />
        </View>

        <Overline>Details</Overline>
        <TextField label="Processing time (minutes)" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" maxLength={3} />
        <TextField label="Notes" value={notes} onChangeText={setNotes} multiline maxLength={1000} placeholder="Placement, timing, what to change next time" />
        {unchecked && allergies?.length ? <Text variant="footnote" tone="secondary">{unchecked} typed product{unchecked === 1 ? ' is' : 's are'} not checked for allergens.</Text> : null}
        {error ? <Banner tone="danger">{error}</Banner> : null}
        <Button label="Save formula" loading={save.isPending} onPress={submit} />
      </ScrollView>
    </SafeAreaView>
  );
}
