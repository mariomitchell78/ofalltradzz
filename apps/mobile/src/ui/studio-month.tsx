import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { dashboardStats, formatPrice, pct, revenueBuckets } from '@ofalltradzz/schemas';
import { useCampaign, useCampaignStats, useRunCampaignOnOpen } from '@/lib/campaign';
import { firstSeenMap, useAppointments, useClientStats, useHours } from '@/lib/use-booking';
import { useRevenue } from '@/lib/use-pro-tools';
import { Text } from './components';
import { PillButton } from './record';
import { StatCard, ymdLocal } from './pro';
import { fontFiles, useTheme } from './theme';

/**
 * Studio's month at a glance (prototype "Studio"): estimated earnings with weekly bars and the
 * change from last month, rebook rate, new clients, average visit, and the rebook campaign.
 * Earnings are estimates from listed prices plus recorded tips and cash; no money moves in the app.
 */
export function StudioMonth() {
  const t = useTheme();
  const router = useRouter();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const appts = useAppointments('provider');
  const hours = useHours();
  const clientStats = useClientStats();
  const entries = useRevenue(ymdLocal(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
  const campaign = useCampaign();
  const stats = useCampaignStats();
  useRunCampaignOnOpen();

  const stat = (appts.data ?? []).map((a) => ({ clientKey: a.providerClientId ?? a.clientId ?? a.id, startsAt: a.startsAt, endsAt: a.endsAt, status: a.status, priceCents: a.priceCents }));
  const months = revenueBuckets(stat, entries.data ?? [], 'month', 2, now);
  const cur = months[1]!;
  const prev = months[0]!;
  const change = prev.total ? Math.round(((cur.total - prev.total) / prev.total) * 100) : null;
  const weeks = revenueBuckets(stat, entries.data ?? [], 'week', 5, now).filter((w) => w.start.getTime() + 7 * 86_400_000 > monthStart.getTime());
  const max = Math.max(1, ...weeks.map((w) => w.total));
  const s = dashboardStats(stat, hours.data ?? [], monthStart, now, firstSeenMap(clientStats.data));
  const avg = cur.visits ? Math.round(cur.services / Math.max(1, cur.visits - cur.unpriced)) : null;
  const monthName = now.toLocaleDateString('en-US', { month: 'long' });

  return (
    <View style={{ gap: 10 }}>
      <View style={{ padding: 16, borderRadius: 20, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, gap: 10 }}>
        <Text variant="footnote" tone="secondary">Earned in {monthName} (estimated)</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
          <Text variant="title1">{formatPrice(cur.total)}</Text>
          {change != null ? <Text variant="footnote" style={{ color: change >= 0 ? t.colors.accent.text : t.colors.text.secondary, fontFamily: fontFiles.bold }}>{change >= 0 ? '+' : ''}{change}% vs {prev.start.toLocaleDateString('en-US', { month: 'short' })}</Text> : null}
        </View>
        <View accessible accessibilityLabel={`Weekly earnings: ${weeks.map((w) => `week of ${w.label}, ${formatPrice(w.total)}`).join('; ')}`} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 90 }}>
          {weeks.map((w, i) => (
            <View key={w.label} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
              <View style={{ width: '100%', height: Math.max(4, (w.total / max) * 70), borderRadius: 6, backgroundColor: i === weeks.length - 1 ? t.colors.accent.fill : t.colors.accent.tint }} />
              <Text variant="footnote" tone="secondary">Wk {i + 1}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <StatCard label="Clients who rebooked" value={pct(s.rebookRate)} hint="of completed visits" accent />
        <StatCard label="No-shows" value={String(s.noShows)} hint="this month" />
        <StatCard label="New clients" value={String(s.newClients)} hint={`${s.returningClients} returning`} />
        <StatCard label="Average visit" value={avg != null ? formatPrice(avg) : '–'} hint="listed price" />
      </View>
      <View style={{ padding: 16, borderRadius: 20, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>Rebook campaign</Text>
          <Text variant="footnote" style={{ color: campaign.data?.enabled ? t.colors.accent.text : t.colors.text.secondary, fontFamily: fontFiles.bold }}>{campaign.data?.enabled ? 'On' : 'Off'}</Text>
        </View>
        <Text variant="footnote" tone="secondary">
          {campaign.data?.enabled
            ? `Sent ${campaign.data.weeks} weeks after a visit, to clients with nothing booked. ${stats.data?.sent ?? 0} sent this month, ${stats.data?.booked ?? 0} booked from it.`
            : 'Message clients automatically when they are due to come back.'}
        </Text>
        <PillButton label={campaign.data?.enabled ? 'Edit message' : 'Set it up'} onPress={() => router.push('/business/campaign')} />
      </View>
    </View>
  );
}
