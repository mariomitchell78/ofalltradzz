import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { signInSchema } from '@ofalltradzz/schemas';
import { isSupabaseConfigured, socialAuth, supabase } from '@/lib/supabase';
import { signInWithApple, signInWithGoogle } from '@/lib/social';
import { Banner, Button, Screen, Text, TextField } from '@/ui/components';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check your details.');
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithPassword(parsed.data);
    setBusy(false);
    if (e) setError('That email and password did not match. Try again or reset your password.');
  }

  async function social(fn: () => Promise<string | null>) {
    setError(null);
    const message = await fn();
    if (message) setError(message);
  }

  return (
    <Screen>
      <Text variant="overline" tone="link">OFALLTRADZZ</Text>
      <Text variant="title1" accessibilityRole="header">Welcome back</Text>
      {!isSupabaseConfigured && <Banner tone="warning">Sign-in is not configured. Set EXPO_PUBLIC_SUPABASE_URL and the publishable key.</Banner>}
      {error && <Banner tone="danger">{error}</Banner>}
      <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" />
      <Button label="Sign in" onPress={submit} loading={busy} />
      {socialAuth.apple && <Button label="Continue with Apple" variant="secondary" onPress={() => social(signInWithApple)} />}
      {socialAuth.google && <Button label="Continue with Google" variant="secondary" onPress={() => social(signInWithGoogle)} />}
      <View style={{ gap: 12, marginTop: 8 }}>
        <Link href="/sign-up"><Text tone="link">New here? Create your record</Text></Link>
        <Link href="/recover"><Text tone="link">Forgot password?</Text></Link>
      </View>
    </Screen>
  );
}
