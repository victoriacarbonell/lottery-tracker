/**
 * On-device persistence with IndexedDB (falls back to localStorage).
 *
 * IndexedDB is used because ticket photos easily exceed localStorage's ~5 MB limit.
 * Everything is kept in one key-value store with two records:
 *   - "state": the whole AppState
 *   - "meta":  app bookkeeping, such as the date of the last backup
 */
const DB_NAME = 'loteria-navidad';
const STORE = 'kv';
const LEGACY_KEY = 'loteria-navidad-v1'; // localStorage key used by the first version

/** localStorage mark: this browser keeps its data in IndexedDB. */
const IN_DB_KEY = 'loteria-navidad-in-db';

let db = null;

const promisify = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function openDatabase() {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  return promisify(request);
}

async function read(key) {
  if (db) return promisify(db.transaction(STORE).objectStore(STORE).get(key));
  return JSON.parse(localStorage.getItem(`${LEGACY_KEY}:${key}`) ?? 'null');
}

async function write(key, value) {
  if (!db) {
    localStorage.setItem(`${LEGACY_KEY}:${key}`, JSON.stringify(value));
    return;
  }
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error); // out of space can end the transaction with only this event
  });
}

/** What localStorage has under a key. Anything unreadable there counts as nothing. */
function readLocal(key) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/**
 * Opens the database. Throws if it cannot be opened in a browser that already keeps data in
 * it: falling back to localStorage would show an empty app, as if everything were lost.
 */
export async function initStorage() {
  try {
    db = await openDatabase();
  } catch (error) {
    db = null; // e.g. some private browsing modes
    if (readLocal(IN_DB_KEY)) throw error;
    return;
  }
  try {
    localStorage.setItem(IN_DB_KEY, 'true');
  } catch { /* only a mark */ }
}

/**
 * Raw stored state (not yet migrated), or null if there is none. Throws if it cannot be
 * read: that is not the same as empty, and saving on top would delete what is there.
 */
export const loadRawState = async () =>
  (await read('state')) ?? readLocal(`${LEGACY_KEY}:state`) ?? readLocal(LEGACY_KEY);

export const loadMeta = async () => (await read('meta')) ?? { lastBackup: 0 };
export const saveMeta = (meta) => write('meta', meta);
/** Saves the state now, for when something must be on disk before going on. */
export const saveStateNow = (state) => write('state', state);

/** Saves the state shortly after the last change, so quick edits become one write. */
export function createDebouncedSaver(getState, onError, delayMs = 150) {
  let timer;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(() => write('state', getState()).catch(onError), delayMs);
  };
}

/** Asks the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage() {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
