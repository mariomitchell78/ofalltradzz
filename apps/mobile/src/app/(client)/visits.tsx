import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { isUpcoming } from '@/lib/booking';
import { useAppointments, useDirectory } from '@/lib/use-booking';
import { useReviewable } from '@/lib/use-reputation';
import { useBeforeAfter } from '@/lib/before-after';
import { useAuth } from '@/lib/auth';
import { useWaitlist, useWaitlistActions } from '@/lib/use-pro-tools';
import { formatYmd } from '@/ui/pro';
import { Banner } from '@/ui/components';
import { Card, PillButton } from '@/ui/record';
import { useNoteAuthors, useRecord } from '@/lib/use-record';
import { Button, Loading, Text } from '@/ui/components';
import { AppointmentRow } from '@/ui/booking';
import { Overline } from '@/ui/record';
import { VisitNoteCard } from '@/ui/visit-note';
import { useTheme } from '@/ui/theme';

/** Visits: upcoming and past appointments, plus visit history from provider notes. */
export default function Visits() {
  const t = useTheme();
  const router = useRouter();
  const { data, isLoading } = useRecord();
  const authors = useNoteAuthors();
  const appts = useAppointments('client');
  const waitlist = useWaitlist('client');
  const { leave } = useWaitlistActions();
  const directory = useDirectory();
  const reviewable = useReviewable();
  const ba = useBeforeAfter();
  const { user } = useAuth();
  const baPending = (ba.data ?? []).filter((r) => r.status === 'pending' && r.clientId === user?.id).length;
  if (isLoading) return <Loading />;
  const providerName = (id: string) => directory.data?.find((p) => p.userId === id)?.name ?? 'Provider';
  const notes = (data ?? []).filter((e) => e.kind === 'note');
  const all = appts.data ?? [];
  const upcoming = all.filter(isUpcoming);
  const past = all.filter((a) => !isUpcoming(a)).reverse().slice(0, 20);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
        <Text variant="title1" accessibilityRole="header">Visits</Text>
        <Overline>Upcoming</Overline>
        {upcoming.length === 0 ? <Text tone="secondary">No upcoming appointments.</Text> : null}
        <View style={{ gap: 10 }}>{upcoming.map((a) => <AppointmentRow key={a.id} a={a} as="client" />)}</View>
        <Button label="Find a provider" variant="secondary" onPress={() => router.push('/discover')} />
        {(waitlist.data ?? []).length ? <Overline>Waitlists</Overline> : null}
        {(waitlist.data ?? []).map((w) => (
          <Card key={w.id}>
            <View style={{ gap: 8 }}>
              <Text variant="callout">{providerName(w.providerId)} · {formatYmd(w.fromDate)} to {formatYmd(w.toDate)}</Text>
              {w.openedAt ? <Banner tone="success">A time opened up. Book it before someone else does.</Banner> : <Text variant="footnote" tone="secondary">Waiting for a time to open.</Text>}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <PillButton label="See open times" onPress={() => router.push({ pathname: '/book', params: { service: w.serviceId, provider: w.providerId } })} />
                <PillButton label="Leave waitlist" onPress={() => leave.mutate(w.id)} />
              </View>
            </View>
          </Card>
        ))}
        {baPending ? (
          <Card>
            <View style={{ gap: 8 }}>
              <Text variant="callout">A provider asked to show your before and after</Text>
              <PillButton label="Review the request" onPress={() => router.push('/before-after')} />
            </View>
          </Card>
        ) : null}
        {(reviewable.data ?? []).some((x) => !x.reviewId) ? (
          <Card>
            <View style={{ gap: 8 }}>
              <Text variant="callout">How did your last visit go?</Text>
              <Text variant="footnote" tone="secondary">{(reviewable.data ?? []).filter((x) => !x.reviewId).length} finished {(reviewable.data ?? []).filter((x) => !x.reviewId).length === 1 ? 'visit' : 'visits'} to review. Reviews help other clients find the right provider.</Text>
              <PillButton label="Review a visit" onPress={() => router.push('/review')} />
            </View>
          </Card>
        ) : null}
        {past.length ? <Overline>Past and cancelled</Overline> : null}
        <View style={{ gap: 10 }}>{past.map((a) => <AppointmentRow key={a.id} a={a} as="client" />)}</View>
        <Overline>Visit notes</Overline>
        {notes.length === 0 ? <Text tone="secondary">When a provider you share with adds a visit note, it shows up here and in your record.</Text> : null}
        {notes.map((n) => <VisitNoteCard key={n.id} entry={n} author={n.authorId ? authors.data?.get(n.authorId) : null} showSection />)}
      </ScrollView>
    </SafeAreaView>
  );
}
