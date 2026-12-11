import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/ui/theme';
import { tabScreenOptions } from '@/ui/tabs';

/** Provider navigation, fixed by the Phase 0 baseline: Today, Clients, Calendar, Inbox, Studio. */
export default function ProviderTabs() {
  const t = useTheme();
  const { ready, session, roles } = useAuth();
  if (ready && !session) return <Redirect href="/sign-in" />;
  if (ready && !roles.includes('provider')) return <Redirect href="/" />;
  return (
    <Tabs screenOptions={tabScreenOptions(t)}>
      <Tabs.Screen name="today" options={{ title: 'Today' }} />
      <Tabs.Screen name="clients" options={{ title: 'Clients' }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendar' }} />
      <Tabs.Screen name="inbox" options={{ title: 'Inbox' }} />
      <Tabs.Screen name="studio" options={{ title: 'Studio' }} />
    </Tabs>
  );
}
