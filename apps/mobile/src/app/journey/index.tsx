import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useJourney, useRemoveJourney } from '@/lib/use-journey';
import { Button, Loading, Text } from '@/ui/components';
import { JourneyCard } from '@/ui/journey';
import { Header, PillButton } from '@/ui/record';
import { useTheme } from '@/ui/theme';

/** Hair journey timeline, newest first, with length changes between entries. */
export default function Journey() {
  const t = useTheme();
  const router = useRouter();
  const { data, isLoading } = useJourney();
  const remove = useRemoveJourney();
  const [confirming, setConfirming] = useState<string | null>(null);
  if (isLoading) return <Loading />;
  const list = data ?? [];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
        <Header title="Hair journey" right={list.length >= 2 ? <PillButton label="Compare" onPress={() => router.push('/journey/compare')} /> : undefined} />
        <Button label="Add progress" onPress={() => router.push('/journey/new')} />
        {list.length === 0 ? <Text tone="secondary">Take four photos (front, back and both sides) and note your length. Do it every few weeks to see your progress.</Text> : null}
        {list.map((e, i) => (
          <JourneyCard key={e.id} e={e} prevLength={list[i + 1]?.lengthIn}
            footer={<View style={{ flexDirection: 'row', marginTop: 10, gap: 8 }}>
              {confirming === e.id ? (
                <>
                  <PillButton label={remove.isPending ? 'Deleting…' : 'Delete for good'} onPress={() => remove.mutate(e.id, { onSettled: () => setConfirming(null) })} />
                  <PillButton label="Keep" onPress={() => setConfirming(null)} />
                </>
              ) : <PillButton label="Delete" onPress={() => setConfirming(e.id)} />}
            </View>} />
        ))}
        <Text variant="footnote" tone="secondary">Photos are private. Providers see them only if you turn on photos when you share.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
