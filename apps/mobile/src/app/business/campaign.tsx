import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DEFAULT_CAMPAIGN, useCampaign, useSaveCampaign } from '@/lib/campaign';
import { useServices } from '@/lib/use-booking';
import { Banner, Button, Loading, Text, TextField } from '@/ui/components';
import { Chip, Header, Overline } from '@/ui/record';
import { useTheme } from '@/ui/theme';

/** Set up the rebook campaign: when, for which service, and what it says. */
export default function CampaignScreen() {
  const t = useTheme();
  const campaign = useCampaign();
  const services = useServices();
  const save = useSaveCampaign();
  const [enabled, setEnabled] = useState(false);
  const [weeks, setWeeks] = useState('6');
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [message, setMessage] = useState(DEFAULT_CAMPAIGN.message);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  useEffect(() => {
    const c = campaign.data;
    if (!c) return;
    setEnabled(c.enabled); setWeeks(String(c.weeks)); setServiceId(c.serviceId); setMessage(c.message);
  }, [campaign.data]);
  if (campaign.isLoading) return <Loading />;
  const example = message.replaceAll('{name}', 'Jade').replaceAll('{service}', ((services.data ?? []).find((s) => s.id === serviceId)?.name ?? 'retwist').toLowerCase());

  async function onSave() {
    setMsg(null);
    const w = Number(weeks);
    if (!Number.isInteger(w) || w < 1 || w > 26) return setMsg({ tone: 'danger', text: 'Pick 1 to 26 weeks.' });
    if (message.trim().length < 5) return setMsg({ tone: 'danger', text: 'Write a short message.' });
    try {
      const sent = await save.mutateAsync({ enabled, weeks: w, serviceId, message: message.trim() });
      setMsg({ tone: 'success', text: enabled ? `Saved. ${sent ? `${sent} ${sent === 1 ? 'client was' : 'clients were'} due and got it now.` : 'No one is due right now.'}` : 'Saved. The campaign is off.' });
    } catch { setMsg({ tone: 'danger', text: 'We could not save it. Try again.' }); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Rebook campaign" />
        <Text tone="secondary">Clients whose last visit was a while ago, and who have nothing booked, get this message from you in the app. Once per visit. Clients who blocked you never get it.</Text>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: enabled }} accessibilityLabel="Campaign on" onPress={() => setEnabled(!enabled)} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48 }}>
          <Text variant="callout">Campaign on</Text>
          <View style={{ width: 50, height: 30, borderRadius: 15, padding: 3, backgroundColor: enabled ? t.colors.accent.fill : t.colors.surface[4], alignItems: enabled ? 'flex-end' : 'flex-start' }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#F4F5F7' }} />
          </View>
        </Pressable>
        <TextField label="Weeks after the visit" value={weeks} onChangeText={setWeeks} keyboardType="number-pad" maxLength={2} />
        <Overline>After which service</Overline>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="Any service" selected={!serviceId} onPress={() => setServiceId(null)} />
          {(services.data ?? []).map((s) => <Chip key={s.id} label={s.name} selected={serviceId === s.id} onPress={() => setServiceId(s.id)} />)}
        </View>
        <TextField label="Message" value={message} onChangeText={setMessage} maxLength={500} multiline style={{ minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }} />
        <Text variant="footnote" tone="secondary">{'{name}'} becomes the client's first name and {'{service}'} the service. Example: “{example}”</Text>
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        <Button label="Save" loading={save.isPending} onPress={onSave} />
        <Text variant="footnote" tone="secondary">For now it sends when you open Studio. Fully automatic sending comes with the launch setup.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
