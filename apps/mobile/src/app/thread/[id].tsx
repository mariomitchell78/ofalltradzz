import { useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { preparePhoto } from '@/lib/journey';
import { messagingErrorMessage, type Message, type ReportReason } from '@/lib/messaging';
import { useAppointments } from '@/lib/use-booking';
import { useBlockActions, useBlocks, useConversation, useMarkRead, useMessages, useSendMessage } from '@/lib/use-messaging';
import { Banner, Button, EmptyState, Loading, Text, TextField } from '@/ui/components';
import { Card, Chip, Header } from '@/ui/record';
import { formatDay, formatTime, zoneNote } from '@/ui/booking';
import { fontFiles, useTheme } from '@/ui/theme';

const reasons: { key: ReportReason; label: string }[] = [
  { key: 'spam', label: 'Spam' },
  { key: 'harassment', label: 'Harassment' },
  { key: 'inappropriate', label: 'Inappropriate' },
  { key: 'safety', label: 'Safety concern' },
  { key: 'other', label: 'Something else' },
];

/** One conversation. Text, appointment cards and photos; block and report from the menu. */
export default function Thread() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Membership comes first. Messages, sending, photos and reports all wait for it.
  const found = useConversation(id);
  const conv = found.data ?? undefined;
  const msgs = useMessages(conv?.id);
  const send = useSendMessage(conv?.id);
  const markRead = useMarkRead();
  const blocks = useBlocks();
  const { block, unblock, report } = useBlockActions();
  const appts = useAppointments(conv?.mySide ?? 'client');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<'closed' | 'open' | 'report'>('closed');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const iBlocked = !!conv && (blocks.data ?? []).includes(conv.otherId);
  const count = msgs.data?.length ?? 0;
  const lastFromThem = [...(msgs.data ?? [])].reverse().find((m) => !m.mine);

  useEffect(() => {
    if (conv && count) markRead.mutate(conv.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv?.id, count]);

  if (!conv) {
    if (found.isPending) return <Loading />;
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen, padding: 20 }}>
        <Header title="Messages" />
        {found.isError ? (
          <EmptyState title="We could not load this conversation" body="Check your connection and try again." action={{ label: 'Try again', onPress: () => void found.refetch() }} />
        ) : (
          <EmptyState title="This conversation isn't available" body="You can only open conversations you are part of. It may have been removed, or it belongs to another account." action={{ label: 'Go to home', onPress: () => router.replace('/') }} />
        )}
      </SafeAreaView>
    );
  }

  async function onSend(photoUri?: string) {
    setError(null);
    const body = text.trim();
    if (!body && !photoUri) return;
    try {
      await send.mutateAsync(photoUri ? { photoUri, body: body || undefined } : { body });
      setText('');
    } catch (e) {
      setError(messagingErrorMessage(e));
    }
  }

  async function pickPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, exif: false });
    if (res.canceled || !res.assets[0]) return;
    try {
      await onSend(Platform.OS === 'web' ? res.assets[0].uri : await preparePhoto(res.assets[0].uri));
    } catch {
      setError('We could not use that photo. Try another.');
    }
  }

  async function onReport() {
    if (!conv || !reason) return;
    try {
      await report.mutateAsync({ otherId: conv.otherId, reason, details: details.trim() || null, conversationId: conv.id, messageId: lastFromThem?.id });
      setMenu('closed');
      setNotice('Thanks. Our team will review this report. You can also block this person.');
    } catch (e) {
      setError(messagingErrorMessage(e));
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ padding: 20, paddingBottom: 10, gap: 10 }}>
          <Header title={conv.otherName} right={<Pressable accessibilityRole="button" accessibilityLabel="Conversation options" onPress={() => setMenu(menu === 'closed' ? 'open' : 'closed')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Text variant="title2">⋯</Text></Pressable>} />
          {menu === 'open' ? (
            <Card>
              <View style={{ gap: 10 }}>
                <Button label={iBlocked ? `Unblock ${conv.otherName}` : `Block ${conv.otherName}`} variant="secondary" onPress={async () => { await (iBlocked ? unblock : block).mutateAsync(conv.otherId); setMenu('closed'); setNotice(iBlocked ? 'Unblocked.' : `${conv.otherName} can no longer message you or book with you.`); }} />
                <Button label="Report" variant="secondary" onPress={() => setMenu('report')} />
              </View>
            </Card>
          ) : null}
          {menu === 'report' ? (
            <Card>
              <View style={{ gap: 10 }}>
                <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>What's wrong?</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{reasons.map((r) => <Chip key={r.key} label={r.label} selected={reason === r.key} onPress={() => setReason(r.key)} />)}</View>
                <TextField label="Details (optional)" value={details} onChangeText={setDetails} maxLength={1000} multiline />
                <Button label="Send report" disabled={!reason} loading={report.isPending} onPress={onReport} />
                <Button label="Cancel" variant="secondary" onPress={() => setMenu('closed')} />
              </View>
            </Card>
          ) : null}
          {notice ? <Banner tone="info">{notice}</Banner> : null}
          {conv.blocked ? <Banner tone="warning">Messaging is turned off between you.</Banner> : null}
        </View>
        <ScrollView ref={scroll} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 8 }}>
          {msgs.isError && !msgs.data ? <Button label="We could not load messages. Try again" variant="secondary" onPress={() => void msgs.refetch()} /> : null}
          {count === 0 && msgs.isSuccess ? <Text tone="secondary" style={{ textAlign: 'center', marginTop: 20 }}>Say hello. Messages are private to the two of you. Your beauty record is never shared through messages.</Text> : null}
          {(msgs.data ?? []).map((m) => (
            <Bubble key={m.id} m={m} appt={m.appointmentId ? (appts.data ?? []).find((a) => a.id === m.appointmentId) : undefined}
              onOpenAppt={() => m.appointmentId && router.push({ pathname: '/appointment/[id]', params: { id: m.appointmentId, as: conv.mySide } })} />
          ))}
        </ScrollView>
        {error ? <View style={{ paddingHorizontal: 20 }}><Banner tone="danger">{error}</Banner></View> : null}
        {!conv.blocked ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: t.colors.border.default }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Send a photo" onPress={pickPhoto} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.surface[3] }}>
              <Text variant="title3">＋</Text>
            </Pressable>
            <TextInput
              accessibilityLabel="Message"
              value={text}
              onChangeText={setText}
              placeholder="Message"
              placeholderTextColor={t.colors.text.tertiary}
              multiline
              maxLength={2000}
              style={{ flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, borderRadius: 22, borderWidth: 1, borderColor: t.colors.border.control, backgroundColor: t.colors.surface[1], color: t.colors.text.primary, fontFamily: fontFiles.regular, fontSize: 16 }}
            />
            <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={!text.trim() || send.isPending} onPress={() => onSend()}
              style={{ height: 44, paddingHorizontal: 16, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: text.trim() ? t.colors.accent.fill : t.colors.surface[3] }}>
              <Text variant="callout" style={{ color: text.trim() ? t.colors.accent.onFill : t.colors.text.secondary, fontFamily: fontFiles.bold }}>Send</Text>
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bubble({ m, appt, onOpenAppt }: { m: Message; appt?: { serviceName: string; startsAt: string; timezone: string }; onOpenAppt: () => void }) {
  const t = useTheme();
  const bg = m.mine ? t.colors.accent.fill : t.colors.surface[2];
  const fg = m.mine ? t.colors.accent.onFill : t.colors.text.primary;
  return (
    <View style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '80%', gap: 2 }}>
      {m.kind === 'appointment' ? (
        <Pressable accessibilityRole="button" onPress={onOpenAppt} style={{ padding: 12, borderRadius: 16, borderWidth: 1, borderColor: t.colors.accent.fill, backgroundColor: t.colors.surface[2] }}>
          <Text variant="footnote" tone="secondary">Appointment</Text>
          <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{appt ? `${appt.serviceName}, ${formatDay(appt.startsAt, appt.timezone)} at ${formatTime(appt.startsAt, appt.timezone)}${zoneNote(appt.startsAt, appt.timezone)}` : 'View appointment'}</Text>
        </Pressable>
      ) : null}
      {m.kind === 'photo' && m.photoUrl ? <Image accessibilityLabel="Photo" source={{ uri: m.photoUrl }} style={{ width: 220, height: 220, borderRadius: 16 }} /> : null}
      {m.body ? (
        <View style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, backgroundColor: bg, borderWidth: m.mine ? 0 : 1, borderColor: t.colors.border.default }}>
          <Text style={{ color: fg }}>{m.body}</Text>
        </View>
      ) : null}
      <Text variant="footnote" tone="secondary" style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start' }}>{formatTime(m.createdAt)}</Text>
    </View>
  );
}
