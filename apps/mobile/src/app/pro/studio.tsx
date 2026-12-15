import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useHours, useProviderProfile, useServices } from '@/lib/use-booking';
import { daysLeft } from '@ofalltradzz/schemas';
import { useMyPlan, useReferrals } from '@/lib/use-growth';
import { Banner, Screen, Text } from '@/ui/components';
import { AccountCard } from '@/ui/account-card';
import { Overline } from '@/ui/record';
import { StudioMonth } from '@/ui/studio-month';
import { fontFiles, useTheme } from '@/ui/theme';
import { RowIcon, type RowIconName } from '@/ui/row-icons';

/** Studio: the business setup a provider needs before clients can book. */
export default function Studio() {
  const profile = useProviderProfile();
  const services = useServices(undefined, true);
  const hours = useHours();
  const plan = useMyPlan();
  const refs = useReferrals();
  const onPaid = !!plan.data && plan.data.plan !== 'free';
  const p = profile.data;
  const activeServices = (services.data ?? []).filter((s) => s.active).length;
  const hourBlocks = hours.data?.length ?? 0;
  const ready = !!p?.businessName && activeServices > 0 && hourBlocks > 0;

  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Studio</Text>
      {p?.isPublic ? (
        <Banner tone="success">Your profile is live. Clients can find you and book.</Banner>
      ) : (
        <Banner tone="info">{ready ? 'Everything is set up. Turn on your profile to take bookings.' : 'Add your business name, at least one service and your hours to take bookings.'}</Banner>
      )}
      {p?.isPublic ? <StudioMonth /> : null}
      <Overline>Your business</Overline>
      <Row href="/business/profile" icon="profile" title="Profile" detail={p?.businessName ? `${p.businessName}${p.isPublic ? ' · Live' : ' · Hidden'}` : 'Add your business name and bio'} done={!!p?.businessName} />
      <Row href="/business/services" icon="services" title="Services" detail={activeServices ? `${activeServices} offered` : 'Add what you offer'} done={activeServices > 0} />
      <Row href="/business/hours" icon="hours" title="Hours and time off" detail={hourBlocks ? `${hourBlocks} weekly ${hourBlocks === 1 ? 'block' : 'blocks'}` : 'Set when clients can book'} done={hourBlocks > 0} />
      <Overline>Grow</Overline>
      <Row href="/business/verify" icon="verified" title="Verified badge" detail={p?.verified ? 'Verified' : 'Send your license to get the badge'} done={!!p?.verified} />
      <Row href="/business/portfolio" icon="portfolio" title="Portfolio" detail="Photos of your work on your profile and in Discover" done={false} />
      <Row href="/business/before-after" icon="beforeAfter" title="Before and after" detail="Pairs from visits, shown only with the client's OK" done={false} />
      <Row href="/business/reviews" icon="reviews" title="Reviews" detail="See what clients said and reply" done={false} />
      <Row href="/business/link" icon="link" title="Booking link and QR code" detail={p?.handle ? `Your link: /p/#${p.handle}` : 'Get a link clients can open to book you'} done={!!p?.handle} />
      <Row href="/business/revenue" icon="earnings" title="Earnings (estimated)" detail="From your listed prices, plus tips and cash you record" done={false} />
      <Row href="/business/pro" icon="pro" title="OFALLTRADZZ Pro" detail={onPaid ? `${plan.data!.plan === 'studio' ? 'Studio' : 'Pro'} · ${daysLeft(plan.data!.endsAt)} days left, no charge` : plan.data?.trialUsed ? 'Free plan. Your trial has ended' : 'Try Pro free for 30 days. No card'} done={onPaid} />
      <Row href="/business/referrals" icon="invite" title="Invite providers" detail={refs.data?.rewarded ? `${refs.data.daysEarned} free Pro days earned` : 'You both get free Pro days when they go live'} done={!!refs.data?.rewarded} />
      <AccountCard current="provider" />
    </Screen>
  );
}

function Row({ href, icon, title, detail, done }: { href: Href; icon: RowIconName; title: string; detail: string; done: boolean }) {
  const t = useTheme();
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${detail}${done ? '. Done' : ''}`} onPress={() => router.push(href)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, opacity: pressed ? 0.85 : 1 })}>
      <View aria-hidden style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.accent.tint }}>
        <RowIcon name={icon} color={t.colors.accent.text} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{title}</Text>
        <Text variant="footnote" tone="secondary">{detail}</Text>
      </View>
      {done ? <View aria-hidden><RowIcon name="check" color={t.colors.accent.text} size={18} /></View> : null}
      <Text aria-hidden tone="secondary">›</Text>
    </Pressable>
  );
}
