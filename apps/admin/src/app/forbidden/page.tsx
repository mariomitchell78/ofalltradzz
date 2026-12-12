import { Logo } from '@/components/ui';

export default function Forbidden() {
  return (
    <main className="shell stack">
      <Logo />
      <h1>No admin access</h1>
      <p className="muted">This account does not have a staff role. Ask an administrator if you need access.</p>
    </main>
  );
}
