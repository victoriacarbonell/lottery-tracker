/**
 * Data model: shapes, constants and migration of stored data.
 *
 * A ticket keeps two things apart:
 *   - participation: what part of the décimo (and of any prize) belongs to each person,
 *     as a number of parts;
 *   - payment: how much money each person puts in. By default each person pays for
 *     their own part; with customPayment, each one puts in whatever was agreed, and
 *     whoever paid for the ticket covers the rest.
 * Gifts are not stored: someone who puts in less than their part is worth received a
 * gift, and someone who puts in more gave one.
 *
 * @typedef {{ name: string, createdAt: number, colour: string, photo?: string }} Person
 *   colour: background of their avatar when there is no photo. photo: small square JPEG data URL.
 *
 * @typedef {Object} Share  One participant of a ticket.
 * @property {string}  personId       A person id, or ME for the app's owner.
 * @property {number}  parts          Their part of the ticket, relative to the others' (1 each by default).
 * @property {number}  [contribution] Euros they put in. Only used with customPayment, and never
 *                                    for whoever paid for the ticket (they cover the rest).
 * @property {boolean} paid           Whether they have paid the payer back.
 *
 * @typedef {Object} Ticket  One "décimo" (a tenth of a lottery ticket).
 * @property {string}  name       Friendly label, e.g. "Décimo de la peluquería".
 * @property {string}  number     The 5-digit lottery number.
 * @property {'navidad'|'nino'} draw  Which draw it belongs to.
 * @property {string}  place      Where it was bought.
 * @property {number}  price      What one décimo cost.
 * @property {number}  quantity   How many décimos with this number the entry covers (usually 1).
 * @property {string}  paidBy     Who paid for it up front (person id or ME).
 * @property {Share[]} shares     Who takes part, and how big each part is.
 * @property {boolean} customPayment  Whether people put in amounts other than their part is worth.
 * @property {string}  notes
 * @property {number}  prize      Prize per décimo after the draw (0 = none / unknown).
 * @property {number}  createdAt
 *
 * @typedef {{ ticketId: string, dataUrl: string, createdAt: number }} Photo
 *
 * @typedef {{ people: Object<string, Person>, tickets: Object<string, Ticket>, photos: Object<string, Photo> }} AppState
 */

import { splitByWeights } from './calculations.js';

/** Id used for the app's owner ("Yo"). Never stored as a Person. */
export const ME = 'me';

export const DEFAULT_TICKET_PRICE = 20;

export const DRAWS = { navidad: 'Navidad', nino: 'El Niño' };

/** Official prizes per décimo for the Christmas draw (Sorteo de Navidad). */
export const PRIZES = [
  ['El Gordo', 400000],
  ['Segundo', 125000],
  ['Tercero', 50000],
  ['Cuarto', 20000],
  ['Quinto', 6000],
  ['Pedrea', 100],
  ['Reintegro', 20],
];

/** @returns {AppState} */
/** Soft avatar colours, as far apart as possible so people are easy to tell apart. */
export const AVATAR_COLOURS = [
  '#f4b6b6', '#b8dcf0', '#c5e5b8', '#e0c6f2', '#f9b98f', '#bfe9e2',
  '#f6c7e1', '#dde8a6', '#c9cdf5', '#d9c3ad', '#9bb7ff', '#f4d2b4',
];
/** The owner's own colour, not used for anyone else. */
export const ME_COLOUR = '#f5d06a';

/** The colours used the fewest times so far: all of them until every one is taken. */
function leastUsedColours(people) {
  const uses = new Map(AVATAR_COLOURS.map((c) => [c, 0]));
  for (const person of Object.values(people)) if (uses.has(person.colour)) uses.set(person.colour, uses.get(person.colour) + 1);
  const fewest = Math.min(...uses.values());
  return AVATAR_COLOURS.filter((c) => uses.get(c) === fewest);
}

/** A random colour that nobody has yet (or as few people as possible). */
export function pickColour(people) {
  const options = leastUsedColours(people);
  return options[Math.floor(Math.random() * options.length)];
}

export const emptyState = () => ({ people: {}, tickets: {}, photos: {} });

/**
 * Turns whatever was stored (or imported from a backup) into a clean AppState.
 * Also upgrades data saved by the first version of the app, which used
 * short keys (num, payer, shares[].p/.a/.ok, photos[].t/.d, at).
 * @returns {AppState}
 */
export function migrateState(raw) {
  const state = emptyState();
  if (!raw || typeof raw !== 'object') return state;

  for (const [id, person] of Object.entries(raw.people ?? {})) {
    state.people[id] = {
      name: String(person?.name ?? ''),
      createdAt: Number(person?.createdAt ?? person?.at) || 0,
    };
    if (AVATAR_COLOURS.includes(person?.colour)) state.people[id].colour = person.colour;
    if (isImageDataUrl(person?.photo)) state.people[id].photo = person.photo;
  }
  // People saved before colours existed get the first free ones, oldest first, so it is the same on every load.
  const withoutColour = Object.values(state.people).filter((p) => !p.colour).sort((a, b) => a.createdAt - b.createdAt);
  for (const person of withoutColour) person.colour = leastUsedColours(state.people)[0];

  for (const [id, ticket] of Object.entries(raw.tickets ?? {})) {
    state.tickets[id] = migrateTicket(ticket ?? {});
  }

  for (const [id, photo] of Object.entries(raw.photos ?? {})) {
    const dataUrl = photo?.dataUrl ?? photo?.d;
    if (!isImageDataUrl(dataUrl)) continue;
    state.photos[id] = {
      ticketId: String(photo.ticketId ?? photo.t ?? ''),
      dataUrl,
      createdAt: Number(photo.createdAt ?? photo.at) || 0,
    };
  }

  return state;
}

/** Only inline images are accepted: anything else could be unsafe to render. */
const isImageDataUrl = (value) => typeof value === 'string' && value.startsWith('data:image/');

/** @returns {Ticket} */
function migrateTicket(t) {
  const ticket = {
    name: String(t.name ?? ''),
    number: String(t.number ?? t.num ?? ''),
    draw: t.draw === 'nino' ? 'nino' : 'navidad',
    place: String(t.place ?? ''),
    price: Number(t.price) || 0,
    quantity: Math.max(1, Math.round(Number(t.quantity) || 1)),
    paidBy: String(t.paidBy ?? t.payer ?? ME),
    shares: [],
    customPayment: Boolean(t.customPayment),
    notes: String(t.notes ?? ''),
    prize: Number(t.prize) || 0,
    createdAt: Number(t.createdAt ?? t.at) || 0,
  };
  const shares = Array.isArray(t.shares) ? t.shares : [];
  const isLegacy = shares.some((s) => s.parts === undefined);
  if (isLegacy) Object.assign(ticket, convertLegacyShares(shares, ticket));
  else {
    ticket.shares = shares.map((s) => ({
      personId: String(s.personId),
      parts: Math.max(0, Number(s.parts) || 0),
      paid: Boolean(s.paid),
      ...(ticket.customPayment && s.contribution !== undefined ? { contribution: Math.max(0, Number(s.contribution) || 0) } : {}),
    }));
  }
  return ticket;
}

/**
 * Converts shares saved by earlier versions, where each person had one amount in euros
 * (their part and their payment at once, or nothing to pay if it was a gift).
 * Amounts become parts (10 € / 10 € / 20 € → 1 / 1 / 2), and what each person had to pay
 * is kept exactly: if "each pays their part" would change it, custom payments are used.
 */
function convertLegacyShares(oldShares, ticket) {
  const old = oldShares.map((s) => ({
    personId: String(s.personId ?? s.p),
    amount: Number(s.amount ?? s.a) || 0,
    paid: Boolean(s.paid ?? s.ok),
    gift: Boolean(s.gift),
  }));
  const positive = old.map((s) => s.amount).filter((a) => a > 0);
  const unit = positive.length ? Math.min(...positive) : 1;
  const shares = old.map((s) => ({
    personId: s.personId,
    parts: niceNumber(s.amount / unit),
    paid: s.paid,
    contribution: s.gift ? 0 : s.amount,
  }));

  const total = Math.round(ticket.price * ticket.quantity * 100) / 100;
  const values = splitByWeights(total, shares.map((s) => s.parts));
  const sameAsParts = shares.every((s, i) => s.personId === ticket.paidBy || Math.abs(values[i] - s.contribution) < 0.005);
  return {
    customPayment: !sameAsParts,
    // Whoever paid covers whatever the others don't put in, so only the others keep an amount.
    shares: shares.map(({ contribution, ...rest }) =>
      sameAsParts || rest.personId === ticket.paidBy ? rest : { ...rest, contribution }),
  };
}

/** Rounds 1.0015 to 1 and 2.5 stays 2.5, so converted parts look like what people meant. */
function niceNumber(n) {
  const whole = Math.round(n);
  return Math.abs(n - whole) < 0.02 * Math.max(1, whole) ? whole : Math.round(n * 100) / 100;
}
