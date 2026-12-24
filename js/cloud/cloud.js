/**
 * Automatic copy in the cloud, with a username and a password (no email).
 *
 * - Sign-in uses Supabase Auth. The username becomes a made-up address that is never written
 *   to (see usernameToEmail), so Supabase can tell taken usernames apart and slow down guessing.
 * - The data is encrypted in the browser, so the server only stores unreadable text (see
 *   secrets.js).
 * - There is no email, so a forgotten password cannot be reset: the copy is lost.
 *
 * Several phones can share a user. Before uploading, a phone checks whether the copy is still
 * the one it last saw; if another phone has changed it, it downloads it and merges it first
 * (see merge.js). The upload itself only goes through if nobody else uploaded in between.
 */
import { CLOUD } from '../config.js';
import { encryptState, decryptState } from './secrets.js';

const EMAIL_DOMAIN = 'usuarios.mis-loterias.example'; // .example is reserved: it never receives mail
const COPY = '/rest/v1/lottery_backups';

export const cloudConfigured = (config = CLOUD) => Boolean(config.url && config.key);

export const usernameToEmail = (username) => `${username}@${EMAIL_DOMAIN}`;

/** An error the app can explain: 'taken', 'wrong', 'signedOut', 'key', 'captcha', 'confirm', 'offline' or 'server'. */
export class CloudError extends Error {
  constructor(reason, detail = '') {
    super(`Cloud copy: ${reason} ${detail}`.trim());
    this.reason = reason;
    this.detail = String(detail);
  }
}

/* ---------- requests ---------- */

/** JSON if it is, or the text itself. */
function parseBody(text) {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: object, token?: string, headers?: Object<string, string> }} given
 * @param {{ url: string, key: string }} config
 */
async function request(path, { method = 'GET', body, token, headers = {} }, config) {
  /** @type {{ method: string, headers: Object<string, string>, body?: string }} */
  const options = {
    method,
    headers: { apikey: config.key, Authorization: `Bearer ${token ?? config.key}`, ...headers },
  };
  if (body) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  try {
    const response = await fetch(`${config.url.replace(/\/$/, '')}${path}`, options);
    return { ok: response.ok, status: response.status, data: parseBody(await response.text()) };
  } catch {
    throw new CloudError('offline');
  }
}

/** The error code of an answer: Supabase Auth and its database name it differently. */
const codeOf = (r) => r.data?.error_code ?? r.data?.code;

/** "422 email_address_invalid: Unable to validate email address", from a Supabase error answer. */
function why(r) {
  const { msg, message, error_description: description } = r.data ?? {};
  return [r.status, codeOf(r), msg ?? message ?? description].filter(Boolean).join(' · ');
}

/* ---------- signing up and in ---------- */

/** What Supabase says no to, and how the app calls it. */
const AUTH_ERRORS = {
  captcha_failed: 'captcha',
  user_already_exists: 'taken',
  email_exists: 'taken',
  email_not_confirmed: 'confirm',
};

/** Session as the app keeps it. */
const toSession = (data) => ({
  userId: data.user?.id,
  access: data.access_token,
  refresh: data.refresh_token,
  expiresAt: (data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600)) * 1000,
});

/**
 * Sends the username and password, with the answer of the "not a robot" check where Supabase looks for it.
 * @param {string} path
 * @param {string} username
 * @param {string} password
 * @param {{ config?: { url: string, key: string }, captchaToken?: string }} options
 */
async function authenticate(path, username, password, { config = CLOUD, captchaToken = '' }) {
  /** @type {{ email: string, password: string, gotrue_meta_security?: { captcha_token: string } }} */
  const body = { email: usernameToEmail(username), password };
  if (captchaToken) body.gotrue_meta_security = { captcha_token: captchaToken };
  const r = await request(path, { method: 'POST', body }, config);
  const known = AUTH_ERRORS[codeOf(r)];
  if (known) throw new CloudError(known);
  return r;
}

/**
 * Creates the user and signs in. Throws CloudError('taken') if the username exists and
 * CloudError('captcha') if the "not a robot" check was not passed.
 * @param {{ config?: { url: string, key: string }, captchaToken?: string }} [options]
 */
export async function signUp(username, password, options = {}) {
  const r = await authenticate('/auth/v1/signup', username, password, options);
  if (!r.ok) throw new CloudError('server', why(r));
  // With email confirmation on, Supabase answers without a session: the project is misconfigured.
  if (!r.data?.access_token) throw new CloudError('confirm');
  return toSession(r.data);
}

/** Signs in. Throws CloudError('wrong') for an unknown user or a wrong password. */
export async function signIn(username, password, options = {}) {
  const r = await authenticate('/auth/v1/token?grant_type=password', username, password, options);
  if (r.status === 400 || r.status === 401) throw new CloudError('wrong');
  if (!r.ok) throw new CloudError('server', why(r));
  return toSession(r.data);
}

async function refreshSession(session, config) {
  const r = await request(
    '/auth/v1/token?grant_type=refresh_token',
    { method: 'POST', body: { refresh_token: session.refresh } },
    config,
  );
  if (r.status === 400 || r.status === 401) throw new CloudError('signedOut');
  if (!r.ok) throw new CloudError('server', why(r));
  return toSession(r.data);
}

/* ---------- the account ---------- */

/**
 * Talks to Supabase for one signed-in person, renewing the session when it expires.
 * The version of a copy is its updated_at, exactly as the server writes it.
 */
export class Account {
  #session;
  #config;
  #hooks;

  /**
   * @param {object} session
   * @param {Object} [hooks]
   * @param {(session: object) => any} [hooks.onSession]  Keeps a renewed session.
   * @param {() => Promise<object|undefined>} [hooks.latestSession]  The one kept, maybe renewed by another tab.
   * @param {() => string|undefined} [hooks.getVersion]  The version this phone last saw.
   * @param {(version: string) => any} [hooks.onVersion]  Keeps it.
   * @param {(raw: object) => any} [hooks.onRemote]  Merges another phone's copy (not yet migrated) and saves it.
   */
  constructor(session, hooks = {}, config = CLOUD) {
    this.#session = session;
    this.#hooks = hooks;
    this.#config = config;
  }

  async #renew() {
    // Each refresh token works once: if another tab has already used it, take what it got.
    const kept = await this.#hooks.latestSession?.();
    if (kept?.userId === this.#session.userId && kept.expiresAt > this.#session.expiresAt) {
      this.#session = kept;
      return;
    }
    this.#session = await refreshSession(this.#session, this.#config);
    await this.#hooks.onSession?.(this.#session);
  }

  /** @param {number[]} [accept]  Error statuses the caller deals with itself. */
  async #request(path, options = {}, accept = []) {
    const send = () => request(path, { ...options, token: this.#session.access }, this.#config);
    if (this.#session.expiresAt - Date.now() < 60_000) await this.#renew();
    let r = await send();
    if (r.status === 401) {
      await this.#renew();
      r = await send();
    }
    if (r.status === 401) throw new CloudError('signedOut');
    if (!r.ok && !accept.includes(r.status)) throw new CloudError('server', why(r));
    return r;
  }

  async #row(columns) {
    const { data } = await this.#request(`${COPY}?select=${columns}`);
    return data?.[0];
  }

  /** The copy (not yet migrated) and its version, or null if there is none yet. */
  async download(key) {
    const row = await this.#row('data,updated_at');
    if (!row?.data) return null;
    try {
      return { data: await decryptState(row.data, key), version: row.updated_at };
    } catch {
      throw new CloudError('key'); // for example, encrypted again from another phone
    }
  }

  /** Brings what another phone uploaded, if anything. Resolves to the version of the copy, or null. */
  async pull(key) {
    const row = await this.#row('updated_at');
    if (!row) return null;
    if (row.updated_at === this.#hooks.getVersion?.()) return row.updated_at;
    const copy = await this.download(key);
    if (!copy) return null;
    await this.#hooks.onRemote?.(copy.data); // saved before saying that this version has been seen
    await this.#hooks.onVersion?.(copy.version);
    return copy.version;
  }

  /** Uploads over `version` (or for the first time). Resolves to the new version, or null if someone was faster. */
  async #push(state, key, version) {
    const { userId } = this.#session;
    const options = {
      method: version ? 'PATCH' : 'POST',
      headers: { Prefer: 'return=representation' },
      body: { user_id: userId, data: await encryptState(state, key), updated_at: new Date().toISOString() },
    };
    const only = version ? `user_id=eq.${userId}&updated_at=eq.${encodeURIComponent(version)}&` : '';
    const r = await this.#request(`${COPY}?${only}select=updated_at`, options, version ? [] : [409]);
    return r.ok ? (r.data?.[0]?.updated_at ?? null) : null;
  }

  /** Merges what other phones uploaded and uploads the result. */
  async sync(getState, key) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const seen = await this.pull(key);
      const version = await this.#push(getState(), key, seen);
      if (version) {
        await this.#hooks.onVersion?.(version);
        return;
      }
    }
    throw new CloudError('server', 'busy');
  }

  /** Changes what Supabase takes as the password. The other phones have to sign in again. */
  async changePassword(login, currentPassword) {
    await this.#request('/auth/v1/user', {
      method: 'PUT',
      body: { password: login, current_password: currentPassword },
    });
  }

  /** Deletes the copy and the user. */
  async deleteAll() {
    await this.#request('/rest/v1/rpc/lottery_delete_account', { method: 'POST', body: {} });
  }

  /** Ends the session on this phone only: Supabase ends all of them unless told otherwise. */
  async signOut() {
    await request('/auth/v1/logout?scope=local', { method: 'POST', token: this.#session.access }, this.#config).catch(
      () => {},
    );
  }
}
