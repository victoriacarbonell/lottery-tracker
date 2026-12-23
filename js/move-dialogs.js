/**
 * The dialogs of the move to the new address (see move.js): the offer and the lock on the old
 * one, receiving the data and changing the home screen icon on the new one.
 */
import { ME } from './model.js';
import { $, plural, escapeHtml } from './utils.js';
import { state, meta, setMeta, commit, saveNow } from './store.js';
import { addBackup } from './merge.js';
import { moveAnnounced, sendData, receiveData, NEW_HOST } from './move.js';
import { onInstallChange, install, onInstalled, installed } from './install.js';
import { cloud, cloudOn, cloudFailing, openAccountDialog } from './account.js';
import { toast, confirmDialog } from './dialogs.js';

export const hasData = () => Object.keys(state.tickets).length > 0 || Object.keys(state.people).length > 0;

export function renderMove() {
  $('#moveBanner').hidden = !moveAnnounced() || !hasData();
  $('#moveBannerTxt').textContent = meta.movedAt
    ? `✔ Ya te has llevado tus datos. Usa la nueva dirección: ${NEW_HOST}`
    : '📦 La app cambia de dirección. Llévate tus datos a la nueva.';
  $('#moveBannerBtn').textContent = meta.movedAt ? 'Abrir' : 'Ver cómo';
}

export const openNewAddress = () => window.open(`https://${NEW_HOST}/`, '_blank');

/** An address that, if it must, breaks after a dot or a dash ("my-lottery-|tracker.|vercel.app"), never mid-word. */
const hostWithBreaks = (host) => escapeHtml(host).replace(/([.-])/g, '$1<wbr>');

/** Old address: explains the move and does it. People with a user just sign in there. */
export function showMove() {
  const dialog = $('#dMove');
  const user = meta.cloud?.username;
  const homeScreenIphone = navigator.standalone === true; // its data may not reach Safari
  const locked = Boolean(meta.movedAt);
  const signedIn = cloudOn();
  $('#moveHost').innerHTML = hostWithBreaks(NEW_HOST);
  $('#moveDone').hidden = true;
  $('#moveOther').hidden = false;
  $('#moveIntro').hidden = locked;
  $('#moveSteps').hidden = !locked;
  $('#moveNo').hidden = locked;
  $('#moveTitle').textContent = locked ? 'Esta dirección ya no se usa' : 'La app cambia de dirección';
  if (locked) {
    // After the move the old address can no longer be used: two copies would drift apart.
    // Opening it means the home screen icon still points here.
    $('#moveText').innerHTML = `Tus datos ya están en <b class="move-host">${hostWithBreaks(NEW_HOST)}</b>. Para que no haya dos versiones distintas, aquí ya no se puede apuntar nada. Así se cambia el icono:`;
    $('#moveYes').textContent = 'Abrir la nueva dirección';
    $('#moveOther').textContent = 'Volver a pasar mis datos (si allí faltara algo)';
  } else if (user && !signedIn) {
    $('#moveText').innerHTML = `Tienes el usuario <b>«${escapeHtml(user)}»</b>, pero en este móvil has cerrado la sesión. Entra otra vez aquí para que tus datos se guarden, y luego entra con él en la nueva dirección.`;
    $('#moveYes').textContent = 'Entrar';
    $('#moveOther').textContent = 'Pasarlos sin usuario';
  } else if (user) {
    $('#moveText').innerHTML = `Tienes el usuario <b>«${escapeHtml(user)}»</b>: abre la nueva dirección, pulsa <b>Ya tengo usuario: entrar</b> y tus datos llegan solos.`;
    $('#moveYes').textContent = 'Abrir la nueva dirección';
    $('#moveOther').textContent = 'Pasarlos sin usuario';
  } else if (homeScreenIphone) {
    $('#moveText').innerHTML = 'En el iPhone, con la app en la pantalla de inicio, lo más seguro es <b>crear un usuario</b> aquí. Luego abres la nueva dirección, entras con él y tus datos llegan solos.';
    $('#moveYes').textContent = 'Crear usuario';
    $('#moveOther').textContent = 'Probar a pasarlos directamente';
  } else {
    $('#moveText').innerHTML = 'Pulsa <b>Llevar mis datos</b>: se abre la nueva dirección y te los pasa directamente, sin pasar por la nube. Después, añade la nueva a la pantalla de inicio.';
    $('#moveYes').textContent = 'Llevar mis datos';
    $('#moveOther').textContent = 'Prefiero crear un usuario';
  }
  const direct = () => {
    $('#moveDone').hidden = false;
    $('#moveDone').textContent = 'Abriendo la nueva dirección… Acepta allí para añadir tus datos.';
    sendData(() => state, {
      onDone: ({ tickets }) => {
        lockOldAddress();
        $('#moveDone').hidden = false;
        $('#moveDone').textContent = `✔ Hecho: ${tickets} ${plural(tickets, 'boleto')} en la nueva dirección.`;
        toast('Datos llevados a la nueva dirección ✔', undefined, 'prize');
      },
      onCancel: () => {
        $('#moveDone').textContent = 'No se ha pasado nada: lo has cancelado en la nueva dirección.';
      },
      onNoAnswer: () => {
        $('#moveDone').textContent = 'La nueva dirección no ha contestado. Crea un usuario aquí y luego entra con él en la nueva: es lo más seguro.';
        $('#moveOther').textContent = 'Crear usuario';
        $('#moveOther').onclick = account('signUp');
      },
    });
  };
  const account = (mode) => () => {
    dialog.close();
    openAccountDialog(mode, user ?? '');
  };
  // With a user the data travels through the cloud copy: once it is up to date there,
  // opening the new address is the move, and this one is locked.
  const viaAccount = async () => {
    openNewAddress();
    if (cloud.active) await cloud.now();
    if (cloudFailing || !cloudOn()) {
      $('#moveDone').hidden = false;
      $('#moveDone').textContent = 'No se ha podido subir lo último a la nube. Vuelve a intentarlo con conexión antes de entrar en la nueva.';
      return;
    }
    lockOldAddress();
  };
  const primary = locked ? openNewAddress : user && !signedIn ? account('signIn') : user ? viaAccount : homeScreenIphone ? account('signUp') : direct;
  const other = locked || user || homeScreenIphone ? direct : account('signUp');
  $('#moveYes').onclick = primary;
  $('#moveOther').onclick = other;
  $('#moveNo').textContent = 'Ahora no';
  $('#moveNo').onclick = () => dialog.close();
  // Locked: no way to close it, not even with the back gesture or Escape.
  dialog.oncancel = (event) => locked && event.preventDefault();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

/** The move is done: from now on the old address only points to the new one. */
function lockOldAddress() {
  setMeta({ movedAt: Date.now() });
  renderMove();
  showMove();
}

/**
 * New address, after a move: until it is opened from its own home screen icon, remind to add
 * it there and to delete the old icon. Opened as the installed app means that is done.
 */
export function bindHomeReminder() {
  onInstallChange((possible) => {
    $('#homeInstall').hidden = !possible;
    $('#homeOneTap').hidden = !possible;
    $('#homeOk').className = possible ? 'btn sec' : 'btn';
  });
  onInstalled(() => setMeta({ homePending: false })); // the new address is on the home screen now
}

export function showHomeReminder() {
  if (installed() && meta.homePending) {
    setMeta({ homePending: false });
  }
  if (!meta.homePending) return false;
  const dialog = $('#dHome');
  $('#homeOk').onclick = () => dialog.close();
  // Android and computers can add it with one tap; iPhone only with Safari's Share button.
  $('#homeInstall').onclick = async () => {
    if (await install()) toast('Añadida ✔ Ahora borra el icono antiguo', undefined, 'prize');
  };
  dialog.showModal();
  dialog.scrollTop = 0;
  return true;
}

/** New address, opened by the old one: asks, adds what arrives and saves it before answering. */
export function receiveMove() {
  receiveData(async (imported) => {
    const tickets = Object.keys(imported.tickets).length;
    const people = Object.keys(imported.people).filter((id) => id !== ME).length;
    const ok = await confirmDialog(
      `Han llegado ${tickets} ${plural(tickets, 'boleto')} y ${people} ${plural(people, 'persona')} de la dirección antigua. Se añadirán a lo que tengas aquí: no se borra nada y, si algo ya estaba, se queda lo último que cambiaste. ¿Añadirlos?`,
    );
    if (!ok) return null;
    commit((s) => addBackup(s, imported));
    await saveNow(); // on disk before the old address is told it is done
    await setMeta({ tourSeen: true });
    toast('Tus datos ya están aquí ✔', undefined, 'prize');
    await setMeta({ homePending: !installed() });
    showHomeReminder();
    return { tickets, people };
  });
}
