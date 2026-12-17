/**
 * Text size setting. All sizes in the stylesheet are in rem, so changing the root
 * font size scales the whole app (text, buttons and spacing) for people who see poorly.
 * Pinch-to-zoom stays enabled as well.
 *
 * The choice is kept in localStorage so that the inline script in index.html can apply
 * it before the first paint. Losing it only means going back to the normal size.
 */
import { $, $$ } from './utils.js';

export const TEXT_SIZES = [
  { id: 'normal', label: 'Normal', scale: '100%' },
  { id: 'grande', label: 'Grande', scale: '118.75%' },
  { id: 'muy-grande', label: 'Muy grande', scale: '137.5%' },
  { id: 'enorme', label: 'Enorme', scale: '156.25%' },
];
const KEY = 'decimos-text-size';
// Each button shows its label at the size it gives, in px so the preview does not grow
// with the size already chosen (in rem, «Enorme» would not fit in its button).
const PREVIEW_PX = [14, 16.5, 19, 22];

function current() {
  try {
    return localStorage.getItem(KEY) || 'normal';
  } catch {
    return 'normal';
  }
}

function apply(id) {
  const size = TEXT_SIZES.find((s) => s.id === id) ?? TEXT_SIZES[0];
  document.documentElement.style.fontSize = size.scale;
  for (const button of $$('#textSize button')) button.setAttribute('aria-pressed', String(button.dataset.size === size.id));
}

export function initTextSize() {
  $('#textSize').innerHTML = TEXT_SIZES.map(
    (s, i) => `<button type="button" data-size="${s.id}" aria-pressed="false" style="font-size:${PREVIEW_PX[i]}px">${s.label}</button>`,
  ).join('');
  $('#textSize').addEventListener('click', (event) => {
    const button = event.target.closest('[data-size]');
    if (!button) return;
    try {
      localStorage.setItem(KEY, button.dataset.size);
    } catch {
      // Private mode: the size still applies until the app is closed.
    }
    apply(button.dataset.size);
  });
  apply(current());
}
