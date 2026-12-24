/**
 * Putting together two versions of the data: another phone's (through the cloud), another
 * tab's or a backup's. Pure functions, covered by tests/merge.test.js.
 *
 * Every person, ticket, photo and group keeps when it last changed (updatedAt), and what is
 * deleted leaves a mark with the time in state.deleted. When two versions differ, the latest
 * change to each thing wins. Things saved before these times existed count as the oldest.
 */
import { emptyState } from './model.js';
/** @import { AppState } from './model.js' */

/** @type {('people' | 'tickets' | 'photos' | 'groups')[]} */
export const KINDS = ['people', 'tickets', 'photos', 'groups'];

/** Deletion marks are dropped after this long: by then every phone has seen them. */
const KEEP_MARKS_MS = 365 * 86_400_000;

const changedAt = (item) => item?.updatedAt ?? 0;

/** What stampChanges needs to tell what changed: which objects there were. */
export const snapshot = (state) => Object.fromEntries(KINDS.map((kind) => [kind, { ...state[kind] }]));

/**
 * After a change by the person: dates what is new or different and marks what was deleted.
 * Things are compared by identity, so a change must replace an object, never edit it in place.
 * @param {object} before  From snapshot().
 * @param {object} state  Updated in place.
 */
export function stampChanges(before, state, now = Date.now()) {
  for (const kind of KINDS) {
    for (const [id, item] of Object.entries(state[kind])) {
      if (item === before[kind][id]) continue;
      // Always later than the version it replaces, even if another phone's clock was ahead.
      const last = Math.max(changedAt(item), changedAt(before[kind][id]), state.deleted[kind][id] ?? 0);
      state[kind][id] = { ...item, updatedAt: Math.max(now, last + 1) };
      delete state.deleted[kind][id];
    }
    for (const [id, item] of Object.entries(before[kind])) {
      if (!state[kind][id]) state.deleted[kind][id] = Math.max(now, changedAt(item) + 1);
    }
  }
}

/**
 * Both versions in one: the latest change to each thing, deletions included. On a tie, the
 * first one's. Neither version is modified.
 * @param {AppState} mine
 * @param {AppState} theirs
 * @returns {AppState}
 */
export function mergeStates(mine, theirs, now = Date.now()) {
  const result = emptyState();
  for (const kind of KINDS) {
    const { items, marks } = mergeKind(mine, theirs, kind, now);
    result[kind] = items;
    result.deleted[kind] = marks;
  }
  dropLoosePhotos(result);
  dropMissingMembers(result);
  return result;
}

/** @returns {{ items: Object<string, any>, marks: Object<string, number> }} */
function mergeKind(mine, theirs, kind, now) {
  const items = {};
  /** @type {Object<string, number>} */
  const marks = {};
  const ids = new Set([mine[kind], theirs[kind], mine.deleted[kind], theirs.deleted[kind]].flatMap(Object.keys));
  for (const id of ids) {
    const item = latest(mine[kind][id], theirs[kind][id]);
    const deletedAt = Math.max(mine.deleted[kind][id] ?? 0, theirs.deleted[kind][id] ?? 0);
    if (item && (!deletedAt || changedAt(item) > deletedAt)) items[id] = item;
    else if (now - deletedAt < KEEP_MARKS_MS) marks[id] = deletedAt;
  }
  return { items, marks };
}

function latest(a, b) {
  if (!a || !b) return a ?? b;
  return changedAt(b) > changedAt(a) ? b : a;
}

/** One side may have deleted a ticket the other had just added a photo to. */
function dropLoosePhotos({ photos, tickets }) {
  for (const [id, photo] of Object.entries(photos)) if (!tickets[photo.ticketId]) delete photos[id];
}

/** Or a person the other had just added to a group. */
function dropMissingMembers({ groups, people }) {
  for (const [id, group] of Object.entries(groups)) {
    const members = group.members.filter((personId) => people[personId]);
    if (members.length < group.members.length) groups[id] = { ...group, members };
  }
}

/**
 * Adds a backup to the state, in place: brings back what is missing, also what was deleted
 * on purpose (that is what a backup is for), and of what is in both keeps the latest.
 */
export function addBackup(state, backup) {
  for (const kind of KINDS) {
    for (const [id, item] of Object.entries(backup[kind])) {
      if (!state[kind][id] || changedAt(item) > changedAt(state[kind][id])) state[kind][id] = item;
    }
  }
}
