import { useState } from 'react';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import type { AppUser } from '@/lib/backend';
import { deleteAccount, isStaffAccountError } from '@/lib/privacy';
import { Banner, Button, Text, TextField } from './components';
import { Card, PillButton } from './record';
import { fontFiles } from './theme';

/** Delete the account, after typing DELETE. Says what goes, what stays, and what happens to visits. */
export function DeleteAccountCard({ user }: { user: AppUser }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const provides = user.roles.includes('provider');

  async function remove() {
    setBusy(true);
    setErr(null);
    try {
      await deleteAccount(user);
      router.replace('/sign-in');
    } catch (e) {
      setErr(isStaffAccountError(e) ? 'Staff accounts are removed by an admin.' : 'We could not finish deleting your account. Please try again. Visits may already be cancelled.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>Delete my account</Text>
      <View style={{ gap: 6, marginTop: 4 }}>
        <Text variant="footnote" tone="secondary">Deletes your record, history, photos, messages, shares and access log for good. Providers lose access at once. Export first if you want a copy.</Text>
        {provides ? <Text variant="footnote" tone="secondary">It also deletes your business: profile, services, portfolio, client list, formulas and visits. Visit notes you wrote stay in your clients' records, without your name.</Text> : null}
        <Text variant="footnote" tone="secondary">Upcoming visits are cancelled and the other person is told. Past visits stay in a provider's calendar without your name or notes. A provider who added your contact details themselves keeps them.</Text>
      </View>
      {err ? <View style={{ marginTop: 12 }}><Banner tone="danger">{err}</Banner></View> : null}
      {open ? (
        <View style={{ gap: 10, marginTop: 12 }}>
          <TextField label="Type DELETE to confirm" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} />
          <Button label="Delete everything" disabled={typed.trim() !== 'DELETE'} loading={busy} onPress={() => void remove()} />
        </View>
      ) : (
        <View style={{ marginTop: 12, flexDirection: 'row' }}><PillButton label="Delete my account" onPress={() => setOpen(true)} /></View>
      )}
    </Card>
  );
}
