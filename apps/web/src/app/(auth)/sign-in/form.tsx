'use client';

import { useActionState } from 'react';
import { Alert, Button, TextField } from '@/components/ui';
import { signIn, type FormState } from '../actions';

export function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signIn, {});
  return (
    <form action={action} className="stack" noValidate>
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      <input type="hidden" name="next" value={next} />
      <TextField id="email" name="email" type="email" label="Email" autoComplete="email" required error={state.fieldErrors?.email} />
      <TextField id="password" name="password" type="password" label="Password" autoComplete="current-password" required error={state.fieldErrors?.password} />
      <Button type="submit" className="btn-block" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  );
}
