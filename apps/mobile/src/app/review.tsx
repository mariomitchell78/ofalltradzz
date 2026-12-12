import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { REVIEW_TAGS, reputationErrorMessage, type ReviewTag } from '@/lib/reputation';
import { useReviewable, useReviewActions } from '@/lib/use-reputation';
import { Banner, Button, EmptyState, Loading, Text, TextField } from '@/ui/components';
import { Chip, Header, Overline, formatDate } from '@/ui/record';
import { StarInput, Stars } from '@/ui/reputation';
import { fontFiles, useTheme } from '@/ui/theme';

/**
 * Review a finished visit (prototype "Review"). Without a visit picked, lists the visits
 * from the last 90 days that can be reviewed or edited.
 */
export default function ReviewScreen() {
  const t = useTheme();
  const router = useRouter();
  const { appointment } = useLocalSearchParams<{ appointment?: string }>();
  const list = useReviewable();
  const { submit, remove } = useReviewActions();
  const v = (list.data ?? []).find((x) => x.appointmentId === appointment);
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<ReviewTag[]>([]);
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<'posted' | 'updated' | null>(null);

  useEffect(() => {
    if (!v) return;
    setRating(v.rating ?? 0);
    setTags((v.tags ?? []) as ReviewTag[]);
    setBody(v.body ?? '');
  }, [v?.appointmentId, v?.reviewId]);

  if (list.isLoading) return <Loading />;

  if (!appointment) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
          <Header title="Reviews" />
          {(list.data ?? []).length === 0 ? <EmptyState title="Nothing to review yet" body="Once a provider marks your visit done, you can review it here for 90 days." /> : null}
          {(list.data ?? []).map((x) => (
            <View key={x.appointmentId} style={{ padding: 16, borderRadius: 18, backgroundColor: t.colors.surface[2], borderWidth: 1, borderColor: t.colors.border.default, gap: 8 }}>
              <Text variant="callout" style={{ fontFamily: fontFiles.bold }}>{x.serviceName} with {x.businessName}</Text>
              <Text variant="footnote" tone="secondary">{formatDate(x.startsAt)}</Text>
              {x.rating ? <Stars value={x.rating} /> : null}
              <Button variant={x.reviewId ? 'secondary' : 'primary'} label={x.reviewId ? 'Edit your review' : 'Write a review'} onPress={() => router.setParams({ appointment: x.appointmentId })} />
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!v) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
        <View style={{ padding: 20, gap: 12 }}>
          <Header title="Review" />
          <EmptyState title="This visit can't be reviewed" body="You can review a visit once it's marked done, for 90 days after." />
        </View>
      </SafeAreaView>
    );
  }

  async function post() {
    setErr(null);
    if (!rating) return setErr('Pick 1 to 5 stars.');
    try {
      await submit.mutateAsync({ appointmentId: v!.appointmentId, rating, body: body.trim() || null, tags });
      setDone(v!.reviewId ? 'updated' : 'posted');
    } catch (e) { setErr(reputationErrorMessage(e)); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Header title="Review" />
        <Text variant="footnote" style={{ color: t.colors.accent.text, fontFamily: fontFiles.bold }}>Verified visit · {formatDate(v.startsAt)}</Text>
        <Text variant="title2" accessibilityRole="header">Rate your {v.serviceName.toLowerCase()} with {v.businessName}</Text>
        {done ? (
          <>
            <Banner tone="success">{done === 'updated' ? 'Your review is updated.' : 'Thanks. Your review is posted with your first name only.'}</Banner>
            <Button label="Done" onPress={() => router.back()} />
          </>
        ) : (
          <>
            <StarInput value={rating} onChange={setRating} />
            <Overline>What stood out?</Overline>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {REVIEW_TAGS.map((g) => <Chip key={g.key} label={g.label} selected={tags.includes(g.key)} onPress={() => setTags((s) => (s.includes(g.key) ? s.filter((x) => x !== g.key) : [...s, g.key]))} />)}
            </View>
            <TextField label="Tell others about it (optional)" value={body} onChangeText={setBody} maxLength={1000} multiline style={{ minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }} />
            {err ? <Banner tone="danger">{err}</Banner> : null}
            <Button label={v.reviewId ? 'Update review' : 'Post review'} loading={submit.isPending} onPress={post} />
            {v.reviewId ? <Button variant="secondary" label="Delete my review" loading={remove.isPending} onPress={() => void remove.mutateAsync(v.reviewId!).then(() => router.back()).catch((e) => setErr(reputationErrorMessage(e)))} /> : null}
            <Text variant="footnote" tone="secondary" style={{ textAlign: 'center' }}>Only people who finished a visit can review. Others see your first name only.</Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
