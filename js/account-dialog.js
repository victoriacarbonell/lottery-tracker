/**
 * The username and password dialog of the automatic copy: checks what is typed, asks for the
 * "not a robot" check and explains what went wrong. Signing up or in is up to the caller.
 */
import { $ } from './utils.js';
import { CLOUD } from './config.js';
import { mountCaptcha } from './captcha.js';
import { CloudError, normalizeUsername, MIN_PASSWORD, weakPassword } from './cloud.js';

const ACCOUNT_TEXT = {
  signUp: {
    title: 'Crea tu usuario',
    intro: 'Con tu usuario y tu contraseña recuperas tus datos en cualquier móvil, aunque se borre el historial. No hace falta email.',
    yes: 'Crear y activar',
    other: 'Ya tengo usuario: entrar',
  },
  signIn: {
    title: 'Entra con tu usuario',
    intro: 'Lo que tengas en la nube se juntará con lo de este móvil y, desde ahora, se guardará solo. Si algo está en los dos sitios, se queda lo último que cambiaste.',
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

/**
 * The username and password dialog. Resolves when the person is in (true) or gives up (false).
 * @param {Object} options
 * @param {'signUp'|'signIn'} options.mode
 * @param {string} [options.username]
 * @param {boolean} [options.sameUser]  Signing in again: the user cannot be changed.
 * @param {(mode: string, username: string, password: string, nextCaptcha: () => Promise<string>) => Promise<void>} options.onSubmit
 *   Signs up or in. If it throws a CloudError, the dialog explains it and stays open.
 */
export function askAccount({ mode: startMode, username = '', sameUser = false, onSubmit }) {
  const dialog = $('#dAccount');
  let mode = startMode;
  const show = () => {
    const t = ACCOUNT_TEXT[mode];
    $('#accTitle').textContent = t.title;
    $('#accIntro').textContent = t.intro;
    $('#accYes').textContent = t.yes;
    $('#accOther').textContent = t.other;
    $('#accOther').hidden = sameUser;
    $('#accAckRow').hidden = mode !== 'signUp';
    $('#accPass').autocomplete = mode === 'signUp' ? 'new-password' : 'current-password';
    $('#accPassHint').hidden = mode !== 'signUp';
    $('#accErr').textContent = '';
  };
  $('#accUser').value = username;
  $('#accUser').readOnly = sameUser;
  $('#accPass').value = '';
  showPassword(false);
  $('#accAck').checked = false;
  $('#accYes').disabled = false;
  const captcha = mountCaptcha($('#accCaptcha'), CLOUD.captcha);
  show();

  return new Promise((resolve) => {
    const finish = (result) => {
      $('#accForm').onsubmit = $('#accNo').onclick = $('#accOther').onclick = dialog.oncancel = null;
      dialog.close();
      resolve(result);
    };
    $('#accShow').onclick = () => showPassword($('#accPass').type === 'password');
    $('#accOther').onclick = () => {
      mode = mode === 'signUp' ? 'signIn' : 'signUp';
      show();
    };
    $('#accNo').onclick = () => finish(false);
    dialog.oncancel = (event) => {
      event.preventDefault();
      if (!$('#accYes').disabled) finish(false);
    };
    $('#accForm').onsubmit = async (event) => {
      event.preventDefault();
      const error = (text) => {
        $('#accErr').textContent = text;
        $('#accErr').scrollIntoView({ block: 'nearest' }); // with big text it may be out of sight
      };
      const name = normalizeUsername($('#accUser').value);
      const password = $('#accPass').value;
      if (!name) return error('El usuario debe tener de 3 a 30 letras o números (también valen . - _), sin espacios.');
      if (mode === 'signUp') {
        const weak = weakPassword(password, name);
        if (weak) return error(`Esa contraseña es fácil de adivinar. ${weak}`);
      } else if (password.length < MIN_PASSWORD) return error(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`);
      if (mode === 'signUp' && !$('#accAck').checked) return error('Marca que la has apuntado: si la olvidas, no se puede recuperar.');
      $('#accYes').disabled = true;
      $('#accYes').textContent = 'Un momento…';
      try {
        let asked = false;
        /** A fresh answer of the "not a robot" check: each one works only once. */
        const nextCaptcha = async () => {
          if (asked) captcha.reset();
          asked = true;
          return captcha.token().catch(() => { throw new CloudError('captcha'); });
        };
        await onSubmit(mode, name, password, nextCaptcha);
        finish(true);
      } catch (e) {
        captcha.reset(); // each answer works only once
        // The server's own words help whoever looks after the Supabase project.
        error((ACCOUNT_ERRORS[e.reason] ?? ACCOUNT_ERRORS.server) + (e.reason === 'server' && e.detail ? ` (${e.detail})` : ''));
        $('#accYes').disabled = false;
        $('#accYes').textContent = ACCOUNT_TEXT[mode].yes;
      }
    };
    dialog.showModal();
    (username ? $('#accPass') : $('#accUser')).focus();
  });
}
