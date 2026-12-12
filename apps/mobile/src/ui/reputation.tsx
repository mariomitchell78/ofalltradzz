import { Image, Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { PortfolioItem, Rating, Review } from '@/lib/reputation';
import { tagLabel } from '@/lib/reputation';
import { Text } from './components';
import { formatDate } from './record';
import { fontFiles, useTheme } from './theme';

const STAR = 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z';

function Star({ on, size, color, empty }: { on: boolean; size: number; color: string; empty: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={STAR} fill={on ? color : 'none'} stroke={on ? color : empty} strokeWidth={1.8} strokeLinejoin="round" />
    </Svg>
  );
}

/** Read-only stars, rounded to the nearest whole star. */
export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const t = useTheme();
  const full = Math.round(value);
  return (
    <View accessible accessibilityLabel={`${value} out of 5 stars`} style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} on={i <= full} size={size} color={t.colors.accent.fill} empty={t.colors.border.default} />)}
    </View>
  );
}

const WORDS = ['', 'Poor', 'Fair', 'Good', 'Great', 'Excellent'];
/** Tap to pick 1 to 5 stars. Each star is its own 44 pt button. */
export function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 4 }}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Pressable key={i} accessibilityRole="radio" accessibilityState={{ checked: value === i }} accessibilityLabel={`${i} ${i === 1 ? 'star' : 'stars'}`}
            onPress={() => onChange(i)} style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
            <Star on={i <= value} size={38} color={t.colors.accent.fill} empty={t.colors.border.default} />
          </Pressable>
        ))}
      </View>
      <Text tone="secondary">{value ? WORDS[value] : 'Tap a star'}</Text>
    </View>
  );
}

/** "4.9 ★ (12)" or "New, no reviews yet". */
export function RatingLine({ rating }: { rating: Rating | undefined }) {
  const t = useTheme();
  if (!rating) return <Text variant="footnote" tone="secondary">New · no reviews yet</Text>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Stars value={rating.average} size={13} />
      <Text variant="footnote" style={{ fontFamily: fontFiles.bold, color: t.colors.text.primary }}>{rating.average.toFixed(1)}</Text>
      <Text variant="footnote" tone="secondary">({rating.count} {rating.count === 1 ? 'review' : 'reviews'})</Text>
    </View>
  );
}

export function ReviewCard({ r, children }: { r: Review; children?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ padding: 16, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Stars value={r.rating} />
        <Text variant="footnote" tone="secondary">{formatDate(r.createdAt)}</Text>
      </View>
      {r.body ? <Text>{`“${r.body}”`}</Text> : null}
      {r.tags.length ? <Text variant="footnote" style={{ color: t.colors.accent.text }}>{r.tags.map(tagLabel).join(' · ')}</Text> : null}
      <Text variant="footnote" tone="secondary">{r.reviewer}{r.serviceName ? ` · ${r.serviceName}` : ''} · Verified visit</Text>
      {r.reply ? (
        <View style={{ marginTop: 4, padding: 12, borderRadius: 12, backgroundColor: t.colors.surface[3] }}>
          <Text variant="footnote" style={{ fontFamily: fontFiles.bold }}>Reply from the provider</Text>
          <Text variant="footnote">{r.reply}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** A square photo tile. A before-and-after pair shows both halves with a B/A tag. */
export function PhotoTile({ item, size, onPress }: { item: PortfolioItem; size: number; onPress?: () => void }) {
  const t = useTheme();
  const label = item.caption ?? (item.beforeUri ? 'Before and after' : 'Portfolio photo');
  const img = item.beforeUri ? (
    <View accessible accessibilityLabel={`${label}, before and after`} style={{ width: size, height: size, borderRadius: 14, overflow: 'hidden', flexDirection: 'row', backgroundColor: t.colors.surface[4] }}>
      <Image source={{ uri: item.beforeUri }} style={{ width: size / 2, height: size }} resizeMode="cover" />
      <Image source={{ uri: item.uri }} style={{ width: size / 2, height: size }} resizeMode="cover" />
      <View style={{ position: 'absolute', left: 6, top: 6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: 'rgba(6,8,13,0.7)' }}>
        <Text variant="footnote" style={{ color: '#F4F5F7', fontFamily: fontFiles.bold }}>B/A</Text>
      </View>
    </View>
  ) : <Image source={{ uri: item.uri }} accessibilityLabel={label} style={{ width: size, height: size, borderRadius: 14, backgroundColor: t.colors.surface[4] }} resizeMode="cover" />;
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>{img}</Pressable> : img;
}
