/** HTML builders for Mi cuenta: the automatic copy and the last backup. See views.js. */
import { SCHEME } from './secrets.js';
import { escapeHtml as esc, formatDate, plural } from '../shared/utils.js';

export const daysSince = (timestamp) => Math.floor((Date.now() - timestamp) / 86_400_000);

export function lastBackupText(meta) {
  if (!meta.lastBackup) return 'Todavía no has guardado ninguna copia.';
  const days = daysSince(meta.lastBackup);
  return `Última copia: hace ${days} ${plural(days, 'día')} (${formatDate(meta.lastBackup)})`;
}

/** "ahora mismo", "hace 5 min", "hoy a las 18:42", "el 17/12/2026 a las 18:42". */
function whenText(timestamp, now = Date.now()) {
  const minutes = Math.floor((now - timestamp) / 60_000);
  if (minutes < 1) return 'ahora mismo';
  if (minutes < 60) return `hace ${minutes} min`;
  const time = new Date(timestamp).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  if (new Date(timestamp).toDateString() === new Date(now).toDateString()) return `hoy a las ${time}`;
  return `el ${formatDate(timestamp)} a las ${time}`;
}

/** A username that, if it must, breaks after a dot, dash or underscore, never mid-word. */
const userWithBreaks = (name) => esc(name).replace(/([._-])/g, '$1<wbr>');

/** The "Copia automática en la nube" card: off, on, or needing to sign in again. */
export function cloudView(cloud, { on, failing }) {
  if (!cloud?.username) return cloudOff();
  return on ? cloudActive(cloud, failing) : cloudPaused(cloud);
}

const cloudOff = () => `
      <p class="hint">Guarda tus datos en la nube, cifrados, cada vez que cambias algo. Solo necesitas un usuario y una contraseña (sin email) y con ellos los recuperas en cualquier móvil, aunque se borre el historial.</p>
      <div class="foot start">
        <button class="btn" data-cloud="signUp">Activar</button>
        <button class="btn sec" data-cloud="signIn">Ya tengo usuario: entrar</button>
      </div>`;

const cloudPaused = ({ username }) => `
      <p class="cloud-state">⚠️ En pausa</p>
      <p class="hint">Vuelve a entrar como <b>${userWithBreaks(username)}</b> para seguir guardando tus datos en la nube.</p>
      <div class="foot start">
        <button class="btn" data-cloud="signIn">Entrar</button>
        <button class="btn sec" data-cloud="signOut">Dejar de usarla aquí</button>
      </div>`;

function cloudStatus({ lastSync }, failing) {
  if (failing) return '⚠️ No se ha podido subir la última copia. Se volverá a intentar cuando haya conexión.';
  return lastSync ? `Última copia: ${whenText(lastSync)}.` : 'Subiendo la primera copia…';
}

const cloudActive = (cloud, failing) => `
    <p class="cloud-state">✅ Activada · ${userWithBreaks(cloud.username)}</p>
    <p class="hint">${esc(cloudStatus(cloud, failing))}</p>
    ${
      cloud.scheme === SCHEME
        ? ''
        : `
      <p class="hint warn">🔐 Hemos mejorado el cifrado: tu contraseña ya no sale del móvil. Vuelve a escribirla una vez para pasarte. En tus otros móviles tendrás que volver a entrar.</p>
      <div class="foot start"><button class="btn sm" data-cloud="signIn">Mejorar la seguridad</button></div>`
    }
    <div class="foot start">
      <button class="btn sec" data-cloud="signOut">Cerrar sesión</button>
      <button class="btn danger" data-cloud="delete">Borrar mi copia y mi usuario</button>
    </div>`;
