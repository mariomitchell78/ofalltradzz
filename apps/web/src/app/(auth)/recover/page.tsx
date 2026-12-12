'use client';

import { useActionState } from 'react';
import { Alert, Button, Logo, TextField } from '@/components/ui';
import { requestRecovery, type FormState } from '../actions';

export default function RecoverPage() {
  const [state, action, pending] = useActionState<FormState, FormData>(requestRecovery, {});
  return (
    <main className="shell stack">
      <Logo />
      <h1>Reset your password</h1>
      {state.message ? (
        <Alert tone="success">{state.message}</Alert>
      ) : (
        <form action={action} className="stack" noValidate>
          {state.error && <Alert tone="danger">{state.error}</Alert>}
          <TextField id="email" name="email" type="email" label="Email" autoComplete="email" required error={state.fieldErrors?.email} />
          <Button type="submit" className="btn-block" disabled={pending}>Send reset link</Button>
        </form>
      )}
    </main>
  );
}
