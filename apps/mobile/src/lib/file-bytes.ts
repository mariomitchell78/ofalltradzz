import { File } from 'expo-file-system';
import { Platform } from 'react-native';

/** The bytes of a photo someone picked. In a browser that is a blob address, which only fetch can read. */
export const fileBytes = async (uri: string): Promise<ArrayBuffer> =>
  Platform.OS === 'web' ? (await fetch(uri)).arrayBuffer() : new File(uri).arrayBuffer();

/**
 * Options for uploading a photo. Supabase's edge servers keep a copy of every file that is opened, for
 * an hour unless told otherwise, and an open link still works from that copy after the file is deleted.
 * So private photos are kept for 1 second, and portfolio photos, which are public, for a minute.
 * Not 0 or no-store: the edge ignores those and keeps the file anyway (measured 2026-12-25).
 */
export const PRIVATE_PHOTO = { contentType: 'image/jpeg', upsert: false, cacheControl: '1' };
export const PUBLIC_PHOTO = { contentType: 'image/jpeg', upsert: false, cacheControl: '60' };
