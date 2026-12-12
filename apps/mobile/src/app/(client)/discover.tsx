import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { formatPrice, sectionByKey, serviceCategories, type RecordSectionKey } from '@ofalltradzz/schemas';
import { useDirectory } from '@/lib/use-booking';
import { useRecord } from '@/lib/use-record';
import { usePortfolio, useRatings } from '@/lib/use-reputation';
import { PhotoTile, RatingLine } from '@/ui/reputation';
import { Text, TextField } from '@/ui/components';
import { Chip } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/**
 * Find a provider: live profiles filtered by specialty and city. "Sorted by fit" means
 * providers whose specialties match the sections in your record come first, then rating,
 * then name. Nothing is sponsored or paid for placement.
 */
export default function Discover() {
  const t = useTheme();
  const router = useRouter();
  const dir = useDirectory();
  const [specialty, setSpecialty] = useState<RecordSectionKey | null>(null);
  const [city, setCity] = useState('');
  const record = useRecord();
  const ids = useMemo(() => (dir.data ?? []).map((p) => p.userId), [dir.data]);
  const ratings = useRatings(ids);
  const photos = usePortfolio(ids);
  const mySections = new Set((record.data ?? []).filter((e) => e.kind === 'profile').map((e) => e.section));
  const fit = (keys: RecordSectionKey[]) => keys.filter((k) => mySections.has(k)).length;
  const q = city.trim().toLowerCase();
  const list = (dir.data ?? [])
    .filter((p) => p.serviceCount > 0)
    .filter((p) => !specialty || p.specialties.includes(specialty))
    .filter((p) => !q || (p.city ?? '').toLowerCase().includes(q))
    .sort((a, b) => fit(b.specialties) - fit(a.specialties)
      || (ratings.data?.[b.userId]?.average ?? 0) - (ratings.data?.[a.userId]?.average ?? 0)
      || a.name.localeCompare(b.name));
  const cover = (id: string) => (photos.data ?? []).find((ph) => ph.providerId === id);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Text variant="title1" accessibilityRole="header">Find a provider</Text>
        <TextField label="City" value={city} onChangeText={setCity} placeholder="Any city" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="All" selected={!specialty} onPress={() => setSpecialty(null)} />
          {serviceCategories.map((k) => <Chip key={k} label={sectionByKey[k].label} selected={specialty === k} onPress={() => setSpecialty(specialty === k ? null : k)} />)}
        </ScrollView>
        {mySections.size ? <Text variant="footnote" tone="secondary">Sorted by fit with your record, then rating.</Text> : null}
        {dir.isLoading ? <Text tone="secondary">Loading providers…</Text> : null}
        {!dir.isLoading && list.length === 0 ? <Text tone="secondary">No providers match yet. Try another city or specialty, or invite your stylist from My Beauty.</Text> : null}
        {list.map((p) => (
          <Pressable key={p.userId} accessibilityRole="button" accessibilityLabel={`${p.name}${p.city ? `, ${p.city}` : ''}`} onPress={() => router.push({ pathname: '/provider/[id]', params: { id: p.userId } })}
            style={({ pressed }) => ({ padding: 16, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, opacity: pressed ? 0.85 : 1 })}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {cover(p.userId) ? <PhotoTile item={cover(p.userId)!} size={64} /> : (
                <View style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: t.colors.accent.tint, alignItems: 'center', justifyContent: 'center' }}>
                  <Text variant="title3" style={{ color: t.colors.accent.text }}>{initials(p.name)}</Text>
                </View>
              )}
              <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <Text variant="callout" style={{ fontFamily: fontFiles.bold, flex: 1 }}>{p.name}</Text>
                {p.verified ? <Text variant="footnote" style={{ color: t.colors.accent.fill, fontFamily: fontFiles.bold }}>Verified</Text> : null}
              </View>
              <Text variant="footnote" tone="secondary">
                {[p.city, p.region].filter(Boolean).join(', ') || 'Location not listed'} · {p.serviceCount} {p.serviceCount === 1 ? 'service' : 'services'}{p.minPriceCents != null ? ` · from ${formatPrice(p.minPriceCents).replace('From ', '')}` : ''}
              </Text>
              {p.specialties.length ? <Text variant="footnote" tone="secondary" style={{ marginTop: 4 }}>{p.specialties.map((k) => sectionByKey[k].label).join(' · ')}</Text> : null}
                <RatingLine rating={ratings.data?.[p.userId]} />
                {fit(p.specialties) ? <Text variant="footnote" style={{ color: t.colors.accent.text }}>Matches your record</Text> : null}
              </View>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function initials(name: string) {
  return name.replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
}
