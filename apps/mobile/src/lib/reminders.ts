import { Platform } from 'react-native';

/**
 * Local reminder before a suggested visit. Scheduled on the phone only (no push server),
 * so it works in demo mode and in Expo Go. Loaded lazily so the module is only touched
 * when someone asks for a reminder.
 */
export async function scheduleVisitReminder(due: Date, service: string): Promise<'scheduled' | 'denied' | 'past' | 'unsupported'> {
  if (Platform.OS === 'web') return 'unsupported';
  const N = await import('expo-notifications');
  const perm = await N.requestPermissionsAsync();
  if (!perm.granted) return 'denied';
  const at = new Date(due.getTime() - 3 * 86400_000);
  at.setHours(10, 0, 0, 0);
  const when = at.getTime() > Date.now() ? at : new Date(due.setHours(10, 0, 0, 0));
  if (when.getTime() <= Date.now()) return 'past';
  await N.scheduleNotificationAsync({
    content: { title: 'Time to book', body: `Your ${service.toLowerCase()} is due around ${due.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}.` },
    trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: when },
  });
  return 'scheduled';
}
