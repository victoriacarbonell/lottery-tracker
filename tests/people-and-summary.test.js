import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ME, payModeOf } from '../js/core/model.js';
import { migrateState } from '../js/core/migrate.js';
import { parseNames, sameName, toggleGroup, fractionText } from '../js/shared/utils.js';
import { balancesView } from '../js/people/money-views.js';
import { describeTicket as describeRaw, listJoin } from '../js/tickets/describe.js';

/** Euro amounts use a no-break space before €; plain spaces read better in the tests. */
const describeTicket = (...args) => describeRaw(...args).map((line) => line.replace(/\u00a0/g, ' '));

const share = (personId, parts = 1, extra = {}) => ({ personId, parts, paid: false, ...extra });
const ticket = (overrides = {}) => ({
  price: 20,
  quantity: 1,
  paidBy: ME,
  customPayment: false,
  shares: [share(ME)],
  ...overrides,
});

test('a pasted list of names is cleaned up', () => {
  assert.deepEqual(parseNames('- Lucía\n2. Carmen, Javier; lucia\n\n   Nuria   Pérez \n• Pablo'), [
    'Lucía',
    'Carmen',
    'Javier',
    'Nuria Pérez',
    'Pablo',
  ]);
  assert.deepEqual(parseNames('   \n , '), []);
  assert.equal(sameName('  José '), sameName('jose'));
});

test('a group ticks all its members, or unticks them if they were all ticked', () => {
  const all = ['me', 'a', 'b', 'c'];
  assert.deepEqual([...toggleGroup(new Set(['me']), ['a', 'b'], all)].sort(), ['a', 'b', 'me']);
  assert.deepEqual([...toggleGroup(new Set(['me', 'a', 'b']), ['a', 'b'], all)], ['me']);
  assert.deepEqual([...toggleGroup(new Set(), ['a', 'gone'], all)], ['a'], 'people no longer there are ignored');
});

test('groups survive a reload and forget deleted people', () => {
  const state = migrateState({
    people: { a: { name: 'Lucía' }, b: { name: 'Carmen' } },
    groups: { g: { name: 'Familia', members: ['a', 'b', 'b', 'deleted'], createdAt: 5 } },
  });
  assert.deepEqual(state.groups.g, { name: 'Familia', members: ['a', 'b'], createdAt: 5 });
  assert.deepEqual(migrateState({ people: {} }).groups, {});
});

test('the pay mode is worked out from the saved ticket', () => {
  assert.equal(payModeOf(ticket()), 'parts');
  assert.equal(payModeOf(ticket({ customPayment: true, shares: [share('a', 1, { contribution: 0 })] })), 'gift');
  assert.equal(
    payModeOf(ticket({ customPayment: true, shares: [share(ME, 0.5), share('a', 0.5, { contribution: 5 })] })),
    'custom',
  );
  assert.equal(
    payModeOf(ticket({ customPayment: true, shares: [share(ME)] })),
    'parts',
    'nobody else: nothing to choose',
  );
});

test('names are listed the Spanish way', () => {
  assert.equal(listJoin(['tú']), 'tú');
  assert.equal(listJoin(['tú', 'Carmen']), 'tú y Carmen');
  assert.equal(listJoin(['tú', 'Carmen', 'Javier']), 'tú, Carmen y Javier');
});

/* The grandmother's five décimos, as in the request that led to the assistant. */
const people = { hijo: { name: 'Pablo' } };
for (let i = 1; i <= 25; i++) people[`p${i}`] = { name: `Persona ${i}` };
const state = { people };

test('summary: a décimo just for me', () => {
  assert.deepEqual(describeTicket(state, ticket()), [
    'Cuesta 20,00 € y lo pagas tú.',
    'Es entero para ti.',
    'Si toca, el premio es para ti.',
  ]);
});

test('summary: shared between 26, each paying their part', () => {
  const others = Object.keys(people).filter((id) => id !== 'hijo');
  const lines = describeTicket(
    state,
    ticket({ shares: [share(ME, 1 / 26), ...others.map((id) => share(id, 1 / 26))] }),
  );
  assert.equal(lines[1], 'Lo jugáis 26 personas (tú y 25 más): cada persona lleva 1/26 de décimo.');
  assert.equal(lines[2], 'Los otros 25 te tienen que devolver entre 0,76 € y 0,77 € cada uno (19,23 € en total).');
  assert.equal(lines[3], 'Al final, a ti te cuesta 0,77 €.');
  assert.equal(lines[4], 'Si toca, el premio se reparte a partes iguales.');
});

test('summary: a décimo given to a son', () => {
  const lines = describeTicket(state, ticket({ customPayment: true, shares: [share('hijo', 1, { contribution: 0 })] }));
  assert.deepEqual(lines, [
    'Cuesta 20,00 € y lo pagas tú.',
    'Es entero para Pablo.',
    'Es un regalo tuyo: Pablo no te tiene que devolver nada.',
    'Al final, a ti te cuesta 20,00 €.',
    'Si toca, el premio es para Pablo.',
  ]);
});

test('summary: someone else paid', () => {
  assert.equal(
    describeTicket(state, ticket({ paidBy: 'hijo', shares: [share(ME, 0.5), share('hijo', 0.5)] }))[2],
    'Tú le tienes que devolver 10,00 € a Pablo.',
  );
  assert.equal(
    describeTicket(
      state,
      ticket({ paidBy: 'hijo', customPayment: true, shares: [share(ME, 1, { contribution: 0 })] }),
    )[2],
    'Te lo regala Pablo: no le debes nada.',
  );
  assert.equal(describeTicket(state, ticket({ shares: [] }))[1], 'Todavía no has marcado a nadie que lo juegue.');
});

test('search ignores accents and capitals and matches every word', async () => {
  const { ticketsView } = await import('../js/tickets/ticket-views.js');
  const state = migrateState({
    people: { lucia: { name: 'Lucía', createdAt: 1 } },
    tickets: {
      a: {
        game: 'nacional',
        draw: 'navidad',
        drawDate: '2026-12-22',
        name: 'El del bar',
        number: '22106',
        place: 'Peluquería',
        price: 20,
        paidBy: 'lucia',
        shares: [share(ME), share('lucia')],
        createdAt: 1,
      },
      b: {
        game: 'euromillones',
        drawDate: '2026-12-25',
        name: '',
        price: 2.5,
        paidBy: ME,
        shares: [share(ME)],
        createdAt: 2,
      },
    },
  });
  const found = (query) =>
    [...ticketsView(state, { query, game: '', today: '2026-12-20' }).matchAll(/data-view="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(found('LUCIA'), ['a'], 'accents and capitals do not matter');
  assert.deepEqual(found('peluqueria 22106'), ['a'], 'every word must match');
  assert.deepEqual(found('22 dic'), ['a'], 'by the day of the draw');
  assert.deepEqual(found('viernes'), ['b']);
  assert.deepEqual(found('bar euromillones'), []);
});

test('filters by game and year, and lists the years with a draw', async () => {
  const { filterTickets, ticketYears } = await import('../js/tickets/ticket-views.js');
  const t = (game, drawDate) => ({
    game,
    draw: game === 'nacional' ? 'sabado' : '',
    drawDate,
    price: 6,
    paidBy: ME,
    shares: [share(ME)],
    createdAt: 1,
  });
  const state = migrateState({
    tickets: {
      a: t('nacional', '2025-12-20'),
      b: t('euromillones', '2026-03-10'),
      c: t('nacional', '2026-12-26'),
      d: t('nacional', '2027-01-02'),
    },
  });
  const ids = (f) =>
    filterTickets(state, f)
      .map((x) => x.id)
      .sort();
  assert.deepEqual(ids({ year: '2026' }), ['b', 'c']);
  assert.deepEqual(ids({ year: '2026', game: 'nacional' }), ['c']);
  assert.deepEqual(ids({}), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ticketYears(state), ['2027', '2026', '2025']);
});

test('swiping a ticket marks paid only what involves me', async () => {
  const { settleTicket } = await import('../js/core/calculations.js');
  const ticket = {
    game: 'nacional',
    draw: 'navidad',
    drawDate: '2026-12-22',
    price: 20,
    quantity: 1,
    paidBy: ME,
    shares: [share(ME), { ...share('a'), paid: false }, { ...share('b'), paid: true }],
    createdAt: 1,
  };
  const done = settleTicket(ticket);
  assert.deepEqual(
    done.shares.map((s) => s.paid),
    [ticket.shares[0].paid, true, true],
  );
  assert.equal(settleTicket(done), null, 'nothing left to mark');
  const theirs = {
    ...ticket,
    paidBy: 'a',
    shares: [
      { ...share(ME), paid: false },
      { ...share('b'), paid: false },
    ],
  };
  assert.deepEqual(
    settleTicket(theirs).shares.map((s) => s.paid),
    [true, false],
    'what b owes a is not mine to mark',
  );
});

test('the year chart adds up spending and prizes per year, latest first', async () => {
  const { yearChart } = await import('../js/people/money-views.js');
  const t = (drawDate, prize = 0) => ({
    game: 'nacional',
    draw: 'sabado',
    drawDate,
    price: 6,
    quantity: 1,
    paidBy: ME,
    prize,
    prizeChecked: true,
    shares: [share(ME)],
    createdAt: 1,
  });
  const html = yearChart(migrateState({ tickets: { a: t('2025-03-01'), b: t('2026-05-02', 60), c: t('2026-06-06') } }));
  assert.ok(html.indexOf('2026') < html.indexOf('2025'));
  assert.match(html, /2026: gastado 12,00\s€, premio 60,00\s€/);
  assert.match(html, /ganas 48,00\s€/);
  assert.match(html, /pierdes 6,00\s€/);
  assert.equal(yearChart(migrateState({})), '');
});

test('a décimo among any number of people adds up again after showing it as a fraction', () => {
  for (const people of [3, 26, 99, 100, 101, 150, 300]) {
    const part = Math.round(1e6 / people) / 1e6;
    assert.equal(fractionText(part), `1/${people}`);
  }
  assert.equal(fractionText(0.3333), '1/3', 'typed with few decimals it is still a third');
});

test('debts that cancel out are shown, so they can be settled', () => {
  const half = (personId) => ({ personId, parts: 0.5, paid: false });
  const base = {
    game: 'nacional',
    draw: 'navidad',
    drawDate: '2026-12-22',
    price: 20,
    quantity: 1,
    partsUnit: 'decimo',
    shares: [half('me'), half('a')],
  };
  const state = migrateState({
    people: { a: { name: 'Ana' } },
    tickets: { t1: { ...base, paidBy: 'me' }, t2: { ...base, paidBy: 'a' } },
  });
  const html = balancesView(state);
  assert.match(html, /estáis en paz/);
  assert.match(html, /data-settle="a"/);
  assert.doesNotMatch(html, /Todo en paz/);
});

test('names of built-in things are not taken for games or draws', () => {
  const { tickets } = migrateState({ tickets: { t: { game: 'constructor', draw: 'toString', shares: [] } } });
  assert.equal(tickets.t.game, 'nacional');
  assert.equal(tickets.t.draw, 'navidad');
});
