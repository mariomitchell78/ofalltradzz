import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { notificationKinds, notificationLabels } from '@ofalltradzz/schemas';
import { useAuth } from '@/lib/auth';
import { DEFAULT_PREFS } from '@/lib/growth';
import { enablePush, pushSupportNote, type PushState } from '@/lib/push';
import { useNotificationPrefs, useSaveNotificationPrefs } from '@/lib/use-growth';
import { Banner, Button, Loading, Text } from '@/ui/components';
import { Card, Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

const stateText: Record<PushState, { tone: 'success' | 'warning' | 'info' | 'danger'; text: string }> = {
  enabled: { tone: 'success', text: 'Notifications are on for this phone.' },
  denied: { tone: 'warning', text: 'Notifications are off in your phone settings. Turn them on there to get alerts.' },
  unsupported: { tone: 'info', text: 'This phone can’t get push notifications in this version of the app.' },
  demo: { tone: 'info', text: 'Demo mode: there is no server to send notifications.' },
  error: { tone: 'danger', text: 'We couldn’t turn on notifications. Please try again.' },
};

/** Push settings. Alerts never show record details or message text on the lock screen. */
export default function Notifications() {
  const t = useTheme();
  const { user } = useAuth();
  const prefs = useNotificationPrefs();
  const save = useSaveNotificationPrefs();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  if (!user || prefs.isLoading) return <Loading />;
  const p = prefs.data ?? DEFAULT_PREFS;
  const note = pushSupportNote();
  const kinds = notificationKinds.filter((k) => k !== 'rebook' || user.roles.includes('provider'));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Header title="Notifications" />
        {note ? <Banner tone="info">{note}</Banner> : null}
        {state ? <Banner tone={stateText[state].tone}>{stateText[state].text}</Banner> : null}
        {!note ? <Button label="Turn on notifications for this phone" loading={busy} onPress={async () => { setBusy(true); setState(await enablePush(user.id, true)); setBusy(false); }} /> : null}
        <Overline>Send me</Overline>
        {kinds.map((k) => (
          <Card key={k}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{notificationLabels[k].title}</Text>
                <Text variant="footnote" tone="secondary">{notificationLabels[k].detail}</Text>
              </View>
              <Switch value={p[k]} accessibilityLabel={notificationLabels[k].title} onValueChange={(v) => save.mutate({ ...p, [k]: v })}
                trackColor={{ true: t.colors.accent.fill, false: t.colors.border.strong }} />
            </View>
          </Card>
        ))}
        {save.error ? <Banner tone="danger">We couldn't save that. Please try again.</Banner> : null}
        <Text variant="footnote" tone="secondary">Notifications say who and when, never what's in your record or what someone wrote, so nothing private shows on your lock screen.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
