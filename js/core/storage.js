/**
 * On-device persistence with IndexedDB (falls back to localStorage).
 *
 * IndexedDB is used because ticket photos easily exceed localStorage's ~5 MB limit.
 * Everything is kept in one key-value store:
 *   - "state":    the whole AppState
 *   - "revision": how many times the state has been saved, to notice another tab's saves
 *   - "meta":     app bookkeeping, such as the date of the last backup
 *
 * The app can be open twice (in the browser and from its icon, say). Each tab tells the
 * others when it saves, and never saves over what it has not seen: it merges it first.
 */
const DB_NAME = 'loteria-navidad';
const STORE = 'kv';
const LEGACY_KEY = 'loteria-navidad-v1'; // localStorage key used by the first version
/** localStorage mark: this browser keeps its data in IndexedDB. */
const IN_DB_KEY = 'loteria-navidad-in-db';

let db = null;
let revision = 0; // the last save this tab has seen
let otherTabs = null;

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

/** What localStorage has under a key. Anything unreadable there counts as nothing. */
function readLocal(key) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
const localKey = (key) => `${LEGACY_KEY}:${key}`;
const writeLocal = (key, value) => localStorage.setItem(localKey(key), JSON.stringify(value));

async function read(key) {
  return db ? promisify(db.transaction(STORE).objectStore(STORE).get(key)) : readLocal(localKey(key));
}

/** Runs `work` with the store in one transaction; resolves once everything is on disk. */
function writeTransaction(work) {
  return /** @type {Promise<void>} */ (
    new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error); // out of space can end the transaction with only this event
      work(tx.objectStore(STORE));
    })
  );
}

/**
 * Opens the database. Throws if it cannot be opened in a browser that already keeps data in
 * it: falling back to localStorage would show an empty app, as if everything were lost.
 */
export async function initStorage() {
  if (typeof BroadcastChannel === 'function') otherTabs = new BroadcastChannel(DB_NAME);
  try {
    db = await openDatabase();
  } catch (error) {
    db = null; // e.g. some private browsing modes
    if (readLocal(IN_DB_KEY)) throw error;
    return;
  }
  try {
    localStorage.setItem(IN_DB_KEY, 'true');
  } catch {
    /* only a mark */
  }
}

/** Calls back with 'state' or 'meta' when another tab saves it. */
export function onOtherTabSaved(callback) {
  if (otherTabs) otherTabs.onmessage = (event) => callback(event.data);
}

/**
 * Raw stored state (not yet migrated), or null if there is none. Throws if it cannot be
 * read: that is not the same as empty, and saving on top would delete what is there.
 */
export async function loadRawState() {
  const [seen, stored] = await Promise.all([read('revision'), read('state')]);
  revision = seen ?? 0;
  return stored ?? readLocal(localKey('state')) ?? readLocal(LEGACY_KEY);
}

/**
 * Saves the state. If another tab saved since this one last looked, both are merged first,
 * in the same transaction, so nothing can slip in between.
 * @param {object} state
 * @param {(state: object, raw: object) => object} merge
 * @returns {Promise<object|null>} What was saved if it had to be merged, or null.
 */
export async function saveState(state, merge) {
  let merged = null;
  let next = 0;
  /** The value to save, given what is stored. */
  const settle = (seen, stored) => {
    next = seen + 1;
    if (seen !== revision && stored) merged = merge(state, stored);
    return merged ?? state;
  };

  if (db) {
    await writeTransaction((store) => {
      const seen = store.get('revision');
      seen.onsuccess = () => {
        const put = (stored) => {
          store.put(settle(seen.result ?? 0, stored), 'state');
          store.put(next, 'revision');
        };
        if ((seen.result ?? 0) === revision) return put(null);
        const stored = store.get('state');
        stored.onsuccess = () => put(stored.result);
      };
    });
  } else {
    writeLocal('state', settle(readLocal(localKey('revision')) ?? 0, readLocal(localKey('state'))));
    writeLocal('revision', next);
  }
  revision = next;
  otherTabs?.postMessage('state');
  return merged;
}

export const loadMeta = async () => (await read('meta')) ?? { lastBackup: 0 };

export async function saveMeta(meta) {
  if (db) await writeTransaction((store) => store.put(meta, 'meta'));
  else writeLocal('meta', meta);
  otherTabs?.postMessage('meta');
}

/** Asks the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage() {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
