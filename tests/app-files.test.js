// The files the app is made of agree with each other: nothing missing offline or in the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { posix } from 'node:path';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const scripts = (await readdir(new URL('js/', root), { recursive: true }))
  .map((path) => path.replaceAll('\\', '/'))
  .filter((name) => name.endsWith('.js'))
  .sort();
const sources = Object.fromEntries(await Promise.all(scripts.map(async (name) => [name, await read(`js/${name}`)])));
const html = await read('index.html');
/** What a module imports, as paths inside js/. */
const importsOf = (name) =>
  [...sources[name].matchAll(/from '(\.[^']+)'/g)].map((m) => posix.join(posix.dirname(name), m[1]));

test('every module is kept for opening the app offline', async () => {
  const kept = [...(await read('sw.js')).matchAll(/'js\/([^']+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(kept, scripts);
});

test('every module is explained in the README', async () => {
  const readme = await read('README.md');
  assert.deepEqual(
    scripts.filter((name) => !readme.includes(`js/${name}`)),
    [],
  );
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
  assert.deepEqual(
    ids.filter((id, i) => ids.indexOf(id) !== i),
    [],
  );
});

test('no module depends on itself through others', () => {
  const done = new Set();
  const visit = (name, path) => {
    assert.ok(!path.includes(name), `cycle: ${[...path, name].join(' → ')}`);
    if (done.has(name)) return;
    for (const other of importsOf(name)) visit(other, [...path, name]);
    done.add(name);
  };
  for (const name of scripts) visit(name, []);
});

test('the data and its rules do not depend on the screens, nor the shared pieces on one of them', () => {
  const allowed = { core: ['core'], shared: ['core', 'shared'] };
  const wrong = scripts.flatMap((name) => {
    const [folder] = name.split('/');
    const others = importsOf(name).filter((other) => !allowed[folder]?.includes(other.split('/')[0]));
    return allowed[folder] ? others.map((other) => `${name} → ${other}`) : [];
  });
  assert.deepEqual(wrong, []);
});
