import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { daysLeft } from '@ofalltradzz/schemas';
import { growthErrorMessage } from '@/lib/growth';
import { useMyPlan, useStartTrial } from '@/lib/use-growth';
import { Banner, Button, Loading, Text } from '@/ui/components';
import { Card, Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

const PLANS = [
  { key: 'pro' as const, name: 'Pro', for: 'For independent providers', perks: ['Rebook messages to clients who are due', 'Earnings history beyond this month', 'Priority support during the pilot'] },
  { key: 'studio' as const, name: 'Studio', for: 'For studios with a team', perks: ['Everything in Pro', 'Team features as they launch', 'Studio-wide earnings'] },
];

/**
 * Plans and the free trial. No card and no charge: a trial simply ends. While the
 * pilot is free, every feature is on for everyone and we say so.
 */
export default function ProPlans() {
  const t = useTheme();
  const router = useRouter();
  const plan = useMyPlan();
  const start = useStartTrial();
  if (plan.isLoading) return <Loading />;
  const p = plan.data;
  const left = daysLeft(p?.endsAt);
  const onPaid = p && p.plan !== 'free';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Header title="OFALLTRADZZ Pro" />
        {p?.pilotAllFree ? <Banner tone="info">During the pilot every feature is free for everyone. A trial still lets you try Pro now and keeps your days when the pilot ends.</Banner> : null}
        {onPaid ? (
          <Banner tone="success">You're on {p.plan === 'studio' ? 'Studio' : 'Pro'}{p.source === 'trial' ? ' (free trial)' : p.source === 'referral' ? ' (referral reward)' : ''}. {left} day{left === 1 ? '' : 's'} left. Nothing will be charged.</Banner>
        ) : p?.trialUsed ? (
          <Banner tone="info">Your free trial has ended. You're on the free plan, and you keep everything you made.</Banner>
        ) : null}
        {start.error ? <Banner tone="danger">{growthErrorMessage(start.error)}</Banner> : null}
        {PLANS.map((x) => (
          <Card key={x.key}>
            <View style={{ gap: 8 }}>
              <Text variant="title3" style={{ fontFamily: fontFiles.display }}>{x.name}</Text>
              <Text variant="footnote" tone="secondary">{x.for}</Text>
              {x.perks.map((k) => <Text key={k}>• {k}</Text>)}
              {p?.plan === x.key ? <Text variant="footnote" tone="secondary">Your current plan.</Text>
                : !p?.trialUsed && !onPaid ? <Button label={`Start 30-day free trial of ${x.name}`} loading={start.isPending && start.variables === x.key} onPress={() => start.mutate(x.key)} />
                : null}
            </View>
          </Card>
        ))}
        <Button label="Earn free Pro days by inviting providers" variant="secondary" onPress={() => router.push('/business/referrals')} />
        <Overline>What a trial does</Overline>
        <Text variant="footnote" tone="secondary">No card, no charge, and it ends by itself. Prices will be announced before anyone is asked to pay. Your clients' records are never sold or used for ads, on any plan.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
