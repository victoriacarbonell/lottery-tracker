/** What a username and a password have to be like. */

export const MIN_PASSWORD = 8; // what older users may have: still accepted to sign in
export const MIN_NEW_PASSWORD = 10;

// The passwords tried first by anyone guessing (lower case, no accents).
const COMMON_PASSWORDS = new Set([
  '1234567890',
  '0123456789',
  '9876543210',
  '12345678910',
  '123456789a',
  'a123456789',
  '1q2w3e4r5t',
  'qwertyuiop',
  'asdfghjkl',
  'asdfghjklñ',
  'zxcvbnm123',
  'qwerty1234',
  'password',
  'password1',
  'password12',
  'password123',
  'contrasena',
  'contrasena1',
  'contrasena123',
  'micontrasena',
  'iloveyou12',
  'tequiero123',
  'abcdefghij',
  'abc1234567',
  'loteria123',
  'loterias123',
  'misloterias',
  'navidad2026',
  'elgordo123',
  'barcelona1',
  'realmadrid',
  'realmadrid1',
  'futbol1234',
  'princesa12',
  'mariposa12',
  'superman12',
]);

/** Lower case and without accents. */
const plain = (value) =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const isRunOfDigits = (value) =>
  /^\d+$/.test(value) && ['01234567890123456789', '98765432109876543210'].some((run) => run.includes(value));

/**
 * What makes a password too easy to guess, with the words for the person.
 * @type {[isWeak: (password: string, username: string) => boolean, why: string][]}
 */
const WEAK = [
  [(p) => COMMON_PASSWORDS.has(p), 'Es de las primeras que prueba quien intenta adivinarlas. Elige otra.'],
  [(p, username) => username !== '' && p.includes(username.toLowerCase()), 'No puede llevar dentro tu usuario.'],
  [(p) => /^(.)\1+$/.test(p), 'No puede ser el mismo carácter repetido.'],
  [isRunOfDigits, 'No puede ser una serie de números seguidos.'],
];

/** Why a new password is too easy to guess, in words for the person, or null if it is fine. */
export function weakPassword(password, username = '') {
  if (String(password ?? '').length < MIN_NEW_PASSWORD) return `Debe tener al menos ${MIN_NEW_PASSWORD} caracteres.`;
  return WEAK.find(([isWeak]) => isWeak(plain(password), username))?.[1] ?? null;
}

/**
 * Cleans a username: lower case, no accents, only letters, digits, dots, dashes and underscores.
 * @returns {string|null} null if it is too short, too long or has other characters.
 */
export function normalizeUsername(value) {
  const name = plain(value).trim().replace(/\s+/g, '.');
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(name) ? name : null;
}
