import { useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { parseRecordDate } from '@ofalltradzz/schemas';
import { angleLabel, angles, preparePhoto, type Angle, type JourneyPhoto } from '@/lib/journey';
import { useAddJourney } from '@/lib/use-journey';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { PhotoBox } from '@/ui/journey';
import { Chip, Header, Overline } from '@/ui/record';
import { useTheme } from '@/ui/theme';

const FEELINGS = ['Moisturized', 'Dry', 'Itchy scalp', 'Shedding', 'Thinning edges', 'Wash day'];
const today = () => new Date().toISOString().slice(0, 10);

/** Guided capture: four angles, length and a note. */
export default function NewJourneyEntry() {
  const t = useTheme();
  const router = useRouter();
  const add = useAddJourney();
  const [source, setSource] = useState<'camera' | 'library'>('camera');
  const params = useLocalSearchParams<Partial<Record<Angle, string>>>();
  const [photos, setPhotos] = useState<Partial<Record<Angle, string>>>(() => Object.fromEntries(angles.filter((a) => typeof params[a] === 'string' && params[a]).map((a) => [a, params[a] as string])));
  const [feel, setFeel] = useState<string[]>([]);
  const [takenOn, setTakenOn] = useState(today());
  const [length, setLength] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [working, setWorking] = useState<Angle | null>(null);

  async function pick(angle: Angle) {
    setErr(null);
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9, exif: false, allowsEditing: false };
    let res: ImagePicker.ImagePickerResult;
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setErr('Allow the camera in Settings, or choose from your library instead.');
      res = await ImagePicker.launchCameraAsync(opts);
    } else {
      res = await ImagePicker.launchImageLibraryAsync(opts);
    }
    if (res.canceled || !res.assets[0]) return;
    setWorking(angle);
    try {
      const uri = await preparePhoto(res.assets[0].uri);
      setPhotos((p) => ({ ...p, [angle]: uri }));
    } catch {
      setErr('We could not use that photo. Try another.');
    } finally {
      setWorking(null);
    }
  }

  async function save() {
    const n = length.trim() ? Number(length.replace(',', '.')) : null;
    if (n != null && (Number.isNaN(n) || n < 0 || n > 80)) return setErr('Use a length from 0 to 80 inches.');
    const day = parseRecordDate(takenOn);
    if (day?.length !== 10) return setErr('Use a full date like 10/01/2026.');
    if (!Object.keys(photos).length && n == null && !note.trim() && !feel.length) return setErr('Add at least one photo, a length or a note.');
    const list: JourneyPhoto[] = angles.filter((a) => photos[a]).map((a) => ({ angle: a, uri: photos[a]! }));
    try {
      await add.mutateAsync({ takenOn: day, lengthIn: n, note: [feel.length ? `Feels: ${feel.join(', ').toLowerCase()}.` : '', note.trim()].filter(Boolean).join(' ') || null, photos: list });
      router.back();
    } catch {
      setErr('We could not save this entry. Please try again.');
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Header title="Add progress" />
        <Text tone="secondary">Same light and same spot each time makes progress easier to see.</Text>
        {Platform.OS !== 'web' ? <Button label="Guided camera: 4 angles" variant="secondary" onPress={() => router.replace('/journey/capture')} /> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="Camera" selected={source === 'camera'} onPress={() => setSource('camera')} />
          <Chip label="Photo library" selected={source === 'library'} onPress={() => setSource('library')} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {angles.map((a) => (
            <Pressable key={a} accessibilityRole="button" accessibilityLabel={`${photos[a] ? 'Retake' : 'Add'} ${angleLabel[a]} photo`} onPress={() => pick(a)} style={{ flexBasis: '47%', flexGrow: 1, gap: 6 }}>
              <PhotoBox uri={photos[a]} label={working === a ? 'Preparing…' : `+ ${angleLabel[a]}`} size={150} />
              <Text variant="footnote" tone="secondary" style={{ textAlign: 'center' }}>{angleLabel[a]}</Text>
            </Pressable>
          ))}
        </View>
        <Overline>Details</Overline>
        <TextField label="Date" value={takenOn} onChangeText={setTakenOn} placeholder="MM/DD/YYYY" maxLength={20} />
        <TextField label="Length (in)" value={length} onChangeText={setLength} keyboardType="decimal-pad" maxLength={5} placeholder="For example 8.5" />
        <Overline>How does your hair feel?</Overline>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {FEELINGS.map((f) => <Chip key={f} label={f} selected={feel.includes(f)} onPress={() => setFeel((s) => (s.includes(f) ? s.filter((x) => x !== f) : [...s, f]))} />)}
        </View>
        <TextField label="Note (optional)" value={note} onChangeText={setNote} maxLength={300} placeholder="Wash day, new routine, after a trim…" />
        {err ? <Banner tone="danger">{err}</Banner> : null}
        <Button label="Save" onPress={save} loading={add.isPending} />
        <Text variant="footnote" tone="secondary">We remove location and camera details from photos before saving them.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
