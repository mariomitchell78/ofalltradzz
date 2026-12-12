import { EmptyState, Screen, Text } from '@/ui/components';
import { AccountCard } from '@/ui/account-card';

export default function Studio() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Studio</Text>
      <AccountCard current="provider" />
      <EmptyState title="Your business" body="Profile, services and settings start here." />
    </Screen>
  );
}
