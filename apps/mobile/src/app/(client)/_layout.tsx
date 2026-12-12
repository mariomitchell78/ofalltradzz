import { View } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/ui/theme';
import { tabScreenOptions } from '@/ui/tabs';
import { TestBar } from '@/ui/test-bar';

/** Client navigation, fixed by the Phase 0 baseline: Home, Discover, My Beauty, Visits, Inbox. */
export default function ClientTabs() {
  const t = useTheme();
  const { ready, user } = useAuth();
  if (ready && !user) return <Redirect href="/sign-in" />;
  return (
    <View style={{ flex: 1 }}>
    <Tabs screenOptions={tabScreenOptions(t)}>
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="discover" options={{ title: 'Discover' }} />
      <Tabs.Screen name="my-beauty" options={{ title: 'My Beauty' }} />
      <Tabs.Screen name="visits" options={{ title: 'Visits' }} />
      <Tabs.Screen name="inbox" options={{ title: 'Inbox' }} />
    </Tabs>
    <TestBar side="client" />
    </View>
  );
}
