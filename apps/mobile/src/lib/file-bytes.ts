import { File } from 'expo-file-system';
import { Platform } from 'react-native';

/** The bytes of a photo someone picked. In a browser that is a blob address, which only fetch can read. */
export const fileBytes = async (uri: string): Promise<ArrayBuffer> =>
  Platform.OS === 'web' ? (await fetch(uri)).arrayBuffer() : new File(uri).arrayBuffer();

/**
 * How long a link to a private photo works. Supabase's edge servers may keep a copy of an opened file,
 * and on the free plan an open link still works from that copy after the file is deleted. No upload
 * setting prevents that reliably (measured 2026-12-25), but an expired link is always refused. So this
 * is the longest a deleted photo can still be opened. Keep it short.
 */
export const PHOTO_LINK_SECONDS = 300;
