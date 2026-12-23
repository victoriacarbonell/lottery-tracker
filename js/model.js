/**
 * Data model: shapes, constants and migration of stored data.
 *
 * A ticket keeps two things apart:
 *   - participation: what part of the décimos (and of any prize) belongs to each person,
 *     in décimos: ½ is half a décimo, 1 is a whole one;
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
 * @property {number}  parts          How many décimos are theirs: 0.5 for half, 0.333333 for a third, 1 for one.
 *                                    They should add up to the ticket's quantity; if not, they count in proportion.
 * @property {number}  [contribution] Euros they put in. Only used with customPayment, and never
 *                                    for whoever paid for the ticket (they cover the rest).
 * @property {boolean} paid           Whether they have paid the payer back.
 *
 * @typedef {Object} Ticket  One entry: décimos of the Lotería Nacional, or one ticket of another game.
 * @property {string}  game       A key of GAMES (games.js): 'nacional', 'euromillones', 'quiniela'…
 * @property {string}  name       Friendly label, e.g. "Décimo de la peluquería". May be empty.
 * @property {string}  number     The 5-digit lottery number (Lotería Nacional only).
 * @property {string}  draw       Lotería Nacional only: a key of NACIONAL_DRAWS ('navidad', 'nino', 'jueves', 'sabado').
 * @property {string}  drawDate   Day of the draw, YYYY-MM-DD.
 * @property {object[]} bets      Other games: the bets on the ticket (see cleanBets in games.js).
 * @property {number|null} reintegro  La Primitiva and Bonoloto: the reintegro, 0 to 9, if known.
 * @property {string}  place      Where it was bought.
 * @property {number}  price      What one décimo cost, or the whole ticket in other games.
 * @property {number}  quantity   How many décimos with this number the entry covers (usually 1; always 1 in other games).
 * @property {string}  paidBy     Who paid for it up front (person id or ME).
 * @property {Share[]} shares     Who takes part, and how big each part is.
 * @property {boolean} customPayment  Whether people put in amounts other than their part is worth.
 * @property {string}  notes
 * @property {number}  prize      Prize per décimo after the draw, or for the whole ticket in other games (0 = none / unknown).
 * @property {number}  prizeBets  Other games: how many bets of the ticket won (each has its own tax-free amount).
 * @property {boolean} prizeChecked  Whether someone looked after the draw: with no prize, it did not win.
 * @property {number}  createdAt
 *
 * @typedef {{ ticketId: string, dataUrl: string, createdAt: number }} Photo
 *
 * @typedef {{ name: string, members: string[], createdAt: number }} Group
 *   A saved set of people, such as "Familia", to tick all of them at once in a ticket.
 *   members: person ids (never ME).
 *
 * @typedef {{ people: Object<string, Person>, tickets: Object<string, Ticket>, photos: Object<string, Photo>,
 *   groups: Object<string, Group>, deleted: Object<string, Object<string, number>> }} AppState
 *   Everything also has updatedAt, when it last changed, and deleted keeps when each thing was
 *   deleted, by kind and id: both are for merging two versions of the data (see merge.js).
 */

import { splitByWeights, round6 } from './calculations.js';
import { KINDS } from './merge.js';
import { GAMES, NACIONAL_DRAWS, cleanBets, isDateStamp, dateStamp, nextDrawDate } from './games.js';

/** Id used for the app's owner ("Yo"). Never stored as a Person. */
export const ME = 'me';

const APP_ID = 'loteria-navidad';

/** The data as text, for a backup or for the cloud, with a mark to recognise it. */
export const serialize = (state) => JSON.stringify({ app: APP_ID, version: 2, createdAt: new Date().toISOString(), ...state });

/** What serialize() wrote, not yet migrated. Throws if it is anything else. */
export function deserialize(text) {
  const data = JSON.parse(text);
  if (data?.app !== APP_ID) throw new Error('Not a copy of this app');
  return data;
}

/**
 * Prizes per décimo of the Christmas draw (Sorteo de Navidad), from the official programme,
 * with what each one means in plain words. A décimo can win several of the small ones at
 * once (a centena, the last two digits and the reintegro, say): they add up.
 * @type {{ id: string, label: string, amount: number, text: string }[]}
 */
export const PRIZES = [
  { id: 'gordo', label: 'El Gordo', amount: 400000, text: 'El primer premio: tu número es el que ha salido como Gordo.' },
  { id: 'segundo', label: 'Segundo', amount: 125000, text: 'El segundo premio: hay uno.' },
  { id: 'tercero', label: 'Tercero', amount: 50000, text: 'El tercer premio: hay uno.' },
  { id: 'cuarto', label: 'Cuarto', amount: 20000, text: 'Hay dos cuartos premios.' },
  { id: 'quinto', label: 'Quinto', amount: 6000, text: 'Hay ocho quintos premios.' },
  { id: 'aprox1', label: 'Aproximación al Gordo', amount: 2000, text: 'Tu número es el de justo antes o justo después del Gordo. Si el Gordo es el 12345: el 12344 y el 12346.' },
  { id: 'aprox2', label: 'Aproximación al segundo', amount: 1250, text: 'Tu número es el de justo antes o justo después del segundo premio.' },
  { id: 'aprox3', label: 'Aproximación al tercero', amount: 960, text: 'Tu número es el de justo antes o justo después del tercer premio.' },
  { id: 'pedrea', label: 'Pedrea', amount: 100, text: 'Los premios pequeños que cantan los niños durante todo el sorteo (son 1.794 números). Si tu número sale en la lista con 1.000 € «por serie», es pedrea.' },
  { id: 'centena', label: 'Centena', amount: 100, text: 'Las tres primeras cifras de tu número son las mismas que las del Gordo, el segundo, el tercero o un cuarto. Si el Gordo es el 12345: del 12300 al 12399.' },
  { id: 'terminacion', label: 'Dos últimas cifras', amount: 100, text: 'Tu número acaba en las mismas dos cifras que el Gordo, el segundo o el tercero. Si el Gordo es el 12345: todos los que acaban en 45.' },
  { id: 'reintegro', label: 'Reintegro', amount: 20, text: 'Tu número acaba en la misma cifra que el Gordo: te devuelven lo que costó el décimo.' },
];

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

/**
 * How the money of a ticket goes, as the form shows it:
 *   'parts'  – each person pays for their own part;
 *   'gift'   – whoever paid gives it: nobody else puts anything in;
 *   'custom' – each person puts in what was agreed, and whoever paid covers the rest.
 * A gift is stored as customPayment with everyone else putting in 0 €.
 */
export function payModeOf(ticket) {
  const others = ticket.shares.filter((s) => s.personId !== ticket.paidBy);
  if (!ticket.customPayment || !others.length) return 'parts';
  return others.every((s) => !(s.contribution > 0)) ? 'gift' : 'custom';
}

/** @returns {AppState} */
export const emptyState = () => ({
  people: {}, tickets: {}, photos: {}, groups: {}, deleted: { people: {}, tickets: {}, photos: {}, groups: {} },
});

const validTime = (value) => (Number.isFinite(value) && value > 0 ? value : 0);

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

  // Groups only keep people that still exist, each one once.
  for (const [id, group] of Object.entries(raw.groups ?? {})) {
    const members = Array.isArray(group?.members) ? group.members.map(String) : [];
    state.groups[id] = {
      name: String(group?.name ?? ''),
      members: [...new Set(members)].filter((personId) => state.people[personId]),
      createdAt: Number(group?.createdAt) || 0,
    };
  }

  for (const kind of KINDS) {
    for (const [id, item] of Object.entries(state[kind])) {
      const updatedAt = validTime(raw[kind][id]?.updatedAt);
      if (updatedAt) item.updatedAt = updatedAt;
    }
    for (const [id, time] of Object.entries(raw.deleted?.[kind] ?? {})) {
      if (validTime(time) && !state[kind][id]) state.deleted[kind][id] = time;
    }
  }

  return state;
}

/** A real photo: JPEG, PNG, WebP or GIF, base64. Anything else (SVG, odd text) is dropped. */
const isImageDataUrl = (value) => typeof value === 'string' && /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);

/**
 * The day of the draw. Tickets saved before the app knew other games had no date:
 * they were all for Navidad or El Niño of the season they were saved in.
 */
function migrateDrawDate(t, game, draw) {
  if (isDateStamp(t.drawDate)) return t.drawDate;
  const saved = dateStamp(Number(t.createdAt ?? t.at) || Date.now());
  // From July on, El Niño is the one of next January.
  if (draw === 'nino') return nextDrawDate(game, draw, saved.slice(5, 7) >= '07' ? saved : `${saved.slice(0, 4)}-01-01`);
  if (draw === 'navidad') return `${saved.slice(0, 4)}-12-22`;
  return nextDrawDate(game, draw, saved);
}

/** @returns {Ticket} */
function migrateTicket(t) {
  const game = Object.hasOwn(GAMES, t.game) ? t.game : 'nacional';
  const nacional = game === 'nacional';
  const draw = nacional ? (Object.hasOwn(NACIONAL_DRAWS, t.draw) ? t.draw : 'navidad') : '';
  const reintegro = Number(t.reintegro);
  const ticket = {
    game,
    name: String(t.name ?? ''),
    number: nacional ? String(t.number ?? t.num ?? '') : '',
    draw,
    drawDate: migrateDrawDate(t, game, draw),
    bets: cleanBets(game, t.bets),
    reintegro: GAMES[game].reintegro && t.reintegro !== null && t.reintegro !== '' && Number.isInteger(reintegro) && reintegro >= 0 && reintegro <= 9 ? reintegro : null,
    place: String(t.place ?? ''),
    price: Number(t.price) || 0,
    // Other games are one ticket each; parts are parts of that ticket.
    quantity: nacional ? Math.max(1, Math.round(Number(t.quantity) || 1)) : 1,
    paidBy: String(t.paidBy ?? t.payer ?? ME),
    shares: [],
    customPayment: Boolean(t.customPayment),
    partsUnit: 'decimo',
    notes: String(t.notes ?? ''),
    prize: Number(t.prize) || 0,
    prizeBets: nacional ? 1 : Math.max(1, Math.round(Number(t.prizeBets) || 1)),
    prizeChecked: Boolean(t.prizeChecked) || Number(t.prize) > 0,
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
    // Parts saved before they were counted in décimos were relative (1, 1, 1): turn them into décimos (⅓ each).
    if (t.partsUnit !== 'decimo') {
      const total = ticket.shares.reduce((sum, s) => sum + s.parts, 0);
      if (total > 0) for (const s of ticket.shares) s.parts = snapToFraction((s.parts / total) * ticket.quantity, 0);
    }
  }
  return ticket;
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
  const old = oldShares.map((s) => ({
    personId: String(s.personId ?? s.p),
    amount: Number(s.amount ?? s.a) || 0,
    paid: Boolean(s.paid ?? s.ok),
    gift: Boolean(s.gift),
  }));
  const unit = ticket.price > 0 ? ticket.price : 1;
  const shares = old.map((s) => ({
    personId: s.personId,
    parts: snapToFraction(s.amount / unit, ticket.price),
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

