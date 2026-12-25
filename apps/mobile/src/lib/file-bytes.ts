import { File } from 'expo-file-system';
import { Platform } from 'react-native';

/** The bytes of a photo someone picked. In a browser that is a blob address, which only fetch can read. */
export const fileBytes = async (uri: string): Promise<ArrayBuffer> =>
  Platform.OS === 'web' ? (await fetch(uri)).arrayBuffer() : new File(uri).arrayBuffer();

/**
 * Options for uploading a photo. The storage servers keep a copy of every file that is opened, for an
 * hour unless told otherwise, and serve it without checking whether the link expired or the file was
 * deleted. So private photos are never kept, and portfolio photos, which are public, for a minute.
 */
export const PRIVATE_PHOTO = { contentType: 'image/jpeg', upsert: false, cacheControl: '0, no-store' };
export const PUBLIC_PHOTO = { contentType: 'image/jpeg', upsert: false, cacheControl: '60' };
