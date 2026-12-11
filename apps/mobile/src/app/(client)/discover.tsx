import { EmptyState, Screen, Text } from '@/ui/components';

export default function Discover() {
  return (
    <Screen>
      <Text variant="title1" accessibilityRole="header">Discover</Text>
      <EmptyState title="Discovery is coming" body="Finding providers who fit your record arrives with the marketplace phase." />
    </Screen>
  );
}
