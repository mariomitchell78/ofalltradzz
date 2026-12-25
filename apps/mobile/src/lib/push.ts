import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { isDemo } from './backend';
import { growthApi } from './growth';

export { hrefForNotification } from './notification-href';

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

/** Can this phone get pushes from our server at all? */
const reachable = () => Platform.OS !== 'web' && !isDemo && !(Platform.OS === 'android' && Constants.executionEnvironment === 'storeClient');

async function pushToken(): Promise<string> {
  const N = await import('expo-notifications');
  const projectId = (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ?? Constants.easConfig?.projectId;
  return (await N.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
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
    await growthApi.registerPushToken(userId, await pushToken(), Platform.OS === 'ios' ? 'ios' : 'android');
    if (ask) void growthApi.track(userId, 'push_enabled');
    return 'enabled';
  } catch {
    return 'error';
  }
}

/**
 * Call before signing out: this phone stops getting that person's alerts. Never blocks signing
 * out, so it gives up after 4 seconds without a connection.
 */
export async function disablePush(): Promise<void> {
  if (!reachable()) return;
  const forget = async () => {
    const N = await import('expo-notifications');
    if ((await N.getPermissionsAsync()).granted) await growthApi.removePushToken(await pushToken());
  };
  await Promise.race([forget().catch(() => undefined), new Promise((r) => setTimeout(r, 4000))]);
}
