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
  if (host !== document.body)
    host.addEventListener('close', () => el.parentElement === host && placeToast(el), { once: true });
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
 * Opens a dialog and resolves to the answer, closing it. Going back counts as `cancelled`.
 * @param {HTMLDialogElement} dialog
 * @param {Object<string, () => any>} buttons  What each one answers, by its selector; undefined leaves it open.
 * @param {any} [cancelled]
 * @returns {Promise<any>}
 */
export const openDialog = (dialog, buttons, cancelled = null) =>
  new Promise((resolve) => {
    const finish = (result) => {
      if (result === undefined) return;
      for (const selector of Object.keys(buttons)) $(selector).onclick = null;
      dialog.oncancel = null;
      dialog.close();
      resolve(result);
    };
    for (const [selector, answer] of Object.entries(buttons)) $(selector).onclick = () => finish(answer());
    dialog.oncancel = (event) => {
      event.preventDefault();
      finish(cancelled);
    };
    dialog.showModal();
  });

/**
 * Shows the shared "ask" dialog.
 * Resolves to true/false (confirm) or the typed text / null (prompt).
 */
function ask(message, { withInput = false, initialValue = '', confirmLabel = 'Aceptar', danger = false } = {}) {
  const input = $('#askIn');
  const yes = $('#askYes');

  $('#askTxt').textContent = message;
  input.hidden = !withInput;
  input.value = initialValue;
  yes.textContent = confirmLabel;
  yes.className = danger ? 'btn danger' : 'btn';

  const cancelled = withInput ? null : false;
  const buttons = { '#askYes': () => (withInput ? input.value.trim() : true), '#askNo': () => cancelled };
  const answer = openDialog($('#dAsk'), buttons, cancelled);
  if (withInput) input.focus();
  return answer;
}

export const confirmDialog = (message, options) => ask(message, options);
export const promptDialog = (message, initialValue = '') => ask(message, { withInput: true, initialValue });
