import { router, useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useAuth } from '@/lib/auth';
import { growthApi } from '@/lib/growth';
import { enablePush, hrefForNotification } from '@/lib/push';
import { setErrorScreen } from '@/lib/errors';

/**
 * App-wide side effects, mounted once in the root layout:
 * - first-party analytics: app opens and screen views by route template (never ids),
 *   skipped entirely for people who opted out (the server checks too);
 * - refreshes this phone's push token when permission was already given;
 * - opens the right screen when someone taps a notification.
 */
export function AppEffects() {
  const { user } = useAuth();
  const segments = useSegments();
  const screen = '/' + segments.filter((s) => !s.startsWith('(')).join('/');
  const opened = useRef<string | null>(null);

  useEffect(() => {
    if (!user || opened.current === user.id) return;
    opened.current = user.id;
    void growthApi.track(user.id, 'app_open', { role: user.roles.includes('provider') ? 'provider' : 'client' });
    void enablePush(user.id, false);
  }, [user]);

  useEffect(() => {
    setErrorScreen(screen);
    if (user) void growthApi.track(user.id, 'screen_view', { screen });
  }, [user, screen]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let sub: { remove(): void } | undefined;
    void import('expo-notifications').then((N) => {
      N.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
      sub = N.addNotificationResponseReceivedListener((r) => {
        const href = hrefForNotification(r.notification.request.content.data as Record<string, unknown>);
        if (href) router.push(href);
      });
    }).catch(() => undefined);
    return () => sub?.remove();
  }, []);

  return null;
}
