// Security: data from a backup, the cloud or the move to the new address can be anything,
// so everything is cleaned on load and every screen escapes what it shows. Malicious text in
// every field (and in the internal ids) must come out as plain text, never as HTML.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateState } from '../js/core/migrate.js';
import * as shared from '../js/shared/views.js';
import * as tickets from '../js/tickets/ticket-views.js';
import * as money from '../js/people/money-views.js';
import * as account from '../js/cloud/account-views.js';
import { weakPassword, MIN_NEW_PASSWORD } from '../js/cloud/credentials.js';

const views = { ...shared, ...tickets, ...money, ...account };

const X = (n) => `"'><img src=x onerror=alert('${n}')><script>alert('${n}')</script>`;
const id = (n) => `a${n}" onmouseover="alert(1)" x="`;
const P = id(1),
  T = id(2),
  G = id(3),
  PH = id(4);
const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

const raw = {
  people: {
    [P]: {
      name: X('person'),
      createdAt: 1,
      colour: 'red;background:url(javascript:alert(1))',
      photo: 'data:image/png" onerror="alert(1)',
    },
  },
  tickets: {
    [T]: {
      name: X('name'),
      number: X('number'),
      draw: X('draw'),
      game: X('game'),
      place: X('place'),
      notes: X('notes'),
      price: 20,
      quantity: 1,
      paidBy: P,
      partsUnit: 'decimo',
      createdAt: 5,
      drawDate: X('date'),
      shares: [
        { personId: P, parts: 0.5, paid: false },
        { personId: 'me', parts: 0.5, paid: false },
      ],
    },
    euro: {
      game: 'euromillones',
      name: X('euro'),
      drawDate: '2026-12-30',
      price: 2.5,
      bets: [{ numbers: [X('n'), 2, 3, 4, 5], stars: [X('s'), 2] }],
      paidBy: 'me',
      createdAt: 4,
      shares: [{ personId: P, parts: 1, paid: false }],
    },
  },
  photos: {
    [PH]: { ticketId: T, dataUrl: jpeg, createdAt: 5 },
    svg: { ticketId: T, dataUrl: 'data:image/svg+xml,<svg onload="alert(1)"/>', createdAt: 5 },
    fake: { ticketId: T, dataUrl: 'data:image/png;base64,AAAA" onerror="alert(1)', createdAt: 5 },
  },
  groups: { [G]: { name: X('group'), members: [P], createdAt: 1 } },
};
const state = migrateState(raw);

/** No tag or attribute an attacker could have written survives in the HTML. */
function assertInert(html, where) {
  assert.ok(!/<img[^>]*src=x/i.test(html), `${where}: an injected <img>`);
  assert.ok(!/<script/i.test(html), `${where}: an injected <script>`);
  // Inside the real tags only: escaped text may say "onerror=", but as words, not as code.
  const tags = (html.match(/<[^>]*>/g) ?? []).map((tag) => tag.replace(/"[^"]*"/g, '""'));
  assert.ok(!tags.some((tag) => /\son[a-z]+\s*=/i.test(tag)), `${where}: an injected on… attribute`);
  assert.ok(!/javascript:/i.test(html), `${where}: a javascript: address`);
}

test('every screen shows malicious text as plain text', () => {
  const screens = {
    list: views.ticketsView(state, { query: '', game: '', year: '', today: '2026-12-01' }),
    search: views.ticketsView(state, { query: X('q'), game: X('g'), year: X('y'), today: '2026-12-01' }),
    people: views.peopleView(state),
    groups: views.groupsView(state),
    balances: views.balancesView(state),
    summary: views.summaryView(state),
    chart: views.yearChart(state),
    picker: views.pickRows(state, Object.keys(state.people), new Set([P])),
    chips: views.groupChips(state),
    cloud: views.cloudView({ username: X('user') }, { on: false, failing: false }),
  };
  for (const ticketId of Object.keys(state.tickets))
    screens[`detail ${ticketId.slice(0, 5)}`] = views.ticketDetail(state, ticketId, { askPrize: true });
  for (const [where, html] of Object.entries(screens)) assertInert(html, where);
});

test('the WhatsApp message is plain text, with the names as they were written', () => {
  const message = views.balanceMessage(state, P);
  assert.equal(typeof message, 'string');
  assert.ok(message.includes(X('person')), 'the name is not mangled');
});

test('only real photos and known colours are kept from imported data', () => {
  const person = state.people[P];
  assert.equal(person.photo, undefined, 'a fake photo address is dropped');
  assert.ok(!String(person.colour).includes('javascript'), 'an unknown colour is replaced');
  assert.deepEqual(Object.keys(state.photos), [PH], 'SVG and fake photos are dropped, the JPEG stays');
  for (const ok of [
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/webp;base64,UklGRg==',
    'data:image/gif;base64,R0lGODlh',
  ]) {
    assert.ok(migrateState({ photos: { p: { dataUrl: ok } } }).photos.p, `${ok.slice(0, 16)} is kept`);
  }
});

test('new passwords must be hard to guess', () => {
  assert.equal(MIN_NEW_PASSWORD, 10);
  for (const weak of [
    'corta',
    '1234567890',
    'Contraseña',
    'qwertyuiop',
    'aaaaaaaaaaaa',
    '9876543210',
    'lucia2026xyz',
    '3456789012',
  ]) {
    assert.ok(weakPassword(weak, 'lucia'), `«${weak}» is refused`);
  }
  for (const good of ['gato-tejado-lunes', 'Mi perro come pan', 'x7#kQ9!mzL2'])
    assert.equal(weakPassword(good, 'lucia'), null, `«${good}» is fine`);
});
