import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { formatFieldValue, recordCompleteness, recordSections, sectionByKey, sectionIsFilled, type RecordSectionKey, type SectionData } from '@ofalltradzz/schemas';
import { useNoteAuthors, useRecord } from '@/lib/use-record';
import { VisitNoteCard } from '@/ui/visit-note';
import { useJourney } from '@/lib/use-journey';
import { angleLabel } from '@/lib/journey';
import { PhotoBox } from '@/ui/journey';
import { Banner, Button, Loading, Text } from '@/ui/components';
import { Card, Chip, Overline, PillButton, Tile, formatDate } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

const categories = recordSections.filter((s) => !s.flagged);

export default function MyBeauty() {
  const t = useTheme();
  const router = useRouter();
  const { data, isLoading, error } = useRecord();
  const journey = useJourney();
  const authors = useNoteAuthors();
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
  const entries = journey.data ?? [];
  const day = (e: (typeof entries)[number]) => formatDate(e.takenOn + 'T12:00:00').replace(/, \d{4}$/, '');
  const photoCount = entries.reduce((n, e) => n + e.photos.length, 0);
  const progressTiles = entries.length >= 3
    ? entries.slice(0, 3).reverse().map((e) => {
        const front = e.photos.find((p) => p.angle === 'front') ?? e.photos[0];
        return { key: e.id, uri: front?.uri, caption: `${day(e)}${e.lengthIn != null ? ` · ${e.lengthIn} in` : ''}` };
      })
    : entries.flatMap((e) => e.photos.map((p) => ({ key: `${e.id}-${p.angle}`, uri: p.uri, caption: `${day(e)} · ${angleLabel[p.angle]}` }))).slice(0, 3);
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

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button label="Share my record" onPress={() => router.push('/share')} /></View>
          <PillButton label="Invites" onPress={() => router.push('/invite')} />
        </View>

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
            <Chip key={s.key} label={sectionIsFilled(bySection.get(s.key)?.data) ? `✓ ${s.label}` : s.label} selected={active === s.key} onPress={() => setActive(s.key)} role="tab" />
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

        {(data ?? []).filter((e) => e.section === active && e.kind === 'note').length ? <Overline>Visit notes</Overline> : null}
        {(data ?? []).filter((e) => e.section === active && e.kind === 'note').map((n) => (
          <VisitNoteCard key={n.id} entry={n} author={n.authorId ? authors.data?.get(n.authorId) : null} />
        ))}

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
          <Overline>Progress</Overline>
          <PillButton label={photoCount ? `See all ${photoCount} ${photoCount === 1 ? 'photo' : 'photos'}` : 'Start'} onPress={() => router.push('/journey')} />
        </View>
        {/* Only real photos, no empty placeholders: with 3+ check-ins, the front photo of the latest three
            (oldest on the left); with fewer, every photo of the latest check-ins. One add tile while there is room. */}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {progressTiles.map((tile) => (
            <View key={tile.key} style={{ flex: 1, gap: 6, maxWidth: '33%' }}>
              <PhotoBox uri={tile.uri} label="Photo" />
              <Text variant="footnote" tone="secondary" numberOfLines={1}>{tile.caption}</Text>
            </View>
          ))}
          {progressTiles.length < 3 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={progressTiles.length ? 'Add a progress photo' : 'Add your first progress photo'} onPress={() => router.push('/journey/new')}
              style={({ pressed }) => ({ flex: progressTiles.length ? 1 : undefined, width: progressTiles.length ? undefined : '100%', maxWidth: progressTiles.length ? '33%' : undefined, height: 104, borderRadius: 14, backgroundColor: t.colors.accent.tint, alignItems: 'center', justifyContent: 'center', gap: 4, opacity: pressed ? 0.85 : 1 })}>
              <Text aria-hidden style={{ color: t.colors.accent.text, fontSize: 28, lineHeight: 30, fontFamily: fontFiles.bold }}>+</Text>
              <Text variant="footnote" style={{ color: t.colors.accent.text, fontFamily: fontFiles.bold }}>{progressTiles.length ? 'Add photo' : 'Add your first progress photo'}</Text>
            </Pressable>
          ) : null}
        </View>

        <Text variant="footnote" tone="secondary" style={{ marginTop: 8 }}>
          Only you can see your record. You choose what to share with a provider, and for how long.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
