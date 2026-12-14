import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { scheduleVisitReminder } from '@/lib/reminders';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { recordCompleteness, recordSections, sectionIsFilled, type RecordSectionKey, type SectionData } from '@ofalltradzz/schemas';
import { useAuth } from '@/lib/auth';
import { isUpcoming } from '@/lib/booking';
import { useAppointments } from '@/lib/use-booking';
import { AppointmentRow } from '@/ui/booking';
import { useJourney } from '@/lib/use-journey';
import { useNoteAuthors, useRecord } from '@/lib/use-record';
import { useClientGrants } from '@/lib/use-sharing';
import { AccountCard } from '@/ui/account-card';
import { Text } from '@/ui/components';
import { Card, Overline, PillButton, formatDate } from '@/ui/record';
import { Ring } from '@/ui/ring';
import { VisitNoteCard } from '@/ui/visit-note';
import { fontFiles, useTheme } from '@/ui/theme';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const initials = (s: string) => s.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** Client home, laid out like the prototype: record card, quick actions, next visit, latest note. */
export default function Home() {
  const t = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const record = useRecord();
  const journey = useJourney();
  const grants = useClientGrants();
  const authors = useNoteAuthors();
  const name = user?.displayName ?? user?.email ?? '';
  const [reminder, setReminder] = useState<string | null>(null);

  const profiles = (record.data ?? []).filter((e) => e.kind === 'profile');
  const filled = Object.fromEntries(profiles.map((e) => [e.section, e.data])) as Partial<Record<RecordSectionKey, SectionData>>;
  const { percent } = recordCompleteness(filled);
  // One definition of "filled" for the ring, the chips and the hint, so they always agree.
  const done = recordSections.filter((s) => sectionIsFilled(filled[s.key]));
  const next = recordSections.find((s) => !sectionIsFilled(filled[s.key]));
  const hint = !sectionIsFilled(filled.sensitivities) ? 'Add your sensitivities so every provider sees them first'
    : !journey.data?.length ? 'Add progress photos to start your hair journey'
    : next ? `Add your ${next.label.toLowerCase()} details` : 'Your record is complete. Keep it up to date.';
  const notes = (record.data ?? []).filter((e) => e.kind === 'note');
  const latest = notes[0];
  const weeks = (latest?.data as { next_visit_weeks?: number } | undefined)?.next_visit_weeks;
  const due = latest && weeks ? new Date(new Date(latest.updatedAt).getTime() + weeks * 7 * 86400_000) : null;
  const appts = useAppointments('client');
  const nextAppt = (appts.data ?? []).find(isUpcoming);
  const activeShares = (grants.data ?? []).filter((g) => g.isActive);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Text tone="secondary">{greeting()}</Text>
            <Text variant="title1" accessibilityRole="header">{name.split(/[@\s]/)[0]}</Text>
          </View>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.colors.accent.tint, alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="callout" style={{ color: t.colors.accent.text, fontFamily: fontFiles.display }}>{initials(name)}</Text>
          </View>
        </View>

        <Pressable accessibilityRole="button" onPress={() => router.push('/my-beauty')}
          style={({ pressed }) => ({ padding: 20, borderRadius: 24, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, opacity: pressed ? 0.9 : 1 })}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <Ring percent={percent} />
            <View style={{ flex: 1 }}>
              <Text variant="title3" style={{ fontFamily: fontFiles.display }}>Your beauty record</Text>
              <Text variant="footnote" tone="secondary" style={{ marginTop: 4 }}>{hint}</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
            {done.slice(0, 3).map((s) => <Pill key={s.key} text={s.label} on />)}
            {next ? <Pill text={`${next.label} · not started`} /> : null}
          </View>
        </Pressable>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Action label="Check in" primary onPress={() => router.push('/share')} />
          <Action label="Book" onPress={() => router.push('/discover')} />
          <Action label="Add photo" onPress={() => router.push('/journey/new')} />
        </View>

        {nextAppt ? (
          <View style={{ gap: 10 }}>
            <Overline>Next appointment</Overline>
            <AppointmentRow a={nextAppt} as="client" />
          </View>
        ) : null}

        {(due && !nextAppt) || activeShares.length ? (
          <View style={{ gap: 10 }}>
            <Overline>Next visit</Overline>
            <Card>
              {due && !nextAppt ? (
                <>
                  <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{(latest!.data as { service?: string }).service ?? 'Next visit'} due around {formatDate(due.toISOString())}</Text>
                  <Text variant="footnote" tone="secondary">{latest!.authorId ? authors.data?.get(latest!.authorId) ?? 'Your provider' : 'Your provider'} suggested {weeks} weeks</Text>
                  <View style={{ flexDirection: 'row', marginTop: 10 }}>
                    <PillButton label="Remind me" onPress={async () => {
                      const r = await scheduleVisitReminder(new Date(due), (latest!.data as { service?: string }).service ?? 'visit');
                      setReminder({ scheduled: "We'll remind you 3 days before.", denied: 'Allow notifications in Settings to get a reminder.', past: 'That date has passed.', unsupported: 'Reminders work in the phone app.' }[r]);
                    }} />
                  </View>
                  {reminder ? <Text variant="footnote" tone="secondary" style={{ marginTop: 6 }}>{reminder}</Text> : null}
                </>
              ) : null}
              {activeShares.length ? <Text variant="footnote" style={{ color: t.colors.accent.text, marginTop: due ? 6 : 0 }}>✓ Record shared with {activeShares.map((g) => g.otherName ?? 'a provider').join(', ')}</Text> : null}
            </Card>
          </View>
        ) : null}

        {latest ? (
          <View style={{ gap: 10 }}>
            <Overline>Latest note</Overline>
            <VisitNoteCard entry={latest} author={latest.authorId ? authors.data?.get(latest.authorId) : null} />
          </View>
        ) : null}

        <AccountCard current="client" />
      </ScrollView>
    </SafeAreaView>
  );
}

function Pill({ text, on = false }: { text: string; on?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: on ? t.colors.accent.tint : t.colors.surface[4] }}>
      <Text variant="caption" style={{ color: on ? t.colors.accent.text : t.colors.text.secondary, fontFamily: fontFiles.bold }}>{text}</Text>
    </View>
  );
}

function Action({ label, onPress, primary = false }: { label: string; onPress: () => void; primary?: boolean }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({ flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: primary ? t.colors.accent.fill : t.colors.surface[2], borderWidth: primary ? 0 : 1, borderColor: t.colors.border.default, opacity: pressed ? 0.85 : 1 })}>
      <Text variant="callout" style={{ color: primary ? t.colors.accent.onFill : t.colors.text.primary, fontFamily: fontFiles.bold }}>{label}</Text>
    </Pressable>
  );
}
