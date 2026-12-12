import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * Tab bar icons. Paths are copied from the prototype's tab bars (index.html, Home and ProToday
 * screens). "My Beauty" has no tab in the prototype, so it uses a simple record-card shape
 * drawn in the same stroke style.
 */
export type TabIconName = 'home' | 'discover' | 'record' | 'visits' | 'inbox' | 'today' | 'clients' | 'calendar' | 'studio';

export function TabIcon({ name, color, size = 24 }: { name: TabIconName; color: ColorValue | null; size?: number }) {
  const p = { fill: 'none', stroke: color ?? 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {name === 'home' ? <Path {...p} d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z" /> : null}
      {name === 'discover' ? <><Circle {...p} cx="11" cy="11" r="7" /><Path {...p} d="m20 20-3.5-3.5" /></> : null}
      {name === 'record' ? <><Rect {...p} x="4" y="3" width="16" height="18" rx="3" /><Circle {...p} cx="12" cy="10" r="3" /><Path {...p} d="M8 17h8" /></> : null}
      {name === 'visits' || name === 'calendar' ? <><Rect {...p} x="3" y="5" width="18" height="16" rx="3" /><Path {...p} d="M3 10h18M8 3v4M16 3v4" /></> : null}
      {name === 'inbox' ? <Path {...p} d="M4 5h16v11H9l-5 4z" /> : null}
      {name === 'today' ? <><Circle {...p} cx="12" cy="12" r="9" /><Path {...p} d="M12 7v5l3 2" /></> : null}
      {name === 'clients' ? <><Circle {...p} cx="9" cy="8" r="3.5" /><Path {...p} d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.8 3 2.6 3.5 5.2" /></> : null}
      {name === 'studio' ? <Path {...p} d="M4 20V10M10 20V4M16 20v-7M22 20H2" /> : null}
    </Svg>
  );
}

export const tabIcon = (name: TabIconName) => ({ color }: { color: ColorValue | null }) => <TabIcon name={name} color={color} />;
