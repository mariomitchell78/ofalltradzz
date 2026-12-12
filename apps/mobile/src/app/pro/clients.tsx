import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { sectionByKey } from '@ofalltradzz/schemas';
import { useProviderGrants } from '@/lib/use-sharing';
import { Button, Loading, Text } from '@/ui/components';
import { formatDate, formatWhen } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

export default function Clients() {
  const t = useTheme();
  const router = useRouter();
  const { data, isLoading } = useProviderGrants();
  if (isLoading) return <Loading />;
  const list = data ?? [];
  const activeList = list.filter((g) => g.isActive);
  const past = list.filter((g) => !g.isActive);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Text variant="title1" accessibilityRole="header">Clients</Text>
        <Button label="Scan a client's code" onPress={() => router.push('/scan')} />
        {list.length === 0 ? (
          <Text tone="secondary">When a client shares their record with you, they appear here. Import and invites arrive in a later update.</Text>
        ) : null}
        {activeList.length ? <Text variant="overline" tone="secondary">Shared with you now</Text> : null}
        {activeList.map((g) => (
          <Pressable key={g.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/shared/[grant]', params: { grant: g.id } })}
            style={({ pressed }) => ({ padding: 16, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, opacity: pressed ? 0.85 : 1 })}>
            <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{g.otherName ?? 'Client'}</Text>
            <Text variant="footnote" tone="secondary" style={{ marginTop: 2 }}>{g.sections.map((s) => sectionByKey[s].label).join(', ')}</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <Pill text="Record shared" tone="accent" />
              {g.sections.includes('sensitivities') ? <Pill text="Sensitivities" tone="warning" /> : null}
              <Pill text={g.expiresAt ? `Until ${formatWhen(g.expiresAt)}` : 'Until revoked'} tone="muted" />
            </View>
          </Pressable>
        ))}
        {past.length ? <Text variant="overline" tone="secondary" style={{ marginTop: 8 }}>Ended</Text> : null}
        {past.map((g) => (
          <View key={g.id} style={{ padding: 14, borderRadius: 16, borderWidth: 1, borderColor: t.colors.border.subtle }}>
            <Text variant="callout">{g.otherName ?? 'Client'}</Text>
            <Text variant="footnote" tone="secondary">{g.revokedAt ? `Turned off by the client ${formatDate(g.revokedAt)}` : `Expired ${g.expiresAt ? formatWhen(g.expiresAt) : ''}`}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function Pill({ text, tone }: { text: string; tone: 'accent' | 'warning' | 'muted' }) {
  const t = useTheme();
  const c = tone === 'accent' ? { bg: t.colors.accent.tint, fg: t.colors.accent.text } : tone === 'warning' ? { bg: t.colors.warning.fill, fg: t.colors.warning.text } : { bg: t.colors.surface[4], fg: t.colors.text.secondary };
  return <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: c.bg }}><Text variant="caption" style={{ color: c.fg, fontFamily: fontFiles.bold }}>{text}</Text></View>;
}
