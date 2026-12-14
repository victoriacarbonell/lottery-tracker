/**
 * Data model: shapes, constants and migration of stored data.
 *
 * @typedef {{ name: string, createdAt: number }} Person
 *
 * @typedef {Object} Share  How much one participant puts into a ticket.
 * @property {string}  personId  A person id, or ME for the app's owner.
 * @property {number}  amount    Value of this participant's part of the ticket, in euros.
 *                               It also sets their part of any prize.
 * @property {boolean} paid      Whether this participant has paid the payer back.
 * @property {boolean} gift      The payer gave this part away: it costs this participant
 *                               nothing and is never owed back.
 *
 * @typedef {Object} Ticket  One "décimo" (a tenth of a lottery ticket).
 * @property {string}  name       Friendly label, e.g. "Décimo de la peluquería".
 * @property {string}  number     The 5-digit lottery number.
 * @property {'navidad'|'nino'} draw  Which draw it belongs to.
 * @property {string}  place      Where it was bought.
 * @property {number}  price      What one décimo cost.
 * @property {number}  quantity   How many décimos with this number the entry covers (usually 1).
 * @property {string}  paidBy     Who paid for it up front (person id or ME).
 * @property {Share[]} shares     Who takes part and how much each one puts in.
 * @property {string}  notes
 * @property {number}  prize      Prize per décimo after the draw (0 = none / unknown).
 * @property {number}  createdAt
 *
 * @typedef {{ ticketId: string, dataUrl: string, createdAt: number }} Photo
 *
 * @typedef {{ people: Object<string, Person>, tickets: Object<string, Ticket>, photos: Object<string, Photo> }} AppState
 */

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
  }

  for (const [id, ticket] of Object.entries(raw.tickets ?? {})) {
    state.tickets[id] = migrateTicket(ticket ?? {});
  }

  for (const [id, photo] of Object.entries(raw.photos ?? {})) {
    const dataUrl = photo?.dataUrl ?? photo?.d;
    // Only accept inline images: anything else could be unsafe to render.
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) continue;
    state.photos[id] = {
      ticketId: String(photo.ticketId ?? photo.t ?? ''),
      dataUrl,
      createdAt: Number(photo.createdAt ?? photo.at) || 0,
    };
  }

  return state;
}

/** @returns {Ticket} */
function migrateTicket(t) {
  return {
    name: String(t.name ?? ''),
    number: String(t.number ?? t.num ?? ''),
    draw: t.draw === 'nino' ? 'nino' : 'navidad',
    place: String(t.place ?? ''),
    price: Number(t.price) || 0,
    quantity: Math.max(1, Math.round(Number(t.quantity) || 1)),
    paidBy: String(t.paidBy ?? t.payer ?? ME),
    shares: (Array.isArray(t.shares) ? t.shares : []).map((s) => ({
      personId: String(s.personId ?? s.p),
      amount: Number(s.amount ?? s.a) || 0,
      paid: Boolean(s.paid ?? s.ok),
      gift: Boolean(s.gift),
    })),
    notes: String(t.notes ?? ''),
    prize: Number(t.prize) || 0,
    createdAt: Number(t.createdAt ?? t.at) || 0,
  };
}
