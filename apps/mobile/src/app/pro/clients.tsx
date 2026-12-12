import { EmptyState, Screen, Text } from '@/ui/components';

export default function Clients() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Clients</Text>
      <EmptyState title="No clients yet" body="Import your client list or invite clients to claim their record." />
    </Screen>
  );
}
