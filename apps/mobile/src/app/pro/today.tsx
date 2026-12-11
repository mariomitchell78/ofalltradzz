import { EmptyState, Screen, Text } from '@/ui/components';

export default function Today() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Today</Text>
      <EmptyState title="Your day at a glance" body="Today's clients, shared records and rebooking prompts arrive in Phase 2." />
    </Screen>
  );
}
