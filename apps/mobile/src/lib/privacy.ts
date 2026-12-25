import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { formatFieldValue, sectionByKey, type RecordSectionKey, type SectionData } from '@ofalltradzz/schemas';
import { backend, demoRemoveAccount, isDemo, type AppUser } from './backend';
import { readDemo, updateDemo } from './demo-db';
import { sharingApi } from './sharing';
import { bookingApi } from './booking';
import { deleteDemoTools, demoToolsExport } from './pro-tools';
import { deleteDemoGrowth, demoGrowthExport } from './growth';
import { supabase } from './supabase';

type ExportVersion = { version: number; data: SectionData; note: string | null; author_role: string; created_at: string };
export type ExportDoc = {
  format: 'ofalltradzz-export';
  version: 1;
  exported_at: string;
  profile: { id: string; display_name: string | null } | null;
  roles: string[];
  record: { entry_id: string; section: RecordSectionKey; kind: string; author_role: string; source: string; archived_at: string | null; versions: ExportVersion[] }[];
  shares_given: unknown[];
  access_log: unknown[];
  [k: string]: unknown;
};

/** Everything we hold about the signed-in person. Server-built when Supabase is connected. */
export async function buildExport(user: AppUser): Promise<ExportDoc> {
  if (!isDemo) {
    const { data, error } = await supabase.rpc('export_my_data');
    if (error) throw error;
    return data as unknown as ExportDoc;
  }
  const d = structuredClone(await readDemo()) as { record?: { entries: { id: string; clientId: string; section: RecordSectionKey; kind: string; authorRole: string; source: string; archivedAt: string | null; versions: { version: number; data: SectionData; note: string | null; authorRole: string; createdAt: string }[] }[] } };
  const entries = (d.record?.entries ?? []).filter((e) => e.clientId === user.id);
  return {
    format: 'ofalltradzz-export',
    version: 1,
    exported_at: new Date().toISOString(),
    profile: { id: user.id, display_name: user.displayName },
    roles: user.roles,
    record: entries.map((e) => ({ entry_id: e.id, section: e.section, kind: e.kind, author_role: e.authorRole, source: e.source, archived_at: e.archivedAt, versions: e.versions.map((v) => ({ version: v.version, data: v.data, note: v.note, author_role: v.authorRole, created_at: v.createdAt })) })),
    shares_given: await sharingApi.clientGrants(user.id),
    access_log: await sharingApi.accessLog(user.id),
    appointments: [...(await bookingApi.list(user.id, 'client')), ...(await bookingApi.list(user.id, 'provider'))],
    messages_sent: ((d as { messaging?: { messages: { senderId: string; conversationId: string; kind: string; body: string | null; createdAt: string }[] } }).messaging?.messages ?? [])
      .filter((m) => m.senderId === user.id).map((m) => ({ conversation_id: m.conversationId, kind: m.kind, body: m.body, created_at: m.createdAt })),
    ...(await demoToolsExport(user.id)),
    ...(await demoGrowthExport(user.id)),
  };
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A readable one-page-per-section PDF of the current record, with history counts. */
export function exportHtml(doc: ExportDoc): string {
  const sections = doc.record.filter((e) => !e.archived_at).map((e) => {
    const def = sectionByKey[e.section];
    const cur = e.versions[e.versions.length - 1];
    const rows = def.fields.map((f) => [f.label, formatFieldValue(f, cur?.data[f.key])] as const).filter(([, v]) => v);
    return `<h2${def.flagged ? ' class="flag"' : ''}>${esc(def.label)}</h2>
      <table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
      <p class="meta">${e.author_role === 'client' ? 'Entered by you' : 'Entered by a provider'} · ${e.versions.length} version${e.versions.length === 1 ? '' : 's'} · last updated ${esc(new Date(cur!.created_at).toLocaleDateString())}</p>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#0A0D14;padding:24px}
    h1{font-size:22px;margin:0} h2{font-size:16px;margin:22px 0 6px;border-bottom:2px solid #44E5C2;padding-bottom:4px}
    h2.flag{border-color:#F5B54A} table{border-collapse:collapse;width:100%} th,td{text-align:left;padding:4px 8px 4px 0;font-size:13px;vertical-align:top}
    th{color:#5B6478;width:38%;font-weight:600} .meta{color:#5B6478;font-size:11px;margin:4px 0 0}
  </style></head><body>
    <h1>OFALLTRADZZ beauty record</h1>
    <p class="meta">${esc(doc.profile?.display_name ?? '')} · exported ${esc(new Date(doc.exported_at).toLocaleString())}</p>
    ${sections || '<p>Your record is empty.</p>'}
    <p class="meta" style="margin-top:24px">The JSON export holds every version, every share and the full access log.</p>
  </body></html>`;
}

export async function shareJsonExport(doc: ExportDoc) {
  const name = `ofalltradzz-export-${doc.exported_at.slice(0, 10)}.json`;
  const text = JSON.stringify(doc, null, 2);
  if (Platform.OS === 'web') return downloadOnWeb(name, text, 'application/json');
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  await f.write(text);
  await Sharing.shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: 'Export your record' });
}

export async function sharePdfExport(doc: ExportDoc) {
  const html = exportHtml(doc);
  if (Platform.OS === 'web') return Print.printAsync({ html });
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Export your record' });
}

function downloadOnWeb(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
}

/** The server refuses to delete a staff account from the app (HTTP 409). */
export const isStaffAccountError = (e: unknown) => (e as { context?: { status?: number } } | null)?.context?.status === 409;

/** Deletes the account and everything that belongs to it, then signs out. */
export async function deleteAccount(user: AppUser): Promise<void> {
  if (!isDemo) {
    const { error } = await supabase.functions.invoke('delete-account', { body: { confirm: 'DELETE MY ACCOUNT' } });
    if (error) throw error;
    await backend.signOut();
    return;
  }
  await updateDemo((d) => {
    const rec = d.record as { entries: { clientId: string }[] } | undefined;
    if (rec) rec.entries = rec.entries.filter((e) => e.clientId !== user.id);
    const s = d.sharing as { codes: { clientId: string }[]; grants: { clientId: string; providerId: string }[]; logs: { clientId: string; providerId: string }[] } | undefined;
    if (s) {
      s.codes = s.codes.filter((c) => c.clientId !== user.id);
      s.grants = s.grants.filter((g) => g.clientId !== user.id && g.providerId !== user.id);
      s.logs = s.logs.filter((l) => l.clientId !== user.id);
    }
  });
  await updateDemo((d) => {
    const b = d.booking as { appts: { clientId: string | null; providerId: string }[]; services: { providerId: string }[]; profiles: Record<string, unknown>; hours: Record<string, unknown> } | undefined;
    if (b) {
      b.appts = b.appts.filter((a) => a.clientId !== user.id && a.providerId !== user.id);
      b.services = b.services.filter((x) => x.providerId !== user.id);
      delete b.profiles[user.id];
      delete b.hours[user.id];
    }
    const m = d.messaging as { conversations: { id: string; clientId: string; providerId: string }[]; messages: { conversationId: string }[] } | undefined;
    if (m) {
      const gone = new Set(m.conversations.filter((c) => c.clientId === user.id || c.providerId === user.id).map((c) => c.id));
      m.conversations = m.conversations.filter((c) => !gone.has(c.id));
      m.messages = m.messages.filter((x) => !gone.has(x.conversationId));
    }
    deleteDemoTools(d, user.id);
    deleteDemoGrowth(d, user.id);
  });
  await demoRemoveAccount(user.id);
}
