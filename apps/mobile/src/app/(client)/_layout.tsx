import { View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/ui/theme';
import { tabScreenOptions } from '@/ui/tabs';
import { tabIcon } from '@/ui/tab-icons';
import { TestBar } from '@/ui/test-bar';

/** Client navigation, fixed by the Phase 0 baseline: Home, Discover, My Beauty, Visits, Inbox. */
export default function ClientTabs() {
  const t = useTheme();
  const { ready, user } = useAuth();
  if (ready && !user) return <Redirect href="/sign-in" />;
  return (
    <View style={{ flex: 1 }}>
    <Tabs screenOptions={tabScreenOptions(t)}>
      <Tabs.Screen name="home" options={{ title: 'Home', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="discover" options={{ title: 'Discover', tabBarIcon: tabIcon('discover') }} />
      <Tabs.Screen name="my-beauty" options={{ title: 'My Beauty', tabBarIcon: tabIcon('record') }} />
      <Tabs.Screen name="visits" options={{ title: 'Visits', tabBarIcon: tabIcon('visits') }} />
      <Tabs.Screen name="inbox" options={{ title: 'Inbox', tabBarIcon: tabIcon('inbox') }} />
    </Tabs>
    <TestBar side="client" />
    </View>
  );
}
