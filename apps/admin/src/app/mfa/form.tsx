'use client';

import { useActionState, useState, useTransition } from 'react';
import { Alert, Button, TextField } from '@/components/ui';
import { startEnrollment, verifyTotp, type FormState } from '../actions';

export function MfaForm({ factorId: existing }: { factorId?: string }) {
  const [enrol, setEnrol] = useState<FormState>({});
  const [starting, start] = useTransition();
  const [state, action, pending] = useActionState<FormState, FormData>(verifyTotp, {});
  const factorId = existing ?? enrol.factorId ?? state.factorId;

  if (!factorId) {
    return (
      <div className="stack">
        <p className="muted">Admins must use an authenticator app. Set one up to continue.</p>
        {enrol.error && <Alert tone="danger">{enrol.error}</Alert>}
        <Button disabled={starting} onClick={() => start(async () => setEnrol(await startEnrollment()))}>Set up authenticator</Button>
      </div>
    );
  }
  return (
    <form action={action} className="stack" noValidate>
      {enrol.qr && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={enrol.qr} alt="QR code to add OFALLTRADZZ Admin to your authenticator app" width={200} height={200} style={{ background: '#fff', borderRadius: 12 }} />
      )}
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      <input type="hidden" name="factorId" value={factorId} />
      <TextField id="code" name="code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required />
      <Button type="submit" className="btn-block" disabled={pending}>Verify</Button>
    </form>
  );
}
