import { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { usePortfolio, useRatings, useReviews } from '@/lib/use-reputation';
import { PhotoTile, RatingLine, ReviewCard } from '@/ui/reputation';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatServicePrice, formatServiceTime, sectionByKey } from '@ofalltradzz/schemas';
import type { Service } from '@/lib/booking';
import { providerTheme, type ProviderTheme } from '@ofalltradzz/tokens';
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
  // The provider's chosen theme colors their header panel, Book buttons and links (Rio, 2026-12-14).
  const th = providerTheme(p?.theme);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Header title="Provider" />
        {!visible ? (
          <EmptyState title="Not available" body="This provider is not taking bookings right now." />
        ) : (
          <>
            <View style={{ gap: 6, ...(th.panel ? { backgroundColor: th.panel, borderRadius: 20, padding: 16 } : {}) }}>
              <Text variant="title1" accessibilityRole="header" style={th.panel ? { color: th.panelText } : undefined}>{p.businessName ?? 'Provider'}</Text>
              <Text tone="secondary" style={th.panel ? { color: th.panelMuted } : undefined}>{[p.city, p.region].filter(Boolean).join(', ') || 'Location not listed'}</Text>
              <RatingLine rating={ratings.data?.[p.userId]} />
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                <Tag text={p.verified ? 'Verified by OFALLTRADZZ' : 'Not yet verified'} accent={p.verified} />
                {p.startedYear ? <Tag text={`${Math.max(1, new Date().getFullYear() - p.startedYear)} yrs experience`} /> : null}
                {p.specialties.map((k) => <Tag key={k} text={sectionByKey[k].label} />)}
              </View>
            </View>
            {p.bio ? <Text>{p.bio}</Text> : null}
            {p.specialties.length ? <Text variant="footnote" tone="secondary">Specialties are self-reported by the provider.</Text> : null}
            {p.instagramHandle ? (
              <Pressable accessibilityRole="link" accessibilityLabel={`See more work on Instagram, @${p.instagramHandle}`} onPress={() => void Linking.openURL(`https://www.instagram.com/${p.instagramHandle}/`)}
                style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
                <Text style={{ color: th.panel ? th.link : t.colors.accent.text, fontFamily: fontFiles.bold }}>See more work on Instagram · @{p.instagramHandle} ›</Text>
              </Pressable>
            ) : null}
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
                <Text variant="footnote" tone="secondary">{formatServicePrice(s)} · {formatServiceTime(s)}</Text>
                {s.description ? <ServiceDescription service={s} theme={th} /> : null}
                {p.userId !== user?.id ? (
                  <View style={{ marginTop: 12 }}>
                    <ThemedButton theme={th} label={`Book ${s.name}`} onPress={() => router.push({ pathname: '/book', params: { service: s.id, provider: p.userId } })} />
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

/** A service description, cut to three lines with "See more" when it is long. */
function ServiceDescription({ service, theme }: { service: Service; theme: ProviderTheme }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const long = (service.description ?? '').length > 140;
  return (
    <View style={{ marginTop: 6, gap: 2 }}>
      <Text variant="footnote" numberOfLines={open || !long ? undefined : 3}>{service.description}</Text>
      {long ? (
        <Pressable accessibilityRole="button" accessibilityLabel={open ? `Show less of ${service.name}` : `See more about ${service.name}`} onPress={() => setOpen(!open)} hitSlop={12}
          style={{ minHeight: 32, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <Text variant="footnote" style={{ color: theme.panel && t.scheme === 'dark' ? theme.link : t.colors.accent.text, fontFamily: fontFiles.bold }}>{open ? 'Show less' : 'See more'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The provider's Book button: their theme's accent, with a contrast-checked text color. */
function ThemedButton({ theme, label, onPress }: { theme: ProviderTheme; label: string; onPress: () => void }) {
  const t = useTheme();
  if (!theme.panel) return <Button label={label} onPress={onPress} />;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({ minHeight: t.minTouchTarget + 4, borderRadius: t.radius.pill, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, opacity: pressed ? 0.85 : 1 })}>
      <Text variant="callout" style={{ color: theme.onAccent, fontFamily: fontFiles.bold }}>{label}</Text>
    </Pressable>
  );
}
