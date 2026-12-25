import { useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { dayInZone } from '@ofalltradzz/schemas';
import { toolsErrorMessage } from '@/lib/pro-tools';
import { useBusinessTimeZone, useProviderProfile, useServices } from '@/lib/use-booking';
import { useWaitlistActions } from '@/lib/use-pro-tools';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Header, Overline } from '@/ui/record';
import { addDays } from '@/ui/booking';
import { DatePicker, formatYmd, parseYmd, ymdLocal } from '@/ui/pro';
import { useTheme } from '@/ui/theme';

/** Join a provider's waitlist for a service between two dates. */
export default function JoinWaitlist() {
  const t = useTheme();
  const router = useRouter();
  const { service: serviceId, provider } = useLocalSearchParams<{ service: string; provider: string }>();
  const profile = useProviderProfile(provider);
  const services = useServices(provider);
  const service = (services.data ?? []).find((s) => s.id === serviceId);
  const { timeZone } = useBusinessTimeZone(provider);
  const start = dayInZone(new Date(), timeZone);
  const today = ymdLocal(start);
  const [first, setFrom] = useState<string | null>(null);
  const [last, setTo] = useState<string | null>(null);
  const from = first ?? today;
  const to = last ?? ymdLocal(addDays(start, 14));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { join } = useWaitlistActions();
  const maxTo = ymdLocal(new Date(parseYmd(from).getTime() + 60 * 86_400_000));

  async function submit() {
    setError(null);
    if (to < from) return setError('The last day must be after the first day.');
    try {
      await join.mutateAsync({ serviceId: serviceId!, from, to, note: note.trim() || null });
      router.replace('/visits');
    } catch (e) {
      setError(toolsErrorMessage(e));
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Header title="Waitlist" />
        <Text variant="title2">{service?.name ?? 'Service'}</Text>
        <Text tone="secondary">with {profile.data?.businessName ?? 'this provider'}. If a booking is cancelled in these dates, you'll see it in Visits and can book it. There are no push alerts yet, so check the app.</Text>
        <Overline>First day: {formatYmd(from)}</Overline>
        <DatePicker label="First day" value={from} min={today} onChange={(v) => { setFrom(v); if (to < v) setTo(v); }} />
        <Overline>Last day: {formatYmd(to)}</Overline>
        <DatePicker label="Last day" value={to} min={from} max={maxTo} onChange={setTo} />
        <TextField label="Note (optional)" value={note} onChangeText={setNote} maxLength={300} placeholder="Mornings only, any day after 3 PM" />
        {error ? <Banner tone="danger">{error}</Banner> : null}
        <Button label="Join the waitlist" loading={join.isPending} onPress={submit} />
      </ScrollView>
    </SafeAreaView>
  );
}
