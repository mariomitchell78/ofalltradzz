import { Redirect } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { Loading } from '@/ui/components';

/** Sends people to the right place: sign-in, role selection, or their role's home. */
export default function Index() {
  const { ready, session, home } = useAuth();
  if (!ready) return <Loading />;
  if (!session) return <Redirect href="/sign-in" />;
  if (home === 'onboarding') return <Redirect href="/onboarding" />;
  return <Redirect href={home === 'provider' ? '/pro/today' : '/home'} />;
}
