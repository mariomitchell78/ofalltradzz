import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useConversations } from '@/lib/use-messaging';
import { Text } from './components';
import { formatDay, formatTime, sameDay } from './booking';
import { fontFiles, useTheme } from './theme';

/** Inbox list shared by the client and provider tabs. */
export function InboxScreen({ side }: { side: 'client' | 'provider' }) {
  const t = useTheme();
  const router = useRouter();
  const convs = useConversations();
  const list = (convs.data ?? []).filter((c) => c.mySide === side);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 10 }}>
        <Text variant="title1" accessibilityRole="header">Inbox</Text>
        {convs.isLoading ? <Text tone="secondary">Loading…</Text> : null}
        {!convs.isLoading && list.length === 0 ? (
          <Text tone="secondary">{side === 'client' ? 'No messages yet. Open an appointment to message your provider.' : 'No messages yet. Open an appointment to message your client.'}</Text>
        ) : null}
        {list.map((c) => (
          <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`${c.otherName}${c.unread ? `, ${c.unread} unread` : ''}`}
            onPress={() => router.push({ pathname: '/thread/[id]', params: { id: c.id } })}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: c.unread ? t.colors.accent.fill : t.colors.border.default, opacity: pressed ? 0.85 : 1 })}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.colors.accent.tint, alignItems: 'center', justifyContent: 'center' }}>
              <Text variant="callout" style={{ color: t.colors.accent.fill, fontFamily: fontFiles.display }}>{c.otherName.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text variant="callout" style={{ fontFamily: fontFiles.bold, flex: 1 }} numberOfLines={1}>{c.otherName}</Text>
                {c.lastAt ? <Text variant="footnote" tone="secondary">{sameDay(new Date(c.lastAt), new Date()) ? formatTime(c.lastAt) : formatDay(c.lastAt)}</Text> : null}
              </View>
              <Text variant="footnote" tone="secondary" numberOfLines={1}>
                {c.blocked ? 'Messaging is off' : c.lastKind === 'photo' ? 'Photo' : c.lastKind === 'appointment' ? 'Appointment' : c.lastBody ?? 'No messages yet'}
              </Text>
            </View>
            {c.unread ? (
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: t.colors.accent.fill, alignItems: 'center', justifyContent: 'center' }}>
                <Text variant="footnote" style={{ color: t.colors.accent.onFill, fontFamily: fontFiles.bold }}>{c.unread}</Text>
              </View>
            ) : null}
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
