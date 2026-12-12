import { useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { beforeAfterErrorMessage, useBeforeAfter, useBeforeAfterActions, type BARequest } from '@/lib/before-after';
import { preparePhoto } from '@/lib/journey';
import { useAuth } from '@/lib/auth';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Header, Overline } from '@/ui/record';
import { PhotoTile } from '@/ui/reputation';
import { fontFiles, useTheme } from '@/ui/theme';

const STATUS: Record<BARequest['status'], string> = { pending: 'Waiting for their OK', approved: 'Approved', declined: 'Declined', withdrawn: 'Withdrawn by the client' };

/**
 * Before and after (prototype "BeforeAfter"). Photos stay private until the client says yes.
 * Then you can add the pair to your portfolio. If the client withdraws, it comes down.
 */
export default function BeforeAfterScreen() {
  const t = useTheme();
  const { user } = useAuth();
  const { client, name, appt } = useLocalSearchParams<{ client?: string; name?: string; appt?: string }>();
  const list = useBeforeAfter();
  const { request, publish } = useBeforeAfterActions();
  const [before, setBefore] = useState<string | null>(null);
  const [after, setAfter] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const mine = (list.data ?? []).filter((r) => r.providerId === user?.id);

  async function pick(set: (u: string) => void) {
    setMsg(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9, exif: false };
    const res = perm.granted ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    try { set(await preparePhoto(res.assets[0].uri)); } catch { setMsg({ tone: 'danger', text: 'We could not use that photo. Try another.' }); }
  }

  async function send() {
    if (!client || !before || !after) return setMsg({ tone: 'danger', text: 'Add a before and an after photo.' });
    try {
      await request.mutateAsync({ clientId: client, beforeUri: before, afterUri: after, caption: caption.trim() || null, appointmentId: appt ?? null });
      setBefore(null); setAfter(null); setCaption('');
      setMsg({ tone: 'success', text: `Sent. ${name ?? 'Your client'} will see it in the app and can say yes or no.` });
    } catch (e) { setMsg({ tone: 'danger', text: beforeAfterErrorMessage(e) }); }
  }

  const slot = (label: string, uri: string | null, set: (u: string) => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${uri ? 'Retake' : 'Add'} ${label} photo`} onPress={() => void pick(set)} style={{ flex: 1, gap: 6 }}>
      {uri ? <Image source={{ uri }} style={{ width: '100%', height: 170, borderRadius: 14 }} resizeMode="cover" /> : (
        <View style={{ height: 170, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: t.colors.border.default, alignItems: 'center', justifyContent: 'center' }}>
          <Text tone="secondary">+ {label}</Text>
        </View>
      )}
      <Text variant="footnote" tone="secondary" style={{ textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Before and after" />
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        {client ? (
          <>
            <Text tone="secondary">Take a before and an after of {name ?? 'your client'}. They stay private until {name ?? 'they'} says yes. Crop out faces unless they want them shown.</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {slot('Before', before, setBefore)}
              {slot('After', after, setAfter)}
            </View>
            <TextField label="Caption (optional)" value={caption} onChangeText={setCaption} maxLength={200} placeholder="e.g. Retwist and style" />
            <Button label={`Ask ${name ?? 'client'} for OK`} loading={request.isPending} onPress={send} />
          </>
        ) : <Text tone="secondary">Start one from a finished visit: open the appointment and tap Before and after.</Text>}
        <Overline>Your requests</Overline>
        {mine.length === 0 ? <Text tone="secondary">None yet.</Text> : null}
        {mine.map((r) => (
          <View key={r.id} style={{ padding: 14, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              {r.afterUri ? <PhotoTile item={{ id: r.id, providerId: r.providerId, uri: r.afterUri, beforeUri: r.beforeUri, caption: r.caption, category: null, createdAt: r.createdAt }} size={84} /> : null}
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{r.clientName}</Text>
                <Text variant="footnote" tone="secondary">{r.published ? 'On your portfolio' : STATUS[r.status]}</Text>
                {r.caption ? <Text variant="footnote">{r.caption}</Text> : null}
              </View>
            </View>
            {r.status === 'approved' && !r.published ? <Button label="Add to portfolio" loading={publish.isPending} onPress={() => void publish.mutateAsync(r).then(() => setMsg({ tone: 'success', text: 'Added to your portfolio.' })).catch((e) => setMsg({ tone: 'danger', text: beforeAfterErrorMessage(e) }))} /> : null}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
