/**
 * Turns whatever was stored, or comes from a backup or another phone, into a clean AppState
 * (see model.js). It upgrades data from older versions and drops what could be unsafe.
 */
import { ME, AVATAR_COLOURS, emptyState, leastUsedColours } from './model.js';
import { splitByWeights, round6 } from './calculations.js';
import { KINDS } from './merge.js';
import { GAMES, NACIONAL_DRAWS, cleanBets, isDateStamp, dateStamp, nextDrawDate } from './games.js';
/** @import { AppState, Person, Photo, Group, Ticket } from './model.js' */

const text = (value) => String(value ?? '');
const number = (value) => Number(value) || 0;
const positive = (value) => Math.max(0, number(value));
const countOf = (value) => Math.max(1, Math.round(Number(value) || 1));
const validTime = (value) => (Number.isFinite(value) && value > 0 ? value : 0);

/**
 * The same ids with each value changed; what `change` turns into null is left out.
 * @template T
 * @param {Object<string, any> | undefined} items
 * @param {(item: any) => T | null} change
 * @returns {{ [id: string]: T }}
 */
function mapValues(items, change) {
  /** @type {{ [id: string]: T }} */
  const result = {};
  for (const [id, item] of Object.entries(items ?? {})) {
    const changed = change(item ?? {});
    if (changed) result[id] = changed;
  }
  return result;
}

/**
 * Also upgrades data saved by the first version of the app, which used
 * short keys (num, payer, shares[].p/.a/.ok, photos[].t/.d, at).
 * @returns {AppState}
 */
export function migrateState(raw) {
  const state = emptyState();
  if (!raw || typeof raw !== 'object') return state;

  state.people = mapValues(raw.people, migratePerson);
  giveMissingColours(state.people);
  state.tickets = mapValues(raw.tickets, migrateTicket);
  state.photos = mapValues(raw.photos, migratePhoto);
  state.groups = mapValues(raw.groups, (group) => migrateGroup(group, state.people));
  for (const kind of KINDS) keepTimes(state, raw, kind);
  return state;
}

/* ---------- people, photos and groups ---------- */

/** A real photo: JPEG, PNG, WebP or GIF, base64. Anything else (SVG, odd text) is dropped. */
const isImageDataUrl = (value) =>
  typeof value === 'string' && /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);

function migratePerson(p) {
  /** @type {Person} */
  const person = {
    name: text(p.name),
    createdAt: number(p.createdAt ?? p.at),
    colour: AVATAR_COLOURS.includes(p.colour) ? p.colour : '', // see giveMissingColours
  };
  if (isImageDataUrl(p.photo)) person.photo = p.photo;
  return person;
}

/** People saved before colours existed get the first free ones, oldest first, so it is the same on every load. */
function giveMissingColours(people) {
  const withoutColour = Object.values(people)
    .filter((p) => !p.colour)
    .sort((a, b) => a.createdAt - b.createdAt);
  for (const person of withoutColour) [person.colour] = leastUsedColours(people);
}

/** @returns {Photo | null} */
function migratePhoto(photo) {
  const dataUrl = photo.dataUrl ?? photo.d;
  if (!isImageDataUrl(dataUrl)) return null;
  return { ticketId: text(photo.ticketId ?? photo.t), dataUrl, createdAt: number(photo.createdAt ?? photo.at) };
}

/** Groups only keep people that still exist, each one once. @returns {Group} */
function migrateGroup(group, people) {
  const members = Array.isArray(group.members) ? group.members.map(String) : [];
  return {
    name: text(group.name),
    members: [...new Set(members)].filter((personId) => people[personId]),
    createdAt: number(group.createdAt),
  };
}

/** When each thing of a kind last changed or was deleted, where it is known. */
function keepTimes(state, raw, kind) {
  for (const [id, item] of Object.entries(state[kind])) {
    const updatedAt = validTime(raw[kind][id]?.updatedAt);
    if (updatedAt) item.updatedAt = updatedAt;
  }
  for (const [id, time] of Object.entries(raw.deleted?.[kind] ?? {})) {
    if (validTime(time) && !state[kind][id]) state.deleted[kind][id] = time;
  }
}

/* ---------- tickets ---------- */

/** @returns {Ticket} */
function migrateTicket(stored) {
  const t = withCurrentKeys(stored);
  const game = Object.hasOwn(GAMES, t.game) ? t.game : 'nacional';
  const ticket = {
    game,
    name: text(t.name),
    ...drawFields(t, game),
    bets: cleanBets(game, t.bets),
    reintegro: GAMES[game].reintegro ? cleanReintegro(t.reintegro) : null,
    place: text(t.place),
    price: number(t.price),
    paidBy: String(t.paidBy),
    shares: [],
    customPayment: Boolean(t.customPayment),
    partsUnit: 'decimo',
    notes: text(t.notes),
    prize: number(t.prize),
    prizeChecked: Boolean(t.prizeChecked) || Number(t.prize) > 0,
    createdAt: number(t.createdAt),
  };
  return { ...ticket, ...migrateShares(t, ticket) };
}

const withCurrentKeys = (t) => ({
  ...t,
  number: t.number ?? t.num,
  paidBy: t.paidBy ?? t.payer ?? ME,
  createdAt: t.createdAt ?? t.at,
});

/** What only the Lotería Nacional has, or only the other games: those are one ticket each. */
function drawFields(t, game) {
  if (game !== 'nacional') {
    return {
      number: '',
      draw: '',
      drawDate: migrateDrawDate(t, game, ''),
      quantity: 1,
      prizeBets: countOf(t.prizeBets),
    };
  }
  const draw = Object.hasOwn(NACIONAL_DRAWS, t.draw) ? t.draw : 'navidad';
  return {
    number: text(t.number),
    draw,
    drawDate: migrateDrawDate(t, game, draw),
    quantity: countOf(t.quantity),
    prizeBets: 1,
  };
}

/**
 * The day of the draw. Tickets saved before the app knew other games had no date:
 * they were all for Navidad or El Niño of the season they were saved in.
 */
function migrateDrawDate(t, game, draw) {
  if (isDateStamp(t.drawDate)) return t.drawDate;
  const saved = dateStamp(Number(t.createdAt) || Date.now());
  // From July on, El Niño is the one of next January.
  if (draw === 'nino')
    return nextDrawDate(game, draw, saved.slice(5, 7) >= '07' ? saved : `${saved.slice(0, 4)}-01-01`);
  if (draw === 'navidad') return `${saved.slice(0, 4)}-12-22`;
  return nextDrawDate(game, draw, saved);
}

/** A reintegro from 0 to 9, or null if it is not known. */
function cleanReintegro(value) {
  if (value === null || value === undefined || value === '') return null;
  const digit = Number(value);
  return Number.isInteger(digit) && digit >= 0 && digit <= 9 ? digit : null;
}

/** The shares, and customPayment when the oldest format needs it. */
function migrateShares(t, ticket) {
  const stored = Array.isArray(t.shares) ? t.shares : [];
  if (stored.some((s) => s.parts === undefined)) return convertLegacyShares(stored, ticket);
  const shares = stored.map((s) => ({
    personId: String(s.personId),
    parts: positive(s.parts),
    paid: Boolean(s.paid),
    ...(ticket.customPayment && s.contribution !== undefined ? { contribution: positive(s.contribution) } : {}),
  }));
  return { shares: t.partsUnit === 'decimo' ? shares : relativePartsToDecimos(shares, ticket.quantity) };
}

/** Parts saved before they were counted in décimos were relative (1, 1, 1): turn them into décimos (⅓ each). */
function relativePartsToDecimos(shares, quantity) {
  const total = shares.reduce((sum, s) => sum + s.parts, 0);
  if (!total) return shares;
  return shares.map((s) => ({ ...s, parts: snapToFraction((s.parts / total) * quantity, 0) }));
}

/**
 * Turns 0.3335 décimos (6.67 € of 20 €) into ⅓: the closest fraction with a denominator
 * up to 12, if it is worth the same to within a cent.
 */
function snapToFraction(decimos, price) {
  for (let den = 1; den <= 12; den++) {
    const fraction = Math.round(decimos * den) / den;
    const tolerance = price > 0 ? 0.011 / price : 1e-3;
    if (Math.abs(fraction - decimos) <= tolerance) return round6(fraction);
  }
  return round6(decimos);
}

/**
 * Converts shares saved by earlier versions, where each person had one amount in euros
 * (their part and their payment at once, or nothing to pay if it was a gift).
 * Amounts become décimos (10 € of a 20 € décimo → ½), and what each person had to pay
 * is kept exactly: if "each pays their part" would change it, custom payments are used.
 */
function convertLegacyShares(oldShares, ticket) {
  const unit = ticket.price > 0 ? ticket.price : 1;
  const shares = oldShares.map((s) => {
    const amount = number(s.amount ?? s.a);
    return {
      personId: String(s.personId ?? s.p),
      parts: snapToFraction(amount / unit, ticket.price),
      paid: Boolean(s.paid ?? s.ok),
      contribution: s.gift ? 0 : amount,
    };
  });

  const total = Math.round(ticket.price * ticket.quantity * 100) / 100;
  const values = splitByWeights(
    total,
    shares.map((s) => s.parts),
  );
  const sameAsParts = shares.every(
    (s, i) => s.personId === ticket.paidBy || Math.abs(values[i] - s.contribution) < 0.005,
  );
  return {
    customPayment: !sameAsParts,
    // Whoever paid covers whatever the others don't put in, so only the others keep an amount.
    shares: shares.map(({ contribution, ...rest }) =>
      sameAsParts || rest.personId === ticket.paidBy ? rest : { ...rest, contribution },
    ),
  };
}
