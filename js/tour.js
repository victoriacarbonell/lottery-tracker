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
import { $, escapeHtml as esc } from './utils.js';
import { cloudConfigured } from './cloud.js';

const WELCOME = [
  { icon: '🍀', title: '¡Hola!', text: 'Aquí llevas el control de tus loterías de todo el año (décimos, Euromillones, Primitiva, Quiniela…) y de quién te debe qué. Te lo enseño en un momento.' },
  { icon: '🎟️', title: 'Apunta lo que compras', text: 'Pulsa el botón <b>+</b>, elige el juego y para quién es: solo para ti, un regalo o compartido. Luego pon el número o tu combinación, el precio y una foto.' },
  { icon: '👥', title: 'Compártelos con tu gente', text: 'Marca quién lo juega y se reparte solo. En <b>Personas</b> puedes añadir a muchos de golpe y guardar grupos como «Familia». Antes de guardar, la app te lo resume en palabras.' },
  { icon: '💸', title: 'Cuentas claras', text: 'En <b>Saldos</b> ves quién te debe y a quién debes. Con <b>Enviar mensaje</b> se lo mandas por WhatsApp y, cuando te pague, desliza a esa persona hacia la izquierda para saldarlo.' },
  { icon: '🎉', title: '¿Ha tocado?', text: 'Después del sorteo, abre el décimo o el boleto y apunta el premio. Si no te sabes los nombres (pedrea, centena, reintegro…), al tocar cada uno te explica qué es. La app reparte el premio entre todos.' },
  { icon: '💡', title: 'Ayuda y novedades', text: 'En <b>Ayuda</b> puedes poner la letra más grande o el modo oscuro y resolver dudas. Las novedades de la app te llegan a la <b>campanita</b> de arriba.' },
  cloudConfigured()
    ? { icon: '🔒', title: 'Tus datos, a salvo', text: 'Se guardan en tu móvil. Si quieres, activa la <b>copia automática en internet</b> con un usuario y una contraseña (sin email): así no los pierdes aunque se borre el historial o cambies de móvil. También puedes hacerlo luego en <b>Mi cuenta</b>.', action: 'cloud' }
    : { icon: '🔒', title: 'Tus datos, solo en tu móvil', text: 'No hay cuentas ni servidor. Guarda una copia de vez en cuando desde <b>Mi cuenta</b>.' },
];

const ACTIONS = { cloud: '☁️ Activar la copia automática' };

const DECKS = {
  welcome: { steps: WELCOME, done: '¡Empezar!' },
};

/**
 * @param {{
 *   onFinish: (kind: 'welcome') => void,   called when the cards are closed in any way
 *   onAction?: (action: string) => void,            a card's button was pressed (after closing)
 *   canDo?: (action: string) => boolean,            hides a card's button when false (e.g. already on)
 * }} deps
 */
export function createTour({ onFinish, onAction = () => {}, canDo = () => true }) {
  const dialog = $('#dTour');
  const track = $('#tourBody');
  let deck = DECKS.welcome;
  let kind = 'welcome';
  let slides = [];
  let last = 0;
  let step = 0;

  function build(steps) {
    track.innerHTML = steps.map(
      ({ icon, title, text, action }) => `
        <div class="tour-slide">
          <div class="tour-icon" aria-hidden="true">${icon}</div>
          <h2>${esc(title)}</h2>
          <p>${text}</p>
          ${action && canDo(action) ? `<button type="button" class="btn sm tour-action" data-action="${action}">${esc(ACTIONS[action])}</button>` : ''}
        </div>`,
    ).join('');
    slides = [...track.children];
    last = slides.length - 1;
  }

  /** Places the track at the current card, shifted by `offset` px while dragging. */
  const place = (offset = 0) => {
    track.style.transform = `translateX(calc(${-step * 100}% + ${offset}px))`;
  };

  function render() {
    place();
    slides.forEach((slide, i) => {
      const current = i === step;
      slide.inert = !current; // the other cards are off screen: keep them out of focus and screen readers
      slide.querySelector('h2').id = current ? 'tourTitle' : '';
    });
    $('#tourLive').textContent = slides[step].textContent.replace(/\s+/g, ' ').trim();
    $('#tourDots').innerHTML = slides.map((_, i) => `<span class="${i === step ? 'on' : ''}"></span>`).join('');
    $('#tourDots').setAttribute('aria-label', `Paso ${step + 1} de ${slides.length}`);
    $('#tourNext').textContent = step === last ? deck.done : 'Siguiente';
    $('#tourSkip').style.visibility = step === last ? 'hidden' : 'visible';
    // On the first card the back button hides; do not leave the focus on a hidden button.
    if (step === 0 && document.activeElement === $('#tourBack')) $('#tourNext').focus();
    $('#tourBack').hidden = step === 0;
  }

  const go = (to) => {
    if (to > last) return dialog.close();
    step = Math.max(0, to);
    render();
  };

  $('#tourNext').addEventListener('click', () => go(step + 1));
  track.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    dialog.close();
    onAction(action);
  });
  $('#tourBack').addEventListener('click', () => go(step - 1));
  $('#tourSkip').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => onFinish(kind));
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' && step < last) go(step + 1);
    if (event.key === 'ArrowLeft') go(step - 1);
  });

  // Drag sideways to move between cards. Vertical moves are left to the browser
  // (with very big text the card may need scrolling).
  let drag = null;
  dialog.addEventListener('touchstart', (event) => {
    const touch = event.touches[0];
    drag = { x: touch.clientX, y: touch.clientY, time: Date.now(), dx: 0, sideways: null };
  }, { passive: true });
  dialog.addEventListener('touchmove', (event) => {
    if (!drag) return;
    const touch = event.touches[0];
    const dx = touch.clientX - drag.x;
    const dy = touch.clientY - drag.y;
    if (drag.sideways === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      drag.sideways = Math.abs(dx) > Math.abs(dy);
      if (drag.sideways) track.classList.add('dragging');
    }
    if (!drag.sideways) return;
    // Past the first or the last card it resists, like an elastic band.
    const pastEdge = (step === 0 && dx > 0) || (step === last && dx < 0);
    drag.dx = pastEdge ? dx / 3 : dx;
    place(drag.dx);
  }, { passive: true });
  const endDrag = () => {
    if (!drag) return;
    const { dx, sideways, time } = drag;
    drag = null;
    if (!sideways) return;
    track.classList.remove('dragging');
    const width = track.parentElement.clientWidth;
    const quickFlick = Math.abs(dx) > 20 && Math.abs(dx) / (Date.now() - time) > 0.4;
    const target = step + (dx < 0 ? 1 : -1);
    if ((Math.abs(dx) > width * 0.25 || quickFlick) && target >= 0 && target <= last) go(target);
    else place(); // not far enough: slide back
  };
  dialog.addEventListener('touchend', endDrag);
  dialog.addEventListener('touchcancel', endDrag);

  return {
    open() {
      kind = 'welcome';
      deck = DECKS.welcome;
      build(deck.steps);
      step = 0;
      track.classList.add('dragging'); // jump straight to the first card, no animation
      render();
      dialog.showModal();
      requestAnimationFrame(() => requestAnimationFrame(() => track.classList.remove('dragging')));
      $('#tourNext').focus();
    },
  };
}
