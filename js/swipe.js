/**
 * Swipe a card to the left to act on it ("Pagado", "Saldado"), like in the phone's Mail.
 * The buttons that do the same stay where they were: this is only a shortcut.
 *
 * A swipeable card is wrapped in `<div class="swipe" data-swipe-label="✔ Pagado">`; its
 * first child is what moves. Vertical drags are left to the page, so scrolling still works.
 */
import { buzz } from './haptics.js';

const START = 10; // px before deciding whether the finger goes sideways or up and down

/**
 * @param {HTMLElement} container  where the cards are; they can be redrawn at any time
 * @param {(wrapper: HTMLElement) => void} onSwipe
 */
export function enableSwipe(container, onSwipe) {
  let drag = null;

  container.addEventListener('pointerdown', (event) => {
    const wrapper = event.target.closest('.swipe');
    if (!wrapper || event.button > 0 || !container.contains(wrapper)) return;
    drag = { wrapper, card: wrapper.firstElementChild, x: event.clientX, y: event.clientY, id: event.pointerId, dx: 0, mode: null, armed: false };
  });

  container.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.mode) {
      if (Math.abs(dx) < START && Math.abs(dy) < START) return;
      drag.mode = dx < 0 && Math.abs(dx) > Math.abs(dy) * 1.3 ? 'swipe' : 'scroll';
      if (drag.mode === 'scroll') return (drag = null);
      drag.card.setPointerCapture?.(event.pointerId);
      drag.wrapper.classList.add('swiping');
    }
    const width = drag.wrapper.offsetWidth;
    drag.dx = Math.max(-width, Math.min(0, dx));
    drag.card.style.transform = `translateX(${drag.dx}px)`;
    const armed = -drag.dx > threshold(width);
    if (armed !== drag.armed) {
      drag.armed = armed;
      drag.wrapper.classList.toggle('armed', armed);
      if (armed) buzz('tick');
    }
  });

  const end = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { wrapper, card, mode, armed } = drag;
    drag = null;
    if (mode !== 'swipe') return;
    // The click a mouse sends at the end of a swipe must not also open the card. A finger
    // sends none, so the block is lifted soon after: the next real tap has to work.
    const block = (e) => { e.preventDefault(); e.stopPropagation(); };
    container.addEventListener('click', block, { capture: true, once: true });
    setTimeout(() => container.removeEventListener('click', block, { capture: true }), 350);
    card.style.transition = 'transform .18s ease-out';
    card.style.transform = armed ? `translateX(-${wrapper.offsetWidth}px)` : '';
    // When the card has finished moving (or straight away if it had nowhere to go).
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      card.style.transition = '';
      wrapper.classList.remove('swiping', 'armed');
      if (armed) onSwipe(wrapper);
    };
    card.addEventListener('transitionend', finish, { once: true });
    setTimeout(finish, 300);
  };
  container.addEventListener('pointerup', end);
  container.addEventListener('pointercancel', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag.armed = false;
    end(event);
  });
}

/** How far to swipe: a third of the card, between 80 and 140 px. */
const threshold = (width) => Math.min(140, Math.max(80, width / 3));
