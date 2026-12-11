import { EmptyState, Screen, Text } from '@/ui/components';

export default function Studio() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Studio</Text>
      <EmptyState title="Your business" body="Profile, services and settings start here." />
    </Screen>
  );
}
