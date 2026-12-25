import { File } from 'expo-file-system';
import { Platform } from 'react-native';

/** The bytes of a photo someone picked. In a browser that is a blob address, which only fetch can read. */
export const fileBytes = async (uri: string): Promise<ArrayBuffer> =>
  Platform.OS === 'web' ? (await fetch(uri)).arrayBuffer() : new File(uri).arrayBuffer();
