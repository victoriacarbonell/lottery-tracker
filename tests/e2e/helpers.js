// The real app in a real browser (Playwright), with a pretend Supabase and Turnstile so that
// nothing leaves the computer. See "Running it" in the README.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const share = (personId, parts) => ({ personId, parts, paid: false });

/** Two décimos that cancel out with Ana (10 € each way) and a Euromillones ticket. */
export const sample = () => ({
  people: { ana: { name: 'Ana', createdAt: 1 } },
  groups: {},
  photos: { foto: { ticketId: 'mine', dataUrl: PIXEL, createdAt: 1 } },
  tickets: {
    mine: {
      game: 'nacional',
      name: 'Peluquería',
      number: '12345',
      draw: 'navidad',
      drawDate: '2090-12-22',
      price: 20,
      quantity: 1,
      paidBy: 'me',
      partsUnit: 'decimo',
      shares: [share('me', 0.5), share('ana', 0.5)],
      createdAt: 1,
    },
    hers: {
      game: 'nacional',
      name: 'Bar',
      number: '54321',
      draw: 'navidad',
      drawDate: '2090-12-22',
      price: 20,
      quantity: 1,
      paidBy: 'ana',
      partsUnit: 'decimo',
      shares: [share('me', 0.5), share('ana', 0.5)],
      createdAt: 2,
    },
    euro: {
      game: 'euromillones',
      name: 'La peña',
      drawDate: '2090-12-26',
      price: 5,
      quantity: 1,
      paidBy: 'me',
      partsUnit: 'decimo',
      bets: [],
      shares: [share('me', 1)],
      createdAt: 3,
    },
  },
});

/** The part of Supabase the app uses: users, sessions and one row per user. */
export function fakeSupabase() {
  const server = {
    users: new Map(),
    rows: new Map(),
    sessions: new Map(),
    captchas: new Set(),
    passwordsSeen: [],
    down: false,
    serial: 0,
  };
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  };
  const newSession = (email) => {
    server.serial += 1;
    const session = { email, access: `access-${server.serial}`, refresh: `refresh-${server.serial}` };
    server.sessions.set(session.access, session);
    return { access_token: session.access, refresh_token: session.refresh, expires_in: 3600, user: { id: email } };
  };

  function answer(request) {
    const url = new URL(request.url());
    const method = request.method();
    const body = request.postData() ? request.postDataJSON() : null;
    const session = server.sessions.get((request.headers().authorization ?? '').replace('Bearer ', ''));
    if (body?.password) server.passwordsSeen.push(body.password);

    if (url.pathname.endsWith('/signup') || url.searchParams.get('grant_type') === 'password') {
      const token = body.gotrue_meta_security?.captcha_token;
      if (!token || server.captchas.has(token)) return [400, { error_code: 'captcha_failed' }];
      server.captchas.add(token); // each one works once
      if (url.pathname.endsWith('/signup')) {
        if (server.users.has(body.email)) return [422, { error_code: 'user_already_exists' }];
        server.users.set(body.email, body.password);
      } else if (server.users.get(body.email) !== body.password) return [400, { error_code: 'invalid_credentials' }];
      return [200, newSession(body.email)];
    }
    if (!session) return [401, {}];
    if (url.pathname.endsWith('/logout')) {
      for (const [access, s] of server.sessions) {
        if (access === session.access || (url.searchParams.get('scope') !== 'local' && s.email === session.email))
          server.sessions.delete(access);
      }
      return [204];
    }
    if (url.pathname.endsWith('/auth/v1/user') && method === 'PUT') {
      server.users.set(session.email, body.password);
      for (const [access, s] of server.sessions)
        if (s.email === session.email && s !== session) server.sessions.delete(access);
      return [200, {}];
    }
    if (url.pathname.endsWith('/lottery_backups')) {
      const row = server.rows.get(session.email);
      if (method === 'GET')
        return [
          200,
          row
            ? [
                Object.fromEntries(
                  url.searchParams
                    .get('select')
                    .split(',')
                    .map((c) => [c, row[c]]),
                ),
              ]
            : [],
        ];
      if (method === 'POST') {
        if (row && !(request.headers().prefer ?? '').includes('merge-duplicates')) return [409, { code: '23505' }];
        server.rows.set(session.email, body);
        return [201, [{ updated_at: body.updated_at }]];
      }
      if (method === 'PATCH') {
        if (!row || url.searchParams.get('updated_at') !== `eq.${row.updated_at}`) return [200, []];
        server.rows.set(session.email, { ...row, ...body });
        return [200, [{ updated_at: body.updated_at }]];
      }
    }
    return [404, {}];
  }

  server.handle = (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors });
    if (server.down) return route.abort();
    const [status, json] = answer(request);
    return route.fulfill({ status, headers: cors, ...(json === undefined ? { body: '' } : { json }) });
  };
  return server;
}

/** Its published addresses, for the move from one to the other. */
const PUBLISHED = new Set(['xmas-lottery-tracker.vercel.app', 'my-lottery-tracker.vercel.app']);

let captchaSerial = 0;
const TURNSTILE = (seed) => `window.turnstile = (() => {
  let n = 0, options;
  const give = () => setTimeout(() => options.callback('captcha-${seed}-' + (n += 1)), 0);
  return { render(box, o) { options = o; give(); return 1; }, reset() { give(); }, remove() {} };
})();`;

/** Serves the app and opens a browser. Close it when done. */
export async function launch() {
  const web = createServer(async (request, response) => {
    const path = normalize(new URL(request.url, 'http://x').pathname);
    try {
      const file = await readFile(join(ROOT, path === '/' ? 'index.html' : path));
      response.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'text/html' }).end(file);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => web.listen(0, 'localhost', resolve));
  const origin = `http://localhost:${web.address().port}`;
  const browser = await chromium.launch();

  /** The app's own files at one of its published addresses. */
  async function serveAs(route) {
    const { pathname } = new URL(route.request().url());
    const response = await fetch(origin + pathname);
    return route.fulfill({
      status: response.status,
      contentType: response.headers.get('content-type'),
      body: Buffer.from(await response.arrayBuffer()),
    });
  }

  async function openTab(context, { init, address = origin } = {}) {
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.problems = [];
    page.on('pageerror', (error) => page.problems.push(error.message));
    if (init) await page.addInitScript(init);
    await page.goto(`${address}/`);
    await page.waitForFunction(() => !document.querySelector('#stxt').textContent.includes('Cargando'));
    await page.waitForTimeout(250);
    if (!(await page.locator('#dFail').isVisible())) await closeDialogs(page);
    return page;
  }

  return {
    openTab,
    /** A phone with this data already saved (none by default). `origin`: open the app as if it were published there. */
    async phone({ state = null, meta = {}, supabase = fakeSupabase(), init, origin: address = origin } = {}) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        locale: 'es-ES',
        serviceWorkers: 'block',
      });
      await context.route(
        (url) => url.origin !== origin,
        (route) => {
          const { hostname } = new URL(route.request().url());
          if (hostname.endsWith('.supabase.co')) return supabase.handle(route);
          if (hostname === 'challenges.cloudflare.com')
            return route.fulfill({ contentType: 'text/javascript', body: TURNSTILE((captchaSerial += 1)) });
          if (PUBLISHED.has(hostname)) return serveAs(route);
          return route.abort();
        },
      );
      const setup = await context.newPage();
      await setup.goto(`${address}/manifest.webmanifest`);
      await setup.evaluate(
        ([savedState, savedMeta]) =>
          new Promise((resolve) => {
            const open = indexedDB.open('loteria-navidad', 1);
            open.onupgradeneeded = () => open.result.createObjectStore('kv');
            open.onsuccess = () => {
              const tx = open.result.transaction('kv', 'readwrite');
              if (savedState) tx.objectStore('kv').put(savedState, 'state');
              tx.objectStore('kv').put(savedMeta, 'meta');
              tx.oncomplete = () => {
                open.result.close();
                resolve();
              };
            };
          }),
        [state, { lastBackup: 0, tourSeen: true, ...meta }],
      );
      await setup.close();
      return openTab(context, { init, address });
    },
    async close() {
      await browser.close();
      web.close();
    },
  };
}

export const closeDialogs = (page) =>
  page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
export const go = (page, section) => page.click(`nav [data-section=${section}]`);
export const people = (page) =>
  page.evaluate(() => [...document.querySelectorAll('#plist h3')].map((h) => h.textContent));

export async function addPerson(page, name) {
  await go(page, 'people');
  await page.fill('#pname', name);
  await page.click('#pform button');
}

export async function rename(page, from, to) {
  await go(page, 'people');
  await page.locator('.person', { hasText: from }).locator('[data-rename]').click();
  await page.fill('#askIn', to);
  await page.click('#askYes');
}

/** Signs up or in from Mi cuenta. */
export async function account(page, mode, username = 'lucia', password = 'gato-tejado-lunes') {
  await go(page, 'more');
  await page.click(`#cloudBody [data-cloud=${mode}]`);
  if (await page.locator('#accUser').isEditable()) await page.fill('#accUser', username);
  await page.fill('#accPass', password);
  if (mode === 'signUp') await page.check('#accAck');
  await page.click('#accYes');
  await page.waitForFunction(() => !document.querySelector('#dAccount').open, null, { timeout: 20_000 });
}

export async function signOut(page) {
  await go(page, 'more');
  await page.click('#cloudBody [data-cloud=signOut]');
  await page.click('#askYes');
  await page.waitForSelector('#cloudBody [data-cloud=signUp]');
}

/** Whether a point in the middle of an element shows that element, and not something on top. */
export const isOnTop = (page, selector) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    const before = el.style.pointerEvents;
    el.style.pointerEvents = 'auto'; // elementFromPoint skips what cannot be pressed
    const box = el.getBoundingClientRect();
    const found = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    el.style.pointerEvents = before;
    return el.contains(found);
  }, selector);

/** What the phone has saved, read from its database. */
export const savedState = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('loteria-navidad', 1);
        open.onsuccess = () => {
          const get = open.result.transaction('kv').objectStore('kv').get('state');
          get.onsuccess = () => {
            open.result.close();
            resolve(get.result);
          };
        };
      }),
  );
