/** Backups by hand, from Mi cuenta: save, copy, restore, paste, and the reminder to do it. */
import { $ } from '../shared/utils.js';
import { state, meta, setMeta, commit, redraw } from '../core/store.js';
import { addBackup } from '../core/merge.js';
import { exportBackup, backupText, parseBackup } from './backup.js';
import { toast, confirmDialog } from '../shared/dialogs.js';
import { lastBackupText, daysSince } from '../cloud/account-views.js';

const BACKUP_REMINDER_DAYS = 7;

export function renderBackupReminder(ticketCount) {
  $('#bklast').textContent = lastBackupText(meta);
  const days = meta.lastBackup ? daysSince(meta.lastBackup) : null;
  const show = ticketCount > 0 && (days === null || days >= BACKUP_REMINDER_DAYS);
  $('#bkBanner').hidden = !show;
  if (show) {
    $('#bkBannerTxt').textContent =
      days === null ? 'Aún no tienes copia de seguridad de tus loterías' : `Tu última copia es de hace ${days} días`;
  }
}

export async function backup() {
  const result = await exportBackup(state);
  if (result === 'cancelled') return;
  setMeta({ lastBackup: Date.now() });
  redraw();
  toast(result === 'shared' ? 'Copia guardada ✔' : 'Copia descargada ✔');
}

export async function copyBackup() {
  try {
    await navigator.clipboard.writeText(backupText(state));
    setMeta({ lastBackup: Date.now() });
    redraw();
    toast('Copia copiada: pégala en una nota o mándatela por correo');
  } catch {
    toast('No se ha podido copiar');
  }
}

/** Restores a copy kept as text («Copiar copia»): the other half of copyBackup. */
export function openPaste() {
  $('#pasteIn').value = '';
  $('#pasteErr').textContent = '';
  $('#dPaste').showModal();
}

export async function restorePasted() {
  let imported;
  try {
    imported = parseBackup($('#pasteIn').value.trim());
  } catch {
    $('#pasteErr').textContent =
      'Eso no es una copia completa. Cópiala entera, desde la primera llave { hasta la última }.';
    return;
  }
  $('#dPaste').close();
  await restore(imported);
}

export async function restoreBackup(file) {
  let imported;
  try {
    imported = parseBackup(await file.text());
  } catch {
    return toast('Ese archivo no es una copia válida');
  }
  await restore(imported);
}

async function restore(imported) {
  const ok = await confirmDialog(
    'Se añadirán los décimos, boletos, personas, grupos y fotos de la copia que no tengas aquí. Lo que ya tienes no se borra y, si algo está en los dos sitios, se queda lo último que cambiaste. ¿Seguir?',
  );
  if (!ok) return;
  commit((s) => addBackup(s, imported));
  toast('Copia restaurada ✔');
}
