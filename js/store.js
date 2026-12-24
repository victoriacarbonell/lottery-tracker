/**
 * What the app knows: `state` (people, tickets, photos and groups) and `meta` (its own
 * bookkeeping: last backup, user, what has been seen). Everyone reads them from here, always
 * up to date; they only change through the functions below, which save and redraw.
 */
import { emptyState } from './model.js';
import { migrateState } from './migrate.js';
import { snapshot, stampChanges, mergeStates } from './merge.js';
import { initStorage, loadRawState, loadMeta, saveMeta, saveState, onOtherTabSaved } from './storage.js';
import { toast } from './dialogs.js';

export let state = emptyState();
export let meta = { lastBackup: 0 };

/** What the rest of the app does when something changes. */
let hooks = { render: () => {}, onChange: () => {}, onMeta: () => {} };

/**
 * @param {Object} given
 * @param {() => void} given.render  Draws the screens again.
 * @param {() => void} given.onChange  The person changed something (it has to be uploaded).
 * @param {(before: object) => void} given.onMeta  Another tab changed meta.
 */
export const connect = (given) => {
  hooks = { ...hooks, ...given };
};
export const redraw = () => hooks.render();

/** Reads what is saved. Throws if it cannot be read. Resolves to whether there was anything. */
export async function loadStore() {
  await initStorage();
  const raw = await loadRawState();
  meta = await loadMeta();
  state = migrateState(raw);
  return Boolean(raw);
}

/* ---------- the data ---------- */

export const mergeRaw = (mine, raw) => mergeStates(mine, migrateState(raw));

/** Saves now. If another tab had saved something new, it ends up here too. */
export async function saveNow() {
  const merged = await saveState(state, mergeRaw);
  if (merged) showState(mergeStates(state, merged));
}

/** Saves shortly after the last change, so quick edits become one write. */
let saveTimer;
export function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(
    () => saveNow().catch(() => toast('¡No se ha podido guardar! Puede que el móvil esté sin espacio')),
    150,
  );
}

/**
 * Every change by the person goes through here: update memory, date it, re-render, persist.
 * `mutate` must replace the objects it changes, not edit them (see stampChanges).
 */
export function commit(mutate) {
  const before = snapshot(state);
  mutate(state);
  stampChanges(before, state);
  redraw();
  scheduleSave();
  hooks.onChange();
}

/** Shows a state that comes from outside: another phone or another tab. */
export function showState(next) {
  state = next;
  redraw();
}

/* ---------- the bookkeeping ---------- */

/** Changes some of meta and saves it. It never fails: at worst, it is asked again next time. */
export function setMeta(changes) {
  meta = { ...meta, ...changes };
  return saveMeta(meta).catch(() => {});
}

/* ---------- other tabs ---------- */

/** What another tab saves shows here too, one message at a time. */
let otherTabs = Promise.resolve();
export function followOtherTabs() {
  onOtherTabSaved((what) => {
    otherTabs = otherTabs
      .then(async () => {
        if (what === 'state') showState(mergeRaw(state, await loadRawState()));
        else {
          const before = meta;
          meta = await loadMeta();
          hooks.onMeta(before);
        }
      })
      .catch(() => {});
  });
}
