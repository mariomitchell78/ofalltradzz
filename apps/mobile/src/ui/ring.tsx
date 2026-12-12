import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Text } from './components';
import { fontFiles, useTheme } from './theme';

/** Completeness ring from the prototype's home card. */
export function Ring({ percent, size = 68 }: { percent: number; size?: number }) {
  const t = useTheme();
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={`${percent} percent complete`}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.colors.border.default} strokeWidth={7} fill="none" />
        {percent > 0 ? <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.colors.accent.fill} strokeWidth={7} fill="none" strokeLinecap="round"
          strokeDasharray={`${(c * percent) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} /> : null}
      </Svg>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="title3" style={{ fontFamily: fontFiles.display }}>{percent}%</Text>
      </View>
    </View>
  );
}
