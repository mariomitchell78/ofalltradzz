'use client';

import { useActionState } from 'react';
import { Alert, Button, Logo, TextField } from '@/components/ui';
import { qaCommit } from '@/lib/env';
import { signIn, type FormState } from '../actions';

export default function AdminSignIn() {
  const [state, action, pending] = useActionState<FormState, FormData>(signIn, {});
  return (
    <main className="shell stack">
      <Logo />
      <h1>Admin sign-in</h1>
      <p className="muted">Staff only. An authenticator code is required after your password.</p>
      <form action={action} className="stack" noValidate>
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        <TextField id="email" name="email" type="email" label="Email" autoComplete="username" required />
        <TextField id="password" name="password" type="password" label="Password" autoComplete="current-password" required />
        <Button type="submit" className="btn-block" disabled={pending}>Continue</Button>
      </form>
      {qaCommit ? <p className="muted">Test environment. Version qa · {qaCommit}</p> : null}
    </main>
  );
}
