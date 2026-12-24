/**
 * Backups by hand: a single JSON file (or the same as text) with people, tickets, photos and
 * groups. The automatic copy in the cloud is in cloud.js.
 */
import { serialize, deserialize } from '../core/model.js';
import { migrateState } from '../core/migrate.js';
import { dateStamp } from '../core/games.js';

export const backupText = serialize;

function createBackupFile(state) {
  return new File([backupText(state)], `decimos-${dateStamp()}.json`, { type: 'application/json' });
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
export const parseBackup = (text) => migrateState(deserialize(text));
