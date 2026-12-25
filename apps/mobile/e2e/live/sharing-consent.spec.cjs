// Round 1 QA defects OFT-001 to OFT-004 on the real backend: what the screen says, and what the
// database actually allows. Client 1 books provider 2 (instant) and provider 1 (by request).
module.exports = async ({ step, enter, on, api, creds, tag, appUrl, timeChip, dayLabel }) => {
  const equal = (what, got, want) => { if (got !== want) throw new Error(`${what}: expected ${want}, got ${got}`); };
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const shop = `${tag} Color Bar`;
  const sharing = (p) => p.getByRole('switch', { name: `Share my record with ${shop} for this visit` });
  const client = await api('client1');
  const provider = await api('provider2');
  const providerId = ok(await provider.auth.getUser()).user.id;
  const clientId = ok(await client.auth.getUser()).user.id;
  const shares = async () => ok(await client.rpc('client_list_grants')).filter((g) => g.provider_id === providerId);
  const log = async () => ok(await client.rpc('client_access_log')).filter((l) => l.provider_id === providerId);
  let p, plain, shared;

  const book = async (days, share) => {
    await p.goto(`${appUrl}/discover`);
    await p.getByRole('button', { name: shop }).first().click();
    await p.getByRole('button', { name: `Book ${tag} Gloss` }).click();
    await p.getByRole('button', { name: dayLabel(days) }).click();
    await p.getByRole('button', { name: timeChip }).first().click();
    equal('sharing switch before any tap', await sharing(p).getAttribute('aria-checked'), 'false');
    if (share) { await sharing(p).click(); equal('sharing switch after a tap', await sharing(p).getAttribute('aria-checked'), 'true'); }
    await p.getByRole('button', { name: 'Book appointment' }).click();
    await p.getByText('You are booked.').waitFor();
    return new URL(p.url()).pathname.split('/').pop();
  };

  await step('OFT-001: booking without touching the switch gives the provider nothing', async () => {
    p = await enter('client1');
    plain = await book(5, false);
    await p.getByText(/^Not shared for this visit\./).waitFor();
    equal('shares', (await shares()).length, 0);
    equal('shares the provider holds', ok(await provider.rpc('provider_list_grants')).length, 0);
    equal('provider access', ok(await provider.rpc('has_active_grant', { p_client: clientId, p_section: 'hair' })), false);
  });
  await step('OFT-001: turning it on shares for that visit, and the provider can read it', async () => {
    shared = await book(6, true);
    await p.getByText(new RegExp(`^Shared with ${shop} for this visit: `)).waitFor();
    const [g, ...rest] = await shares();
    equal('other shares', rest.length, 0);
    equal('share belongs to', g.appointment_id, shared);
    if (!ok(await provider.rpc('provider_read_record', { p_grant: g.grant_id })).length) throw new Error('the provider reads nothing');
  });
  await step('OFT-002: the other visit says it is not shared, and names the earlier access', async () => {
    await p.goto(`${appUrl}/appointment/${plain}`);
    await p.getByText(/^Not shared for this visit\./).waitFor();
    await p.getByText(`${shop} already has access you gave earlier.`).waitFor();
    await p.getByText(new RegExp(`^Shared for your ${tag} Gloss visit on `)).waitFor();
  });
  await step('OFT-003: stopping it yourself is logged as yours', async () => {
    await p.goto(`${appUrl}/appointment/${shared}`);
    await p.getByRole('button', { name: 'Stop sharing for this visit' }).click();
    await p.getByText(/^Not shared for this visit\./).waitFor();
    equal('last log entry', (await log())[0].action, 'revoke');
  });
  await step('OFT-003: cancelling the visit is logged as automatic, and ends the access', async () => {
    await p.getByRole('button', { name: 'Share my record with this visit' }).click();
    await p.getByText(new RegExp(`^Shared with ${shop} for this visit: `)).waitFor();
    const g = (await shares()).find((x) => x.is_active);
    await p.getByRole('button', { name: 'Cancel appointment' }).click();
    await p.getByRole('button', { name: 'Confirm cancellation' }).click();
    await p.getByText('Cancelled.', { exact: true }).waitFor();
    equal('last log entry', (await log())[0].action, 'revoke_visit_cancelled');
    if (!(await provider.rpc('provider_read_record', { p_grant: g.grant_id })).error) throw new Error('the provider can still read the record');
    await p.goto(`${appUrl}/privacy`);
    await p.getByText(`${shop} lost access automatically (the visit was cancelled)`).waitFor();
    equal('manual endings', await p.getByText(`${shop} lost access (you turned it off)`).count(), 1);
  });
  await step('OFT-003: a declined request is logged as automatic', async () => {
    const pro = await api('provider1');
    const proId = ok(await pro.auth.getUser()).user.id;
    const [service] = ok(await client.from('services').select('id').eq('provider_id', proId).limit(1));
    const from = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const [slot] = ok(await client.rpc('bookable_slots', { p_service: service.id, p_from: from, p_days: 3 }));
    ok(await client.rpc('request_booking', { p_service: service.id, p_starts_at: slot.starts_at, p_note: null }));
    const appt = ok(await client.from('appointments').select('id').eq('provider_id', proId).eq('status', 'pending').eq('starts_at', slot.starts_at).single());
    const grant = ok(await client.rpc('share_record_for_booking', { p_appointment: appt.id, p_sections: ['hair'] }));
    ok(await pro.rpc('respond_booking', { p_id: appt.id, p_accept: false }));
    equal('last log entry', ok(await client.rpc('client_access_log')).find((l) => l.grant_id === grant).action, 'revoke_visit_declined');
  });
  await step('OFT-004: sharing controls have roles, group names and states', async () => {
    on(p);
    await p.goto(`${appUrl}/share`);
    const hair = p.getByRole('group', { name: 'Sections to share' }).getByRole('checkbox', { name: 'Hair', exact: true });
    equal('Hair', await hair.getAttribute('aria-checked'), 'true');
    await hair.click();
    equal('Hair after a tap', await hair.getAttribute('aria-checked'), 'false');
    const time = p.getByRole('radiogroup', { name: 'How long to share' });
    equal('This visit', await time.getByRole('radio', { name: 'This visit (12 hours)' }).getAttribute('aria-checked'), 'true');
    equal('30 days', await time.getByRole('radio', { name: '30 days' }).getAttribute('aria-checked'), 'false');
    equal('photos', await p.getByRole('switch', { name: 'Include progress photos' }).getAttribute('aria-checked'), 'false');
  });
};
