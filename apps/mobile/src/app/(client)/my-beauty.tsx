import { EmptyState, Screen, Text } from '@/ui/components';

export default function MyBeauty() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">My Beauty</Text>
      <EmptyState title="Build your beauty record" body="Hair, locs, skin, nails and more, with your history and progress photos, arrive in Phase 2." />
    </Screen>
  );
}
