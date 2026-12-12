import { EmptyState, Screen, Text } from '@/ui/components';

export default function ClientInbox() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Inbox</Text>
      <EmptyState title="No messages yet" body="Messages with your providers will show here." />
    </Screen>
  );
}
