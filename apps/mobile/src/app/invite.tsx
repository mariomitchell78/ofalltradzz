import { useState } from 'react';
import { Platform, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { inviteMessage } from '@/lib/invites';
import { formatCode, normalizeCode } from '@/lib/sharing';
import { useAcceptInvite, useConnections, useCreateInvite } from '@/lib/use-invites';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Card, Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/**
 * Invites. Clients: enter a claim code from a provider, or invite their stylist.
 * Providers (?as=provider): enter a bring-your-stylist code from a client.
 */
export default function Invite() {
  const t = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const { as } = useLocalSearchParams<{ as?: string }>();
  const role = as === 'provider' ? 'provider' : 'client';
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const accept = useAcceptInvite();
  const create = useCreateInvite();
  const connections = useConnections();

  async function onAccept() {
    setMsg(null);
    try {
      const r = await accept.mutateAsync({ code, as: role });
      if (!r) return setMsg({ tone: 'danger', text: 'That code did not work. It may have expired or been used.' });
      setCode('');
      setMsg({ tone: 'success', text: r.kind === 'claim' ? `You're connected with ${r.inviterName ?? 'your provider'}. Your record stays private until you share it.` : `${r.inviterName ?? 'Your client'} is now on your client list. They share their record with you by code at the visit.` });
    } catch (e) {
      setMsg({ tone: 'danger', text: String((e as Error).message).includes('sign in as') ? String((e as Error).message).replace(/^./, (c) => c.toUpperCase()) + '.' : 'We could not accept that code. Please try again.' });
    }
  }

  async function inviteStylist() {
    const r = await create.mutateAsync({ kind: 'stylist' });
    if (Platform.OS !== 'web') await Share.share({ message: inviteMessage('stylist', user?.displayName ?? 'Your client', r.code) });
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Invites" />
        <Overline>{role === 'client' ? 'I have an invite code' : 'Enter a client\'s invite code'}</Overline>
        <TextField label="Invite code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} placeholder="XXXXX-XXXXX" maxLength={14} />
        <Button label="Accept invite" disabled={normalizeCode(code).length !== 10} loading={accept.isPending} onPress={onAccept} />
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}

        {role === 'client' ? (
          <>
            <Overline>Bring your stylist</Overline>
            <Card>
              <Text variant="callout">Invite the person who does your hair, nails or skin. They get a code to add you to their client list. Your record stays private until you share it.</Text>
              <View style={{ marginTop: 12 }}><Button label="Invite my stylist" variant="secondary" loading={create.isPending} onPress={inviteStylist} /></View>
              {create.data ? <Text variant="title3" selectable style={{ marginTop: 12, textAlign: 'center', fontFamily: fontFiles.display, letterSpacing: 2 }}>{formatCode(create.data.code)}</Text> : null}
              {create.data ? <Text variant="footnote" tone="secondary" style={{ textAlign: 'center' }}>Works once, for 30 days</Text> : null}
            </Card>
            {(connections.data ?? []).length ? <Overline>Providers who have you on their list</Overline> : null}
            {(connections.data ?? []).map((c) => (
              <Card key={c.providerId}>
                <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{c.providerName ?? 'Provider'}</Text>
                <Text variant="footnote" tone="secondary">They can see your name only. Share your record by code when you visit.</Text>
                <View style={{ marginTop: 10, flexDirection: 'row' }}><Button label="Share my record" variant="secondary" onPress={() => router.push('/share')} /></View>
              </Card>
            ))}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
