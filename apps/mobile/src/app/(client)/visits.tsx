import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { isUpcoming } from '@/lib/booking';
import { useAppointments } from '@/lib/use-booking';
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
  if (isLoading) return <Loading />;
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
        {past.length ? <Overline>Past and cancelled</Overline> : null}
        <View style={{ gap: 10 }}>{past.map((a) => <AppointmentRow key={a.id} a={a} as="client" />)}</View>
        <Overline>Visit notes</Overline>
        {notes.length === 0 ? <Text tone="secondary">When a provider you share with adds a visit note, it shows up here and in your record.</Text> : null}
        {notes.map((n) => <VisitNoteCard key={n.id} entry={n} author={n.authorId ? authors.data?.get(n.authorId) : null} showSection />)}
      </ScrollView>
    </SafeAreaView>
  );
}
