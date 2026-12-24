/**
 * Moving to the new address. What the app saves in the browser belongs to one address, so
 * whoever opens the new one finds it empty. On the old address a button opens the new one and
 * hands it everything, browser to browser (postMessage), without going through any server.
 * The new address accepts data only from the old one, and only from the window that opened it,
 * and adds it to what it already has: nothing is deleted on either side.
 */
import { migrateState } from '../core/migrate.js';

/**
 * The two addresses. With announce on, the old address offers the move every time it opens
 * (it can be skipped); after a move it is locked and only points to the new one.
 */
const MOVE = {
  from: 'https://xmas-lottery-tracker.vercel.app',
  to: 'https://my-lottery-tracker.vercel.app',
  announce: true,
};

const MOVE_HASH = '#mudanza'; // the new address opened by the old one, to receive
export const NEW_HOST = MOVE.to ? new URL(MOVE.to).host : '';
const NO_ANSWER_AFTER = 20000;

export const onOldAddress = () => Boolean(MOVE.from && MOVE.to && location.origin === MOVE.from);
export const arrivingMove = () =>
  Boolean(MOVE.from && location.origin === MOVE.to && location.hash === MOVE_HASH && window.opener);
export const moveAnnounced = () => onOldAddress() && Boolean(MOVE.announce);

/**
 * Old address. Call it straight from a tap: opening a window is allowed only then.
 * @param getState  the data to send, read when the new address is ready for it
 * @param onDone({tickets, people})  the new address has saved it
 * @param onNoAnswer()  the new address did not answer (blocked window, iPhone home screen app…)
 */
export function sendData(getState, { onDone, onCancel, onNoAnswer }) {
  const win = window.open(MOVE.to + '/' + MOVE_HASH, '_blank');
  if (!win) {
    onNoAnswer();
    return;
  }
  const finish = (tell) => {
    removeEventListener('message', listener);
    clearTimeout(timer);
    tell();
  };
  /** What to do with each answer. */
  const answers = {
    'move-ready': () => {
      clearTimeout(timer);
      win.postMessage({ type: 'move-data', state: getState() }, MOVE.to);
    },
    'move-done': ({ tickets, people }) =>
      finish(() => onDone({ tickets: Number(tickets) || 0, people: Number(people) || 0 })),
    'move-cancelled': () => finish(onCancel),
  };
  const listener = ({ origin, source, data }) => {
    if (origin === MOVE.to && source === win && Object.hasOwn(answers, data?.type)) answers[data.type](data);
  };
  const timer = setTimeout(() => finish(onNoAnswer), NO_ANSWER_AFTER);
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
