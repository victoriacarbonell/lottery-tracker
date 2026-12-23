/**
 * Light or dark look. By default the app follows the phone («Automático»); it can also be
 * fixed to light or dark in Ayuda. Every colour in the stylesheet uses light-dark(), so
 * setting color-scheme on the page is all it takes.
 *
 * The choice is kept in localStorage so that the inline script in index.html can apply
 * it before the first paint, like the text size.
 */
import { $, $$ } from './utils.js';

export const THEMES = [
  { id: 'auto', label: 'Automático', scheme: '' },
  { id: 'light', label: '☀️ Claro', scheme: 'light' },
  { id: 'dark', label: '🌙 Oscuro', scheme: 'dark' },
];
const KEY = 'decimos-theme';

function current() {
  try {
    return localStorage.getItem(KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

function apply(id) {
  const theme = THEMES.find((t) => t.id === id) ?? THEMES[0];
  document.documentElement.style.colorScheme = theme.scheme;
  for (const button of $$('#theme button')) button.setAttribute('aria-pressed', String(button.dataset.theme === theme.id));
}

export function initTheme() {
  $('#theme').innerHTML = THEMES.map((t) => `<button type="button" data-theme="${t.id}" aria-pressed="false">${t.label}</button>`).join('');
  $('#theme').addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme]');
    if (!button) return;
    try {
      localStorage.setItem(KEY, button.dataset.theme);
    } catch {
      // Private mode: the look still applies until the app is closed.
    }
    apply(button.dataset.theme);
  });
  apply(current());
}
