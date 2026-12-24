/**
 * Money logic. Pure functions with no DOM access, covered by tests/calculations.test.js.
 *
 * The app is personal: it only tracks debts between the owner (ME) and
 * each other person. If two other people share a ticket, what they owe
 * each other is not the owner's business and is ignored.
 */
import { ME } from './model.js';
/** @import { Ticket } from './model.js' */

/**
 * What is still to be paid between the owner and someone, and for which tickets.
 * @typedef {{ owedToMe: number, iOwe: number, items: { ticket: Ticket, direction: string, amount: number }[] }} Balance
 */

/** Lottery prizes are tax-free up to this amount per décimo or bet (Spain, since 2023). */
const TAX_FREE_AMOUNT = 40000;
/** Tax rate on the part of a prize above TAX_FREE_AMOUNT. */
const PRIZE_TAX_RATE = 0.2;

/** Parts of a décimo are kept with six decimals. */
export const round6 = (n) => Math.round(n * 1e6) / 1e6;
export const roundCents = (n) => Math.round((Number(n) || 0) * 100) / 100;

const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);

/** What all the décimos in an entry cost together. */
export const ticketTotal = (ticket) => roundCents(ticket.price * (ticket.quantity ?? 1));

/**
 * Splits a total in proportion to some weights, working in cents, so the amounts add up
 * exactly. Leftover cents go to the largest remainders (the first ones on a tie):
 * splitByWeights(20, [1, 1, 1]) → [6.67, 6.67, 6.66].
 */
export function splitByWeights(total, weights) {
  const cents = Math.round((Number(total) || 0) * 100);
  const weightSum = sum(weights);
  if (!weights.length) return [];
  if (weightSum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (cents * w) / weightSum);
  const result = exact.map(Math.floor);
  let left = cents - sum(result);
  const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    result[i] += 1;
    left -= 1;
  }
  return result.map((c) => c / 100);
}

/** Splits a total into `count` equal amounts that add up exactly: splitEvenly(20, 3) → [6.67, 6.67, 6.66]. */
export const splitEvenly = (total, count) => (count > 0 ? splitByWeights(total, Array(count).fill(1)) : []);

/** All the parts of a ticket added up. */
export const totalParts = (ticket) => sum(ticket.shares.map((s) => s.parts || 0));

/** What each participant's part is worth, in the same order as ticket.shares. */
const partValues = (ticket) =>
  splitByWeights(
    ticketTotal(ticket),
    ticket.shares.map((s) => s.parts || 0),
  );

/**
 * Euros each person puts into a ticket, by person id. Without custom payments everyone
 * pays for their own part. With them, each person puts in what was agreed, and whoever
 * paid for the ticket covers the rest (they may have no part at all).
 * @returns {Object<string, number>}
 */
export function payments(ticket) {
  const values = partValues(ticket);
  /** @type {Object<string, number>} */
  const result = {};
  ticket.shares.forEach((s, i) => {
    if (s.personId === ticket.paidBy) return;
    result[s.personId] = ticket.customPayment ? roundCents(Math.max(0, s.contribution ?? 0)) : values[i];
  });
  result[ticket.paidBy] = roundCents(Math.max(0, ticketTotal(ticket) - sum(Object.values(result))));
  return result;
}

/**
 * One line per participant, plus the payer if they have no part.
 * giftReceived: their part is worth more than what they put in.
 * giftGiven: they put in more than their part is worth.
 */
export function participants(ticket) {
  const values = partValues(ticket);
  const paid = payments(ticket);
  const parts = totalParts(ticket);
  const rows = ticket.shares.map((s, i) => ({ share: s, personId: s.personId, parts: s.parts || 0, value: values[i] }));
  if (!ticket.shares.some((s) => s.personId === ticket.paidBy))
    rows.push({ share: null, personId: ticket.paidBy, parts: 0, value: 0 });
  return rows.map((row) => {
    const puts = paid[row.personId] ?? 0;
    return {
      ...row,
      percent: parts ? (row.parts / parts) * 100 : 0,
      puts,
      isPayer: row.personId === ticket.paidBy,
      giftReceived: roundCents(Math.max(0, row.value - puts)),
      giftGiven: roundCents(Math.max(0, puts - row.value)),
    };
  });
}

/** Value of the owner's part of a ticket. */
export function myShare(ticket) {
  const i = ticket.shares.findIndex((s) => s.personId === ME);
  return i === -1 ? 0 : partValues(ticket)[i];
}

/** Money the owner puts into one ticket, whoever it is for. */
export const myCost = (ticket) => payments(ticket)[ME] ?? 0;

/** The part of myCost that pays for the owner's own part. */
export const myOwnCost = (ticket) => roundCents(Math.min(myCost(ticket), myShare(ticket)));

/** The part of myCost that pays for other people's parts: gifts from the owner. */
export const myGiftsGiven = (ticket) => roundCents(Math.max(0, myCost(ticket) - myShare(ticket)));

/** How much of the owner's part someone else paid for. */
export const myGiftReceived = (ticket) => roundCents(Math.max(0, myShare(ticket) - myCost(ticket)));

/**
 * Unpaid debts in one ticket that involve the owner: whatever each person puts in
 * is owed to whoever paid for the ticket.
 * @returns {{ personId: string, direction: 'owedToMe'|'iOwe', amount: number }[]}
 */
export function pendingDebts(ticket) {
  const paid = payments(ticket);
  return ticket.shares
    .filter((s) => !s.paid && s.personId !== ticket.paidBy && paid[s.personId] > 0)
    .flatMap((s) => {
      const amount = paid[s.personId];
      if (ticket.paidBy === ME) return [{ personId: s.personId, direction: 'owedToMe', amount }];
      if (s.personId === ME) return [{ personId: ticket.paidBy, direction: 'iOwe', amount }];
      return [];
    });
}

/**
 * Groups pending debts by person.
 * @param {Ticket[]} tickets
 * @returns {Object<string, Balance>}
 */
export function computeBalances(tickets) {
  /** @type {Object<string, Balance>} */
  const balances = {};
  for (const ticket of tickets) {
    for (const debt of pendingDebts(ticket)) {
      balances[debt.personId] ??= { owedToMe: 0, iOwe: 0, items: [] };
      const entry = balances[debt.personId];
      entry[debt.direction] = roundCents(entry[debt.direction] + debt.amount);
      entry.items.push({ ticket, direction: debt.direction, amount: debt.amount });
    }
  }
  return balances;
}

/** Positive: the person owes the owner. Negative: the owner owes them. */
export const netBalance = (entry) => roundCents(entry.owedToMe - entry.iOwe);

/** How many bets of the ticket won. A décimo is a single one. */
const winningBets = ({ game, prizeBets }) => (game && game !== 'nacional' ? Math.max(1, prizeBets ?? 1) : 1);

/**
 * Prize the owner would actually receive from one ticket, after tax.
 * The prize and its tax-free allowance are split in proportion to the parts.
 * This is an estimate, not tax advice.
 */
export function estimateNetPrize(ticket) {
  const mine = ticket.shares.find((s) => s.personId === ME)?.parts || 0;
  const parts = totalParts(ticket);
  if (!ticket.prize || !mine || !parts) return 0;
  // The tax-free amount is per décimo or per winning bet, and shared in the same parts as
  // the prize. In other games the prize is for the whole ticket: with several winning bets
  // it is taken as split evenly between them, which is exact unless their prizes differ.
  const quantity = ticket.quantity ?? 1;
  const fraction = mine / parts;
  const gross = ticket.prize * quantity * fraction;
  const taxFree = TAX_FREE_AMOUNT * quantity * winningBets(ticket) * fraction;
  const net = gross > taxFree ? gross - (gross - taxFree) * PRIZE_TAX_RATE : gross;
  return roundCents(net);
}

/** Headline figures shown at the top of the app. */
export function computeTotals(tickets) {
  let owedToMe = 0;
  let iOwe = 0;
  for (const entry of Object.values(computeBalances(tickets))) {
    const net = netBalance(entry);
    if (net > 0) owedToMe += net;
    else iOwe -= net;
  }
  return {
    spent: roundCents(sum(tickets.map(myCost))),
    spentOnOwnParts: roundCents(sum(tickets.map(myOwnCost))),
    spentOnGifts: roundCents(sum(tickets.map(myGiftsGiven))),
    advanced: roundCents(sum(tickets.filter((t) => t.paidBy === ME).map(ticketTotal))),
    owedToMe: roundCents(owedToMe),
    iOwe: roundCents(iOwe),
    estimatedPrize: roundCents(sum(tickets.map(estimateNetPrize))),
  };
}

/**
 * Marks as paid everything still owed on one ticket between the owner and the others.
 * @returns {object|null} The updated ticket, or null if nothing changed.
 */
export function settleTicket(ticket) {
  let changed = false;
  const shares = ticket.shares.map((s) => {
    const mine = ticket.paidBy === ME || s.personId === ME;
    if (mine && !s.paid && s.personId !== ticket.paidBy) {
      changed = true;
      return { ...s, paid: true };
    }
    return s;
  });
  return changed ? { ...ticket, shares } : null;
}

/**
 * Marks every pending debt between the owner and `personId` in this ticket as paid.
 * @returns {object|null} The updated ticket, or null if nothing changed.
 */
export function settleWith(ticket, personId) {
  let changed = false;
  const shares = ticket.shares.map((s) => {
    const involvesBoth =
      (ticket.paidBy === ME && s.personId === personId) || (ticket.paidBy === personId && s.personId === ME);
    if (involvesBoth && !s.paid) {
      changed = true;
      return { ...s, paid: true };
    }
    return s;
  });
  return changed ? { ...ticket, shares } : null;
}
