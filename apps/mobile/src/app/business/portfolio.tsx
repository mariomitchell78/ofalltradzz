import { useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { sectionByKey, serviceCategories, type RecordSectionKey } from '@ofalltradzz/schemas';
import { useAuth } from '@/lib/auth';
import { preparePhoto } from '@/lib/journey';
import { PORTFOLIO_MAX, reputationErrorMessage } from '@/lib/reputation';
import { usePortfolio, usePortfolioActions } from '@/lib/use-reputation';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Chip, Header, Overline } from '@/ui/record';
import { PhotoTile } from '@/ui/reputation';
import { fontFiles, useTheme } from '@/ui/theme';

/**
 * Portfolio (prototype "Portfolio"): photos of your work, shown on your public profile and
 * on Discover. Photos are public. Re-encoding strips location data. Instagram import is later.
 */
export default function Portfolio() {
  const t = useTheme();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const items = usePortfolio(user ? [user.id] : []);
  const { add, remove } = usePortfolioActions();
  const [uri, setUri] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [category, setCategory] = useState<RecordSectionKey | null>(null);
  const [consent, setConsent] = useState(false);
  const [filter, setFilter] = useState<RecordSectionKey | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const list = (items.data ?? []).filter((p) => !filter || p.category === filter);
  const size = Math.floor((Math.min(width, 520) - 40 - 20) / 3);

  async function pick(source: 'camera' | 'library') {
    setMsg(null);
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9, exif: false };
    let res: ImagePicker.ImagePickerResult;
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setMsg({ tone: 'danger', text: 'Allow the camera in Settings, or choose from your library instead.' });
      res = await ImagePicker.launchCameraAsync(opts);
    } else res = await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets[0]) return;
    try { setUri(await preparePhoto(res.assets[0].uri)); } catch { setMsg({ tone: 'danger', text: 'We could not use that photo. Try another.' }); }
  }

  async function save() {
    if (!uri) return;
    if (!consent) return setMsg({ tone: 'danger', text: 'Confirm the client agreed to this photo being shown (or that no client is in it).' });
    try {
      await add.mutateAsync({ uri, caption: caption.trim() || null, category });
      setUri(null); setCaption(''); setCategory(null); setConsent(false);
      setMsg({ tone: 'success', text: 'Added to your portfolio.' });
    } catch (e) { setMsg({ tone: 'danger', text: reputationErrorMessage(e) }); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="My portfolio" />
        <Text tone="secondary">Show your best work. Photos appear on your profile and in Discover, for anyone to see. {items.data?.length ?? 0} of {PORTFOLIO_MAX}.</Text>
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        {uri ? (
          <View style={{ gap: 12, padding: 16, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default }}>
            <PhotoTile item={{ id: 'new', providerId: '', uri, caption: 'New photo', category: null, createdAt: '' }} size={160} />
            <TextField label="Caption (optional)" value={caption} onChangeText={setCaption} maxLength={200} placeholder="e.g. Retwist and barrel twists" />
            <Overline>Service</Overline>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {serviceCategories.map((k) => <Chip key={k} label={sectionByKey[k].label} selected={category === k} onPress={() => setCategory(category === k ? null : k)} />)}
            </View>
            <Pressable accessibilityRole="checkbox" aria-checked={consent} accessibilityState={{ checked: consent }} onPress={() => setConsent(!consent)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 }}>
              <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: consent ? t.colors.accent.fill : t.colors.border.default, backgroundColor: consent ? t.colors.accent.fill : 'transparent' }} />
              <Text style={{ flex: 1 }}>The client agreed to this photo being shown, or no client is in it.</Text>
            </Pressable>
            <Button label="Add to portfolio" loading={add.isPending} onPress={save} />
            <Button label="Cancel" variant="secondary" onPress={() => setUri(null)} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button label="Take photo" onPress={() => void pick('camera')} /></View>
            <View style={{ flex: 1 }}><Button label="Choose photo" variant="secondary" onPress={() => void pick('library')} /></View>
          </View>
        )}
        {(items.data ?? []).length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip label={`All ${items.data!.length}`} selected={!filter} onPress={() => setFilter(null)} />
            {serviceCategories.filter((k) => items.data!.some((p) => p.category === k)).map((k) => (
              <Chip key={k} label={`${sectionByKey[k].label} ${items.data!.filter((p) => p.category === k).length}`} selected={filter === k} onPress={() => setFilter(filter === k ? null : k)} />
            ))}
          </ScrollView>
        ) : <Text tone="secondary">No photos yet. Add a few of your favorite looks.</Text>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {list.map((p) => (
            <View key={p.id} style={{ width: size, gap: 4 }}>
              <PhotoTile item={p} size={size} onPress={() => setSelected(selected === p.id ? null : p.id)} />
              {selected === p.id ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Remove this photo" onPress={() => void remove.mutateAsync(p.id).then(() => setSelected(null))} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text variant="footnote" tone="danger" style={{ fontFamily: fontFiles.bold }}>Remove</Text>
                </Pressable>
              ) : p.category ? <Text variant="footnote" tone="secondary">{sectionByKey[p.category].label}</Text> : null}
            </View>
          ))}
        </View>
        <Text variant="footnote" tone="secondary">Tap a photo to remove it. Importing from Instagram comes later.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
