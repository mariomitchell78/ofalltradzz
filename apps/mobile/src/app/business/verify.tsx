import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { preparePhoto } from '@/lib/journey';
import { useProviderProfile } from '@/lib/use-booking';
import { useLicenses, useSubmitLicense, visitErrorMessage } from '@/lib/visit';
import { Banner, Button, Loading, Text, TextField } from '@/ui/components';
import { Card, Header } from '@/ui/record';
import { PhotoTile } from '@/ui/reputation';
import { fontFiles, useTheme } from '@/ui/theme';

/**
 * Get the verified badge (prototype "Verify"). The provider sends their state, license type,
 * number and a photo of the posted license. An OFALLTRADZZ admin checks it with the state board
 * by hand. The photo is private to the provider and staff.
 */
export default function Verify() {
  const t = useTheme();
  const profile = useProviderProfile();
  const licenses = useLicenses();
  const submit = useSubmitLicense();
  const [state, setState] = useState('');
  const [type, setType] = useState('');
  const [number, setNumber] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [insured, setInsured] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (profile.isLoading || licenses.isLoading) return <Loading />;
  const latest = licenses.data?.[0];
  const verified = !!profile.data?.verified;
  const pending = latest?.status === 'pending';

  async function snap() {
    setErr(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9, exif: false };
    const res = perm.granted ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    try { setPhoto(await preparePhoto(res.assets[0].uri)); } catch { setErr('We could not use that photo. Try another.'); }
  }

  async function send() {
    setErr(null);
    if (state.trim().length < 2 || type.trim().length < 2 || number.trim().length < 2) return setErr('Fill in the state, license type and license number.');
    try { await submit.mutateAsync({ state, licenseType: type, licenseNumber: number, photoUri: photo, insured }); } catch (e) { setErr(visitErrorMessage(e)); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Verified badge" />
        <Text variant="title2" accessibilityRole="header">Get your verified badge</Text>
        <Text tone="secondary">We check your license with your state board by hand. Verified providers show a badge on their profile and in Discover. Your license photo is only seen by you and the OFALLTRADZZ team.</Text>
        {verified ? <Banner tone="success">You're verified. The badge shows on your profile.</Banner> : null}
        {latest ? (
          <Card>
            <View style={{ gap: 4 }}>
              <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{latest.licenseType} · {latest.state} · {latest.licenseNumber}</Text>
              <Text tone="secondary">{{ pending: 'Checking. Usually under 24 hours on weekdays.', approved: 'Approved.', rejected: 'Not approved.' }[latest.status]}</Text>
              {latest.staffNote && latest.status === 'rejected' ? <Text variant="footnote">{latest.staffNote}</Text> : null}
            </View>
          </Card>
        ) : null}
        {!verified && !pending ? (
          <>
            <TextField label="State" value={state} onChangeText={setState} maxLength={40} placeholder="e.g. Nevada" />
            <TextField label="License type" value={type} onChangeText={setType} maxLength={80} placeholder="e.g. Cosmetologist" />
            <TextField label="License number" value={number} onChangeText={setNumber} maxLength={40} autoCapitalize="characters" />
            {photo ? <PhotoTile item={{ id: 'lic', providerId: '', uri: photo, caption: 'License photo', category: null, createdAt: '' }} size={140} /> : null}
            <Button variant="secondary" label={photo ? 'Retake license photo' : 'Snap a photo of your posted license'} onPress={() => void snap()} />
            <Pressable accessibilityRole="checkbox" aria-checked={insured} accessibilityState={{ checked: insured }} onPress={() => setInsured(!insured)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 }}>
              <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: insured ? t.colors.accent.fill : t.colors.border.control, backgroundColor: insured ? t.colors.accent.fill : 'transparent' }} />
              <Text style={{ flex: 1 }}>I have liability insurance (optional)</Text>
            </Pressable>
            {err ? <Banner tone="danger">{err}</Banner> : null}
            <Button label="Submit for review" loading={submit.isPending} onPress={send} />
            <Text variant="footnote" tone="secondary" style={{ textAlign: 'center' }}>You can keep setting up while we check.</Text>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
