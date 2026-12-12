import { ScrollView, View } from 'react-native';
import { usePortfolio, useRatings, useReviews } from '@/lib/use-reputation';
import { PhotoTile, RatingLine, ReviewCard } from '@/ui/reputation';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatDuration, formatPrice, sectionByKey } from '@ofalltradzz/schemas';
import { useAuth } from '@/lib/auth';
import { useProviderProfile, useServices } from '@/lib/use-booking';
import { Button, EmptyState, Loading, Text } from '@/ui/components';
import { Card, Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/** A provider's public profile, with their services and a Book button for each. */
export default function ProviderProfileScreen() {
  const t = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useProviderProfile(id);
  const services = useServices(id);
  const ratings = useRatings(id ? [id] : []);
  const reviews = useReviews(id);
  const portfolio = usePortfolio(id ? [id] : []);
  if (profile.isLoading) return <Loading />;
  const p = profile.data;
  const visible = p && (p.isPublic || p.userId === user?.id);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Header title="Provider" />
        {!visible ? (
          <EmptyState title="Not available" body="This provider is not taking bookings right now." />
        ) : (
          <>
            <View style={{ gap: 6 }}>
              <Text variant="title1" accessibilityRole="header">{p.businessName ?? 'Provider'}</Text>
              <Text tone="secondary">{[p.city, p.region].filter(Boolean).join(', ') || 'Location not listed'}</Text>
              <RatingLine rating={ratings.data?.[p.userId]} />
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                <Tag text={p.verified ? 'Verified by OFALLTRADZZ' : 'Not yet verified'} accent={p.verified} />
                {p.startedYear ? <Tag text={`${Math.max(1, new Date().getFullYear() - p.startedYear)} yrs experience`} /> : null}
                {p.specialties.map((k) => <Tag key={k} text={sectionByKey[k].label} />)}
              </View>
            </View>
            {p.bio ? <Text>{p.bio}</Text> : null}
            {p.specialties.length ? <Text variant="footnote" tone="secondary">Specialties are self-reported by the provider.</Text> : null}
            {(portfolio.data ?? []).length ? (
              <>
                <Overline>Portfolio</Overline>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                  {(portfolio.data ?? []).map((ph) => (
                    <View key={ph.id} style={{ width: 150, gap: 4 }}>
                      <PhotoTile item={ph} size={150} />
                      {ph.caption ? <Text variant="footnote" tone="secondary" numberOfLines={2}>{ph.caption}</Text> : null}
                    </View>
                  ))}
                </ScrollView>
              </>
            ) : null}
            <Overline>Services</Overline>
            {(services.data ?? []).length === 0 ? <Text tone="secondary">No services listed yet.</Text> : null}
            {(services.data ?? []).map((s) => (
              <Card key={s.id}>
                <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{s.name}</Text>
                <Text variant="footnote" tone="secondary">{formatDuration(s.durationMinutes)} · {formatPrice(s.priceCents, s.priceFrom)}</Text>
                {s.description ? <Text variant="footnote" style={{ marginTop: 6 }}>{s.description}</Text> : null}
                {p.userId !== user?.id ? (
                  <View style={{ marginTop: 12 }}>
                    <Button label={`Book ${s.name}`} onPress={() => router.push({ pathname: '/book', params: { service: s.id, provider: p.userId } })} />
                  </View>
                ) : null}
              </Card>
            ))}
            <Overline>Reviews</Overline>
            {(reviews.data ?? []).length === 0 ? <Text tone="secondary">No reviews yet. Only clients who finished a visit can review.</Text> : null}
            {(reviews.data ?? []).map((r) => <ReviewCard key={r.id} r={r} />)}
            <Overline>Cancellation policy</Overline>
            <Text tone="secondary">{p.cancellationPolicy ?? 'No policy listed. Let the provider know as early as you can if you need to cancel.'}</Text>
            <Text variant="footnote" tone="secondary">Prices are set by the provider and paid to them directly. OFALLTRADZZ does not take payments yet.</Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Tag({ text, accent = false }: { text: string; accent?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: accent ? t.colors.accent.tint : t.colors.surface[3] }}>
      <Text variant="footnote" style={{ color: accent ? t.colors.accent.fill : t.colors.text.secondary, fontFamily: fontFiles.bold }}>{text}</Text>
    </View>
  );
}
