// When the cloud copy is uploaded: nothing changed is ever left behind, and failures wait.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.addEventListener ??= () => {};
const { Account, CloudError } = await import('../js/cloud/cloud.js');
const { Uploader } = await import('../js/cloud/uploader.js');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** An uploader over a fake account that takes `ms` to upload and records what it was given. */
function setUp({ ms = 20, fail = () => false, delayMs = 15 } = {}) {
  const app = { value: 1, uploads: [], uploaded: [], failed: [] };
  const uploader = new Uploader({
    getState: () => ({ value: app.value }),
    onUploaded: (result) => app.uploaded.push(result),
    onFailed: (error) => app.failed.push(error),
    delayMs,
  });
  uploader.use(
    {
      async sync(getState) {
        app.uploads.push(getState().value);
        await sleep(ms);
        if (fail()) throw new CloudError('server');
      },
    },
    {},
  );
  return { app, uploader };
}

test('a change made while uploading stays pending and is uploaded afterwards', async () => {
  const { app, uploader } = setUp();
  const first = uploader.now();
  await sleep(5);
  app.value = 2;
  uploader.schedule();
  await first;
  assert.deepEqual(app.uploaded, [{ pending: true }], 'the app is told there is more to upload');
  await sleep(80);
  assert.deepEqual(app.uploads, [1, 2]);
  assert.deepEqual(app.uploaded.at(-1), { pending: false });
  uploader.use(null);
});

test('now() resolves only when the newest data is up, even if an upload was running', async () => {
  const { app, uploader } = setUp();
  uploader.now();
  await sleep(5);
  app.value = 2;
  await uploader.now();
  assert.deepEqual(app.uploads, [1, 2]);
  uploader.use(null);
});

test('while the server fails, each retry waits longer than the one before', async () => {
  const at = [];
  const { app, uploader } = setUp({ ms: 0, delayMs: 5, fail: () => at.push(performance.now()) });
  uploader.now();
  await sleep(180); // retries after 20 and 80 ms; the next one would be after 320
  uploader.use(null);
  assert.equal(at.length, 3);
  assert.ok(at[2] - at[1] > 2 * (at[1] - at[0]), 'the second wait is much longer');
  assert.equal(app.failed.length, 3);
});

test('signing out ends the session on this phone only', async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(url);
    return new Response(null, { status: 204 });
  };
  await new Account({ access: 'a', expiresAt: Infinity }, {}, { url: 'https://fake.supabase.co', key: 'k' }).signOut();
  assert.deepEqual(urls, ['https://fake.supabase.co/auth/v1/logout?scope=local']);
});
