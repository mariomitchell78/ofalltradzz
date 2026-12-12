import { useEffect, useState } from 'react';
import { Platform, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { handleSchema, suggestHandle } from '@ofalltradzz/schemas';
import { bookingErrorMessage } from '@/lib/booking';
import { bookingPageUrl, bookingShareMessage } from '@/lib/booking-link';
import { useProviderProfile, useSaveProfile } from '@/lib/use-booking';
import { Banner, Button, Loading, Text, TextField } from '@/ui/components';
import { Card, Header, Overline } from '@/ui/record';
import { useTheme } from '@/ui/theme';

/** Booking link and QR code: one short link clients open to see services and book. */
export default function BookingLinkSettings() {
  const t = useTheme();
  const profile = useProviderProfile();
  const save = useSaveProfile();
  const p = profile.data;
  const [handle, setHandle] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  useEffect(() => { if (p) setHandle(p.handle ?? (p.businessName ? suggestHandle(p.businessName) : '')); }, [p]);
  if (profile.isLoading || !p) return <Loading />;

  async function submit() {
    setMsg(null);
    const parsed = handleSchema.safeParse(handle);
    if (!parsed.success) return setMsg({ tone: 'danger', text: parsed.error.issues[0]?.message ?? 'Check the link name.' });
    try {
      await save.mutateAsync({ handle: parsed.data });
      setHandle(parsed.data);
      setMsg({ tone: 'success', text: 'Your booking link is saved.' });
    } catch (e) {
      setMsg({ tone: 'danger', text: bookingErrorMessage(e) });
    }
  }

  const url = p.handle ? bookingPageUrl(p.handle) : null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Booking link" />
        <Text tone="secondary">Share one link in your bio, texts and at your station. It shows your services, prices and open times, and opens the app to book.</Text>
        {!p.isPublic ? <Banner tone="warning">Your profile is hidden, so the link shows "not taking bookings" until you turn it on in Profile.</Banner> : null}
        <TextField label="Link name" value={handle} onChangeText={(v) => setHandle(v.toLowerCase())} autoCapitalize="none" autoCorrect={false} maxLength={30} placeholder="mayas-studio" />
        <Text variant="footnote" tone="secondary">{bookingPageUrl(handle || 'your-name')}</Text>
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        <Button label={p.handle ? 'Update link' : 'Save link'} loading={save.isPending} onPress={submit} />
        {url ? (
          <>
            <Overline>Your QR code</Overline>
            <Card>
              <View style={{ alignItems: 'center', gap: 12 }}>
                <View style={{ padding: 12, backgroundColor: '#FFFFFF', borderRadius: 16 }} accessible accessibilityLabel={`QR code for ${url}`}>
                  <QRCode value={url} size={200} color="#06231C" backgroundColor="#FFFFFF" />
                </View>
                <Text variant="footnote" tone="secondary" selectable style={{ textAlign: 'center' }}>{url}</Text>
              </View>
            </Card>
            <Text variant="footnote" tone="secondary">Clients scan it with their phone camera. Print it or show it at your station.</Text>
            {Platform.OS !== 'web' ? <Button label="Share link" variant="secondary" onPress={() => Share.share({ message: bookingShareMessage(p.businessName ?? 'me', p.handle!) })} /> : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
