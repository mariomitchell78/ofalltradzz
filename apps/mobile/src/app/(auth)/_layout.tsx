import { Redirect, Stack } from 'expo-router';
import { useAuth } from '@/lib/auth';

export default function AuthLayout() {
  const { ready, session } = useAuth();
  if (ready && session) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
