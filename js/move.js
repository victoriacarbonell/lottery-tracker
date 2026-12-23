/**
 * Moving to the new address. What the app saves in the browser belongs to one address, so
 * whoever opens the new one finds it empty. On the old address a button opens the new one and
 * hands it everything, browser to browser (postMessage), without going through any server.
 * The new address accepts data only from the old one, and only from the window that opened it,
 * and adds it to what it already has: nothing is deleted on either side.
 */
import { migrateState } from './model.js';

/**
 * The two addresses. With announce off, the move shows only on the old address opened with
 * #mudarse at the end, to try it first; after a move the old address always reminds to use
 * the new one.
 */
export const MOVE = {
  from: 'https://xmas-lottery-tracker.vercel.app',
  to: 'https://my-lottery-tracker.vercel.app',
  announce: false,
};

export const MOVE_HASH = '#mudanza'; // the new address opened by the old one, to receive
export const ASK_HASH = '#mudarse'; // the old address opened by hand, to show the move
export const NEW_HOST = MOVE.to ? new URL(MOVE.to).host : '';
const NO_ANSWER_AFTER = 20000;

export const onOldAddress = () => Boolean(MOVE.from && MOVE.to && location.origin === MOVE.from);
export const arrivingMove = () => Boolean(MOVE.from && location.origin === MOVE.to && location.hash === MOVE_HASH && window.opener);
export const moveAnnounced = () => onOldAddress() && Boolean(MOVE.announce);
/** Opened from a home screen icon (installed), not in the browser. */
export const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/**
 * Old address. Call it straight from a tap: opening a window is allowed only then.
 * @param getState  the data to send, read when the new address is ready for it
 * @param onDone({tickets, people})  the new address has saved it
 * @param onNoAnswer()  the new address did not answer (blocked window, iPhone home screen app…)
 */
export function sendData(getState, { onDone, onCancel, onNoAnswer }) {
  const win = window.open(MOVE.to + '/' + MOVE_HASH, '_blank');
  if (!win) return onNoAnswer();
  let ready = false;
  const stop = () => {
    removeEventListener('message', listener);
    clearTimeout(timer);
  };
  const listener = (event) => {
    if (event.origin !== MOVE.to || event.source !== win) return;
    const type = event.data?.type;
    if (type === 'move-ready' && !ready) {
      ready = true;
      win.postMessage({ type: 'move-data', state: getState() }, MOVE.to);
    } else if (type === 'move-done') {
      stop();
      onDone({ tickets: Number(event.data.tickets) || 0, people: Number(event.data.people) || 0 });
    } else if (type === 'move-cancelled') {
      stop();
      onCancel?.();
    }
  };
  const timer = setTimeout(() => {
    if (ready) return;
    stop();
    onNoAnswer();
  }, NO_ANSWER_AFTER);
  addEventListener('message', listener);
}

/**
 * New address: tells the old one it is ready, then hands what arrives to onData, which
 * returns {tickets, people} once it is saved, or null if the person said no.
 */
export function receiveData(onData) {
  const opener = window.opener;
  history.replaceState(null, '', location.pathname + location.search);
  const listener = async (event) => {
    if (event.origin !== MOVE.from || event.source !== opener || event.data?.type !== 'move-data') return;
    removeEventListener('message', listener);
    let imported = null;
    try {
      imported = migrateState(event.data.state); // the same checks as a backup file
    } catch {
      imported = null;
    }
    const result = imported ? await onData(imported) : null;
    opener.postMessage(result ? { type: 'move-done', ...result } : { type: 'move-cancelled' }, MOVE.from);
  };
  addEventListener('message', listener);
  opener.postMessage({ type: 'move-ready' }, MOVE.from);
}
