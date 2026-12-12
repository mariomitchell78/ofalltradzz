import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { formatPrice, sectionByKey, serviceCategories, type RecordSectionKey } from '@ofalltradzz/schemas';
import { useDirectory } from '@/lib/use-booking';
import { Text, TextField } from '@/ui/components';
import { Chip } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/**
 * Find a provider: a plain directory of live profiles, filtered by specialty and
 * city. Sorted by name. No ranking or matching yet, and nothing is sponsored.
 */
export default function Discover() {
  const t = useTheme();
  const router = useRouter();
  const dir = useDirectory();
  const [specialty, setSpecialty] = useState<RecordSectionKey | null>(null);
  const [city, setCity] = useState('');
  const q = city.trim().toLowerCase();
  const list = (dir.data ?? [])
    .filter((p) => p.serviceCount > 0)
    .filter((p) => !specialty || p.specialties.includes(specialty))
    .filter((p) => !q || (p.city ?? '').toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Text variant="title1" accessibilityRole="header">Find a provider</Text>
        <TextField label="City" value={city} onChangeText={setCity} placeholder="Any city" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="All" selected={!specialty} onPress={() => setSpecialty(null)} />
          {serviceCategories.map((k) => <Chip key={k} label={sectionByKey[k].label} selected={specialty === k} onPress={() => setSpecialty(specialty === k ? null : k)} />)}
        </ScrollView>
        {dir.isLoading ? <Text tone="secondary">Loading providers…</Text> : null}
        {!dir.isLoading && list.length === 0 ? <Text tone="secondary">No providers match yet. Try another city or specialty, or invite your stylist from My Beauty.</Text> : null}
        {list.map((p) => (
          <Pressable key={p.userId} accessibilityRole="button" accessibilityLabel={`${p.name}${p.city ? `, ${p.city}` : ''}`} onPress={() => router.push({ pathname: '/provider/[id]', params: { id: p.userId } })}
            style={({ pressed }) => ({ padding: 16, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, opacity: pressed ? 0.85 : 1 })}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <Text variant="callout" style={{ fontFamily: fontFiles.bold, flex: 1 }}>{p.name}</Text>
              {p.verified ? <Text variant="footnote" style={{ color: t.colors.accent.fill, fontFamily: fontFiles.bold }}>Verified</Text> : null}
            </View>
            <Text variant="footnote" tone="secondary">
              {[p.city, p.region].filter(Boolean).join(', ') || 'Location not listed'} · {p.serviceCount} {p.serviceCount === 1 ? 'service' : 'services'}{p.minPriceCents != null ? ` · from ${formatPrice(p.minPriceCents).replace('From ', '')}` : ''}
            </Text>
            {p.specialties.length ? <Text variant="footnote" tone="secondary" style={{ marginTop: 4 }}>{p.specialties.map((k) => sectionByKey[k].label).join(' · ')}</Text> : null}
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
