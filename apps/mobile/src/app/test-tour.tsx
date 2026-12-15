import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { appVersion, readTour, testingErrorMessage, toggleTour, useLoadSample, useResetSample, useTestingEnabled } from '@/lib/testing';
import { Banner, Button, Loading, Text } from '@/ui/components';
import { Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

type Task = { id: string; title: string; detail: string; href: Href };
const CLIENT: Task[] = [
  { id: 'record', title: 'Look at your beauty record', detail: 'My Beauty shows hair, locs and sensitivities from the sample data.', href: '/my-beauty' },
  { id: 'edit', title: 'Edit your sensitivities', detail: 'Change something, save, then open History to see the old version.', href: { pathname: '/record/[section]', params: { section: 'sensitivities' } } },
  { id: 'share', title: 'Check in: share your record', detail: 'Make a code, then tap "Let a sample provider scan it".', href: '/share' },
  { id: 'privacy', title: 'See who opened your record', detail: 'Privacy lists every view. Turn a provider\'s access off.', href: '/privacy' },
  { id: 'journey', title: 'Add a hair journey entry', detail: 'Add a length and a note (photos are optional).', href: '/journey/new' },
  { id: 'book', title: 'Book a sample provider', detail: 'Discover, pick Nafeeza, Krit or Nami, then a time. They confirm right away.', href: '/discover' },
  { id: 'message', title: 'Message your provider', detail: 'Inbox: write to Nafeeza. A sample reply comes back.', href: '/inbox' },
  { id: 'visits', title: 'Check your visits', detail: 'Upcoming and past visits, with Nafeeza\'s visit note.', href: '/visits' },
  { id: 'review', title: 'Review a past visit', detail: 'Visits > Review a visit. Stars, what stood out, a few words.', href: '/review' },
  { id: 'reminder', title: 'Open your upcoming visit', detail: "Tap I'll be there, see Before you go and Directions.", href: '/visits' },
  { id: 'camera', title: 'Try the guided photo camera', detail: 'Journey > Add progress > Guided camera. Four angles, with last time as a guide.', href: '/journey/new' },
  { id: 'survey', title: 'Answer the quick survey', detail: 'Four questions about the record.', href: '/survey' },
];
const PROVIDER: Task[] = [
  { id: 'today', title: 'Open Today as a provider', detail: 'Two bookings tomorrow and one request waiting for you.', href: '/pro/today' },
  { id: 'approve', title: 'Approve the waiting request', detail: 'Open it from Today or Calendar and accept it.', href: '/pro/calendar' },
  { id: 'client', title: 'Open a sample client', detail: 'Clients: private notes, tags, rebook date. Add a formula.', href: '/pro/clients' },
  { id: 'link', title: 'Make your booking link', detail: 'Studio > Booking link: pick a name and see the QR code.', href: '/business/link' },
  { id: 'portfolio', title: 'Add a portfolio photo', detail: 'Studio > Portfolio. It shows on your profile and in Discover.', href: '/business/portfolio' },
  { id: 'reply', title: 'Reply to a review', detail: 'Studio > Reviews. Switch views and review yourself first if you have none.', href: '/business/reviews' },
  { id: 'verify', title: 'Send your license for the badge', detail: 'Studio > Verified badge. Use made-up details on the test app.', href: '/business/verify' },
  { id: 'ba', title: 'Ask a client for a before and after', detail: 'Needs a second test account with a finished visit with you. Open that visit > Before and after.', href: '/business/before-after' },
  { id: 'campaign', title: 'Turn on the rebook campaign', detail: 'Studio > Rebook campaign. Set the wait and message. Sample clients are not real accounts, so they get nothing.', href: '/business/campaign' },
  { id: 'trial', title: 'Start a free Pro trial', detail: 'No card. Shows the days left.', href: '/business/pro' },
  { id: 'invite', title: 'See your referral code', detail: 'Studio > Invite providers.', href: '/business/referrals' },
];

/** A guided checklist for testing on one phone. Progress stays on this phone. */
export default function TestTour() {
  const t = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const enabled = useTestingEnabled();
  const load = useLoadSample();
  const reset = useResetSample();
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => { void readTour().then(setDone); }, []);
  if (!user || enabled.isLoading) return <Loading />;
  const isPro = user.roles.includes('provider');

  const row = (task: Task) => {
    const on = done.includes(task.id);
    return (
      <View key={task.id} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default }}>
        <Pressable accessibilityRole="checkbox" aria-checked={on} accessibilityState={{ checked: on }} accessibilityLabel={`Done: ${task.title}`} onPress={() => void toggleTour(task.id).then(setDone)} hitSlop={10}
          style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.colors.accent.fill : 'transparent', borderWidth: 2, borderColor: on ? t.colors.accent.fill : t.colors.border.control }}>
          {on ? <Text variant="footnote" style={{ color: t.colors.accent.onFill, fontFamily: fontFiles.bold }}>✓</Text> : null}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${task.title}. ${task.detail}`} onPress={() => router.push(task.href)} style={{ flex: 1 }}>
          <Text variant="callout" style={{ fontFamily: fontFiles.bold, textDecorationLine: on ? 'line-through' : 'none' }}>{task.title}</Text>
          <Text variant="footnote" tone="secondary">{task.detail}</Text>
        </Pressable>
        <Text tone="secondary">›</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
        <Header title="Test tour" />
        <Text tone="secondary">{done.length} of {CLIENT.length + PROVIDER.length} done. Tap a task to go there, and tick it when it works. If something looks wrong, tap Report a problem.</Text>
        {enabled.data ? (
          <>
            <Banner tone="info">This is the test version. Nafeeza, Krit and Nami are sample providers: they confirm bookings, reply to messages and open your record by themselves.</Banner>
            {load.isSuccess ? <Banner tone="success">Sample data is ready, on both your client and provider sides.</Banner> : null}
            {reset.isSuccess ? <Banner tone="success">Sample data removed. Your own data is untouched.</Banner> : null}
            {load.error || reset.error ? <Banner tone="danger">{testingErrorMessage(load.error ?? reset.error)}</Banner> : null}
            <Button label="Load sample data" loading={load.isPending} onPress={() => load.mutate()} />
            <Button label="Remove sample data" variant="secondary" loading={reset.isPending} onPress={() => reset.mutate()} />
          </>
        ) : (
          <Banner tone="info">Sample data is only on the test version of the app. You can still follow the tour with your own data.</Banner>
        )}
        <Overline>As a client</Overline>
        {CLIENT.map(row)}
        <Overline>As a provider</Overline>
        {!isPro ? <Text variant="footnote" tone="secondary">Load sample data, or use "I also provide services" on Home, to unlock these.</Text> : null}
        {PROVIDER.map(row)}
        <Button label="Report a problem" variant="secondary" onPress={() => router.push({ pathname: '/feedback', params: { from: 'test-tour' } })} />
        <Text variant="footnote" tone="secondary" style={{ textAlign: 'center' }}>Version {appVersion()}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
