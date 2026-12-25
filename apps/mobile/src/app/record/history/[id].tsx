import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatFieldValue, sectionByKey } from '@ofalltradzz/schemas';
import { useEntryHistory, useRecord } from '@/lib/use-record';
import { EmptyState, Loading, Text } from '@/ui/components';
import { Card, Header, formatDate } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/** Every saved version of one entry, newest first. History is append-only. */
export default function EntryHistory() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const record = useRecord();
  const entry = record.data?.find((e) => e.id === id);
  const history = useEntryHistory(entry?.id);
  const data = history.data;
  const failed = record.isError ? record : history.isError ? history : null;
  if (!failed && (record.isPending || (entry && history.isPending))) return <Loading />;
  if (failed || !entry || !data?.length) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen, padding: 20 }}>
        <Header title="History" />
        {failed ? (
          <EmptyState title="We could not load this history" body="Check your connection and try again." action={{ label: 'Try again', onPress: () => void failed.refetch() }} />
        ) : (
          <EmptyState title="This history isn't available" body="It isn't part of your record. It may have been removed, or it belongs to another account." action={{ label: 'Go to My beauty', onPress: () => router.replace('/my-beauty') }} />
        )}
      </SafeAreaView>
    );
  }
  const def = sectionByKey[entry.section];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
        <Header title={`${def.label} history`} />
        {data.map((v, i) => {
          const prev = data[i + 1];
          const lines = def.fields.map((f) => {
            const now = formatFieldValue(f, v.data[f.key]);
            const before = prev ? formatFieldValue(f, prev.data[f.key]) : null;
            return { f, now, changed: !!prev && now !== before, before };
          }).filter((l) => l.now || l.changed);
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
