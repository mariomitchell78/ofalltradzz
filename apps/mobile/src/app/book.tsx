import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatServicePrice, formatServiceTime, recordSections, sectionIsFilled } from '@ofalltradzz/schemas';
import { bookingErrorMessage } from '@/lib/booking';
import { useBookingActions, useProviderProfile, useServices, useSlots } from '@/lib/use-booking';
import { useRecord } from '@/lib/use-record';
import { providerAccess } from '@/lib/sharing';
import { useClientGrants, useShareForBooking } from '@/lib/use-sharing';
import { reportError } from '@/lib/errors';
import { Banner, Button, SwitchRow, Text, TextField } from '@/ui/components';
import { Card, Chip, Header, Overline } from '@/ui/record';
import { addDays, DayStrip, formatDay, formatTime, sameDay, startOfDay } from '@/ui/booking';
import { EarlierAccess } from '@/ui/sharing';
import { fontFiles, useTheme } from '@/ui/theme';

const DAYS = 14;

/**
 * Pick a time for a service. Used for new bookings (?service&provider) and for
 * moving an existing one (?reschedule=<appointment id>).
 */
export default function Book() {
  const t = useTheme();
  const router = useRouter();
  const { service: serviceId, provider, reschedule, as } = useLocalSearchParams<{ service: string; provider: string; reschedule?: string; as?: string }>();
  const profile = useProviderProfile(provider);
  const services = useServices(provider);
  const service = (services.data ?? []).find((s) => s.id === serviceId);
  const today = useMemo(() => startOfDay(new Date()), []);
  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDays(today, i)), [today]);
  const slots = useSlots(serviceId, today, DAYS, reschedule);
  const [day, setDay] = useState(today);
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { request, reschedule: move } = useBookingActions();
  // Sharing is off until the client turns it on for this booking (Rio, 2026-12-25, OFT-001).
  const record = useRecord();
  const filled = recordSections.filter((s) => (record.data ?? []).some((e) => e.section === s.key && e.kind === 'profile' && sectionIsFilled(e.data)));
  const [shareRecord, setShareRecord] = useState(false);
  const shareForBooking = useShareForBooking();
  const { earlier } = providerAccess(useClientGrants().data ?? [], provider);
  const daySlots = (slots.data ?? []).filter((s) => sameDay(new Date(s.start), day));
  const firstOpen = (slots.data ?? [])[0];

  async function submit() {
    if (!pick || !serviceId) return;
    setError(null);
    try {
      if (reschedule) {
        await move.mutateAsync({ id: reschedule, startsAt: pick });
        router.replace({ pathname: '/appointment/[id]', params: { id: reschedule, as: as === 'provider' ? 'provider' : 'client' } });
      } else {
        const a = await request.mutateAsync({ serviceId, startsAt: pick, note: note.trim() || null });
        if (shareRecord && filled.length > 0) {
          // The booking stands even if sharing fails; the visit screen offers it again.
          await shareForBooking.mutateAsync({ booking: { id: a.id, providerId: a.providerId, endsAt: a.endsAt }, sections: filled.map((s) => s.key) }).catch((e) => reportError('promise', e));
        }
        router.replace({ pathname: '/appointment/[id]', params: { id: a.id, as: 'client', fresh: '1' } });
      }
    } catch (e) {
      setError(bookingErrorMessage(e));
      setPick(null);
      slots.refetch();
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title={reschedule ? 'Pick a new time' : 'Book'} />
        {service ? (
          <Card>
            <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{service.name}</Text>
            <Text variant="footnote" tone="secondary">{profile.data?.businessName ?? 'Provider'} · {formatServicePrice(service)} · {formatServiceTime(service)}</Text>
            {service.description ? <Text variant="footnote" style={{ marginTop: 6 }}>{service.description}</Text> : null}
          </Card>
        ) : null}
        <Overline>Day</Overline>
        <DayStrip days={days} selected={day} onSelect={(d) => { setDay(d); setPick(null); }} marks={(d) => (slots.data ?? []).some((s) => sameDay(new Date(s.start), d))} />
        <Overline>Time on {formatDay(day)}</Overline>
        {slots.isLoading ? <Text tone="secondary">Finding open times…</Text> : null}
        {!slots.isLoading && daySlots.length === 0 ? (
          <Text tone="secondary">
            No open times this day.{firstOpen ? ` The next opening is ${formatDay(firstOpen.start)} at ${formatTime(firstOpen.start)}.` : ' There are no openings in the next two weeks.'}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {daySlots.map((s) => <Chip key={s.start} label={formatTime(s.start)} selected={pick === s.start} onPress={() => setPick(s.start)} />)}
        </View>
        {!reschedule ? <TextField label="Note for your provider (optional)" value={note} onChangeText={setNote} maxLength={500} multiline placeholder="Anything they should know before the visit" /> : null}
        <Overline>Cancellation policy</Overline>
        <Text variant="footnote" tone="secondary">{profile.data?.cancellationPolicy ?? 'No policy listed. Let the provider know as early as you can if you need to cancel.'}</Text>
        {!reschedule && filled.length > 0 ? (
          <SwitchRow
            label={`Share my record with ${profile.data?.businessName ?? 'this provider'} for this visit`}
            detail={`Off unless you turn it on. Shares ${filled.map((s) => s.label).join(', ')} until 12 hours after the visit, and stops if the visit is cancelled or declined. Photos stay private. You can turn it off any time in Privacy.`}
            value={shareRecord}
            onValueChange={setShareRecord}
          />
        ) : null}
        {!reschedule && record.isSuccess && filled.length === 0 ? <Text variant="footnote" tone="secondary">Your beauty record is empty, so nothing is shared with this booking. Add to it in My beauty and share it from the visit.</Text> : null}
        {!reschedule && earlier.length > 0 ? <EarlierAccess name={profile.data?.businessName ?? 'This provider'} grants={earlier} note="This booking doesn't change that." /> : null}
        {error ? <Banner tone="danger">{error}</Banner> : null}
        <Button
          label={reschedule ? 'Move appointment' : profile.data?.instantBook ? 'Book appointment' : 'Request appointment'}
          disabled={!pick}
          loading={request.isPending || move.isPending || shareForBooking.isPending}
          onPress={submit}
        />
        {!reschedule && !profile.data?.instantBook ? <Text variant="footnote" tone="secondary">The provider confirms your request. You'll see the status in Visits.</Text> : null}
        {!reschedule ? <Button label="No time works? Join the waitlist" variant="secondary" onPress={() => router.push({ pathname: '/waitlist', params: { service: serviceId, provider } })} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}
