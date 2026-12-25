import { Platform } from 'react-native';
import { visitReminderTimes } from '@ofalltradzz/schemas';
import { isDemo } from './backend';
import { growthApi } from './growth';
import { enablePush } from './push';
import { formatTime, zoneNote } from './when';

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

export type ReminderState = 'scheduled' | 'denied' | 'past' | 'unsupported' | 'off' | 'error';

/**
 * Reminders for a booked visit: the evening before (6 PM at the business) and two hours before.
 * The server sends them, so they follow a visit that is moved or cancelled. All this phone has to do
 * is allow notifications. Demo mode has no server, so there the phone keeps them itself.
 */
export async function turnOnVisitReminders(userId: string, startsAt: Date, timeZone: string, title: string, withWhom: string): Promise<ReminderState> {
  if (isDemo) return scheduleDemoReminders(startsAt, timeZone, title, withWhom);
  if (!visitReminderTimes(startsAt, timeZone).length) return 'past';
  const push = await enablePush(userId, true);
  if (push !== 'enabled') return push === 'denied' || push === 'error' ? push : 'unsupported';
  return (await growthApi.prefs(userId)).booking ? 'scheduled' : 'off';
}

async function scheduleDemoReminders(startsAt: Date, timeZone: string, title: string, withWhom: string): Promise<'scheduled' | 'denied' | 'past' | 'unsupported'> {
  if (Platform.OS === 'web') return 'unsupported';
  const N = await import('expo-notifications');
  const perm = await N.requestPermissionsAsync();
  if (!perm.granted) return 'denied';
  const time = `${formatTime(startsAt, timeZone)}${zoneNote(startsAt, timeZone)}`;
  const body = {
    evening: `Tomorrow at ${time}: ${title} with ${withWhom}.`,
    soon: `In 2 hours: ${title} with ${withWhom}. Open the app to check in with your record.`,
  };
  const times = visitReminderTimes(startsAt, timeZone);
  if (!times.length) return 'past';
  for (const x of times) {
    await N.scheduleNotificationAsync({ content: { title: 'Upcoming appointment', body: body[x.kind] }, trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: x.at } });
  }
  return 'scheduled';
}
