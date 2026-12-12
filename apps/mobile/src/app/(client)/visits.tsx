import { EmptyState, Screen, Text } from '@/ui/components';

export default function Visits() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Visits</Text>
      <EmptyState title="No visits yet" body="Your upcoming and past appointments will show here." />
    </Screen>
  );
}
