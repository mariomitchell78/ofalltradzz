import { Platform } from 'react-native';
import { isDemo } from './backend';
import { supabase } from './supabase';
import { appVersion } from './testing';

/**
 * Crash and error reports to our own table (decision E3). A report holds the
 * error message, stack, the screen's route template (never ids or record
 * content), the app version and the platform. The server masks emails and
 * long numbers and keeps reports 30 days. Demo mode only logs to the console.
 */
let currentScreen = '/';
export const setErrorScreen = (screen: string) => { currentScreen = screen; };

const recent = new Map<string, number>();

export function reportError(kind: 'render' | 'js' | 'promise', error: unknown, fatal = false): void {
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Unknown error');
  const message = (e.message || e.name || 'Error').slice(0, 500);
  // The same error in a loop is sent once a minute at most.
  const key = `${kind}:${message}`;
  const now = Date.now();
  if ((recent.get(key) ?? 0) > now - 60_000) return;
  recent.set(key, now);
  if (isDemo) {
    console.warn(`[error report, not sent in demo] ${kind}: ${message}`);
    return;
  }
  void supabase.rpc('report_client_error', {
    p_kind: kind, p_message: message, p_stack: e.stack?.slice(0, 4000) ?? null, p_screen: currentScreen,
    p_app_version: appVersion().slice(0, 60), p_platform: Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web' ? Platform.OS : null, p_fatal: fatal,
  }).then(() => undefined, () => undefined);
}

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtilsShape = { getGlobalHandler(): GlobalHandler; setGlobalHandler(h: GlobalHandler): void };

let installed = false;
/** Reports uncaught errors, then hands them to the default handler (the red screen in development, a restart in production). */
export function installGlobalErrorReporting(): void {
  if (installed) return;
  installed = true;
  const eu = (globalThis as { ErrorUtils?: ErrorUtilsShape }).ErrorUtils;
  if (eu) {
    const previous = eu.getGlobalHandler();
    eu.setGlobalHandler((error, isFatal) => {
      reportError('js', error, !!isFatal);
      previous(error, isFatal);
    });
  }
  const w = globalThis as { addEventListener?: (type: string, fn: (ev: { reason?: unknown; error?: unknown }) => void) => void };
  if (Platform.OS === 'web' && typeof w.addEventListener === 'function') {
    w.addEventListener('unhandledrejection', (ev) => reportError('promise', ev.reason));
    w.addEventListener('error', (ev) => reportError('js', ev.error));
  }
}
