/**
 * HTML builders for each screen. They read state and return strings;
 * every user-provided value goes through escapeHtml.
 */
import { ME, ME_COLOUR, PRIZES } from './model.js';
import { SCHEME } from './cloud.js';
import {
  GAMES, gameOf, isNacional, unitOf, drawName, drawIcon, ticketTitle, ticketLabel, betText, betCount, isEmptyBet, plenoText,
  formatDrawDate, formatShortDate, relativeDay, dateStamp,
} from './games.js';
import { roundCents, ticketTotal, myShare, myCost, myOwnCost, myGiftsGiven, myGiftReceived, participants, pendingDebts, computeBalances, computeTotals, netBalance, estimateNetPrize } from './calculations.js';
import { escapeHtml as esc, formatEuro, formatPercent, formatParts, formatDate, plural, sameName } from './utils.js';

export const personName = (state, id) => (id === ME ? 'Yo' : state.people[id]?.name || '(borrada)');

/** A person's photo in a circle, or a coloured circle with 👤 if they have none. */
export function avatar(state, id, extraClass = '') {
  const photo = id === ME ? '' : state.people[id]?.photo;
  if (photo) return `<span class="av ${extraClass}"><img src="${esc(photo)}" alt=""></span>`;
  const colour = id === ME ? ME_COLOUR : state.people[id]?.colour ?? '';
  return `<span class="av ${extraClass}" ${colour ? `style="--av:${esc(colour)}"` : ''} aria-hidden="true">👤</span>`;
}

export const ticketList = (state) =>
  Object.entries(state.tickets)
    .map(([id, ticket]) => ({ id, ...ticket }))
    .sort((a, b) => b.createdAt - a.createdAt);

export const peopleList = (state) =>
  Object.entries(state.people)
    .map(([id, person]) => ({ id, ...person }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

export const groupList = (state) =>
  Object.entries(state.groups ?? {})
    .map(([id, group]) => ({ id, ...group }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));

/** One row with a checkbox per person, to choose people (groups, the new-ticket assistant). */
export function pickRows(state, ids, checked, { sortByName = false } = {}) {
  const list = sortByName
    ? [...ids].sort((a, b) => (a === ME ? -1 : b === ME ? 1 : personName(state, a).localeCompare(personName(state, b), 'es')))
    : ids;
  return list
    .map(
      (id) => `
      <label class="pick-row">
        <input type="checkbox" value="${esc(id)}" ${checked.has(id) ? 'checked' : ''}>
        ${avatar(state, id)}<span>${esc(personName(state, id))}</span>
      </label>`,
    )
    .join('');
}

/** Buttons to tick everyone, or a whole group, at once. */
export function groupChips(state) {
  return [
    '<button type="button" class="btn sec sm" data-group="*">✔ Marcar a todos</button>',
    ...groupList(state)
      .filter((g) => g.members.length)
      .map((g) => `<button type="button" class="btn sec sm" data-group="${esc(g.id)}">👥 ${esc(g.name)}</button>`),
  ].join('');
}

export const photosOf = (state, ticketId) =>
  Object.entries(state.photos).filter(([, photo]) => photo.ticketId === ticketId);

/* ---------- Tickets ---------- */

/**
 * Whether a ticket matches what was typed in the search box: its name, number, place,
 * notes, game, numbers, the people in it, who paid and the day of the draw ("22 dic",
 * "sábado"). Capitals and accents do not matter, so "lucia" finds Lucía.
 */
function matchesSearch(state, ticket, query) {
  const words = sameName(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = sameName([
    ticket.name, ticket.number, ticket.place, ticket.notes, drawName(ticket), gameOf(ticket).name,
    ...ticket.bets.map((bet) => betText(ticket.game, bet)), ...ticket.shares.map((s) => personName(state, s.personId)),
    personName(state, ticket.paidBy), formatDrawDate(ticket.drawDate), formatShortDate(ticket.drawDate),
  ].join(' '));
  return words.every((word) => haystack.includes(word));
}

/** The ticket's numbers: the Lotería Nacional number, or the first bet and how many more there are. */
function numbersLine(ticket) {
  if (isNacional(ticket) || !ticket.bets.length) return '';
  const filled = ticket.bets.filter((bet) => !isEmptyBet(bet));
  if (!filled.length) return '';
  const first = gameOf(ticket).quiniela ? `${filled.length} ${plural(filled.length, 'columna')}` : betText(ticket.game, filled[0]);
  const more = !gameOf(ticket).quiniela && ticket.bets.length > 1 ? ` <small>+${ticket.bets.length - 1} ${plural(ticket.bets.length - 1, 'apuesta')}</small>` : '';
  return `<span class="tag combo">${esc(first)}${more}</span>`;
}

function ticketCard(state, ticket, today) {
  const others = ticket.shares.filter((s) => s.personId !== ME).map((s) => personName(state, s.personId));
  const photoCount = photosOf(state, ticket.id).length;
  const nacional = isNacional(ticket);
  const tags = [
    `<span class="tag game">${drawIcon(ticket)} ${esc(nacional ? drawName(ticket) : gameOf(ticket).short)} · ${esc(formatShortDate(ticket.drawDate, today))}</span>`,
    numbersLine(ticket),
    ticket.quantity > 1 && `<span class="tag">${ticket.quantity} décimos</span>`,
    myGiftReceived(ticket) && '<span class="tag gift">🎁 regalo</span>',
    myGiftsGiven(ticket) && `<span class="tag gift">🎁 regalas ${formatEuro(myGiftsGiven(ticket))}</span>`,
    others.length ? `<span class="tag">con ${esc(others.join(', '))}</span>` : '<span class="tag">entero para mí</span>',
    pendingDebts(ticket).length && '<span class="tag owe">pendiente de pagar</span>',
    photoCount && `<span class="tag">📷 ${photoCount}</span>`,
    ticket.prize && `<span class="tag prize">¡${formatEuro(ticket.prize)}!</span>`,
    !ticket.prize && ticket.prizeChecked && '<span class="tag">sin premio</span>',
    !ticket.prizeChecked && ticket.drawDate < today && '<span class="tag check">¿Ha tocado?</span>',
  ].filter(Boolean);

  const card = `
    <button class="ticket${ticket.drawDate < today ? ' past' : ''}" data-view="${esc(ticket.id)}">
      ${nacional ? `<span class="n">${esc(ticket.number || '·····')}</span>` : `<span class="n icon" aria-hidden="true">${gameOf(ticket).icon}</span>`}
      <h3>${esc(ticketTitle(ticket))}</h3>
      <span class="amt">${formatEuro(myShare(ticket))}<small>de ${formatEuro(ticketTotal(ticket))}</small></span>
      <span class="meta">${esc(ticket.place || 'Sin sitio')} · pagó ${esc(personName(state, ticket.paidBy))}</span>
      <span class="tags">${tags.join('')}</span>
    </button>`;
  // With something still to pay, swiping it to the left marks it as paid.
  return pendingDebts(ticket).length ? swipeable(card, '✔ Pagado', `data-swipe-paid="${esc(ticket.id)}"`) : card;
}

/** Wraps a card so it can be swiped to the left; the label shows behind it. */
const swipeable = (card, label, data) => `<div class="swipe" data-swipe-label="${esc(label)}" ${data}>${card}</div>`;

/**
 * The tickets the list shows with the search and the filters: the totals at the top add
 * up these same ones, so what you see and what it costs always match.
 * @param {{ query?: string, game?: string, year?: string }} filters  year as 'YYYY', of the draw.
 */
export function filterTickets(state, { query = '', game = '', year = '' } = {}) {
  return ticketList(state).filter((t) =>
    (!game || t.game === game) && (!year || t.drawDate.slice(0, 4) === year) && matchesSearch(state, t, query));
}

/** The years with a draw, the latest first, for the year filter. */
export const ticketYears = (state) =>
  [...new Set(ticketList(state).map((t) => t.drawDate.slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))].sort().reverse();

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
    tickets.length ? `<h3 class="list-head">${title}</h3>${tickets.map((t) => ticketCard(state, t, today)).join('')}` : '';
  return section('Próximos sorteos', coming) + section('Ya sorteados', past);
}

/** The bets of a ticket of a number game or La Quiniela, as balls or signs. */
function betsView(ticket) {
  const info = gameOf(ticket);
  if (isNacional(ticket)) return '';
  const filled = ticket.bets.filter((bet) => !isEmptyBet(bet));
  if (!filled.length) return '<p class="hint">Sin números apuntados.</p>';
  if (info.quiniela) {
    return filled
      .map((bet, i) => `
        <div class="qview">
          <b>Columna ${i + 1}</b>
          <ol>${bet.signs.map((sign) => `<li>${esc(sign || '·')}</li>`).join('')}</ol>
          ${bet.pleno.some(Boolean) ? `<span>Pleno al 15: <b>${esc(plenoText(bet.pleno, ' – '))}</b></span>` : ''}
        </div>`)
      .join('');
  }
  const balls = (numbers, kind = '') => numbers.map((n) => `<span class="nball ${kind}">${n}</span>`).join('');
  return filled
    .map((bet) => `
      <div class="nballs">${balls(bet.main)}${info.extra && bet.extra.length ? `<span class="nextra"><span class="nlabel">${esc(info.extra.label)}</span>${balls(bet.extra, 'extra')}</span>` : ''}</div>`)
    .join('') + (ticket.reintegro !== null && ticket.reintegro !== undefined ? `<p class="hint">Reintegro: <b>${ticket.reintegro}</b></p>` : '');
}

/** Explains "Te cuesta" when it is not simply the value of the owner's part. */
function costBreakdown(ticket) {
  const given = myGiftsGiven(ticket);
  const received = myGiftReceived(ticket);
  if (given) return `\n<span class="muted">${formatEuro(myOwnCost(ticket))} tu parte + ${formatEuro(given)} en regalos</span>`;
  if (received) return `\n<span class="muted">te regalan ${formatEuro(received)} de tu parte</span>`;
  return '';
}

export function ticketDetail(state, id, { askPrize = false } = {}) {
  const ticket = state.tickets[id];
  const unit = unitOf(ticket);
  const nacional = isNacional(ticket);
  const today = dateStamp();
  const lines = participants(ticket)
    .map((row) => {
      const parts = [row.share ? `${formatParts(row.parts, unit)} · ${formatEuro(row.value)}` : 'sin parte'];
      const me = row.personId === ME;
      if (ticket.customPayment || !row.share) parts.push(`${me ? 'pones' : 'pone'} ${formatEuro(row.puts)}`);
      if (row.giftReceived) parts.push(`🎁 ${me ? 'te' : 'le'} regalan ${formatEuro(row.giftReceived)}`);
      if (row.giftGiven) parts.push(`${me ? 'regalas' : 'regala'} ${formatEuro(row.giftGiven)}`);
      if (!row.isPayer && row.puts) parts.push(row.share.paid ? '✔ pagado' : 'pendiente');
      return `<b>${esc(personName(state, row.personId))}</b>: ${parts.join(' · ')}`;
    })
    .join('\n');
  const photos = photosOf(state, id);
  const myRow = participants(ticket).find((r) => r.share && r.personId === ME);

  return `
    ${nacional ? `<div class="big">${esc(ticket.number || '·····')}</div>` : betsView(ticket)}
    <span class="tag game">${drawIcon(ticket)} ${esc(drawName(ticket))}</span>
    ${prizeBox(ticket, today, askPrize)}
    <dl class="kv">
      <dt>Sorteo</dt><dd>${esc(formatDrawDate(ticket.drawDate, today))} (${esc(relativeDay(ticket.drawDate, today))})</dd>
      <dt>Dónde</dt><dd>${esc(ticket.place || '—')}</dd>
      <dt>Precio</dt><dd>${
        ticket.quantity > 1
          ? `${ticket.quantity} décimos × ${formatEuro(ticket.price)} = ${formatEuro(ticketTotal(ticket))}`
          : nacional ? formatEuro(ticket.price) : `${formatEuro(ticket.price)} · ${betCount(ticket.game, ticket.bets)} ${plural(betCount(ticket.game, ticket.bets), 'apuesta')}`
      }</dd>
      <dt>Lo pagó</dt><dd>${esc(personName(state, ticket.paidBy))}</dd>
      <dt>Tu parte</dt><dd>${myRow ? `${formatParts(myRow.parts, unit)} (${formatPercent(myRow.percent)}) · ${formatEuro(myShare(ticket))}` : '—'}</dd>
      <dt>Te cuesta</dt><dd>${formatEuro(myCost(ticket))}${costBreakdown(ticket)}</dd>
      <dt>Lo juegan</dt><dd>${lines || '—'}</dd>
    </dl>
    ${ticket.notes ? `<div class="note">${esc(ticket.notes)}</div>` : ''}
    ${photos.length ? `<div class="photos">${photos.map(([photoId, p]) => `<button class="ph" data-photo="${esc(photoId)}"><img src="${esc(p.dataUrl)}" alt="Foto del billete"></button>`).join('')}</div>` : ''}
    <div class="foot start">
      <button class="btn sec" id="vEdit">Editar</button>
      <button class="btn sec" id="vCopy">📄 Hacer una copia</button>
      ${ticket.drawDate > today ? '<button class="btn sec" id="vCal">📅 Añadir al calendario</button>' : ''}
    </div>`;
}

/* ---------- People ---------- */

export function peopleView(state) {
  const people = peopleList(state);
  if (!people.length) return '<div class="empty">Todavía no hay nadie. Añade a tu familia, amigos o compañeros.</div>';
  const tickets = ticketList(state);
  return people
    .map((p) => {
      const count = tickets.filter((t) => t.paidBy === p.id || t.shares.some((s) => s.personId === p.id)).length;
      return `
        <div class="person">
          <div class="top">
            <button class="avbtn" data-avatar="${esc(p.id)}" aria-label="${p.photo ? 'Cambiar' : 'Añadir'} foto de ${esc(p.name)}">
              ${avatar(state, p.id, 'lg')}<span class="cam" aria-hidden="true">📷</span>
            </button>
            <h3>${esc(p.name)}</h3><span class="muted">${count} ${plural(count, 'boleto')}</span>
          </div>
          <div class="acts">
            <button class="btn sec sm" data-rename="${esc(p.id)}">Cambiar nombre</button>
            ${p.photo ? `<button class="btn sec sm" data-remove-avatar="${esc(p.id)}">Quitar foto</button>` : ''}
            <button class="btn danger sm" data-delete-person="${esc(p.id)}">Borrar</button>
          </div>
        </div>`;
    })
    .join('');
}

export function groupsView(state) {
  const groups = groupList(state);
  if (!groups.length) {
    return '<p class="hint">Guarda grupos como «Familia» o «Los del trabajo» para marcarlos de un toque al apuntar un décimo o un boleto.</p>';
  }
  return groups
    .map(
      (g) => `
      <div class="group">
        <div class="group-top">
          <h3>👥 ${esc(g.name)}</h3>
          <button class="btn sec sm" data-edit-group="${esc(g.id)}">Editar</button>
        </div>
        <div class="group-members">${g.members.map((id) => `<span class="member">${avatar(state, id)}${esc(personName(state, id))}</span>`).join('')}</div>
      </div>`,
    )
    .join('');
}

/* ---------- Balances ---------- */

export function balancesView(state) {
  const entries = Object.entries(computeBalances(ticketList(state)))
    .sort(([, a], [, b]) => netBalance(b) - netBalance(a));

  if (!entries.length) return '<div class="empty">Todo en paz 🎉 Nadie te debe nada y no debes nada.</div>';

  return entries
    .map(([personId, entry]) => {
      const net = netBalance(entry);
      const lines = entry.items
        .map((item) => `<li>${esc(ticketLabel(item.ticket))}: ${item.direction === 'owedToMe' ? 'te debe' : 'le debes'} ${formatEuro(item.amount)}</li>`)
        .join('');
      // Debts both ways that cancel out: nobody pays, but the tickets are still to be settled.
      const even = net === 0;
      return swipeable(`
        <div class="person">
          <div class="top">
            <h3 class="named">${avatar(state, personId)}${esc(personName(state, personId))}</h3>
            <span class="bal ${even ? 'muted' : net > 0 ? 'pos' : 'neg'}">${even ? 'estáis en paz' : `${net > 0 ? 'te debe' : 'le debes'} ${formatEuro(Math.abs(net))}`}</span>
          </div>
          <ul>${lines}</ul>
          ${even ? '<p class="hint">Lo que os debéis se compensa. Márcalo como saldado para cerrarlo.</p>' : ''}
          <div class="acts">
            <button class="btn sm" data-settle="${esc(personId)}">Marcar como saldado</button>
            ${even ? '' : `<button class="btn sec sm" data-message="${esc(personId)}">💬 Enviar mensaje</button>`}
          </div>
        </div>`, '✔ Saldado', `data-swipe-settle="${esc(personId)}"`);
    })
    .join('');
}

/** Ready-to-paste WhatsApp message with what someone owes (or is owed). */
export function balanceMessage(state, personId) {
  const entry = computeBalances(ticketList(state))[personId];
  const net = netBalance(entry);
  const lines = entry.items.map(
    (item) => `· ${ticketLabel(item.ticket)}: ${item.direction === 'owedToMe' ? 'me debes' : 'te debo'} ${formatEuro(item.amount)}`,
  );
  return [
    `¡Hola ${personName(state, personId)}! Cuentas de la lotería 🍀`,
    ...lines,
    `${net > 0 ? 'En total me debes' : 'En total te debo'} ${formatEuro(Math.abs(net))}`,
  ].join('\n');
}

/* ---------- Summary ---------- */

/** Everything noted down, whatever the list is filtered by. */
export function summaryView(state) {
  const tickets = ticketList(state);
  const totals = computeTotals(tickets);
  const rows = [
    ['Décimos y boletos apuntados', tickets.length],
    ['En los que llevas parte', tickets.filter((t) => myShare(t) > 0).length],
    ['Lo que te has gastado', formatEuro(totals.spent)],
    ['en tu parte', formatEuro(totals.spentOnOwnParts), 'sub'],
    ['en lo que has regalado', formatEuro(totals.spentOnGifts), 'sub'],
    ['Lo que has adelantado tú', formatEuro(totals.advanced)],
    ['Te deben', formatEuro(totals.owedToMe)],
    ['Debes', formatEuro(totals.iOwe)],
    ['Premio para ti (aprox., neto)', formatEuro(totals.estimatedPrize)],
  ];
  const line = ([label, value, kind]) => `<div class="sumline${kind ? ` ${kind}` : ''}"><span>${label}</span><b>${esc(value)}</b></div>`;
  return rows.map(line).join('') + gamesSummary(tickets, line);
}

/**
 * A bar chart of what the owner spent and won (approx., after tax) each year: two bars per
 * year on one scale, both in euros, with the amount written next to each bar so the
 * colour is never the only clue. The latest year first.
 */
export function yearChart(state) {
  const byYear = new Map();
  for (const t of ticketList(state)) {
    const year = t.drawDate.slice(0, 4);
    if (!/^\d{4}$/.test(year)) continue;
    const row = byYear.get(year) ?? { spent: 0, won: 0 };
    row.spent += myCost(t);
    row.won += estimateNetPrize(t);
    byYear.set(year, row);
  }
  const years = [...byYear.entries()].sort(([a], [b]) => b.localeCompare(a))
    .map(([year, r]) => ({ year, spent: roundCents(r.spent), won: roundCents(r.won) }));
  if (!years.length || years.every((y) => !y.spent && !y.won)) return '';
  const max = Math.max(...years.flatMap((y) => [y.spent, y.won]));
  const bar = (kind, label, value) => {
    const width = value ? Math.max(1.5, (value / max) * 100) : 0;
    return `<div class="ybar ${kind}"><span class="ybar-name">${label}</span><span class="ybar-track"><span class="ybar-fill" style="width:${width.toFixed(1)}%"></span></span><b>${formatEuro(value)}</b></div>`;
  };
  return `
    <h3>Por año</h3>
    <p class="ylegend" aria-hidden="true"><span class="ykeyrow"><span class="ykey spent"></span> Gastado</span> <span class="ykeyrow"><span class="ykey won"></span> Premio para ti (aprox.)</span></p>
    ${years.map((y) => {
      const balance = roundCents(y.won - y.spent);
      return `<div class="yrow" role="group" aria-label="${y.year}: gastado ${formatEuro(y.spent)}, premio ${formatEuro(y.won)}">
        <div class="yhead"><b>${y.year}</b><small class="${balance >= 0 ? 'pos' : 'muted'}">${balance >= 0 ? `ganas ${formatEuro(balance)}` : `pierdes ${formatEuro(-balance)}`}</small></div>
        ${bar('spent', 'Gastado', y.spent)}${bar('won', 'Premio', y.won)}
      </div>`;
    }).join('')}`;
}

/** What the owner spent and won in each game, only for the games they have played. */
function gamesSummary(tickets, line) {
  const games = Object.entries(GAMES)
    .map(([id, game]) => ({ game, tickets: tickets.filter((t) => t.game === id) }))
    .filter((g) => g.tickets.length);
  if (games.length < 2) return '';
  const rows = games.flatMap(({ game, tickets: list }) => {
    const prize = roundCents(list.reduce((sum, t) => sum + estimateNetPrize(t), 0));
    return [
      [`${game.icon} ${esc(game.name)} (${list.length})`, `${formatEuro(roundCents(list.reduce((sum, t) => sum + myCost(t), 0)))} gastado`],
      ...(prize ? [['premio para ti (aprox.)', formatEuro(prize), 'sub']] : []),
    ];
  });
  return `<h3 class="sum-head">Por juego</h3>${rows.map(line).join('')}`;
}

/** The prizes of Navidad, each one with what it means. */
export const prizesTable = () =>
  PRIZES.map((p) => `<div class="sumline prize-row"><span>${p.label}<small class="muted prize-why">${esc(p.text)}</small></span><b>${formatEuro(p.amount)}</b></div>`).join('');

/**
 * After the draw (or on the day), the ticket's detail asks whether it won, without going
 * into Editar. Navidad offers its prizes as buttons that add up, each with what it means;
 * other draws take the amount. Once answered it shows the result and a way to change it.
 */
function prizeBox(ticket, today, askAgain = false) {
  if (ticket.drawDate > today) return '';
  const nacional = isNacional(ticket);
  const per = nacional ? 'el décimo' : 'en total';
  if (ticket.prizeChecked && !askAgain) {
    const result = ticket.prize
      ? `<p class="prize-result">🎉 <b>¡Ha tocado ${formatEuro(ticket.prize)}</b> ${per}!${ticket.quantity > 1 ? ` (× ${ticket.quantity} décimos)` : ''}${
        myShare(ticket) ? `<br>Para ti, unos <b>${formatEuro(estimateNetPrize(ticket))}</b> después de impuestos.` : ''}</p>`
      : '<p class="prize-result">No ha tocado esta vez. ¡Otra vez será! 🍀</p>';
    return `<div class="prize-box">${result}<button type="button" class="btn sec sm" id="vPrizeChange">Cambiar</button></div>`;
  }
  const navidad = nacional && ticket.draw === 'navidad';
  const several = !nacional && betCount(ticket.game, ticket.bets) > 1;
  return `
    <div class="prize-box ask">
      <h3>¿Ha tocado?</h3>
      ${navidad ? `
        <p class="hint">Toca lo que le ha tocado a tu número. Si son varios (una centena y el reintegro, por ejemplo), tócalos todos y se suman.</p>
        <div class="chips prize-picks">${PRIZES.map((p) => `<button type="button" class="btn sec sm" data-pick="${p.id}" aria-pressed="false">${p.label}</button>`).join('')}</div>
        <p class="hint prize-why" id="vPrizeWhy" aria-live="polite"></p>
        <details class="prize-help"><summary>¿Qué significa cada premio?</summary>${prizesTable()}</details>` : ''}
      <label for="vPrize">${nacional ? 'Premio por décimo (€)' : 'Premio total del boleto (€)'}</label>
      <input id="vPrize" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0,00">
      ${several ? `
        <label for="vPrizeBets">¿Cuántas apuestas tienen premio?</label>
        <input id="vPrizeBets" type="text" inputmode="numeric" autocomplete="off" value="${ticket.prizeBets ?? 1}">` : ''}
      <div class="foot start">
        <button type="button" class="btn" id="vPrizeSave">Guardar premio</button>
        <button type="button" class="btn sec" id="vPrizeNone">No ha tocado</button>
      </div>
      ${navidad ? '' : '<p class="hint">Mira la lista oficial de premios y pon lo que te corresponde.</p>'}
    </div>`;
}

export function lastBackupText(meta) {
  if (!meta.lastBackup) return 'Todavía no has guardado ninguna copia.';
  const days = daysSince(meta.lastBackup);
  return `Última copia: hace ${days} ${plural(days, 'día')} (${formatDate(meta.lastBackup)})`;
}

/** "ahora mismo", "hace 5 min", "hoy a las 18:42", "el 17/12/2026 a las 18:42". */
export function whenText(timestamp, now = Date.now()) {
  const minutes = Math.floor((now - timestamp) / 60_000);
  if (minutes < 1) return 'ahora mismo';
  if (minutes < 60) return `hace ${minutes} min`;
  const time = new Date(timestamp).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  if (new Date(timestamp).toDateString() === new Date(now).toDateString()) return `hoy a las ${time}`;
  return `el ${formatDate(timestamp)} a las ${time}`;
}

/** A username that, if it must, breaks after a dot, dash or underscore, never mid-word. */
const userWithBreaks = (name) => esc(name).replace(/([._-])/g, '$1<wbr>');

/** The "Copia automática en la nube" card: off, on, or needing to sign in again. */
export function cloudView(cloud, { on, failing }) {
  if (!cloud?.username) {
    return `
      <p class="hint">Guarda tus datos en la nube, cifrados, cada vez que cambias algo. Solo necesitas un usuario y una contraseña (sin email) y con ellos los recuperas en cualquier móvil, aunque se borre el historial.</p>
      <div class="foot start">
        <button class="btn" data-cloud="signUp">Activar</button>
        <button class="btn sec" data-cloud="signIn">Ya tengo usuario: entrar</button>
      </div>`;
  }
  if (!on) {
    return `
      <p class="cloud-state">⚠️ En pausa</p>
      <p class="hint">Vuelve a entrar como <b>${userWithBreaks(cloud.username)}</b> para seguir guardando tus datos en la nube.</p>
      <div class="foot start">
        <button class="btn" data-cloud="signIn">Entrar</button>
        <button class="btn sec" data-cloud="signOut">Dejar de usarla aquí</button>
      </div>`;
  }
  const status = failing
    ? '⚠️ No se ha podido subir la última copia. Se volverá a intentar cuando haya conexión.'
    : cloud.lastSync
      ? `Última copia: ${whenText(cloud.lastSync)}.`
      : 'Subiendo la primera copia…';
  return `
    <p class="cloud-state">✅ Activada · ${userWithBreaks(cloud.username)}</p>
    <p class="hint">${esc(status)}</p>
    ${cloud.scheme === SCHEME ? '' : `
      <p class="hint warn">🔐 Hemos mejorado el cifrado: tu contraseña ya no sale del móvil. Vuelve a escribirla una vez para pasarte. En tus otros móviles tendrás que volver a entrar.</p>
      <div class="foot start"><button class="btn sm" data-cloud="signIn">Mejorar la seguridad</button></div>`}
    <div class="foot start">
      <button class="btn sec" data-cloud="signOut">Salir en este móvil</button>
      <button class="btn danger" data-cloud="delete">Borrar mi copia y mi usuario</button>
    </div>`;
}

export const daysSince = (timestamp) => Math.floor((Date.now() - timestamp) / 86_400_000);
