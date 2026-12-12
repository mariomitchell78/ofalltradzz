import { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { bookingApi } from '@/lib/booking';
import { EmptyState, Loading } from '@/ui/components';
import { Header } from '@/ui/record';
import { useTheme } from '@/ui/theme';

/** Opens a provider from their booking link (ofalltradzz://p/<handle>). */
export default function BookingLink() {
  const t = useTheme();
  const router = useRouter();
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let live = true;
    bookingApi.findByHandle(String(handle ?? '')).then((p) => {
      if (!live) return;
      if (p?.isPublic) router.replace({ pathname: '/provider/[id]', params: { id: p.userId } });
      else setMissing(true);
    }).catch(() => live && setMissing(true));
    return () => { live = false; };
  }, [handle, router]);
  if (!missing) return <Loading />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen, padding: 20 }}>
      <Header title="Booking link" />
      <EmptyState title="Not available" body="This provider is not taking bookings right now, or the link has changed." />
    </SafeAreaView>
  );
}
