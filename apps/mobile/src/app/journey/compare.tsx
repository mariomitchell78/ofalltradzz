import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { angleLabel, angles, type Angle } from '@/lib/journey';
import { useJourney } from '@/lib/use-journey';
import { Loading, Text } from '@/ui/components';
import { PhotoBox } from '@/ui/journey';
import { Chip, Header, Overline, formatDate } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/** Side-by-side comparison of two journey entries at one angle. */
export default function Compare() {
  const t = useTheme();
  const { data, isLoading } = useJourney();
  const list = data ?? [];
  const [angle, setAngle] = useState<Angle>('front');
  const [beforeId, setBeforeId] = useState<string | null>(null);
  const [afterId, setAfterId] = useState<string | null>(null);
  if (isLoading) return <Loading />;
  const after = list.find((e) => e.id === afterId) ?? list[0];
  const before = list.find((e) => e.id === beforeId) ?? list[list.length - 1];
  const delta = before?.lengthIn != null && after?.lengthIn != null ? Math.round((after.lengthIn - before.lengthIn) * 10) / 10 : null;
  const label = (iso: string) => formatDate(iso + 'T12:00:00');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Header title="Compare" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {angles.map((a) => <Chip key={a} label={angleLabel[a]} selected={angle === a} onPress={() => setAngle(a)} />)}
        </View>
        {before && after ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {[before, after].map((e, i) => (
              <View key={i} style={{ flex: 1, gap: 6 }}>
                <PhotoBox uri={e.photos.find((p) => p.angle === angle)?.uri} label="No photo" size={240} />
                <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{i === 0 ? 'Before' : 'After'} · {label(e.takenOn)}</Text>
                {e.lengthIn != null ? <Text variant="footnote" tone="secondary">{e.lengthIn} in</Text> : null}
              </View>
            ))}
          </View>
        ) : null}
        {delta != null ? <Text variant="title3" style={{ color: delta >= 0 ? t.colors.accent.text : t.colors.text.primary, fontFamily: fontFiles.display }}>{delta >= 0 ? '+' : ''}{delta} in between these dates</Text> : null}
        <Overline>Before</Overline>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {list.map((e) => <Chip key={e.id} label={label(e.takenOn)} selected={before?.id === e.id} onPress={() => setBeforeId(e.id)} />)}
        </View>
        <Overline>After</Overline>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {list.map((e) => <Chip key={e.id} label={label(e.takenOn)} selected={after?.id === e.id} onPress={() => setAfterId(e.id)} />)}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
