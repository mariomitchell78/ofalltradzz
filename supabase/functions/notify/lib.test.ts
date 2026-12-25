// Run with: node --test --experimental-strip-types supabase/functions/notify/lib.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batches, outcomes, receiptResults, toMessages, type Claimed } from './lib.ts';

const row = (id: number, tokens: string[]): Claimed => ({ id, user_id: 'u' + id, title: 'New booking request', body: 'alice, Tue Dec 15 at 2:30 PM PST', data: { type: 'appointment' }, tokens });
const A = 'ExponentPushToken[aaaaaaaaaaaa]';
const B = 'ExponentPushToken[bbbbbbbbbbbb]';
const done = { error: null, skipped: null, deadTokens: [], tickets: [] };

test('one message per device, duplicates and bad tokens dropped', () => {
  const m = toMessages([row(1, [A, A, B, 'junk'])]);
  assert.deepEqual(m.map((x) => x.message.to), [A, B]);
  assert.equal(m[0].message.sound, 'default');
  assert.equal(m[0].outboxId, 1);
});

test('at most 100 messages a request, and one alert is never split', () => {
  const b = batches([...Array(75).keys()].map((i) => row(i, [A, B, `ExponentPushToken[cccccccccc${i}]`])));
  assert.deepEqual(b.map((x) => [x.rows.length, x.sent.length]), [[33, 99], [33, 99], [9, 27]]);
});

test('a row is sent if any device accepted it, and is not sent again to that device', () => {
  const rows = [row(1, [A, B])];
  const r = outcomes(rows, toMessages(rows), [{ status: 'ok', id: 't1' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }]);
  assert.deepEqual(r, [{ ...done, id: 1, deadTokens: [B], tickets: [{ id: 't1', token: A }] }]);
  assert.equal(outcomes(rows, toMessages(rows), [{ status: 'ok', id: 't1' }, { status: 'error', details: { error: 'MessageRateExceeded' } }])[0].error, null);
});

test('tickets go to the right row', () => {
  const rows = [row(1, [A]), row(2, []), row(3, [B])];
  const r = outcomes(rows, toMessages(rows), [{ status: 'error', message: 'nope' }, { status: 'ok', id: 't3' }]);
  assert.deepEqual(r.map((x) => [x.id, x.error, x.skipped, x.tickets.length]), [[1, 'nope', null, 0], [2, null, 'no device', 0], [3, null, null, 1]]);
});

test('a row with only temporary errors is retried', () => {
  const rows = [row(1, [A])];
  assert.equal(outcomes(rows, toMessages(rows), [{ status: 'error', details: { error: 'MessageRateExceeded' } }])[0].error, 'MessageRateExceeded');
});

test('a row whose devices are all gone is skipped, and the tokens removed', () => {
  const rows = [row(1, [A])];
  const r = outcomes(rows, toMessages(rows), [{ status: 'error', details: { error: 'DeviceNotRegistered' } }]);
  assert.deepEqual(r[0], { ...done, id: 1, skipped: 'no device', deadTokens: [A] });
});

test('no answer from Expo is retried, and says why', () => {
  const rows = [row(1, [A])];
  assert.equal(outcomes(rows, toMessages(rows), [], 'http 503')[0].error, 'http 503');
});

test('receipts: errors are reported, missing ones wait', () => {
  assert.deepEqual(receiptResults({ a: { status: 'ok' }, b: { status: 'error', details: { error: 'DeviceNotRegistered' } } }), [{ id: 'a', error: null }, { id: 'b', error: 'DeviceNotRegistered' }]);
  assert.deepEqual(receiptResults(undefined), []);
});
