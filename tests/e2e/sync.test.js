// The same data on several phones (through a pretend Supabase) and in several tabs.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrateState } from '../../js/core/migrate.js';
import { usernameToEmail } from '../../js/cloud/cloud.js';
import { deriveSecrets, deriveOldKey, encryptState, decryptState } from '../../js/cloud/secrets.js';
import {
  launch,
  sample,
  fakeSupabase,
  addPerson,
  rename,
  people,
  account,
  signOut,
  savedState,
  closeDialogs,
  go,
} from './helpers.js';

let app;
before(async () => {
  app = await launch();
});
after(() => app.close());

const uploaded = (page) =>
  page.waitForFunction(() => document.querySelector('#cloudBody').textContent.includes('Última copia'));
/** Waits for the upload a few seconds after a change. */
const nextUpload = (supabase, page, was = [...supabase.rows.values()][0].updated_at) =>
  page.waitForTimeout(4300).then(async () => {
    while ([...supabase.rows.values()][0].updated_at === was) await page.waitForTimeout(100);
  });
/** Reopens the app, as people do. */
async function reopen(page) {
  await page.reload();
  await page.waitForTimeout(700);
  await closeDialogs(page);
}

describe('sync', { concurrency: 4 }, () => {
  test('two phones with the same user keep what both of them add and delete', async () => {
    const supabase = fakeSupabase();
    const a = await app.phone({ supabase, state: sample() });
    await account(a, 'signUp');
    await uploaded(a);
    const b = await app.phone({ supabase });
    await account(b, 'signIn');
    assert.deepEqual(await people(b), ['Ana']);

    await addPerson(a, 'Desde A');
    await nextUpload(supabase, a);
    // B has not seen A's change, and makes two of its own.
    await addPerson(b, 'Desde B');
    await go(b, 'tickets');
    await b.click('[data-view=euro]');
    await b.click('#vEdit');
    await b.click('#eDel');
    await b.click('#askYes');
    await nextUpload(supabase, b);
    assert.deepEqual(await people(b), ['Ana', 'Desde A', 'Desde B']);

    await reopen(a);
    assert.deepEqual(await people(a), ['Ana', 'Desde A', 'Desde B']);
    assert.equal(await a.locator('[data-view=euro]').count(), 0, 'deleted on B, gone from A');
    const c = await app.phone({ supabase });
    await account(c, 'signIn');
    assert.deepEqual(await people(c), ['Ana', 'Desde A', 'Desde B']);
    assert.deepEqual([...a.problems, ...b.problems, ...c.problems], []);
  });

  test('what was changed while signed out is not undone by signing in again', async () => {
    const page = await app.phone({ state: sample() });
    await account(page, 'signUp');
    await uploaded(page);
    await signOut(page);
    await rename(page, 'Ana', 'Ana María');
    await account(page, 'signIn');
    assert.deepEqual(await people(page), ['Ana María']);
  });

  test('signing out on one phone leaves the other one signed in', async () => {
    const supabase = fakeSupabase();
    const a = await app.phone({ supabase });
    await account(a, 'signUp');
    const b = await app.phone({ supabase });
    await account(b, 'signIn');
    await signOut(b);
    await addPerson(a, 'Sigue aquí');
    await nextUpload(supabase, a);
    assert.match(await a.textContent('#cloudBody'), /Activada/);
  });

  test('the password dialog does not take the cursor away once someone is typing', async () => {
    const page = await app.phone();
    await go(page, 'more');
    await page.evaluate(() => {
      document.querySelector('#cloudBody [data-cloud=signUp]').click();
      document.querySelector('#accPass').focus();
    });
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'accPass');
  });

  test('the password never leaves the phone', async () => {
    const supabase = fakeSupabase();
    const page = await app.phone({ supabase });
    await account(page, 'signUp', 'lucia', 'gato-tejado-lunes');
    await signOut(page);
    await account(page, 'signIn', 'lucia', 'gato-tejado-lunes');
    assert.equal(supabase.passwordsSeen.length, 2);
    assert.ok(supabase.passwordsSeen.every((seen) => !seen.includes('gato')));
  });

  test('an account from before is moved to the new encryption by signing in', async () => {
    const supabase = fakeSupabase();
    const [user, password] = ['lucia', 'gato-tejado-lunes'];
    const email = usernameToEmail(user);
    const oldCopy = await encryptState(migrateState(sample()), await deriveOldKey(user, password));
    supabase.users.set(email, password);
    supabase.rows.set(email, { user_id: email, data: oldCopy, updated_at: 'antes' });

    const page = await app.phone({ supabase });
    await account(page, 'signIn', user, password);
    assert.deepEqual(await people(page), ['Ana']);
    const { key, login } = await deriveSecrets(user, password);
    assert.equal(supabase.users.get(email), login, 'Supabase no longer has the password');
    assert.ok((await decryptState(supabase.rows.get(email).data, key)).people.ana);
    assert.equal(await page.locator('#cloudBody [data-cloud=signIn]').count(), 0, 'nothing left to improve');

    // Stopped halfway: the new password is in place but the copy is still under the old key.
    supabase.rows.set(email, { user_id: email, data: oldCopy, updated_at: 'a medias' });
    const other = await app.phone({ supabase });
    await account(other, 'signIn', user, password);
    assert.deepEqual(await people(other), ['Ana']);
  });

  test('«Mejorar la seguridad» moves someone already signed in, also in the other tab', async () => {
    const supabase = fakeSupabase();
    const [user, password] = ['lucia', 'gato-tejado-lunes'];
    const email = usernameToEmail(user);
    const one = await app.phone({ supabase, state: sample() });
    await account(one, 'signUp', user, password);
    // As it was left by the previous version of the app.
    supabase.users.set(email, password);
    supabase.rows.set(email, {
      user_id: email,
      data: await encryptState(migrateState(sample()), await deriveOldKey(user, password)),
      updated_at: 'antes',
    });
    await one.evaluate(
      async ([name, word]) => {
        const { loadMeta, saveMeta } = await import('/js/core/storage.js');
        const { deriveOldKey: oldKey } = await import('/js/cloud/secrets.js');
        const meta = await loadMeta();
        await saveMeta({
          ...meta,
          cloud: {
            ...meta.cloud,
            scheme: undefined,
            since: undefined,
            version: 'antes',
            key: await oldKey(name, word),
          },
        });
      },
      [user, password],
    );
    await reopen(one);
    const two = await app.openTab(one.context());

    await account(one, 'signIn', user, password);
    await one.waitForFunction(() => !document.querySelector('#cloudBody [data-cloud=signIn]'));
    await two.waitForFunction(() => !document.querySelector('#cloudBody [data-cloud=signIn]'));
    await addPerson(two, 'Luis');
    await nextUpload(supabase, two);
    const { key, login } = await deriveSecrets(user, password);
    assert.equal(supabase.users.get(email), login);
    const copy = await decryptState(supabase.rows.get(email).data, key);
    assert.deepEqual(
      Object.values(copy.people)
        .map((p) => p.name)
        .sort(),
      ['Ana', 'Luis'],
    );
  });

  test('a phone still on the old encryption asks to sign in again and overwrites nothing', async () => {
    const supabase = fakeSupabase();
    const a = await app.phone({ supabase, state: sample() });
    await account(a, 'signUp');
    await uploaded(a);
    const email = usernameToEmail('lucia');
    // Another phone encrypts the copy with a key this one does not have.
    const foreign = {
      user_id: email,
      data: await encryptState(migrateState(sample()), await deriveOldKey('lucia', 'x')),
      updated_at: 'otra',
    };
    supabase.rows.set(email, foreign);
    await addPerson(a, 'Luis');
    await a.waitForFunction(() => document.querySelector('#cloudBody').textContent.includes('En pausa'));
    assert.equal(supabase.rows.get(email), foreign);
    assert.deepEqual(await people(a), ['Ana', 'Luis']);
  });

  test('two tabs open at once show and keep what each one saves', async () => {
    const one = await app.phone({ state: sample() });
    const two = await app.openTab(one.context());
    await addPerson(one, 'Pestaña 1');
    await two.waitForFunction(() => document.querySelector('#plist').textContent.includes('Pestaña 1'));
    await Promise.all([addPerson(one, 'A la vez 1'), addPerson(two, 'A la vez 2')]);
    await one.waitForTimeout(800);
    const all = ['A la vez 1', 'A la vez 2', 'Ana', 'Pestaña 1'];
    assert.deepEqual(await people(one), all);
    assert.deepEqual(await people(two), all);
    assert.deepEqual(
      Object.values((await savedState(one)).people)
        .map((p) => p.name)
        .sort(),
      all,
    );
  });

  test('restoring an old backup keeps later changes and brings back what was deleted', async () => {
    const page = await app.phone({ state: sample() });
    await rename(page, 'Ana', 'Ana María');
    await go(page, 'tickets');
    await page.click('[data-view=euro]');
    await page.click('#vEdit');
    await page.click('#eDel');
    await page.click('#askYes');
    const backup = JSON.stringify({ app: 'loteria-navidad', version: 2, ...sample() });
    await page.setInputFiles('#bkIn', {
      name: 'copia.json',
      mimeType: 'application/json',
      buffer: Buffer.from(backup),
    });
    await page.waitForSelector('#dAsk[open]');
    await page.click('#askYes');
    await page.waitForSelector('[data-view=euro]');
    assert.deepEqual(await people(page), ['Ana María']);
  });
});
