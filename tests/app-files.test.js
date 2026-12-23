// The files the app is made of agree with each other: nothing missing offline or in the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const scripts = (await readdir(new URL('js/', root))).filter((name) => name.endsWith('.js')).sort();
const sources = Object.fromEntries(await Promise.all(scripts.map(async (name) => [name, await read(`js/${name}`)])));
const html = await read('index.html');

test('every module is kept for opening the app offline', async () => {
  const kept = [...(await read('sw.js')).matchAll(/'js\/([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(kept, scripts);
});

test('every module is explained in the README', async () => {
  const readme = await read('README.md');
  assert.deepEqual(scripts.filter((name) => !readme.includes(`js/${name}`)), []);
});

test('every element the code looks for by id exists', () => {
  const all = [html, ...Object.values(sources)].join('\n');
  const missing = new Set();
  for (const source of Object.values(sources)) {
    for (const [, id] of source.matchAll(/\$\$?\('#([A-Za-z]\w*)/g)) if (!all.includes(`id="${id}"`)) missing.add(id);
  }
  assert.deepEqual([...missing], []);
});

test('no id is used twice in the page', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});
