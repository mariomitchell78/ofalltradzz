import Link from 'next/link';
import { Logo } from '@/components/ui';

export default function Home() {
  return (
    <main className="shell wide">
      <Logo />
      <section className="hero">
        <h1>The beauty record that follows you.</h1>
        <p className="muted">
          Keep your hair, skin and nail history in one place, and share only what you choose with the providers you trust.
        </p>
        <div className="row" style={{ marginTop: 32 }}>
          <Link className="btn btn-primary" href="/sign-up">Create your record</Link>
          <Link className="btn btn-secondary" href="/sign-in">Sign in</Link>
        </div>
      </section>
    </main>
  );
}
