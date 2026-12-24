import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usernameToEmail, cloudConfigured, signUp, signIn, CloudError } from '../js/cloud/cloud.js';
import { normalizeUsername } from '../js/cloud/credentials.js';
import { deriveSecrets, deriveOldKey, encryptState, decryptState } from '../js/cloud/secrets.js';

const sample = {
  people: { lucia: { name: 'Lucía', createdAt: 1 } },
  tickets: { t1: { game: 'nacional', number: '22106', price: 20 } },
  photos: {},
  groups: {},
};
const config = { url: 'https://fake.supabase.co', key: 'sb_publishable_test' };

test('usernames are cleaned: lower case, no accents, spaces become dots', () => {
  assert.equal(normalizeUsername('  Lucía García '), 'lucia.garcia');
  assert.equal(normalizeUsername('PEPE_77'), 'pepe_77');
  assert.equal(normalizeUsername('ab'), null); // too short
  assert.equal(normalizeUsername('a'.repeat(31)), null); // too long
  assert.equal(normalizeUsername('pepe@mail.com'), null);
  assert.equal(normalizeUsername('.pepe'), null);
  assert.equal(normalizeUsername(''), null);
});

test('the username becomes an address on a reserved domain that never gets mail', () => {
  assert.equal(usernameToEmail('lucia.garcia'), 'lucia.garcia@usuarios.mis-loterias.example');
});

test('a copy can be read back with the same username and password, and not otherwise', async () => {
  const deriveKey = async (...user) => (await deriveSecrets(...user)).key;
  const key = await deriveKey('lucia', 'contraseña-larga');
  const sealed = await encryptState(sample, key);
  assert.ok(!sealed.includes('Lucía') && !sealed.includes('22106'), 'the stored text gives nothing away');
  const back = await decryptState(sealed, await deriveKey('lucia', 'contraseña-larga'));
  assert.deepEqual(back.tickets, sample.tickets);
  await assert.rejects(decryptState(sealed, await deriveKey('lucia', 'otra-contraseña')));
  // Same password, another user: another key.
  await assert.rejects(decryptState(sealed, await deriveKey('carmen', 'contraseña-larga')));
});

test('what is sent to sign in is neither the password nor of any use to read the copy', async () => {
  const { key, login } = await deriveSecrets('lucia', 'contraseña-larga');
  assert.ok(!login.includes('contraseña'));
  assert.equal(login, (await deriveSecrets('lucia', 'contraseña-larga')).login, 'always the same for the same user');
  assert.notEqual(login, (await deriveSecrets('carmen', 'contraseña-larga')).login);
  assert.ok(login.length <= 72, 'Supabase takes up to 72 characters');
  const sealed = await encryptState(sample, key);
  const raw = Uint8Array.from(atob(login.slice(4)), (c) => c.charCodeAt(0));
  const asKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  await assert.rejects(decryptState(sealed, asKey));
  await assert.rejects(decryptState(sealed, await deriveOldKey('lucia', 'contraseña-larga')));
  assert.equal(key.extractable, false);
});

test('two copies of the same data look different (fresh random IV each time)', async () => {
  const { key } = await deriveSecrets('lucia', 'contraseña-larga');
  assert.notEqual(await encryptState(sample, key), await encryptState(sample, key));
});

test('the cloud copy is off until the project is configured', () => {
  assert.equal(cloudConfigured({ url: '', key: '' }), false);
  assert.equal(cloudConfigured(config), true);
});

/** Replaces fetch for one call and records what was sent. */
function fakeFetch(status, body) {
  const sent = [];
  globalThis.fetch = async (url, options) => {
    sent.push({ url, ...options, body: JSON.parse(options.body ?? 'null') });
    return new Response(body === undefined ? '' : JSON.stringify(body), { status });
  };
  return sent;
}

test('signing up sends the made-up address and keeps the session', async () => {
  const sent = fakeFetch(200, { access_token: 'a', refresh_token: 'r', expires_in: 3600, user: { id: 'u1' } });
  const session = await signUp('lucia', 'contraseña-larga', { config });
  assert.equal(sent[0].url, 'https://fake.supabase.co/auth/v1/signup');
  assert.equal(sent[0].body.email, 'lucia@usuarios.mis-loterias.example');
  assert.equal(sent[0].headers.apikey, config.key);
  assert.deepEqual({ ...session, expiresAt: 0 }, { userId: 'u1', access: 'a', refresh: 'r', expiresAt: 0 });
});

test('a taken username, a wrong password and no connection are told apart', async () => {
  fakeFetch(422, { code: 'user_already_exists' });
  await assert.rejects(
    signUp('lucia', 'contraseña-larga', { config }),
    (e) => e instanceof CloudError && e.reason === 'taken',
  );
  fakeFetch(400, { error_code: 'invalid_credentials' });
  await assert.rejects(signIn('lucia', 'mala-contraseña', { config }), (e) => e.reason === 'wrong');
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(signIn('lucia', 'contraseña-larga', { config }), (e) => e.reason === 'offline');
});

test('signing up without getting a session (email confirmation on) is reported', async () => {
  fakeFetch(200, { id: 'u1', email: 'lucia@usuarios.mis-loterias.example' });
  await assert.rejects(signUp('lucia', 'contraseña-larga', { config }), (e) => e.reason === 'confirm');
});

test("other server errors keep Supabase's own reason, to find the cause", async () => {
  fakeFetch(400, { code: 400, error_code: 'email_address_invalid', msg: 'Email address is invalid' });
  await assert.rejects(
    signUp('lucia', 'contraseña-larga', { config }),
    (e) => e.reason === 'server' && e.detail === '400 · email_address_invalid · Email address is invalid',
  );
});

test('the "not a robot" answer goes to Supabase, and a refused one is explained', async () => {
  const ok = { access_token: 'a', refresh_token: 'r', expires_in: 3600 };
  let sent = fakeFetch(200, ok);
  await signUp('lucia', 'contraseña-larga', { config, captchaToken: 'token-1' });
  assert.deepEqual(sent[0].body.gotrue_meta_security, { captcha_token: 'token-1' });
  sent = fakeFetch(200, ok);
  await signIn('lucia', 'contraseña-larga', { config, captchaToken: 'token-2' });
  assert.deepEqual(sent[0].body.gotrue_meta_security, { captcha_token: 'token-2' });
  sent = fakeFetch(200, ok);
  await signIn('lucia', 'contraseña-larga', { config });
  assert.equal(sent[0].body.gotrue_meta_security, undefined, 'nothing extra without a check');
  const refused = { code: 400, error_code: 'captcha_failed', msg: 'captcha protection: request disallowed' };
  fakeFetch(400, refused);
  await assert.rejects(
    signIn('lucia', 'contraseña-larga', { config, captchaToken: 'old' }),
    (e) => e.reason === 'captcha',
  );
  fakeFetch(400, refused);
  await assert.rejects(
    signUp('lucia', 'contraseña-larga', { config, captchaToken: 'old' }),
    (e) => e.reason === 'captcha',
  );
});
