import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useProInterest, useSetProInterest } from '@/lib/use-pro-tools';
import { Banner, Button, Text } from '@/ui/components';
import { Card, Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

const PLANS = [
  { key: 'pro' as const, name: 'Pro', for: 'For independent providers', perks: ['Deposits and card payments when they launch', 'Automatic rebook reminders to clients', 'More booking-page options'] },
  { key: 'studio' as const, name: 'Studio', for: 'For studios with a team', perks: ['Everything in Pro', 'Shared calendar and team schedules', 'Studio-wide earnings'] },
];

/**
 * Pro interest test. Tapping "Start free trial" only records interest: nothing is
 * charged, no card is asked for and no feature changes. We say so plainly.
 */
export default function ProInterest() {
  const t = useTheme();
  const interest = useProInterest();
  const set = useSetProInterest();
  const chosen = interest.data?.plan ?? null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Header title="OFALLTRADZZ Pro" />
        <Text tone="secondary">Pro is not available yet. Everything you use today stays free during the pilot. Tell us which plan you would try, and we'll offer you a free trial first when it launches.</Text>
        {chosen ? <Banner tone="success">You're on the list for the {chosen === 'pro' ? 'Pro' : 'Studio'} free trial. We'll let you know when it's ready. Nothing has been charged.</Banner> : null}
        {PLANS.map((p) => (
          <Card key={p.key}>
            <View style={{ gap: 8 }}>
              <Text variant="title3" style={{ fontFamily: fontFiles.display }}>{p.name}</Text>
              <Text variant="footnote" tone="secondary">{p.for}</Text>
              {p.perks.map((x) => <Text key={x}>• {x}</Text>)}
              <Text variant="footnote" tone="secondary">Price to be announced before any trial ends.</Text>
              {chosen === p.key
                ? <Button label="Leave the list" variant="secondary" loading={set.isPending} onPress={() => set.mutate(null)} />
                : <Button label={`Start free trial of ${p.name}`} loading={set.isPending} onPress={() => set.mutate(p.key)} />}
            </View>
          </Card>
        ))}
        <Overline>What this does</Overline>
        <Text variant="footnote" tone="secondary">It saves your choice so we know how many providers want Pro. No card, no charge, and you can leave the list at any time. Your clients' records are never sold or used for ads, on any plan.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
