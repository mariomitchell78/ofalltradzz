import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatFieldValue, parseRecordDate, recordSectionKeys, sectionByKey, sectionDataSchema, sectionIsFilled, type FieldDef, type RecordSectionKey, type SectionData } from '@ofalltradzz/schemas';
import { reportError } from '@/lib/errors';
import { useRecord, useSaveEntry } from '@/lib/use-record';
import { Banner, Button, Loading, Text, TextField } from '@/ui/components';
import { Chip, Header } from '@/ui/record';
import { fontFiles, useTheme } from '@/ui/theme';

type Draft = Record<string, string | string[]>;

function toDraft(fields: readonly FieldDef[], data: SectionData | undefined): Draft {
  const d: Draft = {};
  for (const f of fields) {
    const v = data?.[f.key];
    d[f.key] = f.type === 'multi' ? ((v as string[] | undefined) ?? []) : v === undefined ? '' : String(v);
  }
  return d;
}

function fromDraft(fields: readonly FieldDef[], d: Draft): SectionData {
  const out: SectionData = {};
  for (const f of fields) {
    const v = d[f.key];
    if (Array.isArray(v)) { if (v.length) out[f.key] = v; continue; }
    const s = (v ?? '').trim();
    if (!s) continue;
    out[f.key] = f.type === 'number' ? Number(s.replace(',', '.')) : s;
  }
  return out;
}

export default function EditSection() {
  const t = useTheme();
  const router = useRouter();
  const { section } = useLocalSearchParams<{ section: string }>();
  const key = (recordSectionKeys as readonly string[]).includes(section) ? (section as RecordSectionKey) : null;
  const { data, isLoading } = useRecord();
  const save = useSaveEntry();
  const def = key ? sectionByKey[key] : null;
  const entry = data?.find((e) => e.section === key && e.kind === 'profile');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [changeNote, setChangeNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (def && !isLoading && draft === null) setDraft(toDraft(def.fields, entry?.data));
  }, [def, isLoading, entry, draft]);

  if (!def || !key) return <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen, padding: 20 }}><Header title="Not found" /></SafeAreaView>;
  if (isLoading || !draft) return <Loading />;

  const set = (k: string, v: string | string[]) => {
    setDraft({ ...draft, [k]: v });
    // Changing a field clears its message, and the one next to Save.
    setErrors(({ [k]: _fixed, _form, ...rest }) => rest);
  };
  const onSave = async () => {
    const parsed = sectionDataSchema(key).safeParse(fromDraft(def.fields, draft));
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const issue of parsed.error.issues) e[String(issue.path[0])] ??= issue.message;
      // The field can be scrolled out of view, so also say what to fix next to Save.
      const names = def.fields.filter((f) => e[f.key]).map((f) => f.label);
      setErrors({ ...e, _form: `Not saved yet. Please check: ${names.join(', ')}.` });
      return;
    }
    if (!entry && !sectionIsFilled(parsed.data as SectionData)) {
      setErrors({ _form: 'Add at least one detail before saving.' });
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync({ section: key, data: parsed.data as SectionData, note: changeNote, entryId: entry?.id });
    } catch (e) {
      reportError('js', e); // The error only, never what was typed.
      return; // The banner below shows it; the form keeps what was typed.
    }
    if (router.canGoBack()) router.back();
    else router.replace('/my-beauty');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }} keyboardShouldPersistTaps="handled">
          <Header title={def.label} />
          <Text tone="secondary">{def.hint}. Fill in what you know; everything is optional.</Text>
          {def.fields.map((f) => (
            <Field key={f.key} f={f} value={draft[f.key]!} error={errors[f.key]} onChange={(v) => set(f.key, v)} flagged={!!def.flagged} />
          ))}
          {entry ? (
            <TextField label="What changed? (optional)" value={changeNote} onChangeText={setChangeNote} maxLength={200} placeholder="For example: after a protein treatment" />
          ) : null}
          {errors._form ? <Banner tone="danger">{errors._form}</Banner> : null}
          {save.isError ? <Banner tone="danger">We could not save that. Please try again.</Banner> : null}
          <Button label="Save" onPress={onSave} loading={save.isPending} />
          <Text variant="footnote" tone="secondary">Saving adds a new version. Earlier versions stay in your history.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ f, value, error, onChange, flagged }: { f: FieldDef; value: string | string[]; error?: string; onChange: (v: string | string[]) => void; flagged: boolean }) {
  const t = useTheme();
  if (f.type === 'select' || f.type === 'multi') {
    const selected = Array.isArray(value) ? value : value ? [value] : [];
    const toggle = (o: string) => {
      if (f.type === 'select') onChange(selected[0] === o ? '' : o);
      else onChange(selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o]);
    };
    return (
      <View style={{ gap: 8 }} accessibilityRole={f.type === 'select' ? 'radiogroup' : undefined} accessibilityLabel={f.label}>
        <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{f.label}{f.type === 'multi' ? ' (pick any)' : ''}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {f.options.map((o) => <Chip key={o} label={o} selected={selected.includes(o)} onPress={() => toggle(o)} tone={flagged ? 'warning' : 'accent'} />)}
        </View>
        {error ? <Text variant="footnote" tone="danger">{error}</Text> : null}
      </View>
    );
  }
  if (f.type === 'text' && f.multiline) {
    return (
      <View style={{ gap: 6 }}>
        <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{f.label}</Text>
        <TextInput
          accessibilityLabel={f.label}
          multiline
          maxLength={f.maxLength}
          value={value as string}
          onChangeText={onChange}
          placeholderTextColor={t.colors.text.tertiary}
          style={{ minHeight: 96, padding: 14, borderRadius: t.radius.md, borderWidth: 1, borderColor: error ? t.colors.danger.text : t.colors.border.control, backgroundColor: t.colors.surface[1], color: t.colors.text.primary, fontFamily: fontFiles.regular, fontSize: 16, textAlignVertical: 'top' }}
        />
        {error ? <Text variant="footnote" tone="danger">{error}</Text> : null}
      </View>
    );
  }
  const readAs = f.type === 'date' && !error ? parseRecordDate(value as string) : null;
  return (
    <View style={{ gap: 6 }}>
      <TextField
        label={f.type === 'number' && f.unit ? `${f.label} (${f.unit})` : f.label}
        value={value as string}
        onChangeText={onChange}
        error={error}
        keyboardType={f.type === 'number' ? 'decimal-pad' : f.type === 'date' ? 'numbers-and-punctuation' : 'default'}
        placeholder={f.type === 'date' ? 'MM/DD/YYYY, or just the year' : undefined}
        maxLength={f.type === 'text' ? f.maxLength : f.type === 'date' ? 20 : 8}
      />
      {readAs ? <Text variant="footnote" tone="secondary">Saves as {formatFieldValue(f, readAs)}</Text> : null}
    </View>
  );
}
