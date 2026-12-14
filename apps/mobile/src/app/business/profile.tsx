import { providerTheme, providerThemes, type ProviderThemeKey } from '@ofalltradzz/tokens';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { sectionByKey, serviceCategories, type RecordSectionKey } from '@ofalltradzz/schemas';
import { useHours, useProviderProfile, useSaveProfile, useServices } from '@/lib/use-booking';
import { useSaveStudioDetails, useStudioDetails } from '@/lib/visit';
import { Banner, Button, Text, TextField } from '@/ui/components';
import { Card, Chip, Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

const notices = [
  { label: 'No notice', mins: 0 },
  { label: '2 hours', mins: 120 },
  { label: '1 day', mins: 1440 },
  { label: '2 days', mins: 2880 },
];

/** Business profile: what clients see, and the rules for booking. */
export default function BusinessProfile() {
  const t = useTheme();
  const profile = useProviderProfile();
  const services = useServices();
  const hours = useHours();
  const save = useSaveProfile();
  const studio = useStudioDetails();
  const saveStudio = useSaveStudioDetails();
  const [address, setAddress] = useState('');
  const [arrival, setArrival] = useState('');
  const [studioLoaded, setStudioLoaded] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [since, setSince] = useState('');
  const [instagram, setInstagram] = useState('');
  const [theme, setTheme] = useState<ProviderThemeKey>('teal');
  const [policy, setPolicy] = useState('');
  const [specialties, setSpecialties] = useState<RecordSectionKey[]>([]);
  const [instant, setInstant] = useState(false);
  const [notice, setNotice] = useState(120);
  const [isPublic, setIsPublic] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const p = profile.data;
    if (!p || loaded) return;
    setName(p.businessName ?? '');
    setBio(p.bio ?? '');
    setCity(p.city ?? '');
    setRegion(p.region ?? '');
    setSince(p.startedYear ? String(p.startedYear) : '');
    setInstagram(p.instagramHandle ?? '');
    setTheme(providerTheme(p.theme).key);
    setPolicy(p.cancellationPolicy ?? '');
    setSpecialties(p.specialties);
    setInstant(p.instantBook);
    setNotice(p.minNoticeMinutes);
    setIsPublic(p.isPublic);
    setLoaded(true);
  }, [profile.data, loaded]);

  useEffect(() => {
    if (!studio.data || studioLoaded) return;
    setAddress(studio.data.addressLine ?? '');
    setArrival(studio.data.arrivalNote ?? '');
    setStudioLoaded(true);
  }, [studio.data, studioLoaded]);

  const missing = [!name.trim() && 'a business name', !(services.data ?? []).length && 'a service', !(hours.data ?? []).length && 'your hours'].filter(Boolean) as string[];

  async function onSave() {
    setMsg(null);
    // Not ready to go live yet: still save everything else, and keep the profile hidden.
    const blocked = isPublic && missing.length > 0;
    const live = isPublic && !blocked;
    const year = since.trim() ? Number(since.trim()) : null;
    // Accept a pasted link or @name; keep only the username.
    const ig = instagram.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?].*$/, '');
    if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) return setMsg({ tone: 'danger', text: 'Enter your Instagram username, like the.naturalhair.effect.' });
    if (year != null && (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear())) return setMsg({ tone: 'danger', text: 'Enter the year you started as four digits, like 2016.' });
    try {
      await save.mutateAsync({
        businessName: name.trim() || null, bio: bio.trim() || null, city: city.trim() || null, region: region.trim() || null,
        cancellationPolicy: policy.trim() || null, specialties, instantBook: instant, minNoticeMinutes: notice, isPublic: live, startedYear: year, instagramHandle: ig || null, theme,
      });
      await saveStudio.mutateAsync({ addressLine: address.trim() || null, arrivalNote: arrival.trim() || null });
      if (blocked) {
        setIsPublic(false);
        setMsg({ tone: 'warning', text: `Saved, but still hidden. To go live, add ${missing.join(', ')}.` });
      } else setMsg({ tone: 'success', text: live ? 'Saved. Your profile is live.' : 'Saved. Your profile is hidden from clients.' });
    } catch (e) {
      setMsg({ tone: 'danger', text: `We could not save your profile. (${(e as Error).message})` });
    }
  }

  const toggle = (k: RecordSectionKey) => setSpecialties((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Profile" />
        <TextField label="Business name" value={name} onChangeText={setName} maxLength={120} placeholder="e.g. Crown & Coil Studio" />
        <TextField label="About you" value={bio} onChangeText={setBio} maxLength={2000} multiline style={{ minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }} placeholder="What you do best, and what clients can expect" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><TextField label="City" value={city} onChangeText={setCity} maxLength={80} /></View>
          <View style={{ width: 110 }}><TextField label="State" value={region} onChangeText={setRegion} maxLength={40} autoCapitalize="characters" /></View>
        </View>
        <TextField label="Studio address (only booked clients see it)" value={address} onChangeText={setAddress} maxLength={200} placeholder="Street, suite" />
        <TextField label="Arrival tips (optional)" value={arrival} onChangeText={setArrival} maxLength={200} placeholder="e.g. Parking in back, ring bell 4" />
        <TextField label="Year you started" value={since} onChangeText={setSince} maxLength={4} keyboardType="number-pad" placeholder="e.g. 2016" />
        <View accessibilityRole="radiogroup" accessibilityLabel="Colors for your page" style={{ gap: 8 }}>
          <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>Colors for your page</Text>
          <Text variant="footnote" tone="secondary">Used on your profile and booking page. The rest of the app stays the same.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {providerThemes.map((th) => (
              <Pressable key={th.key} accessibilityRole="radio" aria-checked={theme === th.key} accessibilityState={{ checked: theme === th.key }} accessibilityLabel={th.label} onPress={() => setTheme(th.key)}
                style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 14, borderWidth: 2, borderColor: theme === th.key ? t.colors.accent.fill : t.colors.border.default, backgroundColor: t.colors.surface[2] }}>
                <View aria-hidden style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: th.panel ?? t.colors.surface[3], alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: th.accent }} />
                </View>
                <Text variant="footnote" style={{ fontFamily: fontFiles.bold }}>{th.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <TextField label="Instagram for your portfolio (optional)" value={instagram} onChangeText={setInstagram} maxLength={80} autoCapitalize="none" autoCorrect={false} placeholder="username, or paste your profile link" />
        <Overline>Specialties</Overline>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {serviceCategories.map((k) => <Chip key={k} label={sectionByKey[k].label} selected={specialties.includes(k)} onPress={() => toggle(k)} />)}
        </View>
        <TextField label="Cancellation policy" value={policy} onChangeText={setPolicy} maxLength={1000} multiline style={{ minHeight: 72, textAlignVertical: 'top', paddingTop: 12 }} placeholder="e.g. Please cancel at least 24 hours ahead." />
        <Text variant="footnote" tone="secondary">Clients see this before they book or cancel. No fees are charged in the app.</Text>

        <Overline>Booking rules</Overline>
        <Card>
          <Text variant="callout">How do new requests work?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            <Chip label="I approve each one" selected={!instant} onPress={() => setInstant(false)} />
            <Chip label="Instant booking" selected={instant} onPress={() => setInstant(true)} />
          </View>
          <Text variant="callout" style={{ marginTop: 14 }}>Minimum notice</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {notices.map((n) => <Chip key={n.mins} label={n.label} selected={notice === n.mins} onPress={() => setNotice(n.mins)} />)}
          </View>
        </Card>

        <Overline>Visibility</Overline>
        <Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Hidden" selected={!isPublic} onPress={() => setIsPublic(false)} />
            <Chip label="Live: take bookings" selected={isPublic} onPress={() => setIsPublic(true)} />
          </View>
          <Text variant="footnote" tone="secondary" style={{ marginTop: 10 }}>
            {missing.length ? `Before going live, add ${missing.join(', ')}.` : 'Live profiles appear in Find a provider and can be booked.'}
          </Text>
        </Card>
        {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
        <Button label="Save profile" loading={save.isPending} onPress={onSave} />
      </ScrollView>
    </SafeAreaView>
  );
}
