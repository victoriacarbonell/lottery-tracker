/**
 * Swipe a card to the left to act on it ("Pagado", "Saldado"), like in the phone's Mail.
 * The buttons that do the same stay where they were: this is only a shortcut.
 *
 * A swipeable card is wrapped in `<div class="swipe" data-swipe-label="✔ Pagado">`; its
 * first child is what moves. Vertical drags are left to the page, so scrolling still works.
 */
import { buzz } from './haptics.js';

const START = 10; // px before deciding whether the finger goes sideways or up and down

/** How far to swipe: a third of the card, between 80 and 140 px. */
const threshold = (width) => Math.min(140, Math.max(80, width / 3));

/**
 * The click a mouse sends at the end of a swipe must not also open the card. A finger
 * sends none, so the block is lifted soon after: the next real tap has to work.
 */
function blockNextClick(container) {
  const block = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  container.addEventListener('click', block, { capture: true, once: true });
  setTimeout(() => container.removeEventListener('click', block, { capture: true }), 350);
}

/** Runs `done` once: when the card has finished moving, or soon after if it had nowhere to go. */
function afterMoving(card, done) {
  const timer = setTimeout(finish, 300);
  function finish() {
    clearTimeout(timer);
    card.removeEventListener('transitionend', finish);
    done();
  }
  card.addEventListener('transitionend', finish);
}

/**
 * A finger on a card: where it started, whether it goes sideways and whether letting go now acts.
 * @typedef {{ wrapper: HTMLElement, card: HTMLElement, id: number, x: number, y: number, sideways: boolean, armed: boolean }} Drag
 */

class Swipe {
  #container;
  #onSwipe;
  /** @type {Drag | null} */
  #drag = null;

  constructor(container, onSwipe) {
    this.#container = container;
    this.#onSwipe = onSwipe;
    container.addEventListener('pointerdown', (event) => this.#start(event));
    container.addEventListener('pointermove', (event) => this.#ifMine(event, (drag) => this.#move(drag, event)));
    container.addEventListener('pointerup', (event) => this.#ifMine(event, (drag) => this.#end(drag)));
    container.addEventListener('pointercancel', (event) =>
      this.#ifMine(event, (drag) => this.#end({ ...drag, armed: false })),
    );
  }

  /**
   * Other fingers do not count.
   * @param {PointerEvent} event
   * @param {(drag: Drag) => void} act
   */
  #ifMine(event, act) {
    if (this.#drag?.id === event.pointerId) act(this.#drag);
  }

  #start({ target, button, pointerId, clientX, clientY }) {
    const wrapper = target.closest('.swipe');
    if (!wrapper || button > 0) return;
    this.#drag = {
      wrapper,
      card: wrapper.firstElementChild,
      id: pointerId,
      x: clientX,
      y: clientY,
      sideways: false,
      armed: false,
    };
  }

  /** @param {Drag} drag */
  #move(drag, { clientX, clientY }) {
    const dx = clientX - drag.x;
    if (!drag.sideways && !this.#decide(drag, dx, clientY - drag.y)) return;
    const width = drag.wrapper.offsetWidth;
    const moved = Math.max(-width, Math.min(0, dx));
    drag.card.style.transform = `translateX(${moved}px)`;
    this.#arm(drag, -moved > threshold(width));
  }

  /** Once the finger has moved enough: whether it is a swipe. If it is not, the page scrolls. */
  #decide(drag, dx, dy) {
    if (Math.abs(dx) < START && Math.abs(dy) < START) return false;
    if (dx > 0 || Math.abs(dx) <= Math.abs(dy) * 1.3) {
      this.#drag = null;
      return false;
    }
    drag.sideways = true;
    drag.card.setPointerCapture?.(drag.id);
    drag.wrapper.classList.add('swiping');
    return true;
  }

  /** Armed: letting go now acts on the card. */
  #arm(drag, armed) {
    if (armed === drag.armed) return;
    drag.armed = armed;
    drag.wrapper.classList.toggle('armed', armed);
    if (armed) buzz('tick');
  }

  /** @param {Drag} drag */
  #end({ wrapper, card, sideways, armed }) {
    this.#drag = null;
    if (!sideways) return;
    blockNextClick(this.#container);
    card.style.transition = 'transform .18s ease-out';
    card.style.transform = armed ? `translateX(-${wrapper.offsetWidth}px)` : '';
    afterMoving(card, () => {
      card.style.transition = '';
      wrapper.classList.remove('swiping', 'armed');
      if (armed) this.#onSwipe(wrapper);
    });
  }
}

/**
 * @param {HTMLElement} container  where the cards are; they can be redrawn at any time
 * @param {(wrapper: HTMLElement) => void} onSwipe
 */
export const enableSwipe = (container, onSwipe) => new Swipe(container, onSwipe);
