// Run with: node --test --experimental-strip-types supabase/functions/notify/lib.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunk, outcomes, sameSecret, toMessages, type Claimed } from './lib.ts';

const row = (id: number, tokens: string[]): Claimed => ({ id, user_id: 'u' + id, title: 'New booking request', body: 'alice asked for Silk press', data: { type: 'appointment' }, tokens });
const A = 'ExponentPushToken[aaaaaaaaaaaa]';
const B = 'ExponentPushToken[bbbbbbbbbbbb]';

test('one message per device, duplicates and bad tokens dropped', () => {
  const m = toMessages([row(1, [A, A, B, 'junk'])]);
  assert.deepEqual(m.map((x) => x.message.to), [A, B]);
  assert.equal(m[0].message.sound, 'default');
  assert.equal(m[0].outboxId, 1);
});

test('chunks of 100', () => {
  assert.deepEqual(chunk([...Array(250).keys()]).map((c) => c.length), [100, 100, 50]);
});

test('a row is sent if any device accepted it', () => {
  const rows = [row(1, [A, B])];
  const sent = toMessages(rows);
  const r = outcomes(rows, sent, [{ status: 'ok', id: 't1' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }]);
  assert.deepEqual(r, [{ id: 1, error: null, deadTokens: [B] }]);
});

test('a row with only temporary errors is retried', () => {
  const rows = [row(1, [A])];
  const r = outcomes(rows, toMessages(rows), [{ status: 'error', details: { error: 'MessageRateExceeded' } }]);
  assert.equal(r[0].error, 'MessageRateExceeded');
});

test('a row whose devices are all gone is finished, and the tokens removed', () => {
  const rows = [row(1, [A])];
  const r = outcomes(rows, toMessages(rows), [{ status: 'error', details: { error: 'DeviceNotRegistered' } }]);
  assert.deepEqual(r[0], { id: 1, error: null, deadTokens: [A] });
});

test('a person with no devices is finished without sending', () => {
  const rows = [row(1, [])];
  assert.deepEqual(outcomes(rows, toMessages(rows), []), [{ id: 1, error: null, deadTokens: [] }]);
});

test('a missing ticket counts as a retryable error', () => {
  const rows = [row(1, [A])];
  assert.equal(outcomes(rows, toMessages(rows), [])[0].error, 'no ticket');
});

test('secret compare', () => {
  assert.ok(sameSecret('abc123', 'abc123'));
  assert.ok(!sameSecret('abc123', 'abc124'));
  assert.ok(!sameSecret('', ''));
  assert.ok(!sameSecret(null, 'x'));
});
