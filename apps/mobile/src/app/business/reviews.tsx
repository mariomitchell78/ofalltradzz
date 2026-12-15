import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { reputationErrorMessage } from '@/lib/reputation';
import { useRatings, useReviewActions, useReviews } from '@/lib/use-reputation';
import { Banner, Button, EmptyState, Loading, TextField } from '@/ui/components';
import { Header } from '@/ui/record';
import { RatingLine, ReviewCard } from '@/ui/reputation';
import { useTheme } from '@/ui/theme';

/** A provider's reviews, with a public reply to each. Reviews can't be removed by the provider. */
export default function MyReviews() {
  const t = useTheme();
  const { user } = useAuth();
  const reviews = useReviews(user?.id);
  const ratings = useRatings(user ? [user.id] : []);
  const { reply } = useReviewActions();
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  if (reviews.isLoading) return <Loading />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Header title="Reviews" />
        {user && ratings.data?.[user.id] ? <RatingLine rating={ratings.data[user.id]} /> : null}
        {(reviews.data ?? []).length === 0 ? <EmptyState title="No reviews yet" body="Clients can review a visit after you mark it done. Reviews show on your profile." /> : null}
        {err ? <Banner tone="danger">{err}</Banner> : null}
        {(reviews.data ?? []).map((r) => (
          <ReviewCard key={r.id} r={r}>
            {open === r.id ? (
              <View style={{ gap: 8 }}>
                <TextField label="Your public reply" value={text} onChangeText={setText} maxLength={1000} multiline />
                <Button label="Post reply" loading={reply.isPending} onPress={() => void reply.mutateAsync({ id: r.id, reply: text }).then(() => setOpen(null)).catch((e) => setErr(reputationErrorMessage(e)))} />
              </View>
            ) : (
              <Button variant="secondary" label={r.reply ? 'Edit reply' : 'Reply'} onPress={() => { setOpen(r.id); setText(r.reply ?? ''); setErr(null); }} />
            )}
          </ReviewCard>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
