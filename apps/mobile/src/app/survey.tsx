import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { surveyAnswersSchema } from '@ofalltradzz/schemas';
import { useSubmitSurvey, useSurvey } from '@/lib/use-growth';
import { Banner, Button, Loading, Text, TextField } from '@/ui/components';
import { Header, Overline } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

type Opt<T extends string | number> = { value: T; label: string };
const MISS: Opt<'very' | 'somewhat' | 'not'>[] = [{ value: 'very', label: 'Very' }, { value: 'somewhat', label: 'Somewhat' }, { value: 'not', label: 'Not really' }];
const PAY: Opt<'yes' | 'maybe' | 'no'>[] = [{ value: 'yes', label: 'Yes' }, { value: 'maybe', label: 'Maybe' }, { value: 'no', label: 'No' }];
const USEFUL: Opt<number>[] = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }));

/** Optional four-question survey about whether the beauty record is worth keeping. */
export default function Survey() {
  const t = useTheme();
  const router = useRouter();
  const existing = useSurvey();
  const submit = useSubmitSurvey();
  const [useful, setUseful] = useState<number | null>(null);
  const [miss, setMiss] = useState<'very' | 'somewhat' | 'not' | null>(null);
  const [pay, setPay] = useState<'yes' | 'maybe' | 'no' | null>(null);
  const [comment, setComment] = useState('');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const a = existing.data;
    if (a) { setUseful(a.useful); setMiss(a.would_miss); setPay(a.would_pay); setComment(a.comment ?? ''); }
  }, [existing.data]);
  if (existing.isLoading) return <Loading />;

  function send() {
    const parsed = surveyAnswersSchema.safeParse({ useful, would_miss: miss, would_pay: pay, comment });
    if (!parsed.success) return setErr('Please answer the first three questions.');
    setErr(null);
    submit.mutate(parsed.data);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Quick survey" />
        <Text tone="secondary">Four questions, about a minute. It's optional, and your answers aren't shown to providers.</Text>
        {submit.isSuccess ? <Banner tone="success">Thank you. Your answers are saved.</Banner> : null}
        <Overline>How useful is your beauty record? (1 to 5)</Overline>
        <Choices options={USEFUL} value={useful} onChange={setUseful} />
        <Overline>Would you miss it if it went away?</Overline>
        <Choices options={MISS} value={miss} onChange={setMiss} />
        <Overline>Would you pay a little to keep it?</Overline>
        <Choices options={PAY} value={pay} onChange={setPay} />
        <TextField label="Anything else? (optional)" value={comment} onChangeText={setComment} multiline maxLength={500} />
        <Text variant="footnote" tone="secondary">Please don't include names, allergies or other personal details.</Text>
        {err ? <Banner tone="danger">{err}</Banner> : null}
        {submit.error ? <Banner tone="danger">We couldn't save your answers. Please try again.</Banner> : null}
        <Button label={existing.data ? 'Update my answers' : 'Send answers'} loading={submit.isPending} onPress={send} />
        {submit.isSuccess ? <Button label="Done" variant="secondary" onPress={() => router.back()} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Choices<T extends string | number>({ options, value, onChange }: { options: Opt<T>[]; value: T | null; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={String(o.value)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={o.label} onPress={() => onChange(o.value)}
            style={{ minWidth: 48, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.colors.accent.fill : t.colors.surface[2], borderWidth: 1, borderColor: on ? t.colors.accent.fill : t.colors.border.default }}>
            <Text style={{ color: on ? t.colors.accent.onFill : t.colors.text.primary, fontFamily: fontFiles.bold }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
