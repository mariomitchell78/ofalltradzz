import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { backend } from '@/lib/backend';
import { Banner, Button, Screen, Text } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const choices = [
  { role: 'client', title: 'I get beauty services', body: 'Keep your record, track progress, share it at the chair.' },
  { role: 'provider', title: 'I provide beauty services', body: 'See what clients share, keep notes, fill your chair.' },
] as const;

export default function Onboarding() {
  const t = useTheme();
  const { user, home } = useAuth();
  const [role, setRole] = useState<'client' | 'provider'>('client');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => {
      setWaiting(false);
      setBusy(false);
      setError('Your choice was saved, but the app did not pick it up. Close and reopen the app, or sign out and back in.');
    }, 10000);
    return () => clearTimeout(t);
  }, [waiting]);
  if (!user) return <Redirect href="/sign-in" />;
  // Leave as soon as the signed-in person has a role.
  if (home !== 'onboarding') return <Redirect href="/" />;

  async function submit() {
    setBusy(true);
    setError(null);
    let message: string | null;
    try {
      message = await backend.selectRole(role);
    } catch (e) {
      message = `We could not save that. Please try again. (${e instanceof Error ? e.message : String(e)})`;
    }
    if (message) {
      setBusy(false);
      return setError(message);
    }
    // Stay busy until the auth state shows the role, then the redirect above runs.
    setWaiting(true);
  }

  return (
    <Screen>
      <Text variant="caption" tone="secondary">Step 1 of 3</Text>
      <Text variant="title1" accessibilityRole="header">How will you use OFALLTRADZZ?</Text>
      <Text tone="secondary">You can add the other role later.</Text>
      {error && <Banner tone="danger">{error}</Banner>}
      <View accessibilityRole="radiogroup" style={{ gap: 12 }}>
        {choices.map((c) => {
          const selected = role === c.role;
          return (
            <Pressable
              key={c.role}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => setRole(c.role)}
              style={{ padding: 16, borderRadius: t.radius.lg, borderWidth: 1, borderColor: selected ? t.colors.accent.fill : t.colors.border.default, backgroundColor: selected ? t.colors.accent.tint : t.colors.surface[2], gap: 4 }}
            >
              <Text variant="title3">{c.title}</Text>
              <Text variant="callout" tone="secondary">{c.body}</Text>
            </Pressable>
          );
        })}
      </View>
      <Button label="Continue" onPress={submit} loading={busy} />
    </Screen>
  );
}
