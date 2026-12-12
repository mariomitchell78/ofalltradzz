import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { Href } from 'expo-router';
import { isDemo } from './backend';
import { growthApi } from './growth';

/**
 * Remote push. The server keeps an outbox and the `notify` function sends it through
 * Expo. Here we ask permission, get this phone's Expo push token and register it.
 * Expo Go on Android cannot receive remote pushes, so we say so instead of failing.
 */
export type PushState = 'enabled' | 'denied' | 'unsupported' | 'demo' | 'error';

export function pushSupportNote(): string | null {
  if (Platform.OS === 'web') return 'Notifications work in the phone app, not on the web.';
  if (isDemo) return 'Demo mode has no server, so nothing can be pushed to this phone. Your choices are still saved.';
  if (Platform.OS === 'android' && Constants.executionEnvironment === 'storeClient') return 'Expo Go on Android cannot receive push notifications. They will work in the store app. Your choices are still saved.';
  return null;
}

export async function enablePush(userId: string, ask: boolean): Promise<PushState> {
  if (Platform.OS === 'web') return 'unsupported';
  if (isDemo) return 'demo';
  if (Platform.OS === 'android' && Constants.executionEnvironment === 'storeClient') return 'unsupported';
  try {
    const N = await import('expo-notifications');
    let perm = await N.getPermissionsAsync();
    if (!perm.granted && ask) perm = await N.requestPermissionsAsync();
    if (!perm.granted) return 'denied';
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('default', { name: 'Default', importance: N.AndroidImportance.DEFAULT });
    }
    const projectId = (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ?? Constants.easConfig?.projectId;
    const { data } = await N.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await growthApi.registerPushToken(userId, data, Platform.OS === 'ios' ? 'ios' : 'android');
    if (ask) void growthApi.track(userId, 'push_enabled');
    return 'enabled';
  } catch {
    return 'error';
  }
}

/** Where a tapped notification should open. Data comes from our own triggers. */
export function hrefForNotification(data: Record<string, unknown> | undefined): Href | null {
  const type = data?.type;
  const id = typeof data?.id === 'string' ? data.id : null;
  if (type === 'appointment' && id) return { pathname: '/appointment/[id]', params: { id } };
  if (type === 'thread' && id) return { pathname: '/thread/[id]', params: { id } };
  if (type === 'book' && typeof data?.service === 'string' && typeof data?.provider === 'string') return { pathname: '/book', params: { service: data.service, provider: data.provider } };
  if (type === 'today') return '/pro/today';
  if (type === 'referrals') return '/business/referrals';
  return null;
}
