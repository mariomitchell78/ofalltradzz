import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { sectionByKey } from '@ofalltradzz/schemas';
import { useAuth } from '@/lib/auth';
import { buildExport, deleteAccount, sharePdfExport, shareJsonExport } from '@/lib/privacy';
import { useAccessLog, useClientGrants, useRevoke } from '@/lib/use-sharing';
import { Banner, Button, Loading, Text, TextField } from '@/ui/components';
import { Card, Header, Overline, PillButton, formatWhen } from '@/ui/record';
import { grantSource } from '@/ui/sharing';
import { fontFiles, useTheme } from '@/ui/theme';

const actionLabel = { redeem: 'opened your code', share_booking: 'got your record with your booking', view_record: 'viewed your record', view_photos: 'viewed your progress photos', add_note: 'added a visit note', revoke: 'lost access (you turned it off)', revoke_visit_cancelled: 'lost access automatically (the visit was cancelled)', revoke_visit_declined: 'lost access automatically (the request was declined)', revoke_replaced: 'had an extra copy of a share closed' } as const;

/** Client privacy center: who has access, every access, revoke, export, delete. */
export default function Privacy() {
  const t = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const grants = useClientGrants();
  const log = useAccessLog();
  const revoke = useRevoke();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [showDelete, setShowDelete] = useState(false);
  if (!user || grants.isLoading || log.isLoading) return <Loading />;

  const active = (grants.data ?? []).filter((g) => g.isActive);
  const ended = (grants.data ?? []).filter((g) => !g.isActive);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setErr(null);
    try { await fn(); } catch { setErr(`We could not ${label}. Please try again.`); } finally { setBusy(null); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Privacy" />
        {err ? <Banner tone="danger">{err}</Banner> : null}

        <Overline>Who can see your record</Overline>
        {active.length === 0 ? <Text tone="secondary">No one. Your record is private until you share it.</Text> : null}
        {active.map((g) => (
          <Card key={g.id}>
            <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{g.otherName ?? 'Provider'}</Text>
            <Text variant="footnote" tone="secondary" style={{ marginTop: 2 }}>{grantSource(g)}</Text>
            <Text variant="footnote" tone="secondary">{g.sections.map((s) => sectionByKey[s].label).join(', ')}{g.includePhotos ? ' · with photos' : ''}</Text>
            <Text variant="footnote" tone="secondary">{g.expiresAt ? `Until ${formatWhen(g.expiresAt)}` : 'Until you turn it off'} · viewed {g.viewCount ?? 0} time{g.viewCount === 1 ? '' : 's'}{g.lastViewedAt ? `, last ${formatWhen(g.lastViewedAt)}` : ''}</Text>
            <View style={{ marginTop: 10, flexDirection: 'row' }}>
              <PillButton label={revoke.isPending && revoke.variables === g.id ? 'Turning off…' : 'Turn off access'} accessibilityLabel={`${revoke.isPending && revoke.variables === g.id ? 'Turning off…' : 'Turn off access'} for ${g.otherName ?? 'this provider'}, ${grantSource(g).replace("Shared", "shared")}`} onPress={() => revoke.mutate(g.id)} />
            </View>
          </Card>
        ))}
        {ended.length ? <Text variant="footnote" tone="secondary">{ended.length} earlier share{ended.length === 1 ? '' : 's'} ended.</Text> : null}

        <Overline>Access history</Overline>
        {(log.data ?? []).length === 0 ? <Text tone="secondary">No one has opened your record yet.</Text> : null}
        <View style={{ gap: 2 }}>
          {(log.data ?? []).slice(0, 50).map((l) => (
            <View key={l.id} style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: t.colors.border.subtle }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: l.action.startsWith('revoke') ? t.colors.text.tertiary : t.colors.accent.fill }} />
              <View style={{ flex: 1 }}>
                <Text variant="callout">{l.providerName ?? 'A provider'} {actionLabel[l.action]}</Text>
                <Text variant="footnote" tone="secondary">{formatWhen(l.at)}{l.sections.length ? ` · ${l.sections.map((s) => sectionByKey[s].label).join(', ')}` : ''}</Text>
              </View>
            </View>
          ))}
        </View>

        <Button label="Before and after requests" variant="secondary" onPress={() => router.push('/before-after')} />

        <Overline>Your data</Overline>
        <Card>
          <Text variant="callout">Download everything: every version of every entry, every share and the full access history.</Text>
          <View style={{ gap: 8, marginTop: 12 }}>
            <Button label="Export as PDF" variant="secondary" loading={busy === 'export the PDF'} onPress={() => run('export the PDF', async () => sharePdfExport(await buildExport(user)))} />
            <Button label="Export as JSON" variant="secondary" loading={busy === 'export the JSON'} onPress={() => run('export the JSON', async () => shareJsonExport(await buildExport(user)))} />
          </View>
        </Card>

        <Card>
          <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>Delete my account</Text>
          <Text variant="footnote" tone="secondary" style={{ marginTop: 4 }}>Deletes your record, history, photos, shares and access log for good. Providers lose access at once. Export first if you want a copy.</Text>
          {showDelete ? (
            <View style={{ gap: 10, marginTop: 12 }}>
              <TextField label='Type DELETE to confirm' value={confirmText} onChangeText={setConfirmText} autoCapitalize="characters" autoCorrect={false} />
              <Button label="Delete everything" disabled={confirmText.trim() !== 'DELETE'} loading={busy === 'delete your account'}
                onPress={() => run('delete your account', async () => { await deleteAccount(user); router.replace('/sign-in'); })} />
            </View>
          ) : (
            <View style={{ marginTop: 12, flexDirection: 'row' }}><PillButton label="Delete my account" onPress={() => setShowDelete(true)} /></View>
          )}
        </Card>
        <Text variant="footnote" tone="secondary">We never sell your beauty record. Our staff cannot open it without your permission.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
