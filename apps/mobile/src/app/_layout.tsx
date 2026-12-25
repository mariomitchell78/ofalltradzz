import { Manrope_500Medium, Manrope_700Bold, useFonts } from '@expo-google-fonts/manrope';
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/lib/auth';
import { installGlobalErrorReporting, reportError } from '@/lib/errors';
import { AppEffects } from '@/ui/app-effects';
import { Loading } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2, staleTime: 30_000 } } });
installGlobalErrorReporting();

/** Shown instead of a white screen when a screen crashes. The crash is reported (no record content). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const t = useTheme();
  useEffect(() => { reportError('render', error, true); }, [error]);
  return (
    <View style={{ flex: 1, backgroundColor: t.colors.bg.screen, padding: 24, justifyContent: 'center', gap: 16 }}>
      <Text accessibilityRole="header" style={{ color: t.colors.text.primary, fontSize: 22, fontFamily: 'Manrope_700Bold' }}>Something went wrong on this screen</Text>
      <Text style={{ color: t.colors.text.secondary, fontSize: 15 }}>We've been told about it. Your record is safe. Try again, or go back.</Text>
      <Pressable accessibilityRole="button" onPress={() => void retry()}
        style={{ minHeight: 48, borderRadius: 14, backgroundColor: t.colors.accent.fill, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: t.colors.accent.onFill, fontSize: 16, fontFamily: 'Manrope_700Bold' }}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Manrope_500Medium, Manrope_700Bold, SpaceGrotesk_600SemiBold });
  const t = useTheme();
  // If a font can't be fetched, carry on in the system font instead of loading forever.
  if (!fontsLoaded && !fontError) return <Loading />;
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
