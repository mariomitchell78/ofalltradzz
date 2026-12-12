import { useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { referralCodeSchema } from '@ofalltradzz/schemas';
import { useAuth } from '@/lib/auth';
import { growthApi, growthErrorMessage } from '@/lib/growth';
import { useRedeemReferral, useReferralCode, useReferrals } from '@/lib/use-growth';
import { Banner, Button, Loading, Text, TextField } from '@/ui/components';
import { Card, Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/** Provider referrals. The reward is free Pro days for both sides, never money. */
export default function Referrals() {
  const t = useTheme();
  const { user } = useAuth();
  const code = useReferralCode();
  const r = useReferrals();
  const redeem = useRedeemReferral();
  const [entry, setEntry] = useState('');
  const [entryErr, setEntryErr] = useState<string | undefined>();
  if (code.isLoading || r.isLoading) return <Loading />;
  const s = r.data;

  async function share() {
    if (!code.data || !user) return;
    void growthApi.track(user.id, 'referral_shared');
    await Share.share({ message: `I book my clients with OFALLTRADZZ. Sign up as a provider and enter my code ${code.data} to get ${s?.rewardDays ?? 30} free days of Pro.` });
  }
  function submit() {
    const parsed = referralCodeSchema.safeParse(entry);
    if (!parsed.success) return setEntryErr(parsed.error.issues[0]?.message);
    setEntryErr(undefined);
    redeem.mutate(parsed.data, { onSuccess: () => setEntry('') });
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Invite providers" />
        <Text tone="secondary">When a provider you invite goes live, you both get {s?.rewardDays ?? 30} free days of Pro.</Text>
        {code.error ? <Banner tone="danger">{growthErrorMessage(code.error)}</Banner> : null}
        {code.data ? (
          <Card>
            <View style={{ gap: 10, alignItems: 'center' }}>
              <Text variant="footnote" tone="secondary">Your code</Text>
              <Text variant="title1" accessibilityLabel={`Your code ${code.data.split('').join(' ')}`} style={{ fontFamily: fontFiles.display, letterSpacing: 4 }}>{code.data}</Text>
              <Button label="Share your code" onPress={share} />
            </View>
          </Card>
        ) : null}
        <Overline>So far</Overline>
        <Text>{s?.joined ?? 0} joined with your code · {s?.rewarded ?? 0} went live · {s?.daysEarned ?? 0} free days earned</Text>
        {s && s.capped > 0 ? <Text variant="footnote" tone="secondary">{s.capped} more went live after you reached this year's limit of {s.cap} rewards.</Text> : null}

        <Overline>Were you invited?</Overline>
        {s?.usedCode ? (
          <Banner tone="success">You joined with code {s.usedCode}. Your free days are added when your profile goes live.</Banner>
        ) : (
          <>
            <TextField label="Referral code" value={entry} onChangeText={setEntry} autoCapitalize="characters" autoCorrect={false} error={entryErr} />
            {redeem.error ? <Banner tone="danger">{growthErrorMessage(redeem.error)}</Banner> : null}
            <Button label="Use code" variant="secondary" loading={redeem.isPending} onPress={submit} />
          </>
        )}
        <Overline>Terms</Overline>
        <Text variant="footnote" tone="secondary">Rewards are free Pro days, not money, and can't be exchanged for cash. A code works for new provider accounts in their first 30 days, once per account, and not on your own account. Each side's reward is added when the invited provider's profile goes live. You can earn up to {s?.cap ?? 12} rewards a year. We may remove rewards earned through fake accounts.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
