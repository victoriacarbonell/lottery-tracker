/**
 * Automatic copy in the cloud, with a username and a password (no email).
 *
 * - Sign-in uses Supabase Auth. The username becomes a made-up address that is never written
 *   to (see usernameToEmail), so Supabase can tell taken usernames apart and slow down guessing.
 * - The data is encrypted in the browser with a key derived from the password, so the server
 *   only stores unreadable text. Supabase never sees that key: it only sees the password to
 *   sign in, as for any account.
 * - There is no email, so a forgotten password cannot be reset: the copy is lost.
 *
 * It is a backup, not live sync: each upload replaces the previous copy, and signing in on a
 * phone adds the copy to what that phone already has.
 */
import { CLOUD } from './config.js';

const APP_ID = 'loteria-navidad';
const EMAIL_DOMAIN = 'usuarios.mis-loterias.example'; // .example is reserved: it never receives mail
const ITERATIONS = 200_000;
export const MIN_PASSWORD = 8; // what older users may have: still accepted to sign in
export const MIN_NEW_PASSWORD = 10;

// The passwords tried first by anyone guessing (lower case, no accents).
const COMMON_PASSWORDS = new Set([
  '1234567890', '0123456789', '9876543210', '12345678910', '123456789a', 'a123456789',
  '1q2w3e4r5t', 'qwertyuiop', 'asdfghjkl', 'asdfghjklñ', 'zxcvbnm123', 'qwerty1234',
  'password', 'password1', 'password12', 'password123', 'contrasena', 'contrasena1',
  'contrasena123', 'micontrasena', 'iloveyou12', 'tequiero123', 'abcdefghij', 'abc1234567',
  'loteria123', 'loterias123', 'misloterias', 'navidad2026', 'elgordo123', 'barcelona1',
  'realmadrid', 'realmadrid1', 'futbol1234', 'princesa12', 'mariposa12', 'superman12',
]);

/**
 * Why a new password is too easy to guess, in words for the person, or null if it is fine.
 * Long enough, not a well-known one, not the username, not one repeated character or a run
 * of digits.
 */
export function weakPassword(password, username = '') {
  const text = String(password ?? '');
  if (text.length < MIN_NEW_PASSWORD) return `Debe tener al menos ${MIN_NEW_PASSWORD} caracteres.`;
  const plain = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (COMMON_PASSWORDS.has(plain)) return 'Es de las primeras que prueba quien intenta adivinarlas. Elige otra.';
  if (username && plain.includes(username.toLowerCase())) return 'No puede llevar dentro tu usuario.';
  if (/^(.)\1+$/.test(plain)) return 'No puede ser el mismo carácter repetido.';
  if (/^\d+$/.test(plain) && '01234567890123456789'.includes(plain)) return 'No puede ser una serie de números seguidos.';
  if (/^\d+$/.test(plain) && '98765432109876543210'.includes(plain)) return 'No puede ser una serie de números seguidos.';
  return null;
}

export const cloudConfigured = (config = CLOUD) => Boolean(config.url && config.key);

/**
 * Cleans a username: lower case, no accents, only letters, digits, dots, dashes and underscores.
 * @returns {string|null} null if it is too short, too long or has other characters.
 */
export function normalizeUsername(text) {
  const name = String(text ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '.');
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(name) ? name : null;
}

export const usernameToEmail = (username) => `${username}@${EMAIL_DOMAIN}`;

/** The key that encrypts the copy. The salt is the username, so equal passwords give different keys. */
export async function deriveKey(username, password) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(`mis-loterias:${username}`), iterations: ITERATIONS },
    material,
    { name: 'AES-GCM', length: 256 },
    false, // cannot be read back, only used
    ['encrypt', 'decrypt'],
  );
}

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function encryptState(state, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const json = JSON.stringify({ app: APP_ID, version: 2, createdAt: new Date().toISOString(), ...state });
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json)));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return toBase64(out);
}

/** The stored data as it was copied (not yet migrated). Throws if the key is wrong or the data was changed. */
export async function decryptState(text, key) {
  const bytes = fromBase64(text);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  const data = JSON.parse(new TextDecoder().decode(plain));
  if (data?.app !== APP_ID) throw new Error('Not a copy of this app');
  return data;
}

/** An error the app can explain: 'taken', 'wrong', 'signedOut', 'offline' or 'server'. */
export class CloudError extends Error {
  constructor(reason, detail = '') {
    super(`Cloud copy: ${reason} ${detail}`.trim());
    this.reason = reason;
    this.detail = String(detail);
  }
}

async function request(path, { method = 'GET', body, token, headers = {} } = {}, config = CLOUD) {
  let response;
  try {
    response = await fetch(`${config.url.replace(/\/$/, '')}${path}`, {
      method,
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${token ?? config.key}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new CloudError('offline');
  }
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { ok: response.ok, status: response.status, data };
}

/** "422 email_address_invalid: Unable to validate email address", from a Supabase error answer. */
const why = (r) => [r.status, r.data?.error_code ?? r.data?.code, r.data?.msg ?? r.data?.message ?? r.data?.error_description].filter(Boolean).join(' · ');

/** Session as the app keeps it. */
const toSession = (data) => ({
  userId: data.user?.id,
  access: data.access_token,
  refresh: data.refresh_token,
  expiresAt: (data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600)) * 1000,
});

/** The answer of the "not a robot" check, where Supabase looks for it. */
const withCaptcha = (body, captchaToken) => (captchaToken ? { ...body, gotrue_meta_security: { captcha_token: captchaToken } } : body);

/**
 * Creates the user and signs in. Throws CloudError('taken') if the username exists and
 * CloudError('captcha') if the "not a robot" check was not passed.
 */
export async function signUp(username, password, config = CLOUD, captchaToken = '') {
  const r = await request('/auth/v1/signup', { method: 'POST', body: withCaptcha({ email: usernameToEmail(username), password }, captchaToken) }, config);
  const code = r.data?.error_code ?? r.data?.code;
  if (code === 'captcha_failed') throw new CloudError('captcha');
  if (code === 'user_already_exists' || code === 'email_exists') throw new CloudError('taken');
  if (!r.ok) throw new CloudError('server', why(r));
  // With email confirmation on, Supabase answers without a session: the project is misconfigured.
  if (!r.data?.access_token) throw new CloudError('confirm');
  return toSession(r.data);
}

/** Signs in. Throws CloudError('wrong') for an unknown user or a wrong password. */
export async function signIn(username, password, config = CLOUD, captchaToken = '') {
  const r = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: withCaptcha({ email: usernameToEmail(username), password }, captchaToken) }, config);
  const code = r.data?.error_code ?? r.data?.code;
  if (code === 'captcha_failed') throw new CloudError('captcha');
  if (code === 'email_not_confirmed') throw new CloudError('confirm');
  if (r.status === 400 || r.status === 401) throw new CloudError('wrong');
  if (!r.ok) throw new CloudError('server', why(r));
  return toSession(r.data);
}

async function refreshSession(session, config) {
  const r = await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh } }, config);
  if (r.status === 400 || r.status === 401) throw new CloudError('signedOut');
  if (!r.ok) throw new CloudError('server', r.status);
  return toSession(r.data);
}

/**
 * Talks to Supabase for one signed-in person, renewing the session when it expires.
 * `onSession` is called with each renewed session so the app can keep it.
 */
export function createAccount(session, { onSession = () => {}, config = CLOUD } = {}) {
  let current = session;

  async function authed(path, options) {
    if (current.expiresAt - Date.now() < 60_000) {
      current = await refreshSession(current, config);
      onSession(current);
    }
    let r = await request(path, { ...options, token: current.access }, config);
    if (r.status === 401) {
      current = await refreshSession(current, config);
      onSession(current);
      r = await request(path, { ...options, token: current.access }, config);
    }
    if (r.status === 401) throw new CloudError('signedOut');
    if (!r.ok) throw new CloudError('server', why(r));
    return r.data;
  }

  return {
    get userId() {
      return current.userId;
    },
    /** Replaces the copy with this state. */
    async upload(state, key) {
      await authed('/rest/v1/lottery_backups?on_conflict=user_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: { user_id: current.userId, data: await encryptState(state, key), updated_at: new Date().toISOString() },
      });
    },
    /** The copy (not yet migrated), or null if there is none yet. */
    async download(key) {
      const rows = await authed('/rest/v1/lottery_backups?select=data', {});
      return rows?.[0]?.data ? decryptState(rows[0].data, key) : null;
    },
    /** Deletes the copy and the user. */
    async deleteAll() {
      await authed('/rest/v1/rpc/lottery_delete_account', { method: 'POST', body: {} });
    },
    /** Ends the session on this phone only: Supabase ends all of them unless told otherwise. */
    async signOut() {
      await request('/auth/v1/logout?scope=local', { method: 'POST', token: current.access }, config).catch(() => {});
    },
  };
}

const MAX_RETRY_MS = 15 * 60_000;

/**
 * Keeps the cloud copy up to date: uploads a few seconds after the last change,
 * and again when the connection comes back if an upload failed. While it keeps failing it
 * waits longer each time, so it does not use up the battery or the data plan.
 * @param {Object} deps
 * @param {() => object} deps.getState
 * @param {(result: { pending: boolean }) => void} deps.onUploaded  pending: something changed meanwhile.
 * @param {(error: CloudError) => void} deps.onFailed
 * @param {number} [deps.delayMs]
 */
export function createUploader({ getState, onUploaded, onFailed, delayMs = 4000 }) {
  let target = null; // { account, key }
  let timer = null;
  let pending = false;
  let running = null;
  let failures = 0;

  function wait(ms) {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  }

  async function run() {
    clearTimeout(timer);
    if (!target) return;
    if (running) return running;
    pending = false;
    const current = target;
    running = current.account
      .upload(getState(), current.key)
      .then(() => {
        failures = 0;
        if (current === target) onUploaded({ pending });
      })
      .catch((error) => {
        if (current !== target) return;
        pending = true;
        failures += 1;
        onFailed(error instanceof CloudError ? error : new CloudError('server'));
      })
      .finally(() => {
        running = null;
        if (!pending || !target || navigator.onLine === false) return;
        wait(failures ? Math.min(MAX_RETRY_MS, delayMs * 4 ** failures) : delayMs);
      });
    return running;
  }

  addEventListener('online', () => pending && run());

  return {
    /** Starts (or stops, with null) copying for this account and key. */
    use(account, key) {
      target = account && key ? { account, key } : null;
      if (!target) clearTimeout(timer);
    },
    get active() {
      return Boolean(target);
    },
    schedule() {
      if (!target) return;
      pending = true;
      wait(delayMs);
    },
    /** Uploads now; resolves when done, with everything up to this moment. */
    async now() {
      if (running) await running; // that one may have started before the last change
      pending = true;
      return run();
    },
  };
}
