// Removes stored files through the storage API. Deleting only the database row would leave the
// photo itself behind. Free of Deno code, so Node can unit test it.

export type StoredFile = { bucket: string; name: string };
type Result<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
export type Admin = {
  // deno-lint-ignore no-explicit-any
  rpc(name: string, args: Record<string, unknown>): Result<any>;
  storage: { from(bucket: string): { remove(names: string[]): Result<unknown> } };
};

export const REMOVE_BATCH = 100;

/** Groups files by bucket, at most 100 names in each request. */
export function removals(files: StoredFile[]): { bucket: string; names: string[] }[] {
  const byBucket = new Map<string, Set<string>>();
  for (const f of files) byBucket.set(f.bucket, (byBucket.get(f.bucket) ?? new Set()).add(f.name));
  const out: { bucket: string; names: string[] }[] = [];
  for (const [bucket, set] of byBucket) {
    const names = [...set];
    for (let i = 0; i < names.length; i += REMOVE_BATCH) out.push({ bucket, names: names.slice(i, i + REMOVE_BATCH) });
  }
  return out;
}

/**
 * Asks the database for files, removes them, and asks again until none are left. The last, empty
 * answer is the check that they are gone. Stops with an error when a round removes nothing.
 */
export async function eraseFiles(admin: Admin, list: string, args: Record<string, unknown>, maxRounds = 40): Promise<{ removed: number; done: boolean }> {
  let removed = 0;
  let before = '';
  for (let round = 0; round < maxRounds; round++) {
    const { data, error } = await admin.rpc(list, args);
    if (error) throw new Error(`${list}: ${error.message}`);
    const files = (data ?? []) as StoredFile[];
    if (!files.length) return { removed, done: true };
    const now = files.map((f) => `${f.bucket}/${f.name}`).sort().join('\n');
    if (now === before) throw new Error('storage kept files it was asked to remove');
    before = now;
    for (const r of removals(files)) {
      const { error: rmError } = await admin.storage.from(r.bucket).remove(r.names);
      if (rmError) throw new Error(`${r.bucket}: ${rmError.message}`);
    }
    removed += files.length;
  }
  return { removed, done: false };
}
