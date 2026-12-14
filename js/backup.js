/**
 * Backups: the only way data leaves the device.
 * A backup is a single JSON file with people, tickets and photos.
 */
import { migrateState } from './model.js';
import { localDateStamp } from './utils.js';

const APP_ID = 'loteria-navidad';

export function createBackupFile(state) {
  const json = JSON.stringify({ app: APP_ID, version: 2, createdAt: new Date().toISOString(), ...state });
  return new File([json], `decimos-${localDateStamp()}.json`, { type: 'application/json' });
}

/**
 * Hands the backup to the user: the phone's share sheet when available
 * (save to Files, Drive, WhatsApp…), otherwise a regular download.
 * @returns {Promise<'shared'|'downloaded'|'cancelled'>}
 */
export async function exportBackup(state) {
  const file = createBackupFile(state);
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Copia de mis décimos' });
      return 'shared';
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled';
      // Any other share error: fall through to a download.
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  return 'downloaded';
}

/** Parses a backup file's text. Throws if it is not a backup of this app. */
export function parseBackup(text) {
  const data = JSON.parse(text);
  if (data?.app !== APP_ID) throw new Error('Not a backup of this app');
  return migrateState(data);
}
