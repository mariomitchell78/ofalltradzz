import { useColorScheme } from 'react-native';
import { dark, light, radius, space, typography, minTouchTarget } from '@ofalltradzz/tokens';

/** Dark is the brand default; light follows the system setting. */
export function useTheme() {
  const scheme = useColorScheme();
  const colors = scheme === 'light' ? light : dark;
  return { colors, radius, space, typography, minTouchTarget, scheme: scheme === 'light' ? 'light' : 'dark' } as const;
}

export const fontFiles = {
  regular: 'Manrope_500Medium',
  bold: 'Manrope_700Bold',
  display: 'SpaceGrotesk_600SemiBold',
} as const;
