/**
 * The secrets that come out of the password, and the encryption of the copy. Two unrelated
 * ones: one encrypts and never leaves the phone, the other is what Supabase gets as the
 * password. Knowing the second does not help to find the first, nor the password.
 */
import { serialize, deserialize } from '../core/model.js';

const ITERATIONS = 600_000;
const OLD_ITERATIONS = 200_000;

const bytesOf = (text) => new TextEncoder().encode(text);
const AES = { name: 'AES-GCM', length: 256 };

/** How the secrets are made. Accounts on an older scheme are moved to this one when they sign in. */
export const SCHEME = 2;

/**
 * The two secrets of a user. A slow derivation (PBKDF2) makes guessing the password costly;
 * HKDF then splits its result into two independent ones. The salt has the username, so equal
 * passwords give different secrets.
 * @returns {Promise<{ key: CryptoKey, login: string }>}  key encrypts the copy and stays on the
 *   phone; login is sent to Supabase as the password.
 */
export async function deriveSecrets(username, password) {
  const material = await crypto.subtle.importKey('raw', bytesOf(password), 'PBKDF2', false, ['deriveBits']);
  const master = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytesOf(`mis-loterias:v2:${username}`), iterations: ITERATIONS },
    material,
    256,
  );
  const root = await crypto.subtle.importKey('raw', master, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const branch = (use) => ({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new Uint8Array(),
    info: bytesOf(`mis-loterias:${use}`),
  });
  const key = await crypto.subtle.deriveKey(branch('encrypt'), root, AES, false, ['encrypt', 'decrypt']); // false: cannot be read back
  const login = new Uint8Array(await crypto.subtle.deriveBits(branch('login'), root, 256));
  // The prefix has one of each kind of character, in case the project asks passwords for them.
  return { key, login: `Ml2!${toBase64(login)}` };
}

/** The key of accounts made before deriveSecrets, whose password went to Supabase as it was typed. */
export async function deriveOldKey(username, password) {
  const material = await crypto.subtle.importKey('raw', bytesOf(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytesOf(`mis-loterias:${username}`), iterations: OLD_ITERATIONS },
    material,
    AES,
    false,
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
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytesOf(serialize(state))));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return toBase64(out);
}

/** The stored data as it was copied (not yet migrated). Throws if the key is wrong or the data was changed. */
export async function decryptState(text, key) {
  const bytes = fromBase64(text);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  return deserialize(new TextDecoder().decode(plain));
}
