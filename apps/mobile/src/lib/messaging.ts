import { Directory, File, Paths } from 'expo-file-system';
import { getRandomBytes } from 'expo-crypto';
import { Platform } from 'react-native';
import { demoDisplayName, isDemo } from './backend';
import { demoId, readDemo, updateDemo, type DemoData } from './demo-db';
import { supabase } from './supabase';

export type Side = 'client' | 'provider';
export type ConversationSummary = { id: string; otherId: string; otherName: string; mySide: Side; lastBody: string | null; lastKind: MessageKind | null; lastAt: string | null; unread: number; blocked: boolean };
export type MessageKind = 'text' | 'appointment' | 'photo';
export type Message = { id: string; senderId: string | null; mine: boolean; kind: MessageKind; body: string | null; appointmentId: string | null; photoUrl: string | null; createdAt: string };
export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'safety' | 'other';

export type MessagingApi = {
  open(userId: string, otherId: string, as: Side): Promise<string>;
  list(userId: string): Promise<ConversationSummary[]>;
  messages(userId: string, conversationId: string): Promise<Message[]>;
  send(userId: string, conversationId: string, m: { body?: string; kind?: MessageKind; appointmentId?: string; photoUri?: string }): Promise<void>;
  markRead(userId: string, conversationId: string): Promise<void>;
  block(userId: string, otherId: string): Promise<void>;
  unblock(userId: string, otherId: string): Promise<void>;
  blockedByMe(userId: string): Promise<string[]>;
  report(userId: string, otherId: string, reason: ReportReason, details: string | null, conversationId?: string, messageId?: string): Promise<void>;
  /** Calls back when a message arrives in this thread. Returns an unsubscribe. */
  subscribe(conversationId: string, onMessage: () => void): () => void;
};

export function messagingErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (m.includes('not_connected')) return 'You can message people you have booked with or connected with.';
  if (m.includes('blocked')) return 'Messaging is turned off between you.';
  if (m.includes('rate_limited')) return 'You are sending messages very quickly. Wait a moment and try again.';
  if (m.includes('23514') || m.includes('check constraint')) return 'Write a message first.';
  return `Something went wrong. Please try again. (${m})`;
}

const uuid = () => {
  const b = getRandomBytes(16);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

// ---------- Supabase ----------
const supabaseMessaging: MessagingApi = {
  async open(_u, otherId, as) {
    const { data, error } = await supabase.rpc('open_conversation', { p_other: otherId, p_as: as });
    if (error) throw new Error(error.message);
    return data as string;
  },
  async list() {
    const { data, error } = await supabase.rpc('list_conversations');
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({ id: r.conversation_id, otherId: r.other_id, otherName: r.other_name, mySide: r.my_side as Side, lastBody: r.last_body, lastKind: r.last_kind as MessageKind | null, lastAt: r.last_at, unread: r.unread, blocked: r.blocked }));
  },
  async messages(userId, conversationId) {
    const { data, error } = await supabase.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    const rows = (data ?? []).reverse();
    const paths = rows.map((r) => r.photo_path).filter((p): p is string => !!p);
    const urls = new Map<string, string>();
    if (paths.length) {
      const s = await supabase.storage.from('message-photos').createSignedUrls(paths, 600);
      for (const x of s.data ?? []) if (x.path && x.signedUrl) urls.set(x.path, x.signedUrl);
    }
    return rows.map((r) => ({ id: r.id, senderId: r.sender_id, mine: r.sender_id === userId, kind: r.kind as MessageKind, body: r.body, appointmentId: r.appointment_id, photoUrl: r.photo_path ? urls.get(r.photo_path) ?? null : null, createdAt: r.created_at }));
  },
  async send(_u, conversationId, m) {
    let photoPath: string | null = null;
    if (m.photoUri) {
      photoPath = `${conversationId}/${uuid()}.jpg`;
      const body = Platform.OS === 'web' ? await (await fetch(m.photoUri)).arrayBuffer() : await new File(m.photoUri).arrayBuffer();
      const up = await supabase.storage.from('message-photos').upload(photoPath, body, { contentType: 'image/jpeg', upsert: false });
      if (up.error) throw new Error(up.error.message);
    }
    const { error } = await supabase.rpc('send_message', { p_conversation: conversationId, p_body: m.body ?? null, p_kind: m.kind ?? (photoPath ? 'photo' : 'text'), p_appointment: m.appointmentId ?? null, p_photo_path: photoPath });
    if (error) throw new Error(error.message);
  },
  async markRead(_u, conversationId) {
    await supabase.rpc('mark_conversation_read', { p_conversation: conversationId });
  },
  async block(userId, otherId) {
    const { error } = await supabase.from('user_blocks').insert({ blocker_id: userId, blocked_id: otherId });
    if (error && error.code !== '23505') throw new Error(error.message);
  },
  async unblock(userId, otherId) {
    const { error } = await supabase.from('user_blocks').delete().eq('blocker_id', userId).eq('blocked_id', otherId);
    if (error) throw new Error(error.message);
  },
  async blockedByMe(userId) {
    const { data } = await supabase.from('user_blocks').select('blocked_id').eq('blocker_id', userId);
    return (data ?? []).map((r) => r.blocked_id);
  },
  async report(_u, otherId, reason, details, conversationId, messageId) {
    const { error } = await supabase.rpc('report_user', { p_reported: otherId, p_reason: reason, p_details: details, p_conversation: conversationId ?? null, p_message: messageId ?? null });
    if (error) throw new Error(error.message);
  },
  subscribe(conversationId, onMessage) {
    const ch = supabase
      .channel(`messages:${conversationId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, () => onMessage())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  },
};

// ---------- Demo ----------
type DemoConv = { id: string; clientId: string; providerId: string; createdAt: string };
type DemoMsg = { id: string; conversationId: string; senderId: string; kind: MessageKind; body: string | null; appointmentId: string | null; photoUri: string | null; createdAt: string };
type DemoMessaging = { conversations: DemoConv[]; messages: DemoMsg[]; reads: Record<string, string>; blocks: { blocker: string; blocked: string }[]; reports: unknown[] };
const getM = (d: DemoData) => ((d.messaging ??= { conversations: [], messages: [], reads: {}, blocks: [], reports: [] }) as DemoMessaging);
const blockedBetween = (m: DemoMessaging, a: string, b: string) => m.blocks.some((x) => (x.blocker === a && x.blocked === b) || (x.blocker === b && x.blocked === a));
function connected(d: DemoData, clientId: string, providerId: string): boolean {
  const appts = ((d.booking as { appts?: { clientId: string | null; providerId: string }[] } | undefined)?.appts ?? []);
  const clients = ((d.invites as { clients?: { clientId: string | null; providerId: string }[] } | undefined)?.clients ?? []);
  const grants = ((d.sharing as { grants?: { clientId: string; providerId: string }[] } | undefined)?.grants ?? []);
  return [...appts, ...clients, ...grants].some((x) => x.clientId === clientId && x.providerId === providerId);
}
function keepPhoto(uri: string, name: string): string {
  if (Platform.OS === 'web') return uri;
  const dir = new Directory(Paths.document, 'messages');
  if (!dir.exists) dir.create();
  const dest = new File(dir, name);
  new File(uri).copy(dest);
  return dest.uri;
}
const listeners = new Map<string, Set<() => void>>();
const notify = (conversationId: string) => listeners.get(conversationId)?.forEach((f) => f());

const demoMessaging: MessagingApi = {
  async open(userId, otherId, as) {
    return updateDemo((d) => {
      const m = getM(d);
      const clientId = as === 'client' ? userId : otherId;
      const providerId = as === 'client' ? otherId : userId;
      if (!connected(d, clientId, providerId)) throw new Error('not_connected');
      if (blockedBetween(m, clientId, providerId)) throw new Error('blocked');
      let c = m.conversations.find((x) => x.clientId === clientId && x.providerId === providerId);
      if (!c) {
        c = { id: demoId(), clientId, providerId, createdAt: new Date().toISOString() };
        m.conversations.push(c);
      }
      return c.id;
    });
  },
  async list(userId) {
    const d = structuredClone(await readDemo());
    const m = getM(d);
    const profiles = ((d.booking as { profiles?: Record<string, { businessName: string | null }> } | undefined)?.profiles ?? {});
    const out: ConversationSummary[] = [];
    for (const c of m.conversations.filter((x) => x.clientId === userId || x.providerId === userId)) {
      const mySide: Side = c.clientId === userId ? 'client' : 'provider';
      const otherId = mySide === 'client' ? c.providerId : c.clientId;
      const msgs = m.messages.filter((x) => x.conversationId === c.id);
      const last = msgs.at(-1);
      const readAt = m.reads[`${c.id}:${userId}`] ?? '';
      out.push({
        id: c.id, otherId, mySide,
        otherName: (mySide === 'client' ? profiles[otherId]?.businessName : null) ?? (await demoDisplayName(otherId)) ?? (mySide === 'client' ? 'Provider' : 'Client'),
        lastBody: last?.body ?? null, lastKind: last?.kind ?? null, lastAt: last?.createdAt ?? null,
        unread: msgs.filter((x) => x.senderId !== userId && x.createdAt > readAt).length,
        blocked: blockedBetween(m, c.clientId, c.providerId),
      });
    }
    return out.sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''));
  },
  async messages(userId, conversationId) {
    const m = getM(structuredClone(await readDemo()));
    const c = m.conversations.find((x) => x.id === conversationId && (x.clientId === userId || x.providerId === userId));
    if (!c) return [];
    return m.messages.filter((x) => x.conversationId === conversationId).map((x) => ({ id: x.id, senderId: x.senderId, mine: x.senderId === userId, kind: x.kind, body: x.body, appointmentId: x.appointmentId, photoUrl: x.photoUri, createdAt: x.createdAt }));
  },
  async send(userId, conversationId, msg) {
    const id = demoId();
    const photoUri = msg.photoUri ? keepPhoto(msg.photoUri, `${id}.jpg`) : null;
    await updateDemo((d) => {
      const m = getM(d);
      const c = m.conversations.find((x) => x.id === conversationId && (x.clientId === userId || x.providerId === userId));
      if (!c) throw new Error('not a member of this conversation');
      if (blockedBetween(m, c.clientId, c.providerId)) throw new Error('blocked');
      const recent = m.messages.filter((x) => x.senderId === userId && Date.now() - new Date(x.createdAt).getTime() < 60_000).length;
      if (recent >= 20) throw new Error('rate_limited');
      const kind: MessageKind = msg.kind ?? (photoUri ? 'photo' : 'text');
      const body = msg.body?.trim() || null;
      if (kind === 'text' && !body) throw new Error('check constraint');
      const now = new Date().toISOString();
      m.messages.push({ id, conversationId, senderId: userId, kind, body, appointmentId: msg.appointmentId ?? null, photoUri, createdAt: now });
      m.reads[`${conversationId}:${userId}`] = now;
    });
    notify(conversationId);
  },
  async markRead(userId, conversationId) {
    await updateDemo((d) => {
      getM(d).reads[`${conversationId}:${userId}`] = new Date().toISOString();
    });
  },
  async block(userId, otherId) {
    await updateDemo((d) => {
      const m = getM(d);
      if (!m.blocks.some((x) => x.blocker === userId && x.blocked === otherId)) m.blocks.push({ blocker: userId, blocked: otherId });
    });
  },
  async unblock(userId, otherId) {
    await updateDemo((d) => {
      const m = getM(d);
      m.blocks = m.blocks.filter((x) => !(x.blocker === userId && x.blocked === otherId));
    });
  },
  async blockedByMe(userId) {
    return getM(structuredClone(await readDemo())).blocks.filter((x) => x.blocker === userId).map((x) => x.blocked);
  },
  async report(userId, otherId, reason, details, conversationId, messageId) {
    await updateDemo((d) => {
      getM(d).reports.push({ id: demoId(), reporter: userId, reported: otherId, reason, details, conversationId, messageId, at: new Date().toISOString() });
    });
  },
  subscribe(conversationId, onMessage) {
    const set = listeners.get(conversationId) ?? new Set();
    set.add(onMessage);
    listeners.set(conversationId, set);
    return () => { set.delete(onMessage); };
  },
};

export const messagingApi: MessagingApi = isDemo ? demoMessaging : supabaseMessaging;
