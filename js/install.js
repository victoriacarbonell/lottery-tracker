/**
 * "Add to home screen" with one tap, where the browser allows it (Chrome and others on
 * Android, and on computers): they offer it through the beforeinstallprompt event, which
 * can only be used once and only from a tap. iPhone and iPad have no such thing: there the
 * only way is Safari's Share button, so the app shows the steps instead.
 */
let offer = null;
const listeners = new Set();
const tell = () => listeners.forEach((listener) => listener(Boolean(offer)));

addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault(); // keep it for our own button instead of the browser's banner
  offer = event;
  tell();
});
addEventListener('appinstalled', () => {
  offer = null;
  tell();
});

/** Opened from a home screen icon (installed), not in the browser. */
export const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/** Calls back now and whenever installing becomes possible or stops being so. */
export function onInstallChange(listener) {
  listeners.add(listener);
  listener(Boolean(offer));
}

/** Shows the browser's own question. Resolves to true if the person said yes. */
export async function install() {
  if (!offer) return false;
  const current = offer;
  offer = null; // it works only once
  tell();
  current.prompt();
  const { outcome } = await current.userChoice;
  return outcome === 'accepted';
}

export const onInstalled = (callback) => addEventListener('appinstalled', callback);
