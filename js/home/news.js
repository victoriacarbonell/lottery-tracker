/**
 * What's new in the app, behind the bell in the header. Nothing pops up on its own: a dot
 * on the bell says there is something unread, and whoever wants to look opens the list.
 * Everything stays unread until «Marcar todas como leídas»; someone opening the app for the
 * first time finds all of it unread.
 *
 * `since` is the NEWS_VERSION that added the item: the ones added after the last time
 * everything was marked as read show as new. Bump NEWS_VERSION whenever items are added.
 */
import { $, escapeHtml as esc } from '../shared/utils.js';
import { cloudConfigured } from '../cloud/cloud.js';

export const NEWS_VERSION = 5;

/** Oldest first; the list shows them the other way round, the newest on top. */
const NEWS = [
  {
    since: 1,
    icon: '✨',
    title: 'Ahora se llama Mis loterías',
    text: 'Sirve para todo el año, no solo para Navidad. Tus décimos y tus cuentas siguen igual.',
  },
  {
    since: 1,
    icon: '🎰',
    title: 'Más juegos',
    text: 'Además de los décimos, puedes apuntar Euromillones, Primitiva, Bonoloto, El Gordo, EuroDreams y la Quiniela, con tus números o tu combinación.',
  },
  {
    since: 1,
    icon: '📅',
    title: 'Cada uno con su fecha',
    text: 'La lista separa los <b>próximos sorteos</b> de los <b>ya sorteados</b>, y arriba te avisa de tu próximo sorteo.',
  },
  {
    since: 1,
    icon: '🔁',
    title: '¿Juegas siempre lo mismo?',
    text: 'Abre el boleto y pulsa <b>Hacer una copia</b>: se apunta para el siguiente sorteo con los mismos números y la misma gente.',
  },
  ...(cloudConfigured()
    ? [
        {
          since: 2,
          icon: '☁️',
          title: 'Copia automática en la nube',
          text: 'Con un usuario y una contraseña (sin email) tus datos se guardan solos y los recuperas en cualquier móvil.',
          action: 'cloud',
        },
      ]
    : []),
  {
    since: 3,
    icon: '📆',
    title: 'Al calendario, mensajes y deshacer',
    text: 'Añade el sorteo al calendario del móvil desde el boleto, manda a cada uno lo que te debe con <b>Enviar mensaje</b> y, si borras algo sin querer, pulsa <b>Deshacer</b>.',
  },
  {
    since: 3,
    icon: '🎉',
    title: '¿Ha tocado?',
    text: 'Después del sorteo, abre el décimo y apunta el premio ahí mismo, sin entrar en Editar. Al tocar cada premio te explica qué significa (pedrea, centena, reintegro…).',
  },
  {
    since: 3,
    icon: '🗂️',
    title: 'Filtra por juego y por año',
    text: 'Encima de la lista eliges el juego y el año, y las cuentas de arriba cuentan solo lo que ves. Los sorteos que ya han pasado salen más claritos.',
  },
  {
    since: 3,
    icon: '👆',
    title: 'Desliza para cobrar',
    text: 'En <b>Saldos</b>, desliza a una persona hacia la izquierda para saldar sus cuentas; en la lista, desliza un boleto pendiente para marcarlo como pagado.',
  },
  {
    since: 3,
    icon: '📊',
    title: 'Lo que gastas y ganas cada año',
    text: 'En <b>Saldos</b>, debajo del resumen, hay una gráfica con lo que te has gastado y lo que te ha tocado cada año.',
  },
  {
    since: 3,
    icon: '🌙',
    title: 'Modo claro u oscuro',
    text: 'En <b>Ayuda</b>, debajo del tamaño de la letra, elige claro, oscuro o automático (como tu móvil).',
  },
  {
    since: 3,
    icon: '🙋',
    title: 'Más rápido si es solo para ti',
    text: 'Si un décimo es solo para ti, ya no te pregunta quién lo juega ni quién lo paga.',
  },
  {
    since: 3,
    icon: '🔔',
    title: 'Las novedades, aquí',
    text: 'Ya no salen solas al abrir la app: cuando haya algo nuevo, la campanita tendrá un puntito. Cuando las hayas visto, pulsa <b>Marcar todas como leídas</b>.',
  },
  {
    since: 4,
    icon: '👤',
    title: 'Mi cuenta y Saldos',
    text: 'Tu usuario y las copias de seguridad están ahora en <b>Mi cuenta</b>. Lo que antes era Cuentas se llama <b>Saldos</b>, y ahí tienes también el resumen y la gráfica por año.',
  },
  ...(cloudConfigured()
    ? [
        {
          since: 5,
          icon: '📱',
          title: 'Los mismos datos en varios móviles',
          text: 'Entra con tu usuario en otro móvil o en el ordenador: lo que apuntes en uno llega a los demás al abrir la app, y ya no se pisan. Si cambias lo mismo en dos sitios, se queda lo último.',
        },
      ]
    : []),
  ...(cloudConfigured()
    ? [
        {
          since: 5,
          icon: '🔐',
          title: 'Cifrado más seguro',
          text: 'Tu contraseña ya no sale del móvil. Si ya tenías usuario, entra en <b>Mi cuenta</b> y pulsa <b>Mejorar la seguridad</b>: solo hay que hacerlo una vez.',
        },
      ]
    : []),
  {
    since: 5,
    icon: '📋',
    title: 'Pegar una copia',
    text: 'Lo que guardas con <b>Copiar copia</b> se recupera ahora con <b>Pegar copia</b>, en <b>Mi cuenta</b>.',
  },
];

const ACTIONS = { cloud: '☁️ Activar la copia automática' };

/**
 * @param {{ icon: string, title: string, text: string, action?: string }} item
 * @param {boolean} isNew  Not marked as read yet.
 * @param {(action: string) => boolean} canDo
 */
const newsItem = ({ icon, title, text, action }, isNew, canDo) => `
  <li class="news-item${isNew ? ' new' : ''}">
    <span class="news-icon" aria-hidden="true">${icon}</span>
    <div>
      <h3>${esc(title)}${isNew ? ' <span class="pill">Nuevo</span>' : ''}</h3>
      <p>${text}</p>
      ${action && canDo(action) ? `<button type="button" class="btn sm" data-news-action="${action}">${esc(ACTIONS[action])}</button>` : ''}
    </div>
  </li>`;

export class News {
  #deps;

  /**
   * @param {Object} deps
   * @param {() => number} deps.getSeen  The NEWS_VERSION last marked as read.
   * @param {() => void} deps.onSeen  «Marcar todas como leídas» was pressed.
   * @param {(action: string) => void} deps.onAction
   * @param {(action: string) => boolean} deps.canDo
   */
  constructor(deps) {
    this.#deps = deps;
    $('#bell').addEventListener('click', () => this.#open());
    $('#newsRead').addEventListener('click', () => {
      deps.onSeen();
      this.#render();
    });
    $('#newsClose').addEventListener('click', () => $('#dNews').close());
    $('#newsList').addEventListener('click', (event) => {
      const action = event.target.closest('[data-news-action]')?.dataset.newsAction;
      if (!action) return;
      $('#dNews').close();
      deps.onAction(action);
    });
  }

  /** The dot on the bell, when there is something not seen yet. */
  refresh() {
    const unseen = NEWS.filter((item) => item.since > this.#deps.getSeen()).length;
    $('#bellDot').hidden = !unseen;
    $('#bell').setAttribute('aria-label', unseen ? `Novedades: ${unseen} sin leer` : 'Novedades');
    $('#newsRead').hidden = !unseen;
  }

  #render() {
    const { getSeen, canDo } = this.#deps;
    $('#newsList').innerHTML = [...NEWS]
      .reverse()
      .map((item) => newsItem(item, item.since > getSeen(), canDo))
      .join('');
    this.refresh();
  }

  #open() {
    this.#render();
    $('#dNews').showModal();
    $('#dNews').scrollTop = 0;
  }
}
