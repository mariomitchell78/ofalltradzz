import { useState } from 'react';
import { Image, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { beforeAfterErrorMessage, useBeforeAfter, useBeforeAfterActions } from '@/lib/before-after';
import { useAuth } from '@/lib/auth';
import { Banner, Button, EmptyState, Loading, Text } from '@/ui/components';
import { Header } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/** The client's side: say yes or no to a provider showing your before and after. */
export default function MyBeforeAfter() {
  const t = useTheme();
  const { user } = useAuth();
  const list = useBeforeAfter();
  const { decide } = useBeforeAfterActions();
  const [err, setErr] = useState<string | null>(null);
  if (list.isLoading) return <Loading />;
  const mine = (list.data ?? []).filter((r) => r.clientId === user?.id && r.status !== 'declined');
  const act = (id: string, approve: boolean) => void decide.mutateAsync({ id, approve }).catch((e) => setErr(beforeAfterErrorMessage(e)));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Header title="Before and after" />
        <Text tone="secondary">Providers need your OK to show photos of you. You can change your mind later, and it comes down from their portfolio.</Text>
        {err ? <Banner tone="danger">{err}</Banner> : null}
        {mine.length === 0 ? <EmptyState title="No requests" body="When a provider asks to show your before and after, it appears here." /> : null}
        {mine.map((r) => (
          <View key={r.id} style={{ padding: 14, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, gap: 10 }}>
            <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{r.providerName} asks to show this</Text>
            {r.beforeUri && r.afterUri ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[['Before', r.beforeUri], ['After', r.afterUri]].map(([label, uri]) => (
                  <View key={label} style={{ flex: 1, gap: 4 }}>
                    <Image source={{ uri }} accessibilityLabel={`${label} photo`} style={{ width: '100%', height: 160, borderRadius: 12 }} resizeMode="cover" />
                    <Text variant="footnote" tone="secondary" style={{ textAlign: 'center' }}>{label}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {r.caption ? <Text>{r.caption}</Text> : null}
            {r.status === 'pending' ? (
              <>
                <Button label="Yes, they can show it" loading={decide.isPending} onPress={() => act(r.id, true)} />
                <Button label="No thanks" variant="secondary" onPress={() => act(r.id, false)} />
              </>
            ) : r.status === 'approved' ? (
              <>
                <Text variant="footnote" style={{ color: t.colors.accent.text }}>You said yes.</Text>
                <Button label="Withdraw my OK" variant="secondary" onPress={() => act(r.id, false)} />
              </>
            ) : <Text variant="footnote" tone="secondary">You withdrew your OK. It is off their portfolio.</Text>}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
