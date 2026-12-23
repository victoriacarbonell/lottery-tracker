/** Toast messages and in-page confirm/prompt dialogs (native alert/confirm look out of place in an installed app). */
import { $, $$ } from './utils.js';
import { buzz } from './haptics.js';

let toastTimer;

/**
 * An open dialog covers the rest of the page whatever its z-index, so the message goes
 * inside the dialog on top (the last one in the page), and back out when that one closes.
 */
function placeToast(el) {
  const host = $$('dialog[open]').at(-1) ?? document.body;
  if (el.parentElement !== host) host.append(el);
  if (host !== document.body) host.addEventListener('close', () => el.parentElement === host && placeToast(el), { once: true });
}

/**
 * A short message at the bottom. With an action ("Deshacer") it stays longer and has a
 * button; the action runs at most once, and only while the message is on screen.
 * @param {string} message
 * @param {{ label: string, run: () => void }} [action]
 * @param {'tap'|'prize'} [feel]  the vibration that goes with it, on phones that can
 */
export function toast(message, action, feel = 'tap') {
  buzz(feel);
  const el = $('#toast');
  placeToast(el);
  el.replaceChildren(message);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.label;
    button.onclick = () => {
      hide();
      action.run();
    };
    el.append(button);
  }
  el.classList.toggle('has-action', Boolean(action));
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? 7000 : 2400);
}

function hide() {
  clearTimeout(toastTimer);
  const el = $('#toast');
  el.classList.remove('on', 'has-action');
  // The button goes too, so a hidden toast cannot undo anything.
  for (const button of el.querySelectorAll('button')) button.remove();
}

/** The "Deshacer" button of a toast: puts back what was just deleted. */
export const undo = (restore) => ({
  label: 'Deshacer',
  run: () => {
    restore();
    toast('Recuperado ✔');
  },
});

/**
 * Shows the shared "ask" dialog.
 * Resolves to true/false (confirm) or the typed text / null (prompt).
 */
function ask(message, { withInput = false, initialValue = '', confirmLabel = 'Aceptar', danger = false } = {}) {
  const dialog = $('#dAsk');
  const input = $('#askIn');
  const yes = $('#askYes');
  const no = $('#askNo');

  $('#askTxt').textContent = message;
  input.hidden = !withInput;
  input.value = initialValue;
  yes.textContent = confirmLabel;
  yes.className = danger ? 'btn danger' : 'btn';

  return new Promise((resolve) => {
    const finish = (result) => {
      yes.onclick = no.onclick = dialog.oncancel = null;
      dialog.close();
      resolve(result);
    };
    yes.onclick = () => finish(withInput ? input.value.trim() : true);
    no.onclick = () => finish(withInput ? null : false);
    dialog.oncancel = (event) => {
      event.preventDefault();
      finish(withInput ? null : false);
    };
    dialog.showModal();
    if (withInput) input.focus();
  });
}

export const confirmDialog = (message, options) => ask(message, options);
export const promptDialog = (message, initialValue = '') => ask(message, { withInput: true, initialValue });
