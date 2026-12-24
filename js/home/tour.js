/**
 * Welcome tour: a few short cards shown the first time the app is opened,
 * and again whenever the user asks for it from the Help tab. (What is new lives in
 * js/news.js, behind the bell.)
 * A card may carry a button (like turning on the automatic copy): it closes the cards
 * and hands the action to the app.
 *
 * The cards sit side by side in a track that slides. Dragging a card moves it
 * with the finger; letting go slides to the next card or back to the same one.
 */
import { $, escapeHtml as esc } from '../shared/utils.js';
import { cloudConfigured } from '../cloud/cloud.js';
import { CardDrag } from './card-drag.js';

const WELCOME = [
  {
    icon: '🍀',
    title: '¡Hola!',
    text: 'Aquí llevas el control de tus loterías de todo el año (décimos, Euromillones, Primitiva, Quiniela…) y de quién te debe qué. Te lo enseño en un momento.',
  },
  {
    icon: '🎟️',
    title: 'Apunta lo que compras',
    text: 'Pulsa el botón <b>+</b>, elige el juego y para quién es: solo para ti, un regalo o compartido. Luego pon el número o tu combinación, el precio y una foto.',
  },
  {
    icon: '👥',
    title: 'Compártelos con tu gente',
    text: 'Marca quién lo juega y se reparte solo. En <b>Personas</b> puedes añadir a muchos de golpe y guardar grupos como «Familia». Antes de guardar, la app te lo resume en palabras.',
  },
  {
    icon: '💸',
    title: 'Cuentas claras',
    text: 'En <b>Saldos</b> ves quién te debe y a quién debes. Con <b>Enviar mensaje</b> se lo mandas por WhatsApp y, cuando te pague, desliza a esa persona hacia la izquierda para saldarlo.',
  },
  {
    icon: '🎉',
    title: '¿Ha tocado?',
    text: 'Después del sorteo, abre el décimo o el boleto y apunta el premio. Si no te sabes los nombres (pedrea, centena, reintegro…), al tocar cada uno te explica qué es. La app reparte el premio entre todos.',
  },
  {
    icon: '💡',
    title: 'Ayuda y novedades',
    text: 'En <b>Ayuda</b> puedes poner la letra más grande o el modo oscuro y resolver dudas. Las novedades de la app te llegan a la <b>campanita</b> de arriba.',
  },
  cloudConfigured()
    ? {
        icon: '🔒',
        title: 'Tus datos, a salvo',
        text: 'Se guardan en tu móvil. Si quieres, activa la <b>copia automática en la nube</b> con un usuario y una contraseña (sin email): así no los pierdes aunque se borre el historial o cambies de móvil. También puedes hacerlo luego en <b>Mi cuenta</b>.',
        action: 'cloud',
      }
    : {
        icon: '🔒',
        title: 'Tus datos, solo en tu móvil',
        text: 'No hay cuentas ni servidor. Guarda una copia de vez en cuando desde <b>Mi cuenta</b>.',
      },
];

const ACTIONS = { cloud: '☁️ Activar la copia automática' };

/**
 * @param {{ icon: string, title: string, text: string, action?: string }} card
 * @param {(action: string) => boolean} canDo
 */
const slideHtml = ({ icon, title, text, action }, canDo) => `
  <div class="tour-slide">
    <div class="tour-icon" aria-hidden="true">${icon}</div>
    <h2>${esc(title)}</h2>
    <p>${text}</p>
    ${action && canDo(action) ? `<button type="button" class="btn sm tour-action" data-action="${action}">${esc(ACTIONS[action])}</button>` : ''}
  </div>`;

export class Tour {
  #deps;
  #dialog = $('#dTour');
  #track = $('#tourBody');
  #step = 0;

  /**
   * @param {Object} deps
   * @param {() => void} deps.onFinish  The cards were closed, in any way.
   * @param {(action: string) => void} deps.onAction  A card's button was pressed (after closing).
   * @param {(action: string) => boolean} deps.canDo  Hides a card's button when false (e.g. already on).
   */
  constructor(deps) {
    this.#deps = deps;
    $('#tourNext').addEventListener('click', () => this.#go(this.#step + 1));
    $('#tourBack').addEventListener('click', () => this.#go(this.#step - 1));
    $('#tourSkip').addEventListener('click', () => this.#dialog.close());
    this.#track.addEventListener('click', (event) => this.#act(event.target));
    this.#dialog.addEventListener('close', () => deps.onFinish());
    this.#dialog.addEventListener('keydown', ({ key }) => {
      if (key === 'ArrowRight' && this.#step < this.#last) this.#go(this.#step + 1);
      if (key === 'ArrowLeft') this.#go(this.#step - 1);
    });
    new CardDrag(this.#dialog, this.#track, {
      canMove: (by) => this.#step + by >= 0 && this.#step + by <= this.#last,
      onDrag: (offset) => this.#place(offset),
      onMove: (by) => this.#go(this.#step + by),
    }).start();
  }

  open() {
    this.#track.innerHTML = WELCOME.map((card) => slideHtml(card, this.#deps.canDo)).join('');
    this.#track.classList.add('dragging'); // jump straight to the first card, no animation
    this.#go(0);
    this.#dialog.showModal();
    requestAnimationFrame(() => requestAnimationFrame(() => this.#track.classList.remove('dragging')));
    $('#tourNext').focus();
  }

  get #last() {
    return WELCOME.length - 1;
  }

  /** Places the track at the current card, shifted by `offset` px while dragging. */
  #place(offset = 0) {
    this.#track.style.transform = `translateX(calc(${-this.#step * 100}% + ${offset}px))`;
  }

  #go(to) {
    if (to > this.#last) {
      this.#dialog.close();
      return;
    }
    this.#step = Math.max(0, to);
    this.#place();
    this.#render();
  }

  #render() {
    const slides = [...this.#track.children];
    slides.forEach((slide, i) => {
      const current = i === this.#step;
      slide.inert = !current; // the other cards are off screen: keep them out of focus and screen readers
      slide.querySelector('h2').id = current ? 'tourTitle' : '';
    });
    $('#tourLive').textContent = slides[this.#step].textContent.replace(/\s+/g, ' ').trim();
    $('#tourDots').innerHTML = slides.map((_, i) => `<span class="${i === this.#step ? 'on' : ''}"></span>`).join('');
    $('#tourDots').setAttribute('aria-label', `Paso ${this.#step + 1} de ${slides.length}`);
    this.#renderButtons();
  }

  #renderButtons() {
    const isLast = this.#step === this.#last;
    $('#tourNext').textContent = isLast ? '¡Empezar!' : 'Siguiente';
    $('#tourSkip').style.visibility = isLast ? 'hidden' : 'visible';
    // On the first card the back button hides; do not leave the focus on a hidden button.
    if (this.#step === 0 && document.activeElement === $('#tourBack')) $('#tourNext').focus();
    $('#tourBack').hidden = this.#step === 0;
  }

  #act(target) {
    const action = target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    this.#dialog.close();
    this.#deps.onAction(action);
  }
}
