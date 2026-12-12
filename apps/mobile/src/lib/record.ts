import type { RecordSectionKey, SectionData } from '@ofalltradzz/schemas';
import { demoDisplayName, isDemo } from './backend';
import { demoId, readDemo, updateDemo } from './demo-db';
import { supabase } from './supabase';

/** Current state of one record entry, as shown in My Beauty. */
export type RecordEntry = {
  id: string;
  clientId: string;
  section: RecordSectionKey;
  kind: 'profile' | 'note';
  authorRole: 'client' | 'provider';
  authorId?: string | null;
  source: 'client' | 'provider' | 'import';
  version: number;
  data: SectionData;
  note: string | null;
  updatedAt: string;
};
export type EntryVersion = { version: number; data: SectionData; note: string | null; authorRole: 'client' | 'provider'; createdAt: string };

export type RecordApi = {
  list(clientId: string): Promise<RecordEntry[]>;
  save(clientId: string, section: RecordSectionKey, data: SectionData, note?: string | null, entryId?: string): Promise<string>;
  history(entryId: string): Promise<EntryVersion[]>;
  archive(entryId: string): Promise<void>;
};

// ---------- Supabase: RLS decides what comes back; writes go through RPCs ----------
const supabaseRecord: RecordApi = {
  async list(clientId) {
    const { data, error } = await supabase.from('record_entries_current').select('*').eq('client_id', clientId).order('updated_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id, clientId: r.client_id, section: r.section_key, kind: r.kind, authorRole: r.author_role, authorId: r.author_id, source: r.source,
      version: r.current_version, data: r.data as SectionData, note: r.note, updatedAt: r.updated_at,
    }));
  },
  async save(_clientId, section, data, note, entryId) {
    const { data: id, error } = await supabase.rpc('save_record_entry', { p_section: section, p_data: data, p_note: note ?? null, p_entry_id: entryId ?? null, p_kind: 'profile' });
    if (error) throw error;
    return id;
  },
  async history(entryId) {
    const { data, error } = await supabase.from('record_entry_versions').select('version, data, note, author_role, created_at').eq('entry_id', entryId).order('version', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((v) => ({ version: v.version, data: v.data as SectionData, note: v.note, authorRole: v.author_role, createdAt: v.created_at }));
  },
  async archive(entryId) {
    const { error } = await supabase.rpc('archive_record_entry', { p_entry_id: entryId });
    if (error) throw error;
  },
};

// ---------- Demo: same rules, applied on the phone ----------
type DemoEntry = Omit<RecordEntry, 'version' | 'data' | 'note' | 'updatedAt'> & { archivedAt: string | null; versions: EntryVersion[] };
type DemoRecord = { entries: DemoEntry[] };
const KEY = 'record';
const getRecord = (d: Record<string, unknown>) => ((d[KEY] ??= { entries: [] }) as DemoRecord);
const current = (e: DemoEntry): RecordEntry => {
  const v = e.versions[e.versions.length - 1]!;
  return { id: e.id, clientId: e.clientId, section: e.section, kind: e.kind, authorRole: e.authorRole, authorId: e.authorId ?? null, source: e.source, version: v.version, data: v.data, note: v.note, updatedAt: v.createdAt };
};

const demoRecord: RecordApi = {
  async list(clientId) {
    const r = getRecord(structuredClone(await readDemo()));
    return r.entries.filter((e) => e.clientId === clientId && !e.archivedAt).map(current).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  save(clientId, section, data, note, entryId) {
    return updateDemo((d) => {
      const r = getRecord(d);
      let e = entryId
        ? r.entries.find((x) => x.id === entryId && x.clientId === clientId && !x.archivedAt && x.authorRole === 'client')
        : r.entries.find((x) => x.clientId === clientId && x.section === section && x.kind === 'profile' && !x.archivedAt && x.authorRole === 'client');
      if (entryId && !e) throw new Error('entry not found');
      if (!e) {
        e = { id: demoId(), clientId, section, kind: 'profile', authorRole: 'client', source: 'client', archivedAt: null, versions: [] };
        r.entries.push(e);
      }
      // Append-only: a new version, never an overwrite.
      e.versions.push({ version: e.versions.length + 1, data, note: note?.trim() || null, authorRole: 'client', createdAt: new Date().toISOString() });
      return e.id;
    });
  },
  async history(entryId) {
    const e = getRecord(structuredClone(await readDemo())).entries.find((x) => x.id === entryId);
    return e ? [...e.versions].reverse() : [];
  },
  archive(entryId) {
    return updateDemo((d) => {
      const e = getRecord(d).entries.find((x) => x.id === entryId);
      if (e) e.archivedAt = new Date().toISOString();
    });
  },
};

/** Demo mode only: a client's current entries, for the provider view in sharing. */
export async function demoCurrentEntries(clientId: string): Promise<RecordEntry[]> {
  return demoRecord.list(clientId);
}

export const recordApi: RecordApi = isDemo ? demoRecord : supabaseRecord;

// ---------- Visit notes written by providers (PROV-2) ----------
export type NotesApi = {
  save(providerId: string, grantId: string, section: RecordSectionKey, data: SectionData, entryId?: string): Promise<string>;
  authors(clientId: string): Promise<Map<string, string>>;
};

const supabaseNotes: NotesApi = {
  async save(_p, grantId, section, data, entryId) {
    const { data: id, error } = await supabase.rpc('provider_save_visit_note', { p_grant: grantId, p_section: section, p_data: data, p_entry_id: entryId ?? null });
    if (error) throw error;
    return id;
  },
  async authors() {
    const { data, error } = await supabase.rpc('record_note_authors');
    if (error) throw error;
    return new Map((data ?? []).map((a) => [a.author_id, a.name ?? 'Provider']));
  },
};

const demoNotes: NotesApi = {
  save(providerId, grantId, section, data, entryId) {
    return updateDemo((d) => {
      const s = d.sharing as { grants: { id: string; providerId: string; clientId: string; sections: RecordSectionKey[]; revokedAt: string | null; expiresAt: string | null }[]; logs: unknown[] } | undefined;
      const g = s?.grants.find((x) => x.id === grantId && x.providerId === providerId);
      const ok = g && !g.revokedAt && (!g.expiresAt || g.expiresAt > new Date().toISOString()) && g.sections.includes(section) && section !== 'sensitivities';
      if (!ok || !s) throw new Error('this section is not shared with you');
      const r = getRecord(d);
      let e = entryId ? r.entries.find((x) => x.id === entryId && x.authorId === providerId && x.kind === 'note' && !x.archivedAt) : undefined;
      if (entryId && !e) throw new Error('note not found');
      if (!e) {
        e = { id: demoId(), clientId: g.clientId, section, kind: 'note', authorRole: 'provider', authorId: providerId, source: 'provider', archivedAt: null, versions: [] };
        r.entries.push(e);
      }
      e.versions.push({ version: e.versions.length + 1, data, note: null, authorRole: 'provider', createdAt: new Date().toISOString() });
      s.logs.push({ id: demoId(), grantId, clientId: g.clientId, providerId, action: 'add_note', sections: [section], at: new Date().toISOString() });
      return e.id;
    });
  },
  async authors(clientId) {
    const ids = new Set(getRecord(structuredClone(await readDemo())).entries.filter((e) => e.clientId === clientId && e.authorId && e.authorRole === 'provider').map((e) => e.authorId!));
    const out = new Map<string, string>();
    for (const id of ids) out.set(id, (await demoDisplayName(id)) ?? 'Provider');
    return out;
  },
};

export const notesApi: NotesApi = isDemo ? demoNotes : supabaseNotes;
