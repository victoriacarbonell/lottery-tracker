/** HTML builders for tickets: the list, the detail and the prize box. See views.js. */
import { ME, PRIZES } from '../core/model.js';
import {
  gameOf,
  isNacional,
  unitOf,
  drawName,
  drawIcon,
  ticketTitle,
  betText,
  betCount,
  isEmptyBet,
  plenoText,
  formatDrawDate,
  formatShortDate,
  relativeDay,
  dateStamp,
} from '../core/games.js';
import {
  ticketTotal,
  myShare,
  myCost,
  myOwnCost,
  myGiftsGiven,
  myGiftReceived,
  participants,
  pendingDebts,
  estimateNetPrize,
} from '../core/calculations.js';
import { escapeHtml as esc, formatEuro, formatPercent, formatParts, plural, sameName } from '../shared/utils.js';
import { personName, ticketList, photosOf, swipeable } from '../shared/views.js';
/** @import { AppState } from '../core/model.js' */

/* ---------- the list ---------- */

/**
 * Whether a ticket matches what was typed in the search box: its name, number, place,
 * notes, game, numbers, the people in it, who paid and the day of the draw ("22 dic",
 * "sábado"). Capitals and accents do not matter, so "lucia" finds Lucía.
 */
function matchesSearch(state, ticket, query) {
  const words = sameName(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = sameName(
    [
      ticket.name,
      ticket.number,
      ticket.place,
      ticket.notes,
      drawName(ticket),
      gameOf(ticket).name,
      ...ticket.bets.map((bet) => betText(ticket.game, bet)),
      ...ticket.shares.map((s) => personName(state, s.personId)),
      personName(state, ticket.paidBy),
      formatDrawDate(ticket.drawDate),
      formatShortDate(ticket.drawDate),
    ].join(' '),
  );
  return words.every((word) => haystack.includes(word));
}

/** The ticket's numbers: the Lotería Nacional number, or the first bet and how many more there are. */
function numbersLine(ticket) {
  if (isNacional(ticket) || !ticket.bets.length) return '';
  const filled = ticket.bets.filter((bet) => !isEmptyBet(bet));
  if (!filled.length) return '';
  const first = gameOf(ticket).quiniela
    ? `${filled.length} ${plural(filled.length, 'columna')}`
    : betText(ticket.game, filled[0]);
  const more =
    !gameOf(ticket).quiniela && ticket.bets.length > 1
      ? ` <small>+${ticket.bets.length - 1} ${plural(ticket.bets.length - 1, 'apuesta')}</small>`
      : '';
  return `<span class="tag combo">${esc(first)}${more}</span>`;
}

const tag = (html, kind = '') => `<span class="tag${kind && ` ${kind}`}">${html}</span>`;

/** Who plays it and what it means for the owner's money. */
function shareTags(state, ticket) {
  const others = ticket.shares.filter((s) => s.personId !== ME).map((s) => personName(state, s.personId));
  return [
    myGiftReceived(ticket) && tag('🎁 regalo', 'gift'),
    myGiftsGiven(ticket) && tag(`🎁 regalas ${formatEuro(myGiftsGiven(ticket))}`, 'gift'),
    others.length ? tag(`con ${esc(others.join(', '))}`) : tag('entero para mí'),
    pendingDebts(ticket).length && tag('pendiente de pagar', 'owe'),
  ];
}

function prizeTag(ticket, today) {
  if (ticket.prize) return tag(`¡${formatEuro(ticket.prize)}!`, 'prize');
  if (ticket.prizeChecked) return tag('sin premio');
  return ticket.drawDate < today && tag('¿Ha tocado?', 'check');
}

function cardTags(state, ticket, today) {
  const photoCount = photosOf(state, ticket.id).length;
  const game = isNacional(ticket) ? drawName(ticket) : gameOf(ticket).short;
  return [
    tag(`${drawIcon(ticket)} ${esc(game)} · ${esc(formatShortDate(ticket.drawDate, today))}`, 'game'),
    numbersLine(ticket),
    ticket.quantity > 1 && tag(`${ticket.quantity} décimos`),
    ...shareTags(state, ticket),
    photoCount && tag(`📷 ${photoCount}`),
    prizeTag(ticket, today),
  ]
    .filter(Boolean)
    .join('');
}

const cardNumber = (ticket) =>
  isNacional(ticket)
    ? `<span class="n">${esc(ticket.number || '·····')}</span>`
    : `<span class="n icon" aria-hidden="true">${gameOf(ticket).icon}</span>`;

function ticketCard(state, ticket, today) {
  const card = `
    <button class="ticket${ticket.drawDate < today ? ' past' : ''}" data-view="${esc(ticket.id)}">
      ${cardNumber(ticket)}
      <h3>${esc(ticketTitle(ticket))}</h3>
      <span class="amt">${formatEuro(myShare(ticket))}<small>de ${formatEuro(ticketTotal(ticket))}</small></span>
      <span class="meta">${esc(ticket.place || 'Sin sitio')} · pagó ${esc(personName(state, ticket.paidBy))}</span>
      <span class="tags">${cardTags(state, ticket, today)}</span>
    </button>`;
  // With something still to pay, swiping it to the left marks it as paid.
  return pendingDebts(ticket).length ? swipeable(card, '✔ Pagado', `data-swipe-paid="${esc(ticket.id)}"`) : card;
}

/**
 * The tickets the list shows with the search and the filters: the totals at the top add
 * up these same ones, so what you see and what it costs always match.
 * @param {AppState} state
 * @param {{ query?: string, game?: string, year?: string }} [filters]  year as 'YYYY', of the draw.
 */
export function filterTickets(state, { query = '', game = '', year = '' } = {}) {
  return ticketList(state).filter(
    (t) => (!game || t.game === game) && (!year || t.drawDate.slice(0, 4) === year) && matchesSearch(state, t, query),
  );
}

/** The years with a draw, the latest first, for the year filter. */
export const ticketYears = (state) =>
  [
    ...new Set(
      ticketList(state)
        .map((t) => t.drawDate.slice(0, 4))
        .filter((y) => /^\d{4}$/.test(y)),
    ),
  ]
    .sort()
    .reverse();

/**
 * The list of tickets: first the draws still to come, the closest first, then the ones
 * already drawn, the latest first.
 */
export function ticketsView(state, { query, game, year, today = dateStamp() }) {
  const all = ticketList(state);
  const visible = filterTickets(state, { query, game, year });
  if (!visible.length) {
    return `<div class="empty">${
      all.length
        ? 'Nada coincide con la búsqueda o los filtros.'
        : 'Aún no has apuntado nada.<br>Pulsa el botón <b>+</b> para añadir tu primer décimo o boleto.'
    }</div>`;
  }
  const byDate = (a, b) => a.drawDate.localeCompare(b.drawDate) || b.createdAt - a.createdAt;
  const coming = visible.filter((t) => t.drawDate >= today).sort(byDate);
  const past = visible.filter((t) => t.drawDate < today).sort((a, b) => byDate(b, a));
  const section = (title, tickets) =>
    tickets.length
      ? `<h3 class="list-head">${title}</h3>${tickets.map((t) => ticketCard(state, t, today)).join('')}`
      : '';
  return section('Próximos sorteos', coming) + section('Ya sorteados', past);
}

/* ---------- the detail ---------- */

/** The bets of a ticket of a number game or La Quiniela, as balls or signs. */
function betsView(ticket) {
  const filled = ticket.bets.filter((bet) => !isEmptyBet(bet));
  if (!filled.length) return '<p class="hint">Sin números apuntados.</p>';
  const { quiniela, extra } = gameOf(ticket);
  if (quiniela) return filled.map(columnView).join('');
  const reintegro = ticket.reintegro ?? '';
  return (
    filled.map((bet) => ballsView(bet, extra)).join('') +
    (reintegro === '' ? '' : `<p class="hint">Reintegro: <b>${reintegro}</b></p>`)
  );
}

const columnView = ({ signs, pleno }, i) => `
        <div class="qview">
          <b>Columna ${i + 1}</b>
          <ol>${signs.map((sign) => `<li>${esc(sign || '·')}</li>`).join('')}</ol>
          ${pleno.some(Boolean) ? `<span>Pleno al 15: <b>${esc(plenoText(pleno, ' – '))}</b></span>` : ''}
        </div>`;

function ballsView(bet, extra) {
  const balls = (numbers, kind = '') => numbers.map((n) => `<span class="nball ${kind}">${n}</span>`).join('');
  const extras =
    extra && bet.extra.length
      ? `<span class="nextra"><span class="nlabel">${esc(extra.label)}</span>${balls(bet.extra, 'extra')}</span>`
      : '';
  return `
      <div class="nballs">${balls(bet.main)}${extras}</div>`;
}

/** Explains "Te cuesta" when it is not simply the value of the owner's part. */
function costBreakdown(ticket) {
  const given = myGiftsGiven(ticket);
  const received = myGiftReceived(ticket);
  if (given)
    return `\n<span class="muted">${formatEuro(myOwnCost(ticket))} tu parte + ${formatEuro(given)} en regalos</span>`;
  if (received) return `\n<span class="muted">te regalan ${formatEuro(received)} de tu parte</span>`;
  return '';
}

/** "Ana: ½ de décimo · 10,00 € · pendiente" */
function participantLine(state, ticket, row) {
  const [puts, gets, gives] = row.personId === ME ? ['pones', 'te', 'regalas'] : ['pone', 'le', 'regala'];
  const facts = [
    row.share ? `${formatParts(row.parts, unitOf(ticket))} · ${formatEuro(row.value)}` : 'sin parte',
    (ticket.customPayment || !row.share) && `${puts} ${formatEuro(row.puts)}`,
    row.giftReceived && `🎁 ${gets} regalan ${formatEuro(row.giftReceived)}`,
    row.giftGiven && `${gives} ${formatEuro(row.giftGiven)}`,
    paidState(row),
  ];
  return `<b>${esc(personName(state, row.personId))}</b>: ${facts.filter(Boolean).join(' · ')}`;
}

function paidState({ isPayer, puts, share }) {
  if (isPayer || !puts) return '';
  return share.paid ? '✔ pagado' : 'pendiente';
}

function priceText(ticket) {
  const price = formatEuro(ticket.price);
  if (ticket.quantity > 1) return `${ticket.quantity} décimos × ${price} = ${formatEuro(ticketTotal(ticket))}`;
  if (isNacional(ticket)) return price;
  const count = betCount(ticket.game, ticket.bets);
  return `${price} · ${count} ${plural(count, 'apuesta')}`;
}

function myPartText(ticket) {
  const row = participants(ticket).find((r) => r.share && r.personId === ME);
  return row
    ? `${formatParts(row.parts, unitOf(ticket))} (${formatPercent(row.percent)}) · ${formatEuro(myShare(ticket))}`
    : '—';
}

function photosView(state, id) {
  const photos = photosOf(state, id);
  if (!photos.length) return '';
  const thumb = ([photoId, p]) =>
    `<button class="ph" data-photo="${esc(photoId)}"><img src="${esc(p.dataUrl)}" alt="Foto del billete"></button>`;
  return `<div class="photos">${photos.map(thumb).join('')}</div>`;
}

export function ticketDetail(state, id, { askPrize = false } = {}) {
  const ticket = state.tickets[id];
  const today = dateStamp();
  const lines = participants(ticket)
    .map((row) => participantLine(state, ticket, row))
    .join('\n');
  return `
    ${isNacional(ticket) ? `<div class="big">${esc(ticket.number || '·····')}</div>` : betsView(ticket)}
    <span class="tag game">${drawIcon(ticket)} ${esc(drawName(ticket))}</span>
    ${prizeBox(ticket, today, askPrize)}
    <dl class="kv">
      <dt>Sorteo</dt><dd>${esc(formatDrawDate(ticket.drawDate, today))} (${esc(relativeDay(ticket.drawDate, today))})</dd>
      <dt>Dónde</dt><dd>${esc(ticket.place || '—')}</dd>
      <dt>Precio</dt><dd>${priceText(ticket)}</dd>
      <dt>Lo pagó</dt><dd>${esc(personName(state, ticket.paidBy))}</dd>
      <dt>Tu parte</dt><dd>${myPartText(ticket)}</dd>
      <dt>Te cuesta</dt><dd>${formatEuro(myCost(ticket))}${costBreakdown(ticket)}</dd>
      <dt>Lo juegan</dt><dd>${lines || '—'}</dd>
    </dl>
    ${ticket.notes ? `<div class="note">${esc(ticket.notes)}</div>` : ''}
    ${photosView(state, id)}
    <div class="foot start">
      <button class="btn sec" id="vEdit">Editar</button>
      <button class="btn sec" id="vCopy">📄 Hacer una copia</button>
      ${ticket.drawDate > today ? '<button class="btn sec" id="vCal">📅 Añadir al calendario</button>' : ''}
    </div>`;
}

/* ---------- the prize ---------- */

/** The prizes of Navidad, each one with what it means. */
const prizesTable = () =>
  PRIZES.map(
    (p) =>
      `<div class="sumline prize-row"><span>${p.label}<small class="muted prize-why">${esc(p.text)}</small></span><b>${formatEuro(p.amount)}</b></div>`,
  ).join('');

/**
 * After the draw (or on the day), the ticket's detail asks whether it won, without going
 * into Editar. Once answered it shows the result and a way to change it.
 */
function prizeBox(ticket, today, askAgain) {
  if (ticket.drawDate > today) return '';
  if (askAgain || !ticket.prizeChecked) return prizeQuestion(ticket);
  return `<div class="prize-box">${prizeResult(ticket)}<button type="button" class="btn sec sm" id="vPrizeChange">Cambiar</button></div>`;
}

function prizeResult(ticket) {
  if (!ticket.prize) return '<p class="prize-result">No ha tocado esta vez. ¡Otra vez será! 🍀</p>';
  const per = isNacional(ticket) ? 'el décimo' : 'en total';
  const times = ticket.quantity > 1 ? ` (× ${ticket.quantity} décimos)` : '';
  const mine = myShare(ticket)
    ? `<br>Para ti, unos <b>${formatEuro(estimateNetPrize(ticket))}</b> después de impuestos.`
    : '';
  return `<p class="prize-result">🎉 <b>¡Ha tocado ${formatEuro(ticket.prize)}</b> ${per}!${times}${mine}</p>`;
}

/** Navidad offers its prizes as buttons that add up, each with what it means; other draws take the amount. */
function prizeQuestion(ticket) {
  const nacional = isNacional(ticket);
  const navidad = nacional && ticket.draw === 'navidad';
  const several = !nacional && betCount(ticket.game, ticket.bets) > 1;
  return `
    <div class="prize-box ask">
      <h3>¿Ha tocado?</h3>
      ${navidad ? prizePicks() : ''}
      <label for="vPrize">${nacional ? 'Premio por décimo (€)' : 'Premio total del boleto (€)'}</label>
      <input id="vPrize" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0,00">
      ${
        several
          ? `
        <label for="vPrizeBets">¿Cuántas apuestas tienen premio?</label>
        <input id="vPrizeBets" type="text" inputmode="numeric" autocomplete="off" value="${ticket.prizeBets ?? 1}">`
          : ''
      }
      <div class="foot start">
        <button type="button" class="btn" id="vPrizeSave">Guardar premio</button>
        <button type="button" class="btn sec" id="vPrizeNone">No ha tocado</button>
      </div>
      ${navidad ? '' : '<p class="hint">Mira la lista oficial de premios y pon lo que te corresponde.</p>'}
    </div>`;
}

const prizePicks = () => `
        <p class="hint">Toca lo que le ha tocado a tu número. Si son varios (una centena y el reintegro, por ejemplo), tócalos todos y se suman.</p>
        <div class="chips prize-picks">${PRIZES.map((p) => `<button type="button" class="btn sec sm" data-pick="${p.id}" aria-pressed="false">${p.label}</button>`).join('')}</div>
        <p class="hint prize-why" id="vPrizeWhy" aria-live="polite"></p>
        <details class="prize-help"><summary>¿Qué significa cada premio?</summary>${prizesTable()}</details>`;
