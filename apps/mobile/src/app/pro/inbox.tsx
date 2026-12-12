import { EmptyState, Screen, Text } from '@/ui/components';

export default function ProInbox() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Inbox</Text>
      <EmptyState title="No messages yet" body="Client conversations will show here." />
    </Screen>
  );
}
