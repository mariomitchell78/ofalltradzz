import { useEffect, useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { useRouter } from 'expo-router';
import { recordSections, type RecordSectionKey } from '@ofalltradzz/schemas';
import { useRecord } from '@/lib/use-record';
import { useIssueCode } from '@/lib/use-sharing';
import { durationLabel, formatCode, shareUrl, type ShareDuration } from '@/lib/sharing';
import { isDemo } from '@/lib/backend';
import { SAMPLE_PROVIDERS, testingErrorMessage, useSampleScan, useTestingEnabled } from '@/lib/testing';
import { Banner, Button, Text } from '@/ui/components';
import { Card, Chip, Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

/** Client: choose what to share, then show a 5-minute, single-use code to the provider. */
export default function Share() {
  const t = useTheme();
  const router = useRouter();
  const { data: entries } = useRecord();
  const issue = useIssueCode();
  const filled = new Set((entries ?? []).map((e) => e.section));
  const [sections, setSections] = useState<RecordSectionKey[]>(['sensitivities', 'hair']);
  const [photos, setPhotos] = useState(false);
  const [duration, setDuration] = useState<ShareDuration>('visit');
  const [now, setNow] = useState(Date.now());
  const code = issue.data;
  const testing = useTestingEnabled();
  const scan = useSampleScan();

  useEffect(() => {
    if (!code) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [code]);

  const toggle = (k: RecordSectionKey) => setSections((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  if (code) {
    const left = Math.max(0, Math.round((new Date(code.expiresAt).getTime() - now) / 1000));
    const expired = left === 0;
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16, alignItems: 'stretch' }}>
          <Header title="Check in" />
          <Text tone="secondary" style={{ textAlign: 'center' }}>Ask your provider to scan this in OFALLTRADZZ, or read them the code.</Text>
          <View style={{ alignSelf: 'center', padding: 16, borderRadius: 24, backgroundColor: '#FFFFFF', opacity: expired ? 0.25 : 1 }} accessible accessibilityLabel={`QR code for share code ${formatCode(code.code)}`}>
            <QRCode value={shareUrl(code.code)} size={220} color="#06231C" backgroundColor="#FFFFFF" />
          </View>
          <Text variant="title1" selectable style={{ textAlign: 'center', fontFamily: fontFiles.display, letterSpacing: 3 }} accessibilityLabel={`Code ${code.code.split('').join(' ')}`}>{formatCode(code.code)}</Text>
          <Text tone={expired ? 'danger' : 'secondary'} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
            {expired ? 'This code expired. Make a new one.' : `Works once, for the next ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
          </Text>
          <Card>
            <Text variant="callout">Sharing {sections.length} section{sections.length === 1 ? '' : 's'}{photos ? ' with photos' : ''} · {durationLabel[duration]}</Text>
            <Text variant="footnote" tone="secondary" style={{ marginTop: 4 }}>You can turn access off any time in Privacy, and you'll see every time they open it.</Text>
          </Card>
          {testing.data && !expired ? (
            <Card>
              <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>Test version: let a sample provider scan it</Text>
              <Text variant="footnote" tone="secondary" style={{ marginTop: 4 }}>They open your record right away, so you can see it in Privacy and on their side.</Text>
              <View style={{ gap: 8, marginTop: 10 }}>
                {SAMPLE_PROVIDERS.map((p) => (
                  <Button key={p.id} variant="secondary" label={`Let ${p.name} scan it (sample)`} loading={scan.isPending && scan.variables?.providerId === p.id} onPress={() => scan.mutate({ code: code.code, providerId: p.id })} />
                ))}
              </View>
              {scan.isSuccess ? <Banner tone="success">{scan.data} scanned your code and opened your record.</Banner> : null}
              {scan.error ? <Banner tone="danger">{testingErrorMessage(scan.error)}</Banner> : null}
            </Card>
          ) : null}
          {isDemo ? <Banner tone="info">Demo: to try the provider side on this phone, sign out, sign in with another email, pick "I provide beauty services", then Clients, Scan, and enter this code.</Banner> : null}
          {expired ? <Button label="Make a new code" onPress={() => issue.mutate({ sections, includePhotos: photos, duration })} /> : null}
          <Button label="Done" variant="secondary" onPress={() => router.back()} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        <Header title="Share my record" />
        <Text tone="secondary">Choose what your provider can see. They only see these sections, and only for as long as you choose.</Text>
        <View style={{ gap: 8 }}>
          <Overline>Sections</Overline>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {recordSections.map((s) => (
              <Chip key={s.key} label={filled.has(s.key) ? s.label : `${s.label} (empty)`} selected={sections.includes(s.key)} onPress={() => toggle(s.key)} tone={s.flagged ? 'warning' : 'accent'} />
            ))}
          </View>
          {!sections.includes('sensitivities') ? <Banner tone="warning">We recommend sharing sensitivities so your provider can keep you safe.</Banner> : null}
        </View>
        <View style={{ gap: 8 }}>
          <Overline>For how long</Overline>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(durationLabel) as ShareDuration[]).map((d) => <Chip key={d} label={durationLabel[d]} selected={duration === d} onPress={() => setDuration(d)} />)}
          </View>
        </View>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>Include progress photos</Text>
              <Text variant="footnote" tone="secondary">Off by default.</Text>
            </View>
            <Switch value={photos} onValueChange={setPhotos} accessibilityLabel="Include progress photos" trackColor={{ true: t.colors.accent.fill, false: t.colors.border.strong }} />
          </View>
        </Card>
        {issue.isError ? <Banner tone="danger">We could not make a code. Please try again.</Banner> : null}
        <Button label="Show my code" disabled={sections.length === 0} loading={issue.isPending} onPress={() => issue.mutate({ sections, includePhotos: photos, duration })} />
      </ScrollView>
    </SafeAreaView>
  );
}
