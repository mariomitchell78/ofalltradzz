import { useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { angleLabel, angles, preparePhoto, type Angle } from '@/lib/journey';
import { useJourney } from '@/lib/use-journey';
import { Banner, Button, Text } from '@/ui/components';
import { Header } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

const TIPS: Record<Angle, string> = {
  front: 'Face the camera, chin level. Hair down if you can.',
  back: 'Turn around. Ask someone to help, or use a timer and a mirror.',
  left: 'Turn so your left side faces the camera. Ear in the middle of the frame.',
  right: 'Turn so your right side faces the camera. Ear in the middle of the frame.',
};

/**
 * Guided capture (prototype "JourneyCapture"): the live camera walks you through the four
 * angles, with last time's photo as a faint guide so each shot lines up. Photos are
 * re-encoded (no location data) and handed to the entry screen to add length and a note.
 */
export default function GuidedCapture() {
  const t = useTheme();
  const router = useRouter();
  const cam = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const journey = useJourney();
  const [step, setStep] = useState(0);
  const [shots, setShots] = useState<Partial<Record<Angle, string>>>({});
  const [ghost, setGhost] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const angle = angles[step]!;
  const last = journey.data?.find((e) => e.photos.some((p) => p.angle === angle))?.photos.find((p) => p.angle === angle)?.uri;

  function finish(all: Partial<Record<Angle, string>>) {
    router.replace({ pathname: '/journey/new', params: Object.fromEntries(Object.entries(all).filter(([, v]) => !!v)) as Record<string, string> });
  }
  function next(all: Partial<Record<Angle, string>>) {
    if (step >= angles.length - 1) return finish(all);
    setStep(step + 1);
  }

  async function shoot() {
    if (!cam.current || busy) return;
    setBusy(true); setErr(null);
    try {
      const pic = await cam.current.takePictureAsync({ quality: 0.9, exif: false });
      const uri = await preparePhoto(pic.uri);
      const all = { ...shots, [angle]: uri };
      setShots(all);
      next(all);
    } catch {
      setErr('That photo did not work. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!permission) return <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }} />;
  if (!permission.granted) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen, padding: 20, gap: 14 }}>
        <Header title="Progress photos" />
        <Text>To take guided photos, allow the camera. Your photos stay private unless you share them.</Text>
        <Button label="Allow camera" onPress={() => void requestPermission()} />
        <Button label="Choose photos instead" variant="secondary" onPress={() => router.replace('/journey/new')} />
      </SafeAreaView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView ref={cam} style={{ flex: 1 }} facing="back" />
      {ghost && last ? <Image source={{ uri: last }} accessibilityElementsHidden importantForAccessibility="no" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.3 }} resizeMode="cover" /> : null}
      <SafeAreaView pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'space-between' }}>
        <View style={{ padding: 16, gap: 6, backgroundColor: 'rgba(6,8,13,0.6)' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={{ minWidth: 44, minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: '#F4F5F7', fontFamily: fontFiles.bold }}>Close</Text>
            </Pressable>
            <Text accessibilityRole="header" style={{ color: '#F4F5F7', fontFamily: fontFiles.bold }}>{step + 1} of 4 · {angleLabel[angle]}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Skip ${angleLabel[angle]}`} onPress={() => next(shots)} style={{ minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'flex-end' }}>
              <Text style={{ color: '#F4F5F7' }}>Skip</Text>
            </Pressable>
          </View>
          <Text style={{ color: '#D7DBE5' }}>{TIPS[angle]}</Text>
          {err ? <Banner tone="danger">{err}</Banner> : null}
        </View>
        <View style={{ padding: 20, gap: 14, alignItems: 'center', backgroundColor: 'rgba(6,8,13,0.6)' }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {angles.map((a, i) => (
              <View key={a} style={{ width: 54, height: 54, borderRadius: 12, borderWidth: 2, borderColor: i === step ? t.colors.accent.fill : 'rgba(255,255,255,0.25)', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                {shots[a] ? <Image source={{ uri: shots[a] }} style={{ width: 54, height: 54 }} accessibilityLabel={`${angleLabel[a]} taken`} /> : <Text variant="footnote" style={{ color: '#A3ACC0' }}>{angleLabel[a].split(' ')[0]}</Text>}
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 28 }}>
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: ghost }} accessibilityLabel="Show last photo as a guide" disabled={!last} onPress={() => setGhost(!ghost)} style={{ minWidth: 60, minHeight: 44, justifyContent: 'center', opacity: last ? 1 : 0.4 }}>
              <Text style={{ color: ghost && last ? t.colors.accent.fill : '#F4F5F7', fontFamily: fontFiles.bold }}>Last</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Take ${angleLabel[angle]} photo`} onPress={() => void shoot()} disabled={busy}
              style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 5, borderColor: '#F4F5F7', backgroundColor: busy ? 'rgba(255,255,255,0.3)' : t.colors.accent.fill }} />
            <Pressable accessibilityRole="button" accessibilityLabel="Done, add details" onPress={() => finish(shots)} style={{ minWidth: 60, minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: '#F4F5F7', fontFamily: fontFiles.bold }}>Done</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
