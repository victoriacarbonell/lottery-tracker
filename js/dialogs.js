/** Toast messages and in-page confirm/prompt dialogs (native alert/confirm look out of place in an installed app). */
import { $ } from './utils.js';

let toastTimer;
export function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2400);
}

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
    if (withInput) setTimeout(() => input.focus(), 50);
  });
}

export const confirmDialog = (message, options) => ask(message, options);
export const promptDialog = (message, initialValue = '') => ask(message, { withInput: true, initialValue });
