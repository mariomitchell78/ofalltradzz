import { Link } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { signUpSchema } from '@ofalltradzz/schemas';
import { supabase } from '@/lib/supabase';
import { Banner, Button, Screen, Text, TextField } from '@/ui/components';
import { useTheme } from '@/ui/theme';

export default function SignUp() {
  const t = useTheme();
  const [form, setForm] = useState({ displayName: '', email: '', password: '', acceptTerms: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function submit() {
    setFailure(null);
    const parsed = signUpSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      return setErrors(next);
    }
    setErrors({});
    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: { data: { display_name: parsed.data.displayName } },
    });
    setBusy(false);
    if (error && error.status !== 422) return setFailure('We could not create your account. Please try again.');
    setDone(true);
  }

  if (done) {
    return (
      <Screen>
        <Text variant="title1" accessibilityRole="header">Check your email</Text>
        <Text tone="secondary">Confirm your address, then sign in to finish setting up your record.</Text>
        <Link href="/sign-in"><Text tone="link">Back to sign in</Text></Link>
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Create your beauty record</Text>
      <Text tone="secondary">Free for clients. You choose who sees what.</Text>
      {failure && <Banner tone="danger">{failure}</Banner>}
      <TextField label="Your name" value={form.displayName} onChangeText={(v) => setForm({ ...form, displayName: v })} error={errors.displayName} autoComplete="given-name" />
      <TextField label="Email" value={form.email} onChangeText={(v) => setForm({ ...form, email: v })} error={errors.email} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <TextField label="Password (10+ characters)" value={form.password} onChangeText={(v) => setForm({ ...form, password: v })} error={errors.password} secureTextEntry autoComplete="new-password" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Switch
          value={form.acceptTerms}
          onValueChange={(v) => setForm({ ...form, acceptTerms: v })}
          accessibilityLabel="I agree to the Terms and Privacy Policy"
          trackColor={{ true: t.colors.accent.fill, false: t.colors.border.strong }}
        />
        <Text variant="callout" style={{ flex: 1 }}>I agree to the Terms and Privacy Policy</Text>
      </View>
      {errors.acceptTerms && <Text variant="footnote" tone="danger">{errors.acceptTerms}</Text>}
      <Button label="Create account" onPress={submit} loading={busy} />
      <Link href="/sign-in"><Text tone="link">Already have an account? Sign in</Text></Link>
    </Screen>
  );
}
