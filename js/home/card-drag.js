/**
 * Moving between cards laid side by side by dragging them with the finger. Vertical moves are
 * left to the browser (with very big text the card may need scrolling).
 */
const START = 8; // px before deciding whether the finger goes sideways or up and down

export class CardDrag {
  #area;
  #track;
  #hooks;
  /** @type {{ x: number, y: number, time: number, dx: number, sideways: boolean | null } | null} */
  #drag = null;

  /**
   * @param {HTMLElement} area  Where the finger can start.
   * @param {HTMLElement} track  What moves.
   * @param {Object} hooks  Cards are counted from the current one: 1 is the next, -1 the previous.
   * @param {(by: number) => boolean} hooks.canMove  Whether there is a card there.
   * @param {(offset: number) => void} hooks.onDrag  Shift the track so many pixels; 0 puts it back.
   * @param {(by: number) => void} hooks.onMove  It was dragged far enough.
   */
  constructor(area, track, hooks) {
    this.#area = area;
    this.#track = track;
    this.#hooks = hooks;
  }

  start() {
    this.#area.addEventListener(
      'touchstart',
      ({ touches: [touch] }) => {
        this.#drag = { x: touch.clientX, y: touch.clientY, time: Date.now(), dx: 0, sideways: null };
      },
      { passive: true },
    );
    this.#area.addEventListener('touchmove', ({ touches: [touch] }) => this.#move(touch), { passive: true });
    this.#area.addEventListener('touchend', () => this.#end());
    this.#area.addEventListener('touchcancel', () => this.#end());
  }

  #move(touch) {
    const drag = this.#drag;
    if (!drag) return;
    const dx = touch.clientX - drag.x;
    drag.sideways ??= this.#direction(dx, touch.clientY - drag.y);
    if (!drag.sideways) return;
    this.#track.classList.add('dragging');
    // Past the first or the last card it resists, like an elastic band.
    drag.dx = this.#hooks.canMove(dx < 0 ? 1 : -1) ? dx : dx / 3;
    this.#hooks.onDrag(drag.dx);
  }

  /** Whether the finger goes sideways, or null while it is too soon to tell. */
  #direction(dx, dy) {
    if (Math.abs(dx) < START && Math.abs(dy) < START) return null;
    return Math.abs(dx) > Math.abs(dy);
  }

  #end() {
    const drag = this.#drag;
    this.#drag = null;
    if (!drag?.sideways) return;
    this.#track.classList.remove('dragging');
    const by = drag.dx < 0 ? 1 : -1;
    if (this.#isEnough(drag) && this.#hooks.canMove(by)) this.#hooks.onMove(by);
    else this.#hooks.onDrag(0); // not far enough: slide back
  }

  /** A quarter of the width, or a quick flick. */
  #isEnough({ dx, time }) {
    const distance = Math.abs(dx);
    return distance > this.#area.clientWidth * 0.25 || (distance > 20 && distance / (Date.now() - time) > 0.4);
  }
}
