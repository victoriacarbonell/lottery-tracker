/**
 * A short vibration when something is saved, deleted or wins a prize. Only where the phone
 * lets web pages vibrate (Android); iPhone does not, so there it simply does nothing.
 * It can be turned off in Ayuda.
 */
const KEY = 'decimos-vibrate';

const PATTERNS = {
  tap: 12, // saved, deleted, marked
  tick: 8, // a swipe that is far enough to count
  prize: [40, 60, 40, 60, 120], // it won
};

export const canVibrate = () => typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

export function vibrationOn() {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setVibration(on) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* private mode: it stays as it was */
  }
}

/** @param {keyof PATTERNS} kind */
export function buzz(kind = 'tap') {
  if (!canVibrate() || !vibrationOn()) return;
  try {
    navigator.vibrate(PATTERNS[kind] ?? PATTERNS.tap);
  } catch {
    /* some browsers refuse without a recent tap: never mind */
  }
}
