import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** Line icons for list rows, in the same 24px, 2px-stroke style as the tab bar icons. */
export type RowIconName = 'profile' | 'services' | 'hours' | 'verified' | 'portfolio' | 'beforeAfter' | 'reviews' | 'link' | 'earnings' | 'pro' | 'invite' | 'check';

export function RowIcon({ name, color, size = 22 }: { name: RowIconName; color: ColorValue; size?: number }) {
  const p = { fill: 'none', stroke: color, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {name === 'profile' ? <><Circle {...p} cx="12" cy="8" r="4" /><Path {...p} d="M4 21c1-4 4.2-6 8-6s7 2 8 6" /></> : null}
      {name === 'services' ? <><Circle {...p} cx="6" cy="6" r="3" /><Circle {...p} cx="6" cy="18" r="3" /><Path {...p} d="M8.2 8.2 20 20M8.2 15.8 20 4" /></> : null}
      {name === 'hours' ? <><Circle {...p} cx="12" cy="12" r="9" /><Path {...p} d="M12 7v5l3 2" /></> : null}
      {name === 'verified' ? <><Path {...p} d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z" /><Path {...p} d="m8.5 12 2.5 2.5 4.5-5" /></> : null}
      {name === 'portfolio' ? <><Rect {...p} x="3" y="4" width="18" height="16" rx="3" /><Circle {...p} cx="9" cy="10" r="2" /><Path {...p} d="m21 16-5-5-9 9" /></> : null}
      {name === 'beforeAfter' ? <><Rect {...p} x="2.5" y="5" width="8" height="14" rx="2" /><Rect {...p} x="13.5" y="5" width="8" height="14" rx="2" /></> : null}
      {name === 'reviews' ? <Path {...p} d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /> : null}
      {name === 'link' ? <><Path {...p} d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" /><Path {...p} d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></> : null}
      {name === 'earnings' ? <><Path {...p} d="M12 2v20" /><Path {...p} d="M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></> : null}
      {name === 'pro' ? <Path {...p} d="M12 3l2 5.5L20 10l-6 1.5L12 17l-2-5.5L4 10l6-1.5zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" /> : null}
      {name === 'invite' ? <><Rect {...p} x="3" y="8" width="18" height="13" rx="2" /><Path {...p} d="M12 8v13M3 12h18M12 8c-1.5-3-5-4-5-1.5S10 8 12 8c2 0 5 .5 5-1.5S13.5 5 12 8" /></> : null}
      {name === 'check' ? <Path {...p} d="m5 12.5 4.5 4.5L19 7.5" /> : null}
    </Svg>
  );
}
