import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { signInSchema } from '@ofalltradzz/schemas';
import { backend, isDemo } from '@/lib/backend';
import { isQaBuild } from '@/lib/build-info';
import { appVersion } from '@/lib/testing';
import { socialAuth } from '@/lib/supabase';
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
    const message = await backend.signIn(parsed.data.email, parsed.data.password);
    setBusy(false);
    if (message) setError(message);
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
      {isDemo && <Banner tone="info">Demo mode: no server is connected. Any email and password work, and everything stays on this phone.</Banner>}
      {error && <Banner tone="danger">{error}</Banner>}
      <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
      <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" />
      <Button label="Sign in" onPress={submit} loading={busy} />
      {!isDemo && socialAuth.apple && <Button label="Continue with Apple" variant="secondary" onPress={() => social(signInWithApple)} />}
      {!isDemo && socialAuth.google && <Button label="Continue with Google" variant="secondary" onPress={() => social(signInWithGoogle)} />}
      <View style={{ gap: 12, marginTop: 8 }}>
        <Link href="/sign-up"><Text tone="link">New here? Create your record</Text></Link>
        <Link href="/recover"><Text tone="link">Forgot password?</Text></Link>
      </View>
      {isQaBuild ? <Text variant="footnote" tone="secondary">Test environment. Version {appVersion()}</Text> : null}
    </Screen>
  );
}
