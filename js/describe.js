/**
 * A ticket told in plain words, shown before saving so anyone can check it is what
 * they meant without working out fractions: "Lo jugáis 26 personas: cada persona lleva
 * 1/26 de décimo. Los otros 25 te tienen que devolver 0,77 € cada uno."
 * Pure: it returns sentences as plain text (escape them before putting them in HTML).
 */
import { ME } from './model.js';
import { ticketTotal, participants, payments, roundCents } from './calculations.js';
import { formatEuro, formatParts } from './utils.js';
import { unitOf } from './games.js';
import { personName } from './views.js';

/** "tú, Carmen y Javier" */
export const listJoin = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`);

const same = (a, b) => Math.abs(a - b) < 1e-6;
const MAX_NAMES = 4;

/** "0,77 €", or "entre 0,76 € y 0,77 €" when the cents could not be split evenly. */
function amountRange(amounts) {
  const low = Math.min(...amounts);
  const high = Math.max(...amounts);
  return same(low, high) ? formatEuro(low) : `entre ${formatEuro(low)} y ${formatEuro(high)}`;
}

/**
 * @param {object} state  For people's names.
 * @param {object} ticket  game, price, quantity, paidBy, customPayment and shares, as in the model.
 * @returns {string[]} Sentences, in order.
 */
export function describeTicket(state, ticket) {
  const name = (id) => (id === ME ? 'tú' : personName(state, id));
  const total = ticketTotal(ticket);
  const quantity = ticket.quantity ?? 1;
  const payerIsMe = ticket.paidBy === ME;
  const unit = unitOf(ticket);
  const parts = (n) => formatParts(n, unit);
  const sentences = [];

  sentences.push(
    quantity > 1
      ? `Son ${quantity} ${unit}s de ${formatEuro(ticket.price)}: ${formatEuro(total)} en total, ${payerIsMe ? 'que pagas tú' : `que pagó ${name(ticket.paidBy)}`}.`
      : `Cuesta ${formatEuro(total)} y ${payerIsMe ? 'lo pagas tú' : `lo pagó ${name(ticket.paidBy)}`}.`,
  );

  const rows = participants(ticket);
  const players = rows.filter((r) => r.share && r.parts > 0);
  if (!players.length) {
    sentences.push('Todavía no has marcado a nadie que lo juegue.');
    return sentences;
  }

  // Who plays it, and how much each one has.
  const iPlay = players.some((r) => r.personId === ME);
  const names = [...players].sort((a, b) => (a.personId === ME ? -1 : b.personId === ME ? 1 : 0)).map((r) => name(r.personId));
  const equal = players.every((r) => same(r.parts, players[0].parts));
  if (players.length === 1) {
    sentences.push(iPlay ? 'Es entero para ti.' : `Es entero para ${names[0]}.`);
  } else {
    const who = players.length <= MAX_NAMES
      ? listJoin(names)
      : `${players.length} personas${iPlay ? ` (tú y ${players.length - 1} más)` : ''}`;
    const verb = iPlay ? 'Lo jugáis' : 'Lo juegan';
    sentences.push(
      equal
        ? `${verb} ${who}: cada persona lleva ${parts(players[0].parts)}.`
        : players.length <= MAX_NAMES
          ? `${verb} ${listJoin(players.map((r) => `${name(r.personId)} (${parts(r.parts)})`))}.`
          : `${verb} ${who}, con partes distintas.`,
    );
  }

  // Money. Only debts with the owner matter: the app does not track what others owe each other.
  const others = rows.filter((r) => !r.isPayer && r.share);
  if (payerIsMe) {
    const owing = others.filter((r) => r.puts > 0);
    const gifted = others.filter((r) => r.giftReceived > 0);
    if (owing.length === 1) {
      sentences.push(`${name(owing[0].personId)} te tiene que devolver ${formatEuro(owing[0].puts)}.`);
    } else if (owing.length > 1) {
      const sum = roundCents(owing.reduce((total, r) => total + r.puts, 0));
      const who = owing.length <= MAX_NAMES ? listJoin(owing.map((r) => name(r.personId))) : `Los otros ${owing.length}`;
      sentences.push(`${who} te tienen que devolver ${amountRange(owing.map((r) => r.puts))} cada uno (${formatEuro(sum)} en total).`);
    }
    if (gifted.length && !owing.length) {
      sentences.push(
        gifted.length === 1
          ? `Es un regalo tuyo: ${name(gifted[0].personId)} no te tiene que devolver nada.`
          : 'Es un regalo tuyo: nadie te tiene que devolver nada.',
      );
    } else if (gifted.length) {
      const giftTotal = roundCents(gifted.reduce((total, r) => total + r.giftReceived, 0));
      sentences.push(
        gifted.length <= MAX_NAMES
          ? `Regalas ${listJoin(gifted.map((r) => `${formatEuro(r.giftReceived)} a ${name(r.personId)}`))}.`
          : `Regalas ${formatEuro(giftTotal)} entre ${gifted.length} personas.`,
      );
    }
    if (others.length) sentences.push(`Al final, a ti te cuesta ${formatEuro(payments(ticket)[ME] ?? 0)}.`);
  } else if (iPlay) {
    const mine = rows.find((r) => r.personId === ME);
    sentences.push(
      mine.puts > 0
        ? `Tú le tienes que devolver ${formatEuro(mine.puts)} a ${name(ticket.paidBy)}.`
        : `Te lo regala ${name(ticket.paidBy)}: no le debes nada.`,
    );
  } else {
    sentences.push('Tú no lo juegas ni pones dinero: solo lo tienes apuntado.');
  }

  // Prize.
  if (players.length === 1) sentences.push(`Si toca, el premio es ${iPlay ? 'para ti' : `para ${names[0]}`}.`);
  else sentences.push(`Si toca, el premio se reparte ${equal ? 'a partes iguales' : 'según lo que lleva cada persona'}.`);

  return sentences;
}
