/**
 * A ticket told in plain words, shown before saving so anyone can check it is what
 * they meant without working out fractions: "Lo jugáis 26 personas: cada persona lleva
 * 1/26 de décimo. Los otros 25 te tienen que devolver 0,77 € cada uno."
 * Pure: it returns sentences as plain text (escape them before putting them in HTML).
 */
import { ME } from '../core/model.js';
import { ticketTotal, participants, payments, roundCents } from '../core/calculations.js';
import { formatEuro, formatParts } from '../shared/utils.js';
import { unitOf } from '../core/games.js';
import { personName } from '../shared/views.js';

/** "tú, Carmen y Javier" */
export const listJoin = (items) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`;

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
  const rows = participants(ticket);
  const players = rows.filter((r) => r.share && r.parts > 0);
  if (!players.length) return [costSentence(ticket, name), 'Todavía no has marcado a nadie que lo juegue.'];
  return [
    costSentence(ticket, name),
    playersSentence(players, unitOf(ticket), name),
    ...moneySentences(ticket, rows, name),
    prizeSentence(players, name),
  ];
}

function costSentence(ticket, name) {
  const total = formatEuro(ticketTotal(ticket));
  const quantity = ticket.quantity ?? 1;
  const payerIsMe = ticket.paidBy === ME;
  if (quantity > 1) {
    const payer = payerIsMe ? 'que pagas tú' : `que pagó ${name(ticket.paidBy)}`;
    return `Son ${quantity} ${unitOf(ticket)}s de ${formatEuro(ticket.price)}: ${total} en total, ${payer}.`;
  }
  return `Cuesta ${total} y ${payerIsMe ? 'lo pagas tú' : `lo pagó ${name(ticket.paidBy)}`}.`;
}

/* ---------- who plays it, and how much each one has ---------- */

const plays = (players) => players.some((r) => r.personId === ME);
const allEqual = (players) => players.every((r) => same(r.parts, players[0].parts));

function playersSentence(players, unit, name) {
  const iPlay = plays(players);
  if (players.length === 1) return iPlay ? 'Es entero para ti.' : `Es entero para ${name(players[0].personId)}.`;
  const verb = iPlay ? 'Lo jugáis' : 'Lo juegan';
  const parts = (r) => formatParts(r.parts, unit);
  if (allEqual(players)) return `${verb} ${playerNames(players, name)}: cada persona lleva ${parts(players[0])}.`;
  if (players.length > MAX_NAMES) return `${verb} ${playerNames(players, name)}, con partes distintas.`;
  return `${verb} ${listJoin(players.map((r) => `${name(r.personId)} (${parts(r)})`))}.`;
}

/** "tú, Carmen y Javier", the owner first, or "26 personas (tú y 25 más)". */
function playerNames(players, name) {
  if (players.length > MAX_NAMES)
    return `${players.length} personas${plays(players) ? ` (tú y ${players.length - 1} más)` : ''}`;
  const isMe = (r) => Number(r.personId === ME);
  return listJoin([...players].sort((a, b) => isMe(b) - isMe(a)).map((r) => name(r.personId)));
}

/* ---------- money: only debts with the owner, the app does not track what others owe each other ---------- */

function moneySentences(ticket, rows, name) {
  if (ticket.paidBy === ME) return whenIPaid(ticket, rows, name);
  const mine = rows.find((r) => r.share && r.parts > 0 && r.personId === ME);
  if (!mine) return ['Tú no lo juegas ni pones dinero: solo lo tienes apuntado.'];
  const payer = name(ticket.paidBy);
  return [
    mine.puts > 0
      ? `Tú le tienes que devolver ${formatEuro(mine.puts)} a ${payer}.`
      : `Te lo regala ${payer}: no le debes nada.`,
  ];
}

function whenIPaid(ticket, rows, name) {
  const others = rows.filter((r) => !r.isPayer && r.share);
  const owing = others.filter((r) => r.puts > 0);
  const gifted = others.filter((r) => r.giftReceived > 0);
  const sentences = [];
  if (owing.length) sentences.push(owedSentence(owing, name));
  if (gifted.length) sentences.push(owing.length ? someGiftsSentence(gifted, name) : allGiftSentence(gifted, name));
  if (others.length) sentences.push(`Al final, a ti te cuesta ${formatEuro(payments(ticket)[ME] ?? 0)}.`);
  return sentences;
}

function owedSentence(owing, name) {
  if (owing.length === 1) return `${name(owing[0].personId)} te tiene que devolver ${formatEuro(owing[0].puts)}.`;
  const total = roundCents(owing.reduce((sum, r) => sum + r.puts, 0));
  const who = owing.length <= MAX_NAMES ? listJoin(owing.map((r) => name(r.personId))) : `Los otros ${owing.length}`;
  return `${who} te tienen que devolver ${amountRange(owing.map((r) => r.puts))} cada uno (${formatEuro(total)} en total).`;
}

const allGiftSentence = (gifted, name) =>
  gifted.length === 1
    ? `Es un regalo tuyo: ${name(gifted[0].personId)} no te tiene que devolver nada.`
    : 'Es un regalo tuyo: nadie te tiene que devolver nada.';

function someGiftsSentence(gifted, name) {
  if (gifted.length <= MAX_NAMES)
    return `Regalas ${listJoin(gifted.map((r) => `${formatEuro(r.giftReceived)} a ${name(r.personId)}`))}.`;
  const total = roundCents(gifted.reduce((sum, r) => sum + r.giftReceived, 0));
  return `Regalas ${formatEuro(total)} entre ${gifted.length} personas.`;
}

function prizeSentence(players, name) {
  if (players.length > 1)
    return `Si toca, el premio se reparte ${allEqual(players) ? 'a partes iguales' : 'según lo que lleva cada persona'}.`;
  return `Si toca, el premio es ${plays(players) ? 'para ti' : `para ${name(players[0].personId)}`}.`;
}
