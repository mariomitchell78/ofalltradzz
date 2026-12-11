import { redirect } from 'next/navigation';
import { Logo } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { MfaForm } from './form';

export default async function MfaPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in');
  const { data } = await supabase.auth.mfa.listFactors();
  const verified = data?.totp.find((f) => f.status === 'verified');
  return (
    <main className="shell stack">
      <Logo />
      <h1>Two-step verification</h1>
      <MfaForm factorId={verified?.id} />
    </main>
  );
}
