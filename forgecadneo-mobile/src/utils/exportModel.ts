/**
 * Save model files to the app cache and hand them to the OS share sheet.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { exportFromStl, type ExportFormat } from '@/src/api/generation';

const MIME_TYPES: Record<ExportFormat | 'stl', string> = {
  stl: 'model/stl',
  '3mf': 'model/3mf',
  step: 'application/step',
  dxf: 'application/dxf',
  gcode: 'text/x.gcode',
};

/** Write bytes to the cache directory, replacing any previous file of the same name. */
export function writeCacheFile(fileName: string, bytes: Uint8Array): File {
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  return file;
}

export async function shareFile(file: File, mimeType: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device');
  }
  await Sharing.shareAsync(file.uri, { mimeType, UTI: mimeType });
}

/**
 * Export the model in the requested format. STL is shared directly; other
 * formats are converted by the backend from the uploaded STL.
 */
export async function exportModel(sessionId: string, format: ExportFormat | 'stl', stlFile: File): Promise<void> {
  if (format === 'stl') {
    await shareFile(stlFile, MIME_TYPES.stl);
    return;
  }

  const bytes = await exportFromStl(sessionId, format, {
    uri: stlFile.uri,
    name: `model_${sessionId}.stl`,
    type: MIME_TYPES.stl,
  });
  const file = writeCacheFile(`model_${sessionId}.${format}`, new Uint8Array(bytes));
  await shareFile(file, MIME_TYPES[format]);
}
