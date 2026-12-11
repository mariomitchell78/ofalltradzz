import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Banner, Button, Screen, Text } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const choices = [
  { role: 'client', title: 'I get beauty services', body: 'Keep your record, track progress, share it at the chair.' },
  { role: 'provider', title: 'I provide beauty services', body: 'See what clients share, keep notes, fill your chair.' },
] as const;

export default function Onboarding() {
  const t = useTheme();
  const { session } = useAuth();
  const [role, setRole] = useState<'client' | 'provider'>('client');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!session) return <Redirect href="/sign-in" />;

  async function submit() {
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.rpc('select_role', { p_role: role });
    if (!e) await supabase.auth.refreshSession(); // picks up the new role claim
    setBusy(false);
    if (e) return setError('We could not save that. Please try again.');
    router.replace('/');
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
