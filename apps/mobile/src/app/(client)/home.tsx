import { EmptyState, Screen, Text } from '@/ui/components';
import { AccountCard } from '@/ui/account-card';

export default function Home() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Home</Text>
      <AccountCard current="client" />
      <EmptyState title="Your record starts here" body="Phase 2 adds your record progress, next visit, provider notes and quick check-in." />
    </Screen>
  );
}
