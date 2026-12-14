import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ME, migrateState } from '../js/model.js';
import {
  splitEvenly, ticketTotal, myShare, myCost, myOwnCost, myGiftsGiven, computeBalances, netBalance, computeTotals, settleWith, estimateNetPrize,
} from '../js/calculations.js';

const ticket = (overrides = {}) => ({
  name: 'Test', number: '12345', draw: 'navidad', place: '', price: 20, paidBy: ME,
  shares: [{ personId: ME, amount: 20, paid: false }], notes: '', prize: 0, createdAt: 0,
  ...overrides,
});

test('splitEvenly keeps every cent', () => {
  assert.deepEqual(splitEvenly(20, 3), [6.67, 6.67, 6.66]);
  assert.deepEqual(splitEvenly(20, 2), [10, 10]);
  assert.deepEqual(splitEvenly(20, 0), []);
  assert.equal(splitEvenly(10, 7).reduce((a, b) => a + b, 0).toFixed(2), '10.00');
});

test('someone owes me their share when I paid', () => {
  const t = ticket({ shares: [{ personId: ME, amount: 10, paid: false }, { personId: 'ana', amount: 10, paid: false }] });
  const balances = computeBalances([t]);
  assert.equal(balances.ana.owedToMe, 10);
  assert.equal(netBalance(balances.ana), 10);
  assert.equal(myShare(t), 10);
});

test('I owe my share when someone else paid', () => {
  const t = ticket({ paidBy: 'ana', shares: [{ personId: ME, amount: 5, paid: false }, { personId: 'ana', amount: 15, paid: false }] });
  assert.equal(netBalance(computeBalances([t]).ana), -5);
});

test('debts between two other people are ignored', () => {
  const t = ticket({ paidBy: 'ana', shares: [{ personId: 'ana', amount: 10, paid: false }, { personId: 'luis', amount: 10, paid: false }] });
  assert.deepEqual(computeBalances([t]), {});
});

test('debts in both directions with the same person cancel out', () => {
  const iPaid = ticket({ shares: [{ personId: ME, amount: 10, paid: false }, { personId: 'ana', amount: 10, paid: false }] });
  const anaPaid = ticket({ paidBy: 'ana', shares: [{ personId: ME, amount: 4, paid: false }, { personId: 'ana', amount: 16, paid: false }] });
  const totals = computeTotals([iPaid, anaPaid]);
  assert.equal(totals.owedToMe, 6);
  assert.equal(totals.iOwe, 0);
  assert.equal(totals.spent, 14);
  assert.equal(totals.advanced, 20);
});

test('settleWith marks only debts with that person as paid', () => {
  const t = ticket({ shares: [
    { personId: ME, amount: 10, paid: false },
    { personId: 'ana', amount: 5, paid: false },
    { personId: 'luis', amount: 5, paid: false },
  ] });
  const settled = settleWith(t, 'ana');
  assert.equal(settled.shares[1].paid, true);
  assert.equal(settled.shares[2].paid, false);
  assert.equal(settleWith(settled, 'ana'), null, 'nothing left to settle');
  assert.equal(t.shares[1].paid, false, 'original ticket is not mutated');
});

test('net prize applies 20% tax above the 40,000 € allowance, shared proportionally', () => {
  assert.equal(estimateNetPrize(ticket({ prize: 400000 })), 328000);
  const half = ticket({ prize: 400000, shares: [{ personId: ME, amount: 10, paid: false }, { personId: 'ana', amount: 10, paid: false }] });
  assert.equal(estimateNetPrize(half), 164000);
  assert.equal(estimateNetPrize(ticket({ prize: 100 })), 100, 'small prizes are tax-free');
  assert.equal(estimateNetPrize(ticket({ prize: 0 })), 0);
});

test('migrateState upgrades data saved by the first version', () => {
  const legacy = {
    people: { ana: { name: 'Ana', at: 1 } },
    tickets: { t1: { name: 'Bar', num: '00001', price: 20, payer: 'me', shares: [{ p: 'me', a: 10, ok: false }, { p: 'ana', a: 10, ok: true }], at: 2 } },
    photos: { f1: { t: 't1', d: 'data:image/jpeg;base64,AAAA', at: 3 }, bad: { t: 't1', d: 'javascript:alert(1)' } },
  };
  const state = migrateState(legacy);
  assert.equal(state.tickets.t1.number, '00001');
  assert.equal(state.tickets.t1.paidBy, ME);
  assert.deepEqual(state.tickets.t1.shares[1], { personId: 'ana', amount: 10, paid: true, gift: false });
  assert.equal(state.photos.f1.ticketId, 't1');
  assert.equal(state.photos.bad, undefined, 'non-image data is dropped');
  assert.deepEqual(migrateState(null), { people: {}, tickets: {}, photos: {} });
});

test('a gifted part counts for the prize but costs nothing and is never owed', () => {
  // Javier paid and gave me half of the ticket.
  const gift = ticket({ paidBy: 'javier', shares: [
    { personId: ME, amount: 10, paid: false, gift: true },
    { personId: 'javier', amount: 10, paid: false, gift: false },
  ], prize: 400000 });
  assert.equal(myShare(gift), 10);
  assert.equal(myCost(gift), 0);
  assert.deepEqual(computeBalances([gift]), {});
  assert.equal(estimateNetPrize(gift), 164000);
  const totals = computeTotals([gift]);
  assert.equal(totals.spent, 0);
  assert.equal(totals.iOwe, 0);
});

test('a part I paid for and gave away counts as my spending', () => {
  const given = ticket({ shares: [
    { personId: ME, amount: 10, paid: false, gift: false },
    { personId: 'ana', amount: 10, paid: false, gift: true },
  ] });
  assert.equal(myCost(given), 20);
  assert.deepEqual(computeBalances([given]), {}, 'Ana owes nothing');
});

test('several décimos with the same number: each part is worth one décimo', () => {
  // Javier bought 4 décimos of the same number: one for himself and one gifted to each of us.
  const group = ticket({ paidBy: 'javier', quantity: 4, prize: 400000, shares: [
    { personId: 'javier', amount: 20, paid: false, gift: false },
    { personId: ME, amount: 20, paid: false, gift: true },
    { personId: 'carmen', amount: 20, paid: false, gift: true },
    { personId: 'pablo', amount: 20, paid: false, gift: true },
  ] });
  assert.equal(ticketTotal(group), 80);
  assert.equal(myCost(group), 0);
  assert.deepEqual(computeBalances([group]), {});
  // My part is one whole décimo: the Gordo pays 400,000 € gross, 328,000 € net.
  assert.equal(estimateNetPrize(group), 328000);
});

test('buying two décimos for myself costs and wins double', () => {
  const two = ticket({ quantity: 2, prize: 100, shares: [{ personId: ME, amount: 40, paid: false, gift: false }] });
  assert.equal(computeTotals([two]).spent, 40);
  assert.equal(computeTotals([two]).advanced, 40);
  assert.equal(estimateNetPrize(two), 200);
});

test('old entries without quantity count as one décimo', () => {
  assert.equal(migrateState({ tickets: { t: { price: 20 } } }).tickets.t.quantity, 1);
});

test('spending separates my own parts from the parts I gave away', () => {
  // I paid 3 décimos (60 €): 10 € is mine, Javier pays back 10 €, and I gave 40 € away.
  const murcia = ticket({ quantity: 3, shares: [
    { personId: ME, amount: 10, paid: false, gift: false },
    { personId: 'javier', amount: 10, paid: true, gift: false },
    { personId: 'nuria', amount: 10, paid: false, gift: true },
    { personId: 'carmen', amount: 10, paid: false, gift: true },
    { personId: 'pablo', amount: 10, paid: false, gift: true },
    { personId: 'lucia', amount: 10, paid: false, gift: true },
  ] });
  assert.equal(myOwnCost(murcia), 10);
  assert.equal(myGiftsGiven(murcia), 40);
  assert.equal(myCost(murcia), 50);
  const totals = computeTotals([murcia]);
  assert.equal(totals.spent, 50);
  assert.equal(totals.spentOnOwnParts, 10);
  assert.equal(totals.spentOnGifts, 40);
  assert.equal(totals.owedToMe, 0, 'Javier already paid');
});
