import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

/**
 * On-device data store for demo mode. One JSON file in the app's private documents
 * folder (localStorage on web previews). Nothing leaves the phone. Shared by every
 * demo account on this phone, so sharing between a client and a provider can be
 * tried by switching accounts. Each feature owns one top-level key.
 */
export type DemoData = Record<string, unknown>;
const NAME = 'ofalltradzz-demo-data.v1.json';

let cache: DemoData | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function readRaw(): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(NAME) ?? null;
  const f = new File(Paths.document, NAME);
  return f.exists ? f.text() : null;
}
async function writeRaw(s: string) {
  if (Platform.OS === 'web') return globalThis.localStorage?.setItem(NAME, s);
  const f = new File(Paths.document, NAME);
  if (!f.exists) f.create();
  await f.write(s);
}

export async function readDemo(): Promise<DemoData> {
  if (!cache) {
    const raw = await readRaw();
    cache = raw ? (JSON.parse(raw) as DemoData) : {};
  }
  return cache;
}

/** Serialized read-modify-write so quick taps cannot lose an update. */
export function updateDemo<T>(fn: (d: DemoData) => T): Promise<T> {
  const run = queue.then(async () => {
    const d = structuredClone(await readDemo());
    const out = fn(d);
    await writeRaw(JSON.stringify(d));
    cache = d;
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

export const demoId = () => `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
