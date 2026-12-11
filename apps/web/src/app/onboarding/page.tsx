'use client';

import { useActionState } from 'react';
import { Alert, Button, Logo } from '@/components/ui';
import { chooseRole, type FormState } from '../(auth)/actions';

export default function OnboardingPage() {
  const [state, action, pending] = useActionState<FormState, FormData>(chooseRole, {});
  return (
    <main className="shell stack">
      <Logo />
      <p className="muted">Step 1 of 3</p>
      <h1>How will you use OFALLTRADZZ?</h1>
      <p className="muted">You can add the other role later from your account.</p>
      <form action={action} className="stack">
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="muted" style={{ marginBottom: 12 }}>Choose one</legend>
          <label className="choice">
            <input type="radio" name="role" value="client" defaultChecked />
            <span><strong>I get beauty services</strong><br /><span className="muted">Keep your record, track progress, share it at the chair.</span></span>
          </label>
          <label className="choice">
            <input type="radio" name="role" value="provider" />
            <span><strong>I provide beauty services</strong><br /><span className="muted">See what clients share, keep notes, fill your chair.</span></span>
          </label>
        </fieldset>
        <Button type="submit" className="btn-block" disabled={pending}>Continue</Button>
      </form>
    </main>
  );
}
