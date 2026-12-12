import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNoteAuthors, useRecord } from '@/lib/use-record';
import { Loading, Text } from '@/ui/components';
import { VisitNoteCard } from '@/ui/visit-note';
import { useTheme } from '@/ui/theme';

/** Visit history from provider notes. Booking arrives with the marketplace in Phase 3. */
export default function Visits() {
  const t = useTheme();
  const { data, isLoading } = useRecord();
  const authors = useNoteAuthors();
  if (isLoading) return <Loading />;
  const notes = (data ?? []).filter((e) => e.kind === 'note');
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
        <Text variant="title1" accessibilityRole="header">Visits</Text>
        <Text variant="overline" tone="secondary">Visit history</Text>
        {notes.length === 0 ? <Text tone="secondary">When a provider you share with adds a visit note, it shows up here and in your record.</Text> : null}
        {notes.map((n) => <VisitNoteCard key={n.id} entry={n} author={n.authorId ? authors.data?.get(n.authorId) : null} showSection />)}
        <Text variant="footnote" tone="secondary">Booking with providers arrives in a later update.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
