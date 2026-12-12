import { Pressable, View } from 'react-native';
import { router, useSegments } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTestingEnabled } from '@/lib/testing';
import { Text } from './components';
import { fontFiles, useTheme } from './theme';

/**
 * Test version only: a small floating bar above the tabs to jump between the client
 * and provider sides, open the test tour, or report a problem from any screen.
 */
export function TestBar({ side }: { side: 'client' | 'provider' }) {
  const t = useTheme();
  const { user } = useAuth();
  const enabled = useTestingEnabled();
  const segments = useSegments();
  if (!enabled.data || !user) return null;
  const screen = '/' + segments.filter((s) => !s.startsWith('(')).join('/');
  const canSwitch = side === 'client' ? user.roles.includes('provider') : user.roles.includes('client');
  const pill = (label: string, onPress: () => void, a11y: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} hitSlop={6}
      style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 12, borderRadius: 18, justifyContent: 'center', backgroundColor: pressed ? t.colors.surface[3] : t.colors.surface[2], borderWidth: 1, borderColor: t.colors.accent.fill })}>
      <Text variant="footnote" style={{ color: t.colors.accent.text, fontFamily: fontFiles.bold }}>{label}</Text>
    </Pressable>
  );
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', right: 12, bottom: 76, flexDirection: 'row', gap: 6 }}>
      {canSwitch ? pill(side === 'client' ? 'Provider view' : 'Client view', () => router.replace(side === 'client' ? '/pro/today' : '/home'), side === 'client' ? 'Switch to the provider view' : 'Switch to the client view') : null}
      {pill('Tests', () => router.push('/test-tour'), 'Open the test tour')}
      {pill('Report', () => router.push({ pathname: '/feedback', params: { from: screen } }), 'Report a problem with this screen')}
    </View>
  );
}
