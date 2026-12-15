import { useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { appVersion, submitFeedback, testingErrorMessage } from '@/lib/testing';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Header } from '@/ui/record';
import { useTheme } from '@/ui/theme';

/** "Report a problem": a note plus the screen and app version, sent to the team. */
export default function Feedback() {
  const t = useTheme();
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [err, setErr] = useState<string | null>(null);

  async function send() {
    if (!note.trim()) return setErr('Write a few words about what happened.');
    setErr(null);
    setState('sending');
    try { await submitFeedback(note, from ?? null); setState('sent'); } catch (e) { setErr(testingErrorMessage(e)); setState('idle'); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Report a problem" />
        {state === 'sent' ? (
          <>
            <Banner tone="success">Thanks. It's been sent with the screen name and the app version.</Banner>
            <Button label="Done" onPress={() => router.back()} />
          </>
        ) : (
          <>
            <Text tone="secondary">What did you try, and what happened? Something missing, confusing or broken all helps.</Text>
            <TextField label="What happened" value={note} onChangeText={setNote} multiline maxLength={1000} />
            <Text variant="footnote" tone="secondary">Sent with: {from ? `screen ${from}, ` : ''}version {appVersion()}. Please don't include allergies or other private details.</Text>
            {err ? <Banner tone="danger">{err}</Banner> : null}
            <Button label="Send" loading={state === 'sending'} onPress={send} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
