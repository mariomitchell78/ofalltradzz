// Run: node --test --experimental-strip-types apps/mobile/unit/notification-href.test.ts
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { hrefForNotification } from '../src/lib/notification-href.ts';

test('a booking alert for a provider opens the provider view', () => {
  assert.deepEqual(hrefForNotification({ type: 'appointment', id: 'a1', as: 'provider' }), { pathname: '/appointment/[id]', params: { id: 'a1', as: 'provider' } });
});
test('a booking alert for a client opens the client view, and anything else falls back to client', () => {
  assert.deepEqual(hrefForNotification({ type: 'appointment', id: 'a1', as: 'client' }), { pathname: '/appointment/[id]', params: { id: 'a1', as: 'client' } });
  assert.deepEqual(hrefForNotification({ type: 'appointment', id: 'a1' }), { pathname: '/appointment/[id]', params: { id: 'a1', as: 'client' } });
});
test('other alerts and junk', () => {
  assert.deepEqual(hrefForNotification({ type: 'thread', id: 't1' }), { pathname: '/thread/[id]', params: { id: 't1' } });
  assert.equal(hrefForNotification({ type: 'today' }), '/pro/today');
  assert.equal(hrefForNotification({ type: 'appointment' }), null);
  assert.equal(hrefForNotification(undefined), null);
});
