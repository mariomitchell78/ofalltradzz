import { fontFiles, type useTheme } from './theme';

type Theme = ReturnType<typeof useTheme>;

/** Shared tab bar styling. Each screen sets its icon with `tabIcon()` from ./tab-icons. */
export function tabScreenOptions(t: Theme) {
  return {
    headerShown: false,
    tabBarActiveTintColor: t.colors.accent.text,
    tabBarInactiveTintColor: t.colors.text.secondary,
    tabBarStyle: { backgroundColor: t.colors.surface[1], borderTopColor: t.colors.border.subtle, minHeight: 64 },
    tabBarLabelStyle: { fontFamily: fontFiles.bold, fontSize: 12 },
  };
}
