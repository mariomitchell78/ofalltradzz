import { useRef, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { useRedeem } from '@/lib/use-sharing';
import { codeFromScan, normalizeCode } from '@/lib/sharing';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Header } from '@/ui/record';
import { useTheme } from '@/ui/theme';

/** Provider: scan a client's QR, or type the code they read out. */
export default function Scan() {
  const t = useTheme();
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [typed, setTyped] = useState('');
  const [failed, setFailed] = useState<string | null>(null);
  const busy = useRef(false);
  const redeem = useRedeem();

  async function open(raw: string) {
    if (busy.current) return;
    busy.current = true;
    setFailed(null);
    try {
      const r = await redeem.mutateAsync(raw);
      if (!r) setFailed('That code did not work. It may have expired or been used already. Ask your client for a new one.');
      else router.replace({ pathname: '/shared/[grant]', params: { grant: r.grantId } });
    } catch (e) {
      setFailed(String((e as Error).message).includes('too many') ? 'Too many tries. Wait a few minutes and try again.' : 'We could not open that code. Please try again.');
    } finally {
      busy.current = false;
    }
  }

  const camera = Platform.OS !== 'web';
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Header title="Scan a client" />
        {camera ? (
          permission?.granted ? (
            <View style={{ height: 300, borderRadius: 24, overflow: 'hidden', borderWidth: 2, borderColor: t.colors.accent.fill }}>
              <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => open(codeFromScan(data))} />
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              <Text tone="secondary">Allow the camera to scan your client's code. You can also type it below.</Text>
              <Button label="Allow camera" onPress={requestPermission} />
            </View>
          )
        ) : null}
        <TextField label="Or type the code" value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} placeholder="XXXXX-XXXXX" maxLength={14} />
        <Button label="Open record" disabled={normalizeCode(typed).length !== 10} loading={redeem.isPending} onPress={() => open(typed)} />
        {failed ? <Banner tone="danger">{failed}</Banner> : null}
        <Text variant="footnote" tone="secondary">Opening a record is logged and the client can see it. You only see the sections they chose.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
