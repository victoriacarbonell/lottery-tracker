/**
 * What's new in the app, behind the 🔔 in the header. Nothing pops up on its own: a dot on
 * the bell says there is something new, and whoever wants to look opens the list.
 *
 * `since` is the NEWS_VERSION that added the item: the ones added after the last time the
 * list was opened are marked as new. Bump NEWS_VERSION whenever items are added.
 */
import { $, escapeHtml as esc } from './utils.js';
import { cloudConfigured } from './cloud.js';

export const NEWS_VERSION = 3;

/** Oldest first; the list shows them the other way round, the newest on top. */
const NEWS = [
  { since: 1, icon: '✨', title: 'Ahora se llama Mis loterías', text: 'Sirve para todo el año, no solo para Navidad. Tus décimos y tus cuentas siguen igual.' },
  { since: 1, icon: '🎰', title: 'Más juegos', text: 'Además de los décimos, puedes apuntar Euromillones, Primitiva, Bonoloto, El Gordo, EuroDreams y la Quiniela, con tus números o tu combinación.' },
  { since: 1, icon: '📅', title: 'Cada uno con su fecha', text: 'La lista separa los <b>próximos sorteos</b> de los <b>ya sorteados</b>, y arriba te avisa de tu próximo sorteo.' },
  { since: 1, icon: '🔁', title: '¿Juegas siempre lo mismo?', text: 'Abre el boleto y pulsa <b>Hacer una copia</b>: se apunta para el siguiente sorteo con los mismos números y la misma gente.' },
  ...(cloudConfigured()
    ? [{ since: 2, icon: '☁️', title: 'Copia automática en internet', text: 'Con un usuario y una contraseña (sin email) tus datos se guardan solos y los recuperas en cualquier móvil.', action: 'cloud' }]
    : []),
  { since: 3, icon: '📆', title: 'Al calendario, mensajes y deshacer', text: 'Añade el sorteo al calendario del móvil desde el boleto, manda a cada uno lo que te debe con <b>Enviar mensaje</b> y, si borras algo sin querer, pulsa <b>Deshacer</b>.' },
  { since: 3, icon: '🎉', title: '¿Ha tocado?', text: 'Después del sorteo, abre el décimo y apunta el premio ahí mismo, sin entrar en Editar. Al tocar cada premio te explica qué significa (pedrea, centena, reintegro…).' },
  { since: 3, icon: '🗂️', title: 'Filtra por juego y por año', text: 'Encima de la lista eliges el juego y el año, y las cuentas de arriba cuentan solo lo que ves. Los sorteos que ya han pasado salen más claritos.' },
  { since: 3, icon: '👆', title: 'Desliza para cobrar', text: 'En <b>Cuentas</b>, desliza a una persona hacia la izquierda para saldar sus cuentas; en la lista, desliza un boleto pendiente para marcarlo como pagado.' },
  { since: 3, icon: '📊', title: 'Lo que gastas y ganas cada año', text: 'En <b>Resumen</b> hay una gráfica con lo que te has gastado y lo que te ha tocado cada año.' },
  { since: 3, icon: '🌙', title: 'Modo claro u oscuro', text: 'En <b>Ayuda</b>, debajo del tamaño de la letra, elige claro, oscuro o automático (como tu móvil).' },
  { since: 3, icon: '🙋', title: 'Más rápido si es solo para ti', text: 'Si un décimo es solo para ti, ya no te pregunta quién lo juega ni quién lo paga.' },
  { since: 3, icon: '🔔', title: 'Las novedades, aquí', text: 'Ya no salen solas al abrir la app: cuando haya algo nuevo, la campanita tendrá un puntito.' },
];

const ACTIONS = { cloud: '☁️ Activar la copia automática' };

/** True if there are items newer than `seen` (a NEWS_VERSION). */
export const hasNews = (seen) => NEWS.some((item) => item.since > seen);

/**
 * @param {{
 *   getSeen: () => number,              the NEWS_VERSION last seen
 *   onSeen: () => void,                 the list was opened: everything in it is seen now
 *   onAction?: (action: string) => void,
 *   canDo?: (action: string) => boolean,
 * }} deps
 */
export function createNews({ getSeen, onSeen, onAction = () => {}, canDo = () => true }) {
  const dialog = $('#dNews');

  /** The dot on the bell, when there is something not seen yet. */
  function refresh() {
    const unseen = NEWS.filter((item) => item.since > getSeen()).length;
    $('#bellDot').hidden = !unseen;
    $('#bell').setAttribute('aria-label', unseen ? `Novedades: hay ${unseen} sin ver` : 'Novedades');
  }

  function open() {
    const seen = getSeen();
    $('#newsList').innerHTML = [...NEWS].reverse().map((item) => `
      <li class="news-item${item.since > seen ? ' new' : ''}">
        <span class="news-icon" aria-hidden="true">${item.icon}</span>
        <div>
          <h3>${esc(item.title)}${item.since > seen ? ' <span class="pill">Nuevo</span>' : ''}</h3>
          <p>${item.text}</p>
          ${item.action && canDo(item.action) ? `<button type="button" class="btn sm" data-news-action="${item.action}">${esc(ACTIONS[item.action])}</button>` : ''}
        </div>
      </li>`).join('');
    dialog.showModal();
    dialog.scrollTop = 0;
    $('#newsList').scrollTop = 0;
    onSeen();
    refresh();
  }

  $('#bell').addEventListener('click', open);
  $('#newsClose').addEventListener('click', () => dialog.close());
  $('#newsList').addEventListener('click', (event) => {
    const action = event.target.closest('[data-news-action]')?.dataset.newsAction;
    if (!action) return;
    dialog.close();
    onAction(action);
  });

  return { open, refresh };
}
