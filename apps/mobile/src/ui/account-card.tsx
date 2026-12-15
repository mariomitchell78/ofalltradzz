import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { backend, isDemo } from '@/lib/backend';
import { useAnalyticsOptOut, useSetAnalyticsOptOut, useSuspension } from '@/lib/use-growth';
import { appVersion, useTestingEnabled } from '@/lib/testing';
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
  const suspension = useSuspension();
  const testing = useTestingEnabled();
  const optOut = useAnalyticsOptOut();
  const setOptOut = useSetAnalyticsOptOut();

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
      {suspension.data ? <Banner tone="danger">Your account is suspended: {suspension.data.reason}. You can still see, export or delete your own data. Contact support to appeal.</Banner> : null}
      {isDemo && <Banner tone="info">Demo mode: nothing leaves this phone.</Banner>}
      <Text variant="callout" tone="secondary">Signed in as {user.displayName ?? user.email}</Text>
      <Button
        variant="secondary"
        label={other === 'provider' ? (hasOther ? 'Switch to provider view' : 'I also provide services') : (hasOther ? 'Switch to client view' : 'I also get services')}
        onPress={switchRole}
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {testing.data ? <Button label="Open the test tour" onPress={() => router.push('/test-tour')} /> : null}
      <Button variant="secondary" label="Notifications" onPress={() => router.push('/notifications')} />
      {current === 'client' ? <Button variant="secondary" label="Take the quick survey" onPress={() => router.push('/survey')} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text variant="callout">Share usage stats</Text>
          <Text variant="footnote" tone="secondary">Which screens are used, counted by us only. Never your record, names or messages.</Text>
        </View>
        <Switch value={optOut.data === false} disabled={optOut.isLoading || setOptOut.isPending} accessibilityLabel="Share usage stats"
          onValueChange={(on) => setOptOut.mutate(!on)} trackColor={{ true: t.colors.accent.fill, false: t.colors.border.strong }} />
      </View>
      <Button variant="secondary" label="Report a problem" onPress={() => router.push({ pathname: '/feedback', params: { from: current === 'client' ? '/home' : '/pro/studio' } })} />
      <Button variant="secondary" label="Sign out" onPress={() => backend.signOut().then(() => router.replace('/sign-in'))} />
      <Text variant="footnote" tone="secondary" style={{ textAlign: 'center' }}>Version {appVersion()}</Text>
    </View>
  );
}
