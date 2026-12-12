import { EmptyState, Screen, Text } from '@/ui/components';

export default function Calendar() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Calendar</Text>
      <EmptyState title="Your calendar" body="Availability and bookings arrive with scheduling." />
    </Screen>
  );
}
