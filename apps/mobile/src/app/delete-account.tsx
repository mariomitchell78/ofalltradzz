import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { Loading } from '@/ui/components';
import { DeleteAccountCard } from '@/ui/delete-account';
import { Header } from '@/ui/record';
import { useTheme } from '@/ui/theme';

/** Account deletion for providers. Clients also have it in Privacy, next to the export. */
export default function DeleteAccount() {
  const t = useTheme();
  const { user } = useAuth();
  if (!user) return <Loading />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.colors.bg.screen }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Header title="Delete account" />
        <DeleteAccountCard user={user} />
      </ScrollView>
    </SafeAreaView>
  );
}
