import { View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/ui/theme';
import { tabScreenOptions } from '@/ui/tabs';
import { tabIcon } from '@/ui/tab-icons';
import { TestBar } from '@/ui/test-bar';

/** Provider navigation, fixed by the Phase 0 baseline: Today, Clients, Calendar, Inbox, Studio. */
export default function ProviderTabs() {
  const t = useTheme();
  const { ready, user } = useAuth();
  if (ready && !user) return <Redirect href="/sign-in" />;
  if (ready && !user?.roles.includes('provider')) return <Redirect href="/" />;
  return (
    <View style={{ flex: 1 }}>
    <Tabs screenOptions={tabScreenOptions(t)}>
      <Tabs.Screen name="today" options={{ title: 'Today', tabBarIcon: tabIcon('today') }} />
      <Tabs.Screen name="clients" options={{ title: 'Clients', tabBarIcon: tabIcon('clients') }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendar', tabBarIcon: tabIcon('calendar') }} />
      <Tabs.Screen name="inbox" options={{ title: 'Inbox', tabBarIcon: tabIcon('inbox') }} />
      <Tabs.Screen name="studio" options={{ title: 'Studio', tabBarIcon: tabIcon('studio') }} />
    </Tabs>
    <TestBar side="provider" />
    </View>
  );
}
