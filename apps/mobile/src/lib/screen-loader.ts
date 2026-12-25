import { Platform } from 'react-native';

/**
 * On the web each screen is its own script, fetched when it is first opened. A host that is
 * busy or limiting requests can refuse one (HTTP 429), and the screen then fails for good.
 * So a failed script is asked for again, a little later each time.
 *
 * The scripts in the page itself are covered by public/index.html.
 */
type Loader = ((paths: string | readonly string[]) => Promise<void>) & { isReady?: (paths: readonly string[]) => boolean };

const WAITS_MS = [1000, 2000, 4000, 8000];

export function withRetries(load: Loader, waits: readonly number[] = WAITS_MS): Loader {
  const retrying: Loader = async (paths) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await load(paths);
      } catch (e) {
        const wait = waits[attempt];
        if (wait === undefined) throw e;
        await new Promise((done) => setTimeout(done, wait));
      }
    }
  };
  if (load.isReady) retrying.isReady = load.isReady;
  return retrying;
}

if (Platform.OS === 'web') {
  const g = globalThis as unknown as Record<string, Loader | string | undefined>;
  const key = `${(g.__METRO_GLOBAL_PREFIX__ as string | undefined) ?? ''}__loadBundleAsync`;
  const load = g[key];
  if (typeof load === 'function') g[key] = withRetries(load);
}
