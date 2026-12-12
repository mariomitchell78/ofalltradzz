import { View } from 'react-native';
import { sectionByKey } from '@ofalltradzz/schemas';
import type { RecordEntry } from '@/lib/record';
import { Text } from './components';
import { Card, formatDate } from './record';
import { fontFiles, useTheme } from './theme';

type NoteData = { service?: string; summary?: string; products?: { name: string; detail?: string }[]; formula?: string; next_visit_weeks?: number };

/** A provider's visit note, as both the client and the provider see it. */
export function VisitNoteCard({ entry, author, showSection = false, footer }: { entry: RecordEntry; author?: string | null; showSection?: boolean; footer?: React.ReactNode }) {
  const t = useTheme();
  const d = entry.data as NoteData;
  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: t.colors.accent.fill }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{d.service ?? 'Visit'} <Text variant="callout" tone="secondary">· {formatDate(entry.updatedAt)}</Text></Text>
          <Text variant="footnote" tone="secondary">{author ?? 'Your provider'}{showSection ? ` · ${sectionByKey[entry.section].label}` : ''} · provider-entered{entry.version > 1 ? ' · corrected' : ''}</Text>
          {d.summary ? <Text variant="callout" style={{ marginTop: 6 }}>{d.summary}</Text> : null}
          {d.products?.length ? <Text variant="footnote" tone="secondary" style={{ marginTop: 6 }}>Products: {d.products.map((p) => (p.detail ? `${p.name} (${p.detail})` : p.name)).join(', ')}</Text> : null}
          {d.formula ? <Text variant="footnote" tone="secondary">Formula: {d.formula}</Text> : null}
          {d.next_visit_weeks ? <Text variant="footnote" style={{ color: t.colors.accent.text, marginTop: 4 }}>Come back in {d.next_visit_weeks} week{d.next_visit_weeks === 1 ? '' : 's'}</Text> : null}
        </View>
      </View>
      {footer}
    </Card>
  );
}
