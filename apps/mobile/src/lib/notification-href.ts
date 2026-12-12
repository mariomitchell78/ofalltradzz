import type { Href } from 'expo-router';

/** Where a tapped notification should open. Data comes from our own triggers. */
export function hrefForNotification(data: Record<string, unknown> | undefined): Href | null {
  const type = data?.type;
  const id = typeof data?.id === 'string' ? data.id : null;
  // The server says which side the alert is for; without it a provider would open the client view and see "Not found".
  if (type === 'appointment' && id) return { pathname: '/appointment/[id]', params: { id, as: data?.as === 'provider' ? 'provider' : 'client' } };
  if (type === 'thread' && id) return { pathname: '/thread/[id]', params: { id } };
  if (type === 'book' && typeof data?.service === 'string' && typeof data?.provider === 'string') return { pathname: '/book', params: { service: data.service, provider: data.provider } };
  if (type === 'today') return '/pro/today';
  if (type === 'referrals') return '/business/referrals';
  return null;
}
