/**
 * Welcome tour: a few short cards shown the first time the app is opened,
 * and again whenever the user asks for it from the Help tab.
 */
import { $, escapeHtml as esc } from './utils.js';

const STEPS = [
  { icon: '🎄', title: '¡Hola!', text: 'Aquí llevas el control de tus décimos de Navidad y de quién te debe qué. Te lo enseño en un momento.' },
  { icon: '🎟️', title: 'Apunta tus décimos', text: 'Pulsa el botón <b>+</b> para añadir uno: número, dónde lo compraste, precio y una foto del billete.' },
  { icon: '👥', title: 'Compártelos con tu gente', text: 'Marca quién participa y qué parte del décimo lleva: medio, un tercio… Si alguien pone otra cantidad o le regaláis su parte, usa <b>Otro reparto</b>.' },
  { icon: '💸', title: 'Cuentas claras', text: 'En <b>Cuentas</b> ves quién te debe y a quién debes, y puedes copiar un mensaje para mandarlo por WhatsApp.' },
  { icon: '🔒', title: 'Tus datos, solo en tu móvil', text: 'No hay cuentas ni servidor. Guarda una copia de vez en cuando desde <b>Resumen</b>. En <b>Ayuda</b> puedes poner la letra más grande y resolver dudas.' },
];

/** @param {{ onFinish: () => void }} deps  Called when the tour is closed in any way. */
export function createTour({ onFinish }) {
  const dialog = $('#dTour');
  let step = 0;

  function render() {
    const { icon, title, text } = STEPS[step];
    const last = step === STEPS.length - 1;
    $('#tourBody').innerHTML = `
      <div class="tour-icon" aria-hidden="true">${icon}</div>
      <h2 id="tourTitle">${esc(title)}</h2>
      <p>${text}</p>`;
    $('#tourDots').innerHTML = STEPS.map((_, i) => `<span class="${i === step ? 'on' : ''}"></span>`).join('');
    $('#tourDots').setAttribute('aria-label', `Paso ${step + 1} de ${STEPS.length}`);
    $('#tourNext').textContent = last ? '¡Empezar!' : 'Siguiente';
    $('#tourSkip').style.visibility = last ? 'hidden' : 'visible';
    $('#tourBack').hidden = step === 0;
  }

  const go = (to) => {
    if (to >= STEPS.length) return dialog.close();
    step = Math.max(0, to);
    render();
  };

  $('#tourNext').addEventListener('click', () => go(step + 1));
  $('#tourBack').addEventListener('click', () => go(step - 1));
  $('#tourSkip').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', onFinish);

  // Swipe left or right to move between cards.
  let startX = null;
  dialog.addEventListener('touchstart', (event) => (startX = event.touches[0].clientX), { passive: true });
  dialog.addEventListener('touchend', (event) => {
    if (startX === null) return;
    const dx = event.changedTouches[0].clientX - startX;
    startX = null;
    if (Math.abs(dx) > 50) go(step + (dx < 0 ? 1 : -1));
  });

  return {
    open() {
      step = 0;
      render();
      dialog.showModal();
      $('#tourNext').focus();
    },
  };
}
