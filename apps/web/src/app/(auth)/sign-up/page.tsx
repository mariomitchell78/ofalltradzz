import Link from 'next/link';
import { Logo, NotConfigured } from '@/components/ui';
import { isSupabaseConfigured } from '@/lib/env';
import { SignUpForm } from './form';

export default function SignUpPage() {
  return (
    <main className="shell stack">
      <Logo />
      <h1>Create your beauty record</h1>
      <p className="muted">Free for clients. You choose who sees what.</p>
      {!isSupabaseConfigured && <NotConfigured />}
      <SignUpForm />
      <p className="muted">Already have an account? <Link href="/sign-in">Sign in</Link></p>
    </main>
  );
}
