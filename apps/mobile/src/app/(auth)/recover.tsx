import { useState } from 'react';
import { recoverSchema } from '@ofalltradzz/schemas';
import { supabase } from '@/lib/supabase';
import { Banner, Button, Screen, Text, TextField } from '@/ui/components';

export default function Recover() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const parsed = recoverSchema.safeParse({ email });
    if (!parsed.success) return setError('Enter a valid email address');
    await supabase.auth.resetPasswordForEmail(parsed.data.email);
    setSent(true);
  }

  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Reset your password</Text>
      {sent ? <Banner tone="success">If that email has an account, a reset link is on its way.</Banner> : (
        <>
          <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" error={error ?? undefined} />
          <Button label="Send reset link" onPress={submit} />
        </>
      )}
    </Screen>
  );
}
