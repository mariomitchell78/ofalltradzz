import { View, type ColorValue } from 'react-native';
import { fontFiles, type useTheme } from './theme';

type Theme = ReturnType<typeof useTheme>;

/** Shared tab bar styling. Icons land with the icon set in the design system work. */
export function tabScreenOptions(t: Theme) {
  return {
    headerShown: false,
    tabBarActiveTintColor: t.colors.accent.text,
    tabBarInactiveTintColor: t.colors.text.secondary,
    tabBarStyle: { backgroundColor: t.colors.surface[1], borderTopColor: t.colors.border.subtle, minHeight: 64 },
    tabBarLabelStyle: { fontFamily: fontFiles.bold, fontSize: 12 },
    tabBarIcon: ({ focused, color }: { focused: boolean; color: ColorValue | null }) => (
      <View style={{ width: focused ? 20 : 6, height: 6, borderRadius: 3, backgroundColor: color ?? undefined }} />
    ),
  };
}
