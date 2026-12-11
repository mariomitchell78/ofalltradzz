'use client';

import { useActionState } from 'react';
import { Alert, Button, TextField } from '@/components/ui';
import { signUp, type FormState } from '../actions';

export function SignUpForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signUp, {});
  if (state.message) return <Alert tone="success">{state.message}</Alert>;
  return (
    <form action={action} className="stack" noValidate>
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      <TextField id="displayName" name="displayName" label="Your name" autoComplete="given-name" required error={state.fieldErrors?.displayName} />
      <TextField id="email" name="email" type="email" label="Email" autoComplete="email" required error={state.fieldErrors?.email} />
      <TextField id="password" name="password" type="password" label="Password" autoComplete="new-password" hint="At least 10 characters." required error={state.fieldErrors?.password} />
      <label className="choice">
        <input type="checkbox" name="acceptTerms" />
        <span>I agree to the Terms and Privacy Policy. {state.fieldErrors?.acceptTerms && <span className="field-error">{state.fieldErrors.acceptTerms}</span>}</span>
      </label>
      <Button type="submit" className="btn-block" disabled={pending}>{pending ? 'Creating…' : 'Create account'}</Button>
    </form>
  );
}
