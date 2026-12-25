// Run with: node --test --experimental-strip-types supabase/functions/_shared/files.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eraseFiles, removals, type Admin, type StoredFile } from './files.ts';

const many = (bucket: string, n: number) => [...Array(n).keys()].map((i) => ({ bucket, name: `u/${i}.jpg` }));

/** Storage that lists at most `page` files at a time, like the database function. */
function fake(files: StoredFile[], opts: { page?: number; keep?: boolean; fail?: string } = {}) {
  let left = [...files];
  const calls: number[] = [];
  const admin: Admin = {
    rpc: async () => ({ data: left.slice(0, opts.page ?? 500), error: null }),
    storage: { from: (bucket) => ({ remove: async (names) => {
      calls.push(names.length);
      if (opts.fail === bucket) return { data: null, error: { message: 'storage is down' } };
      if (!opts.keep) left = left.filter((f) => f.bucket !== bucket || !names.includes(f.name));
      return { data: null, error: null };
    } }) },
  };
  return { admin, calls, left: () => left.length };
}

test('one request per bucket and 100 files', () => {
  assert.deepEqual(removals([...many('a', 250), ...many('b', 1)]).map((r) => [r.bucket, r.names.length]), [['a', 100], ['a', 100], ['a', 50], ['b', 1]]);
});

test('an account with more than 1,000 photos is emptied', async () => {
  const s = fake([...many('progress-photos', 1700), ...many('licenses', 3)]);
  assert.deepEqual(await eraseFiles(s.admin, 'account_files', {}), { removed: 1703, done: true });
  assert.equal(s.left(), 0);
});

test('a storage error stops it, so the account is not deleted with photos left', async () => {
  await assert.rejects(eraseFiles(fake(many('licenses', 2), { fail: 'licenses' }).admin, 'x', {}), /licenses: storage is down/);
});

test('files that do not go away are an error, not an endless loop', async () => {
  const s = fake(many('licenses', 2), { keep: true });
  await assert.rejects(eraseFiles(s.admin, 'x', {}), /kept files/);
  assert.equal(s.calls.length, 1);
});

test('stops at the round limit and says there is more', async () => {
  assert.deepEqual(await eraseFiles(fake(many('a', 30), { page: 10 }).admin, 'x', {}, 2), { removed: 20, done: false });
});
