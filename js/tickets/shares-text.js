/** What the ticket form says about who plays and who pays, in words. Pure: no DOM access. */
import { ME } from '../core/model.js';
import { roundCents, ticketTotal, totalParts, participants } from '../core/calculations.js';
import { escapeHtml as esc, formatEuro, formatParts, formatPercent } from '../shared/utils.js';
import { GAMES } from '../core/games.js';
import { personName } from '../shared/views.js';

const warning = (text) => `<span class="neg">${esc(text)}</span>`;
const unitOf = ({ game }) => GAMES[game].unit;

/** Whether the parts cover exactly the décimos bought. Each one is kept with six decimals,
 *  so with many people the sum may be a little further off. */
export const partsAddUp = ({ shares, quantity }) =>
  Math.abs(totalParts({ shares }) - quantity) < Math.max(1e-4, shares.length * 1e-6);

/** What the others put in between them. */
const othersPut = (ticket) =>
  roundCents(
    participants(ticket)
      .filter((r) => !r.isPayer)
      .reduce((sum, r) => sum + r.puts, 0),
  );

/** What each part is worth, next to each name. */
export const partValueText = (ticket, row) =>
  `${formatParts(row.parts, unitOf(ticket))} · ${formatPercent(row.percent)} · ${formatEuro(row.value)}`;

/** Under the parts, as HTML: whether they add up, and if not, how much is missing or left over. */
export function partsHint(ticket) {
  const { quantity, shares } = ticket;
  const parts = (n) => formatParts(n, unitOf(ticket));
  if (!shares.length) return '';
  if (partsAddUp(ticket))
    return `${shares.length > 1 ? `${shares.length} personas · ` : ''}Entre todos: ${parts(quantity)} ✔`;
  const sum = totalParts(ticket);
  const bought = quantity > 1 ? `son ${parts(quantity)}` : `es 1 ${unitOf(ticket)}`;
  const difference = sum < quantity ? `Falta ${parts(quantity - sum)}.` : `Sobra ${parts(sum - quantity)}.`;
  return warning(`Entre todos suman ${parts(sum)} y ${bought}. ${difference}`);
}

/** Next to what someone puts in with "Otro reparto": what it means. */
export function paymentNote({ personId, isPayer, giftReceived, giftGiven }) {
  const isMe = personId === ME;
  const [paid, gets, gives] = isMe
    ? ['lo pagaste: pones lo que falta', 'recibes', 'regalas']
    : ['lo pagó: pone lo que falta', 'recibe', 'regala'];
  return [
    isPayer && paid,
    giftReceived && `${gets} ${formatEuro(giftReceived)} de regalo`,
    giftGiven && `${gives} ${formatEuro(giftGiven)}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** How each way of paying works, with whoever paid for this ticket. */
const PAYMENT_HINTS = {
  parts: (name) => `Cada uno paga lo que vale su parte y se lo devuelve a ${name ?? 'ti'}.`,
  gift: (name) =>
    `${name ? `${name} lo paga todo y nadie le tiene` : 'Lo pagas tú todo y nadie te tiene'} que devolver nada. El premio es para quien lo juega.`,
  custom: (name, total) =>
    `${name ? `${name} pagó ${total}: los demás le devuelven` : `Pagaste ${total}: los demás te devuelven`} lo que ponen. El premio se reparte según las partes, ponga cada uno lo que ponga.`,
};

/** Under the payments, as HTML: what is wrong, or how the chosen way of paying works. */
export function paymentHint(state, ticket, payMode) {
  if (!ticket.shares.length) return 'Marca al menos a una persona que lo juegue.';
  if (!totalParts(ticket)) return warning('Pon al menos una parte a alguien.');
  const total = ticketTotal(ticket);
  if (payMode === 'custom' && othersPut(ticket) > total) {
    const cost = ticket.quantity > 1 ? `los ${unitOf(ticket)}s cuestan` : `el ${unitOf(ticket)} cuesta`;
    return warning(`Entre todos ponen ${formatEuro(othersPut(ticket))} y ${cost} ${formatEuro(total)}.`);
  }
  const payer = ticket.paidBy === ME ? undefined : personName(state, ticket.paidBy);
  return esc(PAYMENT_HINTS[payMode](payer, formatEuro(total)));
}

/** What keeps the ticket from being saved, or ''. */
export function sharesProblem(ticket, payMode) {
  if (!ticket.shares.length) return 'Marca al menos a una persona que lo juegue';
  if (!totalParts(ticket)) return 'Pon al menos una parte a alguien';
  if (!partsAddUp(ticket)) return 'Las partes no cuadran: revísalas';
  return payMode === 'custom' && othersPut(ticket) > ticketTotal(ticket)
    ? 'Entre todos ponen más de lo que cuesta'
    : '';
}
