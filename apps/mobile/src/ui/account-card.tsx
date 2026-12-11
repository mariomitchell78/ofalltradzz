import { router } from 'expo-router';
import { View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { backend, isDemo } from '@/lib/backend';
import { Banner, Button, Text } from './components';
import { useTheme } from './theme';

/** Who is signed in, a role switcher, and sign-out. Lets testers try both experiences. */
export function AccountCard({ current }: { current: 'client' | 'provider' }) {
  const t = useTheme();
  const { user } = useAuth();
  if (!user) return null;
  const other = current === 'client' ? 'provider' : 'client';
  const hasOther = user.roles.includes(other);

  async function switchRole() {
    if (!hasOther) await backend.selectRole(other);
    router.replace(other === 'provider' ? '/pro/today' : '/home');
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
      <Button variant="secondary" label="Sign out" onPress={() => backend.signOut().then(() => router.replace('/sign-in'))} />
    </View>
  );
}
