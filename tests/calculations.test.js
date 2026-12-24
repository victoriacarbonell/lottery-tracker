import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ME, pickColour, AVATAR_COLOURS } from '../js/core/model.js';
import { migrateState } from '../js/core/migrate.js';
import { formatFraction, formatParts, fractionText, parseFraction } from '../js/shared/utils.js';
import {
  splitEvenly,
  splitByWeights,
  ticketTotal,
  myShare,
  myCost,
  myOwnCost,
  myGiftsGiven,
  myGiftReceived,
  payments,
  participants,
  computeBalances,
  netBalance,
  computeTotals,
  settleWith,
  estimateNetPrize,
} from '../js/core/calculations.js';

const ticket = (overrides = {}) => ({
  name: 'Test',
  number: '12345',
  draw: 'navidad',
  place: '',
  price: 20,
  quantity: 1,
  paidBy: ME,
  customPayment: false,
  shares: [share(ME)],
  notes: '',
  prize: 0,
  createdAt: 0,
  ...overrides,
});
/** A participant with `parts` parts; extra fields (paid, contribution) as given. */
const share = (personId, parts = 1, extra = {}) => ({ personId, parts, paid: false, ...extra });

test('splitEvenly and splitByWeights keep every cent', () => {
  assert.deepEqual(splitEvenly(20, 3), [6.67, 6.67, 6.66]);
  assert.deepEqual(splitEvenly(20, 2), [10, 10]);
  assert.deepEqual(splitEvenly(20, 0), []);
  assert.equal(
    splitEvenly(10, 7)
      .reduce((a, b) => a + b, 0)
      .toFixed(2),
    '10.00',
  );
  assert.deepEqual(splitByWeights(20, [1, 1, 2]), [5, 5, 10]);
  assert.deepEqual(splitByWeights(20, [0, 0]), [0, 0]);
});

test('by default each person pays for their own part and owes it to the payer', () => {
  const t = ticket({ shares: [share(ME), share('ana')] });
  const balances = computeBalances([t]);
  assert.equal(balances.ana.owedToMe, 10);
  assert.equal(netBalance(balances.ana), 10);
  assert.equal(myShare(t), 10);
  assert.equal(myCost(t), 10);
});

test('I owe my part when someone else paid', () => {
  const t = ticket({ paidBy: 'ana', shares: [share(ME, 1), share('ana', 3)] });
  assert.equal(myShare(t), 5);
  assert.equal(netBalance(computeBalances([t]).ana), -5);
});

test('debts between two other people are ignored', () => {
  const t = ticket({ paidBy: 'ana', shares: [share('ana'), share('luis')] });
  assert.deepEqual(computeBalances([t]), {});
});

test('debts in both directions with the same person cancel out', () => {
  const iPaid = ticket({ shares: [share(ME), share('ana')] });
  const anaPaid = ticket({ paidBy: 'ana', shares: [share(ME, 1), share('ana', 4)] });
  const totals = computeTotals([iPaid, anaPaid]);
  assert.equal(totals.owedToMe, 6);
  assert.equal(totals.iOwe, 0);
  assert.equal(totals.spent, 14);
  assert.equal(totals.advanced, 20);
});

test('settleWith marks only debts with that person as paid', () => {
  const t = ticket({ shares: [share(ME, 2), share('ana'), share('luis')] });
  const settled = settleWith(t, 'ana');
  assert.equal(settled.shares[1].paid, true);
  assert.equal(settled.shares[2].paid, false);
  assert.equal(settleWith(settled, 'ana'), null, 'nothing left to settle');
  assert.equal(t.shares[1].paid, false, 'original ticket is not mutated');
});

test('net prize applies 20% tax above the 40,000 € allowance, shared by parts', () => {
  assert.equal(estimateNetPrize(ticket({ prize: 400000 })), 328000);
  assert.equal(estimateNetPrize(ticket({ prize: 400000, shares: [share(ME), share('ana')] })), 164000);
  assert.equal(estimateNetPrize(ticket({ prize: 100 })), 100, 'small prizes are tax-free');
  assert.equal(estimateNetPrize(ticket({ prize: 0 })), 0);
  // Each winning bet of a ticket has its own 40,000 € free of tax.
  const boleto = { game: 'primitiva', quantity: 1 };
  assert.equal(estimateNetPrize(ticket({ ...boleto, prize: 100000 })), 88000);
  assert.equal(estimateNetPrize(ticket({ ...boleto, prize: 100000, prizeBets: 2 })), 96000);
});

test('paying is separate from taking part: what you put in is not your part of the prize', () => {
  // I paid a 20 € décimo for Javier, Carmen and me, a third each.
  // Javier gives me 10 €, I put in 10 € and Carmen puts in nothing.
  const t = ticket({
    prize: 100,
    customPayment: true,
    shares: [share(ME), share('javier', 1, { contribution: 10 }), share('carmen', 1, { contribution: 0 })],
  });
  assert.deepEqual(payments(t), { javier: 10, carmen: 0, [ME]: 10 });
  assert.deepEqual(computeBalances([t]).javier.owedToMe, 10, 'Javier owes me what he puts in');
  assert.equal(computeBalances([t]).carmen, undefined, 'Carmen owes nothing');
  // I spend 10 €: 6.67 € for my own third and 3.33 € given to Carmen.
  assert.equal(myCost(t), 10);
  assert.equal(myOwnCost(t), 6.67);
  assert.equal(myGiftsGiven(t), 3.33);
  // Everyone still has a third of the prize.
  const rows = participants(t);
  assert.deepEqual(
    rows.map((r) => r.value),
    [6.67, 6.67, 6.66],
  );
  assert.equal(rows[2].giftReceived, 6.66);
  assert.equal(rows[1].giftGiven, 3.33);
  assert.equal(estimateNetPrize(t), 33.33);
});

test('a gifted part counts for the prize but costs nothing and is never owed', () => {
  // Javier paid and gave me half of the ticket.
  const gift = ticket({
    paidBy: 'javier',
    prize: 400000,
    customPayment: true,
    shares: [share(ME, 1, { contribution: 0 }), share('javier')],
  });
  assert.equal(myShare(gift), 10);
  assert.equal(myCost(gift), 0);
  assert.equal(myGiftReceived(gift), 10);
  assert.deepEqual(computeBalances([gift]), {});
  assert.equal(estimateNetPrize(gift), 164000);
  assert.equal(computeTotals([gift]).spent, 0);
});

test('whoever paid may have no part at all', () => {
  // Javier bought it for Carmen and me: we pay him back our halves.
  const t = ticket({ paidBy: 'javier', shares: [share(ME), share('carmen')] });
  assert.equal(netBalance(computeBalances([t]).javier), -10);
  assert.equal(participants(t).find((r) => r.personId === 'javier').puts, 0);
});

test('several décimos with the same number: each part is worth one décimo', () => {
  // Javier bought 4 décimos of the same number: one for himself and one gifted to each of us.
  const group = ticket({
    paidBy: 'javier',
    quantity: 4,
    prize: 400000,
    customPayment: true,
    shares: [
      share('javier'),
      share(ME, 1, { contribution: 0 }),
      share('carmen', 1, { contribution: 0 }),
      share('pablo', 1, { contribution: 0 }),
    ],
  });
  assert.equal(ticketTotal(group), 80);
  assert.equal(myShare(group), 20);
  assert.equal(myCost(group), 0);
  assert.deepEqual(computeBalances([group]), {});
  // My part is one whole décimo: the Gordo pays 400,000 € gross, 328,000 € net.
  assert.equal(estimateNetPrize(group), 328000);
});

test('buying two décimos for myself costs and wins double', () => {
  const two = ticket({ quantity: 2, prize: 100 });
  assert.equal(computeTotals([two]).spent, 40);
  assert.equal(computeTotals([two]).advanced, 40);
  assert.equal(estimateNetPrize(two), 200);
});

test('spending separates my own parts from the parts I gave away', () => {
  // I paid 3 décimos (60 €) for six people: Javier pays me back his part, four parts are my gifts.
  const t = ticket({
    quantity: 3,
    customPayment: true,
    shares: [
      share(ME),
      share('javier', 1, { contribution: 10, paid: true }),
      ...['nuria', 'carmen', 'pablo', 'lucia'].map((id) => share(id, 1, { contribution: 0 })),
    ],
  });
  const totals = computeTotals([t]);
  assert.equal(totals.spent, 50);
  assert.equal(totals.spentOnOwnParts, 10);
  assert.equal(totals.spentOnGifts, 40);
  assert.equal(totals.owedToMe, 0, 'Javier already paid');
});

test('migrateState upgrades data saved by the first version', () => {
  const legacy = {
    people: { ana: { name: 'Ana', at: 1 } },
    tickets: {
      t1: {
        name: 'Bar',
        num: '00001',
        price: 20,
        payer: 'me',
        shares: [
          { p: 'me', a: 10, ok: false },
          { p: 'ana', a: 10, ok: true },
        ],
        at: 2,
      },
    },
    photos: { f1: { t: 't1', d: 'data:image/jpeg;base64,AAAA', at: 3 }, bad: { t: 't1', d: 'javascript:alert(1)' } },
  };
  const state = migrateState(legacy);
  assert.equal(state.tickets.t1.number, '00001');
  assert.equal(state.tickets.t1.paidBy, ME);
  assert.equal(state.tickets.t1.customPayment, false);
  assert.deepEqual(
    state.tickets.t1.shares[1],
    { personId: 'ana', parts: 0.5, paid: true },
    '10 € of a 20 € décimo is half of it',
  );
  assert.equal(state.photos.f1.ticketId, 't1');
  assert.equal(state.photos.bad, undefined, 'non-image data is dropped');
  assert.deepEqual(migrateState(null), {
    people: {},
    tickets: {},
    photos: {},
    groups: {},
    deleted: { people: {}, tickets: {}, photos: {}, groups: {} },
  });
  assert.equal(migrateState({ tickets: { t: { price: 20 } } }).tickets.t.quantity, 1, 'no quantity means one décimo');
});

test('migration turns euro amounts into fractions of a décimo and keeps gifts and debts as they were', () => {
  const old = (shares, paidBy = ME, extra = {}) =>
    migrateState({ tickets: { t: { price: 20, quantity: 1, paidBy, shares, ...extra } } }).tickets.t;

  const uneven = old([
    { personId: ME, amount: 5 },
    { personId: 'ana', amount: 15 },
  ]);
  assert.deepEqual(
    uneven.shares.map((s) => s.parts),
    [0.25, 0.75],
  );
  assert.equal(uneven.customPayment, false);

  // Javier paid and gave me my half: it becomes a custom payment of 0 € for me.
  const gift = old(
    [
      { personId: ME, amount: 10, gift: true },
      { personId: 'javier', amount: 10 },
    ],
    'javier',
  );
  assert.equal(gift.customPayment, true);
  assert.equal(myCost(gift), 0);
  assert.equal(myShare(gift), 10);
  assert.deepEqual(computeBalances([gift]), {});

  // Data already in the new shape is kept as it is.
  const again = migrateState({ tickets: { t: gift } }).tickets.t;
  assert.deepEqual(again, gift);
});

test('each person gets their own avatar colour while there are free ones', () => {
  const people = {};
  for (let i = 0; i < AVATAR_COLOURS.length; i++) people[i] = { name: String(i), colour: pickColour(people) };
  assert.equal(new Set(Object.values(people).map((p) => p.colour)).size, AVATAR_COLOURS.length, 'no repeats');

  // People saved before colours existed get different ones, the same on every load.
  const raw = {
    people: {
      a: { name: 'A', createdAt: 1 },
      b: { name: 'B', createdAt: 2 },
      c: { name: 'C', createdAt: 3, colour: AVATAR_COLOURS[0] },
    },
  };
  const first = migrateState(raw).people;
  assert.equal(new Set(Object.values(first).map((p) => p.colour)).size, 3);
  assert.deepEqual(migrateState(raw).people, first);
  assert.equal(
    migrateState({ people: { x: { name: 'X', colour: 'red;background:url(x)' } } }).people.x.colour,
    AVATAR_COLOURS[0],
    'unknown colours are replaced',
  );
  assert.equal(migrateState({ people: { x: { name: 'X', photo: 'javascript:alert(1)' } } }).people.x.photo, undefined);
});

test('parts saved as relative numbers become fractions of a décimo', () => {
  const old = (shares, quantity = 1) =>
    migrateState({ tickets: { t: { price: 20, quantity, paidBy: ME, customPayment: false, shares } } }).tickets.t;
  // Three people with 1 part each of one décimo: a third each.
  const thirds = old([share(ME), share('ana'), share('luis')]);
  assert.deepEqual(
    thirds.shares.map((s) => s.parts),
    [0.333333, 0.333333, 0.333333],
  );
  assert.deepEqual(computeBalances([thirds]).ana.owedToMe, 6.67);
  // Four people sharing two décimos: half a décimo each.
  assert.deepEqual(
    old([share(ME), share('a'), share('b'), share('c')], 2).shares.map((s) => s.parts),
    [0.5, 0.5, 0.5, 0.5],
  );
  // 6.67 € of a 20 € décimo is a third, not 0.3335.
  const legacy = migrateState({
    tickets: {
      t: {
        price: 20,
        paidBy: ME,
        shares: [
          { personId: ME, amount: 6.67 },
          { personId: 'ana', amount: 6.67 },
          { personId: 'luis', amount: 6.66 },
        ],
      },
    },
  }).tickets.t;
  assert.deepEqual(
    legacy.shares.map((s) => s.parts),
    [0.333333, 0.333333, 0.333333],
  );
  assert.equal(legacy.customPayment, false);
});

test('fractions of a décimo read naturally', () => {
  assert.equal(formatFraction(0.5), '½');
  assert.equal(formatFraction(0.333333), '⅓');
  assert.equal(formatFraction(1 / 7), '1/7');
  assert.equal(formatFraction(1.5), '1 ½');
  assert.equal(formatFraction(2), '2');
  assert.equal(formatParts(0.25), '¼ de décimo');
  assert.equal(formatParts(1), '1 décimo');
  assert.equal(formatParts(2.5), '2 ½ décimos');
});

test('typed fractions are understood in several ways', () => {
  assert.equal(parseFraction('1/2'), 0.5);
  assert.equal(parseFraction(' 1 / 26 '), 1 / 26);
  assert.equal(parseFraction('1 1/2'), 1.5);
  assert.equal(parseFraction('0,25'), 0.25);
  assert.equal(parseFraction('½'), 0.5);
  assert.equal(parseFraction('2'), 2);
  assert.ok(Number.isNaN(parseFraction('1/0')));
  assert.ok(Number.isNaN(parseFraction('medio')));
  assert.equal(fractionText(1 / 26), '1/26');
  assert.equal(fractionText(0.038462), '1/26', 'stored with 6 decimals, still reads as 1/26');
  assert.equal(fractionText(1.5), '1 1/2');
  assert.equal(formatFraction(1 / 26), '1/26');
});
