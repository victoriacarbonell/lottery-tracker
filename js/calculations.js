/**
 * Money logic. Pure functions with no DOM access, covered by tests/calculations.test.js.
 *
 * The app is personal: it only tracks debts between the owner (ME) and
 * each other person. If two other people share a ticket, what they owe
 * each other is not the owner's business and is ignored.
 */
import { ME } from './model.js';

/** Christmas lottery prizes are tax-free up to this amount per décimo (Spain, since 2023). */
export const TAX_FREE_AMOUNT = 40000;
/** Tax rate on the part of a prize above TAX_FREE_AMOUNT. */
export const PRIZE_TAX_RATE = 0.2;

export const roundCents = (n) => Math.round((Number(n) || 0) * 100) / 100;

const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);

/** What all the décimos in an entry cost together. */
export const ticketTotal = (ticket) => roundCents(ticket.price * (ticket.quantity ?? 1));

/** Value of the owner's part of a ticket (also used for their part of the prize). */
export const myShare = (ticket) =>
  ticket.shares.find((s) => s.personId === ME)?.amount ?? 0;

/** A part costs nothing to its holder when the payer gave it away. */
const isGiftTo = (ticket, share) => share.gift && share.personId !== ticket.paidBy;

/**
 * Money the owner is out of pocket for one ticket: their own part (unless it was
 * a gift to them) plus any parts they paid for and gave away to others.
 */
export const myCost = (ticket) => roundCents(myOwnCost(ticket) + myGiftsGiven(ticket));

/** What the owner pays for their own part (nothing if it was a gift to them). */
export function myOwnCost(ticket) {
  const mine = ticket.shares.find((s) => s.personId === ME);
  return mine && !isGiftTo(ticket, mine) ? mine.amount : 0;
}

/** What the owner paid for parts they gave away to other people. */
export function myGiftsGiven(ticket) {
  if (ticket.paidBy !== ME) return 0;
  return roundCents(sum(ticket.shares.filter((s) => s.personId !== ME && s.gift).map((s) => s.amount)));
}

/**
 * Splits a total into `count` amounts that add up exactly, working in cents.
 * Leftover cents go to the first participants: splitEvenly(20, 3) → [6.67, 6.67, 6.66].
 */
export function splitEvenly(total, count) {
  if (count <= 0) return [];
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / count);
  const remainder = cents - base * count;
  return Array.from({ length: count }, (_, i) => (base + (i < remainder ? 1 : 0)) / 100);
}

/**
 * Unpaid debts in one ticket that involve the owner.
 * @returns {{ personId: string, direction: 'owedToMe'|'iOwe', amount: number }[]}
 */
export function pendingDebts(ticket) {
  return ticket.shares
    .filter((s) => !s.paid && !s.gift && s.amount > 0 && s.personId !== ticket.paidBy)
    .flatMap((s) => {
      if (ticket.paidBy === ME) return [{ personId: s.personId, direction: 'owedToMe', amount: s.amount }];
      if (s.personId === ME) return [{ personId: ticket.paidBy, direction: 'iOwe', amount: s.amount }];
      return [];
    });
}

/**
 * Groups pending debts by person.
 * @returns {Object<string, { owedToMe: number, iOwe: number, items: { ticket: object, direction: string, amount: number }[] }>}
 */
export function computeBalances(tickets) {
  const balances = {};
  for (const ticket of tickets) {
    for (const debt of pendingDebts(ticket)) {
      const entry = (balances[debt.personId] ??= { owedToMe: 0, iOwe: 0, items: [] });
      entry[debt.direction] = roundCents(entry[debt.direction] + debt.amount);
      entry.items.push({ ticket, direction: debt.direction, amount: debt.amount });
    }
  }
  return balances;
}

/** Positive: the person owes the owner. Negative: the owner owes them. */
export const netBalance = (entry) => roundCents(entry.owedToMe - entry.iOwe);

/**
 * Prize the owner would actually receive from one ticket, after tax.
 * The tax-free allowance is split in proportion to each participant's share.
 * This is an estimate, not tax advice.
 */
export function estimateNetPrize(ticket) {
  const mine = myShare(ticket);
  const total = ticketTotal(ticket);
  if (!ticket.prize || !mine || !total) return 0;
  // The prize and the tax-free allowance are both per décimo.
  const quantity = ticket.quantity ?? 1;
  const fraction = mine / total;
  const gross = ticket.prize * quantity * fraction;
  const taxFree = TAX_FREE_AMOUNT * quantity * fraction;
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
 * Marks every pending debt between the owner and `personId` in this ticket as paid.
 * @returns {object|null} The updated ticket, or null if nothing changed.
 */
export function settleWith(ticket, personId) {
  let changed = false;
  const shares = ticket.shares.map((s) => {
    const involvesBoth =
      (ticket.paidBy === ME && s.personId === personId) ||
      (ticket.paidBy === personId && s.personId === ME);
    if (involvesBoth && !s.paid) {
      changed = true;
      return { ...s, paid: true };
    }
    return s;
  });
  return changed ? { ...ticket, shares } : null;
}
