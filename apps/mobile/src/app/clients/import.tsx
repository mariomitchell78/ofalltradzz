import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { parseClientCsv, type ParsedCsv } from '@ofalltradzz/schemas';
import { useImportClients } from '@/lib/use-invites';
import { Banner, Button, Text } from '@/ui/components';
import { Card, Header } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/** Provider: import a client list from CSV. The file is read on the phone; only confirmed rows are saved. */
export default function ImportClients() {
  const t = useTheme();
  const router = useRouter();
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [done, setDone] = useState<{ inserted: number; skipped: number } | null>(null);
  const imp = useImportClients();

  async function pick() {
    setDone(null);
    const res = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    if ((a.size ?? 0) > 2_000_000) return setParsed({ rows: [], skipped: 0, error: 'That file is over 2 MB. Export only name, email and phone.' });
    const text = Platform.OS === 'web' && a.file ? await a.file.text() : await new File(a.uri).text();
    setFileName(a.name);
    setParsed(parseClientCsv(text));
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Header title="Import clients" />
        <Text tone="secondary">Export your client list as CSV from Square, your phone contacts or a spreadsheet. We read name, email and phone. Nothing is shared with your clients until you invite them.</Text>
        <Button label={parsed ? 'Choose another file' : 'Choose a CSV file'} variant={parsed ? 'secondary' : 'primary'} onPress={pick} />
        {parsed?.error ? <Banner tone="danger">{parsed.error}</Banner> : null}
        {parsed && !parsed.error ? (
          <>
            <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{fileName}: {parsed.rows.length} client{parsed.rows.length === 1 ? '' : 's'} found{parsed.skipped ? `, ${parsed.skipped} row${parsed.skipped === 1 ? '' : 's'} skipped (no name or a bad email)` : ''}</Text>
            <Card>
              {parsed.rows.slice(0, 20).map((r, i) => (
                <View key={i} style={{ paddingVertical: 6, borderBottomWidth: i < Math.min(parsed.rows.length, 20) - 1 ? 1 : 0, borderBottomColor: t.colors.border.subtle }}>
                  <Text variant="callout">{r.name}</Text>
                  <Text variant="footnote" tone="secondary">{[r.email, r.phone].filter(Boolean).join(' · ') || 'No contact details'}</Text>
                </View>
              ))}
              {parsed.rows.length > 20 ? <Text variant="footnote" tone="secondary" style={{ marginTop: 6 }}>and {parsed.rows.length - 20} more</Text> : null}
            </Card>
            {done ? (
              <Banner tone="success">Imported {done.inserted}. {done.skipped ? `${done.skipped} already on your list.` : ''}</Banner>
            ) : (
              <Button label={`Import ${parsed.rows.length} client${parsed.rows.length === 1 ? '' : 's'}`} disabled={!parsed.rows.length} loading={imp.isPending} onPress={async () => setDone(await imp.mutateAsync(parsed.rows))} />
            )}
            {imp.isError ? <Banner tone="danger">We could not import. Please try again.</Banner> : null}
            {done ? <Button label="Done" variant="secondary" onPress={() => router.back()} /> : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
