import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { formatFieldValue, sectionByKey } from '@ofalltradzz/schemas';
import { useProviderGrants, useSharedRecord } from '@/lib/use-sharing';
import { useSharedJourney } from '@/lib/use-journey';
import { JourneyCard } from '@/ui/journey';
import { Banner, Loading, Text } from '@/ui/components';
import { Card, Header, Overline, Tile, formatDate, formatWhen } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/** Provider: the sections a client shared, read-only. Each open is logged for the client. */
export default function SharedRecord() {
  const t = useTheme();
  const { grant } = useLocalSearchParams<{ grant: string }>();
  const grants = useProviderGrants();
  const g = grants.data?.find((x) => x.id === grant);
  const { data, isLoading, error } = useSharedRecord(grant);
  const journey = useSharedJourney(grant, !!g?.includePhotos && !!data);
  if (isLoading || grants.isLoading) return <Loading />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Header title={g?.otherName ?? 'Client record'} />
        {error ? (
          <Banner tone="danger">This record is no longer shared with you. Ask your client to share it again.</Banner>
        ) : (
          <>
            {g ? <Text variant="footnote" tone="secondary">Shared {formatWhen(g.startsAt)} · {g.expiresAt ? `until ${formatWhen(g.expiresAt)}` : 'until they turn it off'}</Text> : null}
            {g?.sections.map((key) => {
              const def = sectionByKey[key];
              const entry = data?.find((e) => e.section === key && e.kind === 'profile');
              const warning = def.flagged;
              const values = entry ? def.fields.map((f) => ({ f, v: formatFieldValue(f, entry.data[f.key]) })).filter((x) => x.v) : [];
              return (
                <Card key={key} tone={warning ? 'warning' : 'default'}>
                  <Text variant="callout" style={{ fontFamily: fontFiles.bold, color: warning ? t.colors.warning.text : undefined }}>{def.label}</Text>
                  {values.length === 0 ? <Text variant="callout" tone="secondary" style={{ marginTop: 4 }}>Nothing recorded yet.</Text> : null}
                  {warning ? (
                    <Text variant="callout" style={{ marginTop: 4 }}>{values.map((x) => x.v).join(' · ')}</Text>
                  ) : (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                      {values.filter((x) => x.f.key !== 'notes').map(({ f, v }) => <Tile key={f.key} label={f.label} value={v!} />)}
                    </View>
                  )}
                  {!warning && entry?.data.notes ? (
                    <View style={{ marginTop: 10 }}><Overline>Client notes</Overline><Text variant="callout">{String(entry.data.notes)}</Text></View>
                  ) : null}
                  {entry ? <Text variant="footnote" tone="secondary" style={{ marginTop: 8 }}>{entry.authorRole === 'client' ? 'Client-entered' : 'Provider-entered'} · updated {formatDate(entry.updatedAt)}</Text> : null}
                </Card>
              );
            })}
            {g?.includePhotos ? (
              <>
                <Overline>Progress photos</Overline>
                {(journey.data ?? []).length === 0 ? <Text tone="secondary">{journey.isLoading ? 'Loading photos…' : 'No progress photos yet.'}</Text> : null}
                {(journey.data ?? []).map((e, i, all) => <JourneyCard key={e.id} e={e} prevLength={all[i + 1]?.lengthIn} />)}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
