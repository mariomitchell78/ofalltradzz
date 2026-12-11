import Link from 'next/link';
import { Logo, NotConfigured } from '@/components/ui';
import { isSupabaseConfigured } from '@/lib/env';
import { SignInForm } from './form';

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="shell stack">
      <Logo />
      <h1>Welcome back</h1>
      {!isSupabaseConfigured && <NotConfigured />}
      <SignInForm next={next ?? ''} />
      <p className="muted">
        New here? <Link href="/sign-up">Create your record</Link> · <Link href="/recover">Forgot password?</Link>
      </p>
    </main>
  );
}
