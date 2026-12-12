import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { backend, isDemo } from '@/lib/backend';
import { Banner, Button, Text } from './components';
import { useTheme } from './theme';

/** Who is signed in, a role switcher, and sign-out. Lets testers try both experiences. */
export function AccountCard({ current }: { current: 'client' | 'provider' }) {
  const t = useTheme();
  const { user } = useAuth();
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const other = current === 'client' ? 'provider' : 'client';
  const hasOther = !!user?.roles.includes(other);

  // Adding a role refreshes the session; navigate once the new role shows up.
  useEffect(() => {
    if (waiting && hasOther) {
      setWaiting(false);
      router.replace(other === 'provider' ? '/pro/today' : '/home');
    }
  }, [waiting, hasOther, other]);

  if (!user) return null;

  async function switchRole() {
    setError(null);
    if (hasOther) return router.replace(other === 'provider' ? '/pro/today' : '/home');
    const message = await backend.selectRole(other);
    if (message) return setError(message);
    setWaiting(true);
  }

  return (
    <View style={{ gap: 12, padding: 16, borderRadius: t.radius.lg, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default }}>
      {isDemo && <Banner tone="info">Demo mode: nothing leaves this phone.</Banner>}
      <Text variant="callout" tone="secondary">Signed in as {user.displayName ?? user.email}</Text>
      <Button
        variant="secondary"
        label={other === 'provider' ? (hasOther ? 'Switch to provider view' : 'I also provide services') : (hasOther ? 'Switch to client view' : 'I also get services')}
        onPress={switchRole}
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Button variant="secondary" label="Sign out" onPress={() => backend.signOut().then(() => router.replace('/sign-in'))} />
    </View>
  );
}
