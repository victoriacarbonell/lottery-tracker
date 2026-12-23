/**
 * The user and the automatic copy in the cloud: signing up, in and out, keeping the copy up
 * to date, the card in Mi cuenta and the reminder to create a user.
 */
import { $, plural } from './utils.js';
import { state, meta, setMeta, redraw, showState, saveNow, mergeRaw } from './store.js';
import { loadMeta } from './storage.js';
import { CLOUD } from './config.js';
import { cloudConfigured, SCHEME, deriveSecrets, deriveOldKey, signUp, signIn, createAccount, createUploader } from './cloud.js';
import { askAccount } from './account-dialog.js';
import { toast, confirmDialog } from './dialogs.js';
import * as views from './views.js';

// meta.cloud = { username, since, scheme, session, key, version, lastSync, pending, signedOut } while it is on.
// `since` is when the person signed in. The key is a CryptoKey kept in IndexedDB, so the password is never stored.
export let cloudFailing = false;
let account = null;

export const cloud = createUploader({
  getState: () => state,
  onUploaded: ({ pending }) => {
    cloudFailing = false;
    // An automatic copy counts as a backup: no need to remind about saving one by hand.
    setMeta({ lastBackup: Date.now(), cloud: { ...meta.cloud, lastSync: Date.now(), pending } });
    redraw();
  },
  onFailed: (error) => {
    if (error.reason === 'signedOut' || error.reason === 'key') {
      cloud.use(null);
      setMeta({ cloud: { ...meta.cloud, signedOut: true } });
    } else {
      cloudFailing = true;
    }
    redraw();
  },
});

export const cloudOn = () => Boolean(cloudConfigured() && meta.cloud?.username && !meta.cloud.signedOut && meta.cloud.key instanceof CryptoKey);

/** Changes some of what is kept about the user, if there is one. */
const setCloud = (changes) => (meta.cloud ? setMeta({ cloud: { ...meta.cloud, ...changes } }) : undefined);

/** Starts copying for the stored account (after opening the app, signing up or signing in). */
export function connectAccount() {
  account = createAccount(meta.cloud.session, {
    onSession: (session) => setCloud({ session }),
    latestSession: async () => (await loadMeta()).cloud?.session,
    getVersion: () => meta.cloud?.version,
    onVersion: (version) => setCloud({ version }),
    onRemote: async (raw) => {
      showState(mergeRaw(state, raw));
      await saveNow();
    },
  });
  cloud.use(account, meta.cloud.key);
}

/** Uploads a few seconds after the last change. The pending mark survives closing the app. */
export function scheduleCloud() {
  if (!cloud.active) return;
  if (!meta.cloud.pending) setCloud({ pending: true });
  cloud.schedule();
}

/** Another tab may have signed in (maybe again, with a new key) or out: do the same here. */
export function followMeta(before) {
  if (!cloudOn()) disconnect();
  else if (!cloud.active || before.cloud?.since !== meta.cloud.since) connectAccount();
  redraw();
}

function disconnect() {
  cloud.use(null);
  account = null;
  cloudFailing = false;
}

export const openAccountDialog = (mode, username = '') => askAccount({
  mode,
  username,
  sameUser: Boolean(meta.cloud?.username),
  onSubmit: (chosen, ...user) => (chosen === 'signUp' ? startSignUp(...user) : startSignIn(...user)),
});

async function startSignUp(username, password, nextCaptcha) {
  const { key, login } = await deriveSecrets(username, password);
  const session = await signUp(username, login, CLOUD, await nextCaptcha());
  await setMeta({ cloud: { username, since: Date.now(), scheme: SCHEME, session, key, lastSync: 0, pending: true } });
  connectAccount();
  await cloud.now();
  redraw();
  toast(cloudFailing ? 'Activada: la copia se subirá cuando haya conexión' : 'Copia automática activada ✔');
}

/**
 * Signs in. Accounts from before deriveSecrets still have the password itself in Supabase and
 * their copy under the old key: they get in the old way and are moved to the new one. If the
 * move stops halfway, either key may be the good one, so both are always tried.
 * The cost: a mistyped password is also tried in the old way, so Supabase gets that typo. Once
 * no old accounts are left, the second attempt should go.
 */
async function startSignIn(username, password, nextCaptcha) {
  const { key, login } = await deriveSecrets(username, password);
  let old = false;
  let session;
  try {
    session = await signIn(username, login, CLOUD, await nextCaptcha());
  } catch (error) {
    if (error.reason !== 'wrong') throw error;
    session = await signIn(username, password, CLOUD, await nextCaptcha());
    old = true;
  }
  const visit = createAccount(session);
  const found = await visit.download(key).catch(async (error) => {
    if (error.reason !== 'key') throw error;
    return visit.download(await deriveOldKey(username, password));
  });
  await setMeta({ cloud: { username, since: Date.now(), scheme: old ? SCHEME - 1 : SCHEME, session, key, lastSync: meta.cloud?.lastSync ?? 0, pending: true } });
  connectAccount();
  if (found) {
    showState(mergeRaw(state, found.data));
    await saveNow();
    await setCloud({ version: found.version });
  }
  await cloud.now(); // from here on the copy is under the new key
  if (old && !cloudFailing && cloudOn()) {
    // If it cannot be done now, Mi cuenta offers it again.
    await account.changePassword(login, password).then(() => setCloud({ scheme: SCHEME }), () => {});
  }
  redraw();
  const tickets = Object.keys(state.tickets).length;
  toast(found ? `Todo junto y al día: ${tickets} ${plural(tickets, 'boleto')} ✔` : 'Has entrado. Tus datos se guardarán solos ✔');
}

export async function signOutHere() {
  const ok = await confirmDialog(
    'Este móvil dejará de guardar en la nube. Tus datos siguen aquí y la copia de la nube no se borra: puedes volver a entrar cuando quieras. ¿Salir?',
    { confirmLabel: 'Salir' },
  );
  if (!ok) return;
  if (meta.cloud?.pending && cloud.active) await cloud.now(); // the last changes first
  await account?.signOut();
  disconnect();
  setMeta({ cloud: null });
  redraw();
  toast('Has salido. Tus datos siguen en este móvil');
}

export async function deleteAccount() {
  const ok = await confirmDialog(
    `Se borrará tu copia de la nube y el usuario «${meta.cloud.username}». Los datos de este móvil no cambian. ¿Borrar?`,
    { confirmLabel: 'Borrar', danger: true },
  );
  if (!ok) return;
  try {
    await account.deleteAll();
  } catch (e) {
    return toast(e.reason === 'offline' ? 'No hay conexión: prueba más tarde' : 'No se ha podido borrar: prueba más tarde');
  }
  disconnect();
  setMeta({ cloud: null });
  redraw();
  toast('Copia y usuario borrados');
}

export function renderCloud() {
  $('#cloudCard').hidden = !cloudConfigured();
  if (cloudConfigured()) $('#cloudBody').innerHTML = views.cloudView(meta.cloud, { on: cloudOn(), failing: cloudFailing });
}

function needsInvite() {
  return cloudConfigured() && !cloudOn() && !document.querySelector('dialog[open]');
}

export function showInvite() {
  if (!needsInvite()) return;
  const known = meta.cloud?.username;
  $('#invTitle').textContent = known ? 'Vuelve a entrar en tu usuario' : 'Guarda tus loterías en la nube';
  $('#invText').textContent = known
    ? `En este móvil has cerrado la sesión de «${known}», así que lo que cambies no se está guardando en la nube.`
    : 'Si pierdes el móvil, se rompe o borras la app, tus décimos, tu gente y tus fotos se pierden. Con un usuario y una contraseña se guarda todo solo y cifrado: solo tú lo puedes ver.';
  $('#invYes').textContent = known ? 'Entrar' : 'Crear usuario';
  $('#invOther').hidden = Boolean(known);
  const dialog = $('#dInvite');
  const go = (mode) => {
    dialog.close();
    openAccountDialog(mode, known ?? '');
  };
  $('#invYes').onclick = () => go(known ? 'signIn' : 'signUp');
  $('#invOther').onclick = () => go('signIn');
  $('#invNo').onclick = () => dialog.close();
  dialog.showModal();
  dialog.scrollTop = 0;
  $('#invYes').focus({ preventScroll: true });
}
