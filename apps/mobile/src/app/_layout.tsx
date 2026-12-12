import { Manrope_500Medium, Manrope_700Bold, useFonts } from '@expo-google-fonts/manrope';
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/lib/auth';
import { AppEffects } from '@/ui/app-effects';
import { Loading } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2, staleTime: 30_000 } } });

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Manrope_500Medium, Manrope_700Bold, SpaceGrotesk_600SemiBold });
  const t = useTheme();
  if (!fontsLoaded) return <Loading />;
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppEffects />
        <StatusBar style={t.scheme === 'light' ? 'dark' : 'light'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.colors.bg.screen } }} />
      </AuthProvider>
    </QueryClientProvider>
  );
}
