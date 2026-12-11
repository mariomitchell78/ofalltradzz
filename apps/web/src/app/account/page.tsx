import { redirect } from 'next/navigation';
import { Button, Card, Logo } from '@/components/ui';
import { createClient } from '@/lib/supabase/server';
import { signOut } from '../(auth)/actions';

export default async function AccountPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in?next=/account');

  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase.from('profiles').select('display_name').eq('id', user.id).single(),
    supabase.from('user_roles').select('role'),
  ]);
  if (!roles?.length) redirect('/onboarding');

  return (
    <main className="shell stack">
      <Logo />
      <h1>Hi {profile?.display_name ?? 'there'}</h1>
      <Card>
        <p className="muted" style={{ margin: 0 }}>Signed in as {user.email}</p>
        <p style={{ marginBottom: 0 }}>Roles: {roles.map((r) => r.role).join(', ')}</p>
      </Card>
      <p className="muted">Your record, visits and provider tools arrive in Phase 2. Use the mobile app for the full experience.</p>
      <form action={signOut}><Button variant="secondary" type="submit">Sign out</Button></form>
    </main>
  );
}
