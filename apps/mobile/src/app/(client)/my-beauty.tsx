import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { formatFieldValue, recordCompleteness, recordSections, sectionByKey, type RecordSectionKey, type SectionData } from '@ofalltradzz/schemas';
import { useRecord } from '@/lib/use-record';
import { Banner, Button, Loading, Text } from '@/ui/components';
import { Card, Chip, Overline, PillButton, Tile, formatDate } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

const categories = recordSections.filter((s) => !s.flagged);

export default function MyBeauty() {
  const t = useTheme();
  const router = useRouter();
  const { data, isLoading, error } = useRecord();
  const [active, setActive] = useState<RecordSectionKey>('hair');
  if (isLoading) return <Loading />;

  const bySection = new Map((data ?? []).filter((e) => e.kind === 'profile').map((e) => [e.section, e]));
  const filled = Object.fromEntries([...bySection].map(([k, e]) => [k, e.data])) as Partial<Record<RecordSectionKey, SectionData>>;
  const { done, total, percent } = recordCompleteness(filled);
  const sens = bySection.get('sensitivities');
  const sensDef = sectionByKey.sensitivities;
  const sensText = sens ? sensDef.fields.map((f) => formatFieldValue(f, sens.data[f.key])).filter(Boolean).join(' · ') : null;
  const def = sectionByKey[active];
  const entry = bySection.get(active);
  const tiles = entry ? def.fields.filter((f) => f.key !== 'notes').map((f) => ({ f, v: formatFieldValue(f, entry.data[f.key]) })).filter((x) => x.v) : [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="title1" accessibilityRole="header">My Beauty</Text>
          <PillButton label="Privacy" onPress={() => router.push('/privacy')} />
        </View>
        <Text tone="secondary" accessibilityLabel={`Record ${percent} percent complete, ${done} of ${total} sections`}>Your record is {percent}% complete · {done} of {total} sections</Text>
        {error ? <Banner tone="danger">We could not load your record. Pull down or try again shortly.</Banner> : null}

        <Button label="Share my record" onPress={() => router.push('/share')} />

        <Card tone="warning">
          <Text variant="callout" style={{ color: t.colors.warning.text, fontFamily: fontFiles.bold }}>Sensitivities</Text>
          <Text variant="callout" style={{ marginTop: 4 }}>{sensText || 'Add allergies, tender areas and past reactions so every provider sees them first.'}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <PillButton label={sens ? 'Edit' : 'Add'} onPress={() => router.push({ pathname: '/record/[section]', params: { section: 'sensitivities' } })} />
            {sens ? <PillButton label="History" onPress={() => router.push({ pathname: '/record/history/[id]', params: { id: sens.id } })} /> : null}
          </View>
        </Card>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="tablist" accessibilityLabel="Record sections">
          {categories.map((s) => (
            <Chip key={s.key} label={bySection.has(s.key) ? `✓ ${s.label}` : s.label} selected={active === s.key} onPress={() => setActive(s.key)} />
          ))}
        </ScrollView>

        <View style={{ gap: 4 }}>
          <Text variant="title2" style={{ fontFamily: fontFiles.display }}>{def.label}</Text>
          <Text tone="secondary" variant="callout">{def.hint}</Text>
        </View>

        {entry ? (
          <>
            {tiles.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{tiles.map(({ f, v }) => <Tile key={f.key} label={f.label} value={v!} />)}</View> : null}
            {entry.data.notes ? (
              <Card>
                <Overline>Notes for your provider</Overline>
                <Text variant="callout">{String(entry.data.notes)}</Text>
              </Card>
            ) : null}
            <Text variant="footnote" tone="secondary">
              Updated {formatDate(entry.updatedAt)} · version {entry.version} · {entry.authorRole === 'client' ? 'entered by you' : 'entered by your provider'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><Button label="Edit" onPress={() => router.push({ pathname: '/record/[section]', params: { section: active } })} /></View>
              <View style={{ flex: 1 }}><Button label="History" variant="secondary" onPress={() => router.push({ pathname: '/record/history/[id]', params: { id: entry.id } })} /></View>
            </View>
          </>
        ) : (
          <Card>
            <Text variant="callout" tone="secondary">Nothing here yet. Add what you know; you can change it any time and every change is kept in your history.</Text>
            <View style={{ marginTop: 12 }}>
              <Button label={`Add ${def.label.toLowerCase()} details`} onPress={() => router.push({ pathname: '/record/[section]', params: { section: active } })} />
            </View>
          </Card>
        )}

        <Text variant="footnote" tone="secondary" style={{ marginTop: 8 }}>
          Only you can see your record. You choose what to share with a provider, and for how long.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
