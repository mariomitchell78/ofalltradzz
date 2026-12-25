import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { sectionByKey } from '@ofalltradzz/schemas';
import type { Grant } from '@/lib/sharing';
import { formatDay } from './booking';
import { Text } from './components';
import { formatWhen, PillButton } from './record';

export const sectionNames = (g: Grant) => `${g.sections.map((s) => sectionByKey[s].label).join(', ')}${g.includePhotos ? ', with photos' : ''}`;

/** Where a permission came from: a booking, or a code the client showed. */
export const grantSource = (g: Grant) =>
  g.visit ? `Shared for your ${g.visit.service} visit on ${formatDay(g.visit.startsAt)}` : 'Shared with your code';

/** Access a provider already has that doesn't come from the visit on screen. */
export function EarlierAccess({ name, grants, note }: { name: string; grants: Grant[]; note: string }) {
  const router = useRouter();
  return (
    <View style={{ gap: 8 }}>
      <Text>{name} already has access you gave earlier. {note}</Text>
      {grants.map((g) => (
        <Text key={g.id} variant="footnote" tone="secondary">
          {grantSource(g)}: {sectionNames(g)}, {g.expiresAt ? `until ${formatWhen(g.expiresAt)}` : 'until you turn it off'}
        </Text>
      ))}
      <View style={{ flexDirection: 'row' }}>
        <PillButton label="Manage access in Privacy" onPress={() => router.push('/privacy')} />
      </View>
    </View>
  );
}
