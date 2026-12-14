/** Live countdown to the Christmas draw. */
import { $ } from './utils.js';

/** The draw starts at 9:00 Madrid time on 22 December. Update the year each season. */
export const DRAW_DATE = new Date('2026-12-22T09:00:00+01:00');
const DRAW_DURATION_MS = 6 * 60 * 60 * 1000; // the draw lasts roughly the whole morning

export function startCountdown() {
  const update = () => {
    const ms = DRAW_DATE - Date.now();
    if (ms <= 0) {
      $('#cd').hidden = true;
      $('#cdmsg').textContent =
        ms > -DRAW_DURATION_MS
          ? '¡El sorteo está en marcha! Mucha suerte 🍀'
          : 'El sorteo ya ha pasado. Apunta los premios en cada décimo.';
      clearInterval(timer);
      return;
    }
    const seconds = Math.floor(ms / 1000);
    $('#cdD').textContent = Math.floor(seconds / 86400);
    $('#cdH').textContent = Math.floor((seconds % 86400) / 3600);
    $('#cdM').textContent = Math.floor((seconds % 3600) / 60);
    $('#cdS').textContent = seconds % 60;
  };
  const timer = setInterval(update, 1000);
  update();
}
