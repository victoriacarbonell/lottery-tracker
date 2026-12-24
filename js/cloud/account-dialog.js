/**
 * The username and password dialog of the automatic copy: checks what is typed, asks for the
 * "not a robot" check and explains what went wrong. Signing up or in is up to the caller.
 */
import { $ } from '../shared/utils.js';
import { CLOUD } from '../config.js';
import { mountCaptcha } from './captcha.js';
import { CloudError } from './cloud.js';
import { normalizeUsername, MIN_PASSWORD, weakPassword } from './credentials.js';

const ACCOUNT_TEXT = {
  signUp: {
    title: 'Crea tu usuario',
    intro:
      'Con tu usuario y tu contraseña recuperas tus datos en cualquier móvil, aunque se borre el historial. No hace falta email.',
    yes: 'Crear y activar',
    other: 'Ya tengo usuario: entrar',
  },
  signIn: {
    title: 'Entra con tu usuario',
    intro:
      'Lo que tengas en la nube se juntará con lo de este móvil y, desde ahora, se guardará solo. Si algo está en los dos sitios, se queda lo último que cambiaste.',
    yes: 'Entrar',
    other: 'No tengo usuario: crear uno',
  },
};

const ACCOUNT_ERRORS = {
  taken: 'Ese usuario ya existe. Elige otro o, si es tuyo, entra con él.',
  wrong: 'Usuario o contraseña incorrectos.',
  offline: 'No hay conexión. Prueba de nuevo cuando la tengas.',
  server: 'No se ha podido conectar con el servidor. Prueba más tarde.',
  signedOut: 'Vuelve a entrar con tu usuario.',
  key: 'Has entrado, pero la copia de la nube no se puede leer con esta contraseña.',
  confirm: 'El servidor pide confirmar un email, y aquí no hay email: hay que desactivar «Confirm email» en Supabase.',
  captcha: 'No se ha podido comprobar que no eres un robot. Revisa la conexión y vuelve a pulsar.',
};

/**
 * Shows or hides the password. Safari on iPhone may refuse to change the type of a password
 * field (for example after offering a strong password), so the field is swapped for a new one
 * of the right type, keeping what was typed.
 */
function showPassword(visible) {
  const old = $('#accPass');
  const field = document.createElement('input');
  field.type = visible ? 'text' : 'password';
  for (const name of ['id', 'autocomplete', 'autocapitalize', 'spellcheck']) {
    if (old.hasAttribute(name)) field.setAttribute(name, old.getAttribute(name));
  }
  field.autocomplete = old.autocomplete;
  field.value = old.value;
  const hadFocus = document.activeElement === old;
  old.replaceWith(field);
  if (hadFocus) field.focus();
  $('#accShow').textContent = visible ? '🙈 Ocultar' : '👁️ Ver';
  $('#accShow').setAttribute('aria-pressed', String(visible));
}

/** What has to be fixed before sending it, or ''. */
function formProblem(mode, username, password) {
  if (!username) return 'El usuario debe tener de 3 a 30 letras o números (también valen . - _), sin espacios.';
  if (mode === 'signIn')
    return password.length < MIN_PASSWORD ? `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.` : '';
  const weak = weakPassword(password, username);
  if (weak) return `Esa contraseña es fácil de adivinar. ${weak}`;
  return $('#accAck').checked ? '' : 'Marca que la has apuntado: si la olvidas, no se puede recuperar.';
}

/** The server's own words help whoever looks after the Supabase project. */
function errorText({ reason, detail }) {
  if (ACCOUNT_ERRORS[reason]) return ACCOUNT_ERRORS[reason] + (reason === 'server' && detail ? ` (${detail})` : '');
  return ACCOUNT_ERRORS.server;
}

function showError(text) {
  $('#accErr').textContent = text;
  $('#accErr').scrollIntoView({ block: 'nearest' }); // with big text it may be out of sight
}

class AccountDialog {
  #dialog = $('#dAccount');
  #mode;
  #sameUser;
  #onSubmit;
  #onClose;
  #captcha;

  constructor({ mode, username = '', sameUser = false, onSubmit }, onClose) {
    this.#mode = mode;
    this.#sameUser = sameUser;
    this.#onSubmit = onSubmit;
    this.#onClose = onClose;
    $('#accUser').value = username;
    $('#accUser').readOnly = sameUser;
    $('#accPass').value = '';
    $('#accAck').checked = false;
    showPassword(false);
  }

  open() {
    this.#captcha = mountCaptcha($('#accCaptcha'), CLOUD.captcha);
    this.#showMode();
    this.#setBusy(false);
    this.#bind();
    this.#dialog.showModal();
    $($('#accUser').value ? '#accPass' : '#accUser').focus();
  }

  #bind() {
    $('#accShow').onclick = () => showPassword($('#accPass').type === 'password');
    $('#accOther').onclick = () => {
      this.#mode = this.#mode === 'signUp' ? 'signIn' : 'signUp';
      this.#showMode();
    };
    $('#accNo').onclick = () => this.#finish(false);
    this.#dialog.oncancel = (event) => {
      event.preventDefault();
      if (!$('#accYes').disabled) this.#finish(false);
    };
    $('#accForm').onsubmit = (event) => {
      event.preventDefault();
      this.#submit();
    };
  }

  #showMode() {
    const isNew = this.#mode === 'signUp';
    const words = ACCOUNT_TEXT[this.#mode];
    $('#accTitle').textContent = words.title;
    $('#accIntro').textContent = words.intro;
    $('#accYes').textContent = words.yes;
    $('#accOther').textContent = words.other;
    $('#accOther').hidden = this.#sameUser;
    $('#accAckRow').hidden = !isNew;
    $('#accPassHint').hidden = !isNew;
    $('#accPass').autocomplete = isNew ? 'new-password' : 'current-password';
    $('#accErr').textContent = '';
  }

  #setBusy(busy) {
    $('#accYes').disabled = busy;
    $('#accYes').textContent = busy ? 'Un momento…' : ACCOUNT_TEXT[this.#mode].yes;
  }

  #finish(result) {
    this.#dialog.close();
    this.#onClose(result);
  }

  async #submit() {
    const username = normalizeUsername($('#accUser').value);
    const password = $('#accPass').value;
    const problem = formProblem(this.#mode, username, password);
    if (problem) {
      showError(problem);
      return;
    }
    this.#setBusy(true);
    try {
      await this.#onSubmit(this.#mode, username, password, this.#captchaAnswers());
      this.#finish(true);
    } catch (error) {
      this.#captcha.reset(); // each answer works only once
      showError(errorText(error));
      this.#setBusy(false);
    }
  }

  /** Gives a fresh answer of the "not a robot" check each time: each one works only once. */
  #captchaAnswers() {
    let asked = false;
    return async () => {
      if (asked) this.#captcha.reset();
      asked = true;
      return this.#captcha.token().catch(() => {
        throw new CloudError('captcha');
      });
    };
  }
}

/**
 * The username and password dialog. Resolves when the person is in (true) or gives up (false).
 * @param {Object} options
 * @param {'signUp'|'signIn'} options.mode
 * @param {string} [options.username]
 * @param {boolean} [options.sameUser]  Signing in again: the user cannot be changed.
 * @param {(mode: string, username: string, password: string, nextCaptcha: () => Promise<string>) => Promise<void>} options.onSubmit
 *   Signs up or in. If it throws a CloudError, the dialog explains it and stays open.
 */
export const askAccount = (options) =>
  new Promise((resolve) => {
    new AccountDialog(options, resolve).open();
  });
