import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { isDemo } from './backend';
import { demoId, readDemo, updateDemo } from './demo-db';
import { fileBytes } from './file-bytes';
import { supabase } from './supabase';

export const angles = ['front', 'back', 'left', 'right'] as const;
export type Angle = (typeof angles)[number];
export const angleLabel: Record<Angle, string> = { front: 'Front', back: 'Back', left: 'Left side', right: 'Right side' };

export type JourneyPhoto = { angle: Angle; uri: string };
export type JourneyEntry = { id: string; takenOn: string; lengthIn: number | null; note: string | null; photos: JourneyPhoto[] };
export type NewJourneyEntry = { takenOn: string; lengthIn: number | null; note: string | null; photos: JourneyPhoto[] };

export type JourneyApi = {
  list(clientId: string): Promise<JourneyEntry[]>;
  add(clientId: string, e: NewJourneyEntry): Promise<string>;
  remove(clientId: string, entryId: string): Promise<void>;
  providerList(providerId: string, grantId: string): Promise<JourneyEntry[]>;
};

/**
 * Resize to 1600 px and re-encode as JPEG. Re-encoding also strips EXIF metadata,
 * including any GPS location the camera wrote into the original file.
 */
export async function preparePhoto(uri: string): Promise<string> {
  const ref = await ImageManipulator.manipulate(uri).resize({ width: 1600 }).renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return out.uri;
}

const SIGNED_SECONDS = 300;
const byDate = (a: JourneyEntry, b: JourneyEntry) => b.takenOn.localeCompare(a.takenOn);

async function signed(rows: { id: string; taken_on: string; length_in: number | null; note: string | null; photos: { angle: Angle; path: string }[] }[]): Promise<JourneyEntry[]> {
  const paths = rows.flatMap((r) => r.photos.map((p) => p.path));
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from('progress-photos').createSignedUrls(paths, SIGNED_SECONDS);
    for (const s of data ?? []) if (s.signedUrl && s.path) urls.set(s.path, s.signedUrl);
  }
  return rows.map((r) => ({ id: r.id, takenOn: r.taken_on, lengthIn: r.length_in, note: r.note, photos: r.photos.filter((p) => urls.has(p.path)).map((p) => ({ angle: p.angle, uri: urls.get(p.path)! })) }));
}

// ---------- Supabase ----------
const supabaseJourney: JourneyApi = {
  async list(clientId) {
    const { data, error } = await supabase.from('journey_entries').select('id, taken_on, length_in, note, progress_photos(angle, storage_path)').eq('client_id', clientId).order('taken_on', { ascending: false });
    if (error) throw error;
    return signed((data ?? []).map((r) => ({ id: r.id, taken_on: r.taken_on, length_in: r.length_in, note: r.note, photos: (r.progress_photos ?? []).map((p) => ({ angle: p.angle, path: p.storage_path })) })));
  },
  async add(clientId, e) {
    const { data, error } = await supabase.from('journey_entries').insert({ client_id: clientId, taken_on: e.takenOn, length_in: e.lengthIn, note: e.note }).select('id').single();
    if (error) throw error;
    for (const p of e.photos) {
      const path = `${clientId}/${data.id}/${p.angle}.jpg`;
      const body = await fileBytes(p.uri);
      const up = await supabase.storage.from('progress-photos').upload(path, body, { contentType: 'image/jpeg', upsert: false });
      if (up.error) throw up.error;
      const row = await supabase.from('progress_photos').insert({ entry_id: data.id, client_id: clientId, angle: p.angle, storage_path: path });
      if (row.error) throw row.error;
    }
    return data.id;
  },
  async remove(clientId, entryId) {
    const { data } = await supabase.from('progress_photos').select('storage_path').eq('entry_id', entryId);
    if (data?.length) await supabase.storage.from('progress-photos').remove(data.map((d) => d.storage_path));
    const { error } = await supabase.from('journey_entries').delete().eq('id', entryId).eq('client_id', clientId);
    if (error) throw error;
  },
  async providerList(_p, grantId) {
    const { data, error } = await supabase.rpc('provider_read_journey', { p_grant: grantId });
    if (error) throw error;
    return signed((data ?? []).map((r) => ({ id: r.entry_id, taken_on: r.taken_on, length_in: r.length_in, note: r.note, photos: r.photos as { angle: Angle; path: string }[] })));
  },
};

// ---------- Demo: photos copied into the app's private folder ----------
type DemoJourney = { entries: (JourneyEntry & { clientId: string })[] };
const getJ = (d: Record<string, unknown>) => ((d.journey ??= { entries: [] }) as DemoJourney);
function keepLocally(uri: string, name: string): string {
  if (Platform.OS === 'web') return uri;
  const dir = new Directory(Paths.document, 'journey');
  if (!dir.exists) dir.create();
  const dest = new File(dir, name);
  new File(uri).copy(dest);
  return dest.uri;
}

const demoJourney: JourneyApi = {
  async list(clientId) {
    return getJ(structuredClone(await readDemo())).entries.filter((e) => e.clientId === clientId).sort(byDate);
  },
  add(clientId, e) {
    const id = demoId();
    const photos = e.photos.map((p) => ({ angle: p.angle, uri: keepLocally(p.uri, `${id}-${p.angle}.jpg`) }));
    return updateDemo((d) => {
      getJ(d).entries.push({ ...e, id, clientId, photos });
      return id;
    });
  },
  remove(clientId, entryId) {
    return updateDemo((d) => {
      const j = getJ(d);
      const gone = j.entries.find((x) => x.id === entryId && x.clientId === clientId);
      if (Platform.OS !== 'web') gone?.photos.forEach((p) => { try { new File(p.uri).delete(); } catch { /* already gone */ } });
      j.entries = j.entries.filter((x) => x !== gone);
    });
  },
  async providerList(providerId, grantId) {
    const d = structuredClone(await readDemo()) as { sharing?: { grants: { id: string; providerId: string; clientId: string; includePhotos: boolean; revokedAt: string | null; expiresAt: string | null }[] } };
    const g = d.sharing?.grants.find((x) => x.id === grantId && x.providerId === providerId);
    const ok = g && g.includePhotos && !g.revokedAt && (!g.expiresAt || g.expiresAt > new Date().toISOString());
    if (!ok) throw new Error('photos are not shared with you');
    await updateDemo((dd) => {
      const s = dd.sharing as { logs: unknown[] };
      s.logs.push({ id: demoId(), grantId, clientId: g.clientId, providerId, action: 'view_photos', sections: [], at: new Date().toISOString() });
    });
    return this.list(g.clientId);
  },
};

export const journeyApi: JourneyApi = isDemo ? demoJourney : supabaseJourney;
