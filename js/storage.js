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
  });
}

export async function initStorage() {
  try {
    db = await openDatabase();
  } catch {
    db = null; // e.g. some private browsing modes
  }
}

/** Raw stored state (not yet migrated), or null if there is none. */
export async function loadRawState() {
  const stored = await read('state').catch(() => null);
  if (stored) return stored;
  try {
    return JSON.parse(localStorage.getItem(LEGACY_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export const loadMeta = async () => (await read('meta').catch(() => null)) ?? { lastBackup: 0 };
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
