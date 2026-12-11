import { EmptyState, Screen, Text } from '@/ui/components';

export default function Home() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Home</Text>
      <EmptyState title="Your record starts here" body="Phase 2 adds your record progress, next visit, provider notes and quick check-in." />
    </Screen>
  );
}
