import { Image, View } from 'react-native';
import type { JourneyEntry } from '@/lib/journey';
import { angleLabel, angles } from '@/lib/journey';
import { Text } from './components';
import { Card, formatDate } from './record';
import { fontFiles, useTheme } from './theme';

export function PhotoBox({ uri, label, size = 104 }: { uri?: string; label: string; size?: number }) {
  const t = useTheme();
  return uri ? (
    <Image source={{ uri }} accessibilityLabel={label} style={{ width: '100%', height: size, borderRadius: 14, backgroundColor: t.colors.surface[4] }} resizeMode="cover" />
  ) : (
    <View style={{ height: size, borderRadius: 14, backgroundColor: t.colors.surface[4], borderWidth: 1, borderStyle: 'dashed', borderColor: t.colors.border.strong, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="caption" tone="secondary">{label}</Text>
    </View>
  );
}

/** One journey entry: date, length and the four angles. */
export function JourneyCard({ e, prevLength, footer }: { e: JourneyEntry; prevLength?: number | null; footer?: React.ReactNode }) {
  const t = useTheme();
  const delta = e.lengthIn != null && prevLength != null ? Math.round((e.lengthIn - prevLength) * 10) / 10 : null;
  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{formatDate(e.takenOn + 'T12:00:00')}</Text>
        {e.lengthIn != null ? (
          <Text variant="callout" style={{ fontFamily: fontFiles.display }}>
            {e.lengthIn} in{delta ? <Text variant="footnote" style={{ color: delta > 0 ? t.colors.accent.text : t.colors.text.secondary }}>{`  ${delta > 0 ? '+' : ''}${delta}`}</Text> : null}
          </Text>
        ) : null}
      </View>
      {e.photos.length ? (
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
          {angles.map((a) => <View key={a} style={{ flex: 1 }}><PhotoBox uri={e.photos.find((p) => p.angle === a)?.uri} label={angleLabel[a]} size={86} /></View>)}
        </View>
      ) : null}
      {e.note ? <Text variant="callout" tone="secondary" style={{ marginTop: 8 }}>{e.note}</Text> : null}
      {footer}
    </Card>
  );
}
