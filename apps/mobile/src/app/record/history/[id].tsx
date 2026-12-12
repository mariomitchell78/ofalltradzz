import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { formatFieldValue, sectionByKey } from '@ofalltradzz/schemas';
import { useEntryHistory, useRecord } from '@/lib/use-record';
import { Loading, Text } from '@/ui/components';
import { Card, Header, formatDate } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/** Every saved version of one entry, newest first. History is append-only. */
export default function EntryHistory() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: entries } = useRecord();
  const { data, isLoading } = useEntryHistory(id);
  const entry = entries?.find((e) => e.id === id);
  if (isLoading) return <Loading />;
  const def = entry ? sectionByKey[entry.section] : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
        <Header title={def ? `${def.label} history` : 'History'} />
        {(data ?? []).map((v, i) => {
          const prev = data?.[i + 1];
          const lines = def
            ? def.fields.map((f) => {
                const now = formatFieldValue(f, v.data[f.key]);
                const before = prev ? formatFieldValue(f, prev.data[f.key]) : null;
                return { f, now, changed: !!prev && now !== before, before };
              }).filter((l) => l.now || l.changed)
            : [];
          return (
            <Card key={v.version}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>Version {v.version}{i === 0 ? ' · current' : ''}</Text>
                <Text variant="footnote" tone="secondary">{formatDate(v.createdAt)}</Text>
              </View>
              <Text variant="footnote" tone="secondary" style={{ marginTop: 2 }}>{v.authorRole === 'client' ? 'Entered by you' : 'Entered by your provider'}{v.note ? ` · ${v.note}` : ''}</Text>
              <View style={{ marginTop: 10, gap: 4 }}>
                {lines.map(({ f, now, changed, before }) => (
                  <Text key={f.key} variant="callout" style={changed ? { color: t.colors.accent.text } : undefined}>
                    {f.label}: {now ?? 'removed'}{changed && before ? `  (was ${before})` : ''}
                  </Text>
                ))}
              </View>
            </Card>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
