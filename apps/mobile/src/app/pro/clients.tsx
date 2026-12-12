import { useState } from 'react';
import { Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { rebookState, sectionByKey } from '@ofalltradzz/schemas';
import { isUpcoming } from '@/lib/booking';
import { useAppointments, useClientStats } from '@/lib/use-booking';
import { lifetime } from '@/lib/client-stats';
import { useClientExtras } from '@/lib/use-pro-tools';
import { Chip } from '@/ui/record';
import { TextField } from '@/ui/components';
import { useProviderGrants } from '@/lib/use-sharing';
import { useCreateInvite, useProviderClients } from '@/lib/use-invites';
import { useAuth } from '@/lib/auth';
import { inviteMessage } from '@/lib/invites';
import { formatCode } from '@/lib/sharing';
import { PillButton } from '@/ui/record';
import { Button, Loading, Text } from '@/ui/components';
import { formatDate, formatWhen } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

type Filter = 'all' | 'rebook' | 'new' | 'lapsed';
const filters: { key: Filter; label: string }[] = [{ key: 'all', label: 'All' }, { key: 'rebook', label: 'Due to rebook' }, { key: 'new', label: 'New' }, { key: 'lapsed', label: 'Lapsed' }];

export default function Clients() {
  const t = useTheme();
  const router = useRouter();
  const { data, isLoading } = useProviderGrants();
  const { user } = useAuth();
  const roster = useProviderClients();
  const invite = useCreateInvite();
  const [lastCode, setLastCode] = useState<{ id: string; code: string } | null>(null);
  const extras = useClientExtras();
  const appts = useAppointments('provider');
  const clientStats = useClientStats();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  if (isLoading) return <Loading />;
  const now = Date.now();
  const facts = (c: { id: string; clientId: string | null; createdAt?: string }) => {
    const mine = (appts.data ?? []).filter((a) => a.providerClientId === c.id || (!!c.clientId && a.clientId === c.clientId));
    const upcoming = mine.some(isUpcoming);
    const life = lifetime(clientStats.data, c, mine);
    const last = life.lastCompletedAt ? { startsAt: life.lastCompletedAt } : undefined;
    const ex = extras.data?.[c.id];
    return { upcoming, last, rebook: rebookState(ex?.rebookDueOn ?? null, upcoming), tags: ex?.tags ?? [], visits: life.visits };
  };
  const shown = (roster.data ?? []).filter((c) => {
    const f = facts(c);
    const text = `${c.name} ${c.email ?? ''} ${c.phone ?? ''} ${f.tags.join(' ')}`.toLowerCase();
    if (q.trim() && !text.includes(q.trim().toLowerCase())) return false;
    if (filter === 'rebook') return f.rebook === 'due' || f.rebook === 'overdue';
    if (filter === 'new') return f.visits <= 1;
    if (filter === 'lapsed') return !f.upcoming && (!f.last || now - new Date(f.last.startsAt).getTime() > 90 * 86_400_000) && f.visits > 0;
    return true;
  });

  async function sendInvite(id: string) {
    const r = await invite.mutateAsync({ kind: 'claim', providerClientId: id });
    setLastCode({ id, code: r.code });
    if (Platform.OS !== 'web') await Share.share({ message: inviteMessage('claim', user?.displayName ?? 'Your provider', r.code) });
  }
  const list = data ?? [];
  const activeList = list.filter((g) => g.isActive);
  const past = list.filter((g) => !g.isActive);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Text variant="title1" accessibilityRole="header">Clients</Text>
        <Button label="Scan a client's code" onPress={() => router.push('/scan')} />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <PillButton label="Import CSV" onPress={() => router.push('/clients/import')} />
          <PillButton label="Enter an invite code" onPress={() => router.push({ pathname: '/invite', params: { as: 'provider' } })} />
        </View>
        {list.length === 0 && !(roster.data ?? []).length ? (
          <Text tone="secondary">When a client shares their record with you, they appear here. Import your client list to invite them to claim their record.</Text>
        ) : null}
        {activeList.length ? <Text variant="overline" tone="secondary">Shared with you now</Text> : null}
        {activeList.map((g) => (
          <Pressable key={g.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/shared/[grant]', params: { grant: g.id } })}
            style={({ pressed }) => ({ padding: 16, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, opacity: pressed ? 0.85 : 1 })}>
            <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{g.otherName ?? 'Client'}</Text>
            <Text variant="footnote" tone="secondary" style={{ marginTop: 2 }}>{g.sections.map((s) => sectionByKey[s].label).join(', ')}</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
              <Pill text="Record shared" tone="accent" />
              {g.sections.includes('sensitivities') ? <Pill text="Sensitivities" tone="warning" /> : null}
              <Pill text={g.expiresAt ? `Until ${formatWhen(g.expiresAt)}` : 'Until revoked'} tone="muted" />
            </View>
          </Pressable>
        ))}
        {(roster.data ?? []).length ? <Text variant="overline" tone="secondary" style={{ marginTop: 8 }}>Your clients ({roster.data!.length})</Text> : null}
        {(roster.data ?? []).length ? (
          <>
            <TextField label="Search clients" value={q} onChangeText={setQ} placeholder="Name, email, phone or tag" autoCapitalize="none" />
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {filters.map((f) => <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />)}
            </View>
            {shown.length === 0 ? <Text tone="secondary">No clients match.</Text> : null}
          </>
        ) : null}
        {shown.map((c) => {
          const f = facts(c);
          return (
            <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`${c.name}, open client`} onPress={() => router.push({ pathname: '/clients/[id]', params: { id: c.id } })}
              style={({ pressed }) => ({ padding: 14, borderRadius: 16, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, gap: 4, opacity: pressed ? 0.85 : 1 })}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{c.name}</Text>
                  <Text variant="footnote" tone="secondary">{c.clientId ? 'On OFALLTRADZZ' : c.invited ? 'Invited' : [c.email, c.phone].filter(Boolean).join(' · ') || 'Not invited yet'}{f.visits ? ` · ${f.visits} visit${f.visits === 1 ? '' : 's'}` : ''}</Text>
                </View>
                {!c.clientId ? <PillButton label={c.invited ? 'Invite again' : 'Invite'} onPress={() => sendInvite(c.id)} /> : null}
              </View>
              {f.rebook === 'overdue' || f.rebook === 'due' || f.tags.length ? (
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  {f.rebook === 'overdue' ? <Pill text="Rebook overdue" tone="warning" /> : f.rebook === 'due' ? <Pill text="Due to rebook" tone="accent" /> : null}
                  {f.tags.map((x) => <Pill key={x} text={x} tone="muted" />)}
                </View>
              ) : null}
              {lastCode?.id === c.id ? <Text variant="callout" selectable>Invite code {formatCode(lastCode.code)} · works for 30 days</Text> : null}
            </Pressable>
          );
        })}
        {past.length ? <Text variant="overline" tone="secondary" style={{ marginTop: 8 }}>Ended</Text> : null}
        {past.map((g) => (
          <View key={g.id} style={{ padding: 14, borderRadius: 16, borderWidth: 1, borderColor: t.colors.border.subtle }}>
            <Text variant="callout">{g.otherName ?? 'Client'}</Text>
            <Text variant="footnote" tone="secondary">{g.revokedAt ? `Turned off by the client ${formatDate(g.revokedAt)}` : `Expired ${g.expiresAt ? formatWhen(g.expiresAt) : ''}`}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function Pill({ text, tone }: { text: string; tone: 'accent' | 'warning' | 'muted' }) {
  const t = useTheme();
  const c = tone === 'accent' ? { bg: t.colors.accent.tint, fg: t.colors.accent.text } : tone === 'warning' ? { bg: t.colors.warning.fill, fg: t.colors.warning.text } : { bg: t.colors.surface[4], fg: t.colors.text.secondary };
  return <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: c.bg }}><Text variant="caption" style={{ color: c.fg, fontFamily: fontFiles.bold }}>{text}</Text></View>;
}
