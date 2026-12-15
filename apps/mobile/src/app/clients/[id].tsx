import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { addWeeksYmd, privateNoteSchema, rebookState, tagSchema } from '@ofalltradzz/schemas';
import { isUpcoming } from '@/lib/booking';
import { messagingErrorMessage } from '@/lib/messaging';
import { APPT_HISTORY_DAYS } from '@/lib/booking';
import { useAppointments, useClientStats } from '@/lib/use-booking';
import { lifetime } from '@/lib/client-stats';
import { useProviderClients } from '@/lib/use-invites';
import { useOpenConversation } from '@/lib/use-messaging';
import { useClientExtras, useDeleteFormula, useFormulas, useSaveClientExtras } from '@/lib/use-pro-tools';
import { useProviderGrants } from '@/lib/use-sharing';
import { Banner, Button, EmptyState, Loading, Text, TextField } from '@/ui/components';
import { Card, Chip, Header, Overline, PillButton, formatDate } from '@/ui/record';
import { AppointmentRow } from '@/ui/booking';
import { DatePicker, StatCard, Tag, formatYmd, ymdLocal } from '@/ui/pro';
import { fontFiles, useTheme } from '@/ui/theme';

/**
 * One client, from the provider's side: visits, shared sensitivities, formulas, and
 * private notes and tags. Notes and tags are never shown to the client.
 */
export default function ClientProfile() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clients = useProviderClients();
  const extras = useClientExtras();
  const save = useSaveClientExtras();
  const appts = useAppointments('provider');
  const clientStats = useClientStats();
  const grants = useProviderGrants();
  const formulas = useFormulas(id);
  const delFormula = useDeleteFormula();
  const openConv = useOpenConversation();
  const pc = (clients.data ?? []).find((c) => c.id === id);
  const ex = extras.data?.[id ?? ''];
  const [note, setNote] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [picking, setPicking] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  useEffect(() => { setNote(ex?.privateNote ?? ''); }, [ex?.privateNote]);

  if (clients.isLoading || extras.isLoading) return <Loading />;
  if (!pc) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen, padding: 20 }}>
        <Header title="Client" />
        <EmptyState title="Not found" body="This client is not on your list." />
      </SafeAreaView>
    );
  }

  const mine = (appts.data ?? []).filter((a) => a.providerClientId === pc.id || (!!pc.clientId && a.clientId === pc.clientId));
  const upcoming = mine.filter(isUpcoming);
  const past = mine.filter((a) => !isUpcoming(a)).reverse();
  const completed = mine.filter((a) => a.status === 'completed');
  const life = lifetime(clientStats.data, pc, mine);
  const noShows = life.noShows;
  const olderVisits = life.visits > completed.length;
  const grant = (grants.data ?? []).find((g) => g.isActive && g.otherId === pc.clientId);
  const tags = ex?.tags ?? [];
  const rebook = rebookState(ex?.rebookDueOn ?? null, upcoming.length > 0);
  const lastVisit = completed.at(-1);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ tone: 'success', text: ok }); } catch (e) { setMsg({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not save.' }); }
  };
  const addTag = () => {
    const parsed = tagSchema.safeParse(tagDraft);
    if (!parsed.success) return setMsg({ tone: 'danger', text: parsed.error.issues[0]!.message });
    if (tags.includes(parsed.data)) return setTagDraft('');
    if (tags.length >= 10) return setMsg({ tone: 'danger', text: 'Use at most 10 tags.' });
    setTagDraft('');
    void run(() => save.mutateAsync({ pcId: pc.id, patch: { tags: [...tags, parsed.data] } }), 'Tag added.');
  };
  const setRebook = (v: string | null) => { setPicking(false); void run(() => save.mutateAsync({ pcId: pc.id, patch: { rebookDueOn: v } }), v ? `Rebook reminder set for ${formatYmd(v)}.` : 'Rebook reminder cleared.'); };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Client" />
        <View style={{ gap: 4 }}>
          <Text variant="title1" accessibilityRole="header">{pc.name}</Text>
          <Text tone="secondary">{pc.clientId ? 'On OFALLTRADZZ' : [pc.email, pc.phone].filter(Boolean).join(' · ') || 'Not on the app yet'}</Text>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            {grant ? <Tag text="Record shared" tone="accent" /> : null}
            {grant?.sections.includes('sensitivities') ? <Tag text="Sensitivities shared" tone="warning" /> : null}
            {rebook === 'overdue' ? <Tag text="Rebook overdue" tone="danger" /> : rebook === 'due' ? <Tag text="Due to rebook" tone="warning" /> : null}
            {tags.map((x) => <Tag key={x} text={x} />)}
          </View>
        </View>
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <StatCard label="Visits" value={String(life.visits)} />
          <StatCard label="No-shows" value={String(noShows)} />
          <StatCard label="Last visit" value={life.lastCompletedAt ? formatDate(life.lastCompletedAt) : 'None yet'} />
          <StatCard label="Next visit" value={upcoming[0] ? formatDate(upcoming[0].startsAt) : 'Not booked'} />
        </View>

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <PillButton label="Book" onPress={() => router.push({ pathname: '/new-appointment', params: { pc: pc.id, ...(ex?.rebookDueOn ? { date: ex.rebookDueOn } : {}) } })} />
          {pc.clientId ? <PillButton label="Message" onPress={async () => {
            try {
              const conv = await openConv.mutateAsync({ otherId: pc.clientId!, as: 'provider' });
              router.push({ pathname: '/thread/[id]', params: { id: conv } });
            } catch (e) { setMsg({ tone: 'danger', text: messagingErrorMessage(e) }); }
          }} /> : null}
          {grant ? <PillButton label="Shared record" onPress={() => router.push({ pathname: '/shared/[grant]', params: { grant: grant.id } })} /> : null}
        </View>

        <Overline>Rebook</Overline>
        <Card>
          <View style={{ gap: 10 }}>
            <Text>{ex?.rebookDueOn ? `Next visit due ${formatYmd(ex.rebookDueOn)}` : 'No rebook reminder set.'}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[2, 4, 6, 8, 12].map((w) => <Chip key={w} label={`${w} wks`} selected={false} onPress={() => setRebook(addWeeksYmd(lastVisit ? new Date(lastVisit.startsAt) : new Date(), w))} />)}
              <Chip label="Pick a date" selected={picking} onPress={() => setPicking(!picking)} />
              {ex?.rebookDueOn ? <Chip label="Clear" selected={false} onPress={() => setRebook(null)} /> : null}
            </View>
            {picking ? <DatePicker label="Rebook date" value={ex?.rebookDueOn ?? null} min={ymdLocal(new Date())} onChange={setRebook} /> : null}
            <Text variant="footnote" tone="secondary">Weeks count from the last visit. Clients due within 14 days show in Today.</Text>
          </View>
        </Card>

        <Overline>Formulas</Overline>
        <Button label="Add a formula" variant="secondary" onPress={() => router.push({ pathname: '/clients/formula', params: { pc: pc.id, ...(lastVisit ? { appt: lastVisit.id } : {}) } })} />
        {(formulas.data ?? []).length === 0 ? <Text tone="secondary">No formulas yet. Save the products and amounts you used so you can repeat them.</Text> : null}
        {(formulas.data ?? []).map((f, i) => (
          <Card key={f.id}>
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{formatDate(f.createdAt)}{i === 0 ? ' · latest' : ''}</Text>
                {f.processingMinutes != null ? <Text variant="footnote" tone="secondary">{f.processingMinutes} min</Text> : null}
              </View>
              {f.items.map((it, j) => <Text key={j}>{it.label}{it.amount ? `, ${it.amount}` : ''}</Text>)}
              {f.notes ? <Text variant="footnote" tone="secondary">{f.notes}</Text> : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                <PillButton label="Reuse" onPress={() => router.push({ pathname: '/clients/formula', params: { pc: pc.id, from: f.id, ...(lastVisit ? { appt: lastVisit.id } : {}) } })} />
                <PillButton label="Delete" onPress={() => run(() => delFormula.mutateAsync(f.id), 'Formula deleted.')} />
              </View>
            </View>
          </Card>
        ))}

        <Overline>Private notes</Overline>
        <TextField label="Only you see this" value={note} onChangeText={setNote} multiline maxLength={2000} placeholder="Preferences, conversation, what to try next time" />
        <Button label="Save note" variant="secondary" loading={save.isPending} onPress={() => {
          const p = privateNoteSchema.safeParse(note);
          if (!p.success) return setMsg({ tone: 'danger', text: p.error.issues[0]!.message });
          void run(() => save.mutateAsync({ pcId: pc.id, patch: { privateNote: note.trim() || null } }), 'Note saved.');
        }} />

        <Overline>Tags</Overline>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {tags.map((x) => <Chip key={x} label={`${x} ×`} selected onPress={() => run(() => save.mutateAsync({ pcId: pc.id, patch: { tags: tags.filter((y) => y !== x) } }), 'Tag removed.')} />)}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><TextField label="New tag" value={tagDraft} onChangeText={setTagDraft} maxLength={24} onSubmitEditing={addTag} placeholder="VIP, Curly, Sensitive scalp" /></View>
          <PillButton label="Add" onPress={addTag} />
        </View>

        <Overline>Upcoming</Overline>
        {upcoming.length === 0 ? <Text tone="secondary">Nothing booked.</Text> : null}
        {upcoming.map((a) => <AppointmentRow key={a.id} a={a} as="provider" />)}
        <Overline>Past</Overline>
        {past.length === 0 && !olderVisits ? <Text tone="secondary">No past visits.</Text> : null}
        {past.slice(0, 20).map((a) => <AppointmentRow key={a.id} a={a} as="provider" />)}
        {olderVisits ? (
          <Text variant="footnote" tone="secondary">
            Visits before {formatDate(new Date(Date.now() - APPT_HISTORY_DAYS * 86_400_000).toISOString())} count in the totals above but aren't listed here.
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
