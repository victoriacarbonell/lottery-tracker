/**
 * HTML builders for each screen. They read state and return strings;
 * every user-provided value goes through escapeHtml.
 */
import { ME, ME_COLOUR, DRAWS, PRIZES } from './model.js';
import { ticketTotal, myShare, myCost, myOwnCost, myGiftsGiven, myGiftReceived, participants, pendingDebts, computeBalances, netBalance, estimateNetPrize } from './calculations.js';
import { escapeHtml as esc, formatEuro, formatPercent, formatDecimos, formatDate, plural } from './utils.js';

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

function matchesSearch(state, ticket, query) {
  if (!query) return true;
  const haystack = [ticket.name, ticket.number, ticket.place, ticket.notes, ...ticket.shares.map((s) => personName(state, s.personId))];
  return haystack.join(' ').toLowerCase().includes(query);
}

function ticketCard(state, ticket) {
  const others = ticket.shares.filter((s) => s.personId !== ME).map((s) => personName(state, s.personId));
  const photoCount = photosOf(state, ticket.id).length;
  const tags = [
    ticket.quantity > 1 && `<span class="tag">${ticket.quantity} décimos</span>`,
    myGiftReceived(ticket) && '<span class="tag gift">🎁 regalo</span>',
    myGiftsGiven(ticket) && `<span class="tag gift">🎁 regalas ${formatEuro(myGiftsGiven(ticket))}</span>`,
    ticket.draw === 'nino' && '<span class="tag">El Niño</span>',
    others.length ? `<span class="tag">con ${esc(others.join(', '))}</span>` : '<span class="tag">entero para mí</span>',
    pendingDebts(ticket).length && '<span class="tag owe">pendiente de pagar</span>',
    photoCount && `<span class="tag">📷 ${photoCount}</span>`,
    ticket.prize && `<span class="tag prize">¡${formatEuro(ticket.prize)}!</span>`,
  ].filter(Boolean);

  return `
    <button class="ticket" data-view="${esc(ticket.id)}">
      <span class="n">${esc(ticket.number || '·····')}</span>
      <h3>${esc(ticket.name)}</h3>
      <span class="amt">${formatEuro(myShare(ticket))}<small>de ${formatEuro(ticketTotal(ticket))}</small></span>
      <span class="meta">${esc(ticket.place || 'Sin sitio')} · pagó ${esc(personName(state, ticket.paidBy))}</span>
      <span class="tags">${tags.join('')}</span>
    </button>`;
}

export function ticketsView(state, { query, draw }) {
  const all = ticketList(state);
  const visible = all.filter((t) => (!draw || t.draw === draw) && matchesSearch(state, t, query));
  if (visible.length) return visible.map((t) => ticketCard(state, t)).join('');
  return `<div class="empty">${
    all.length
      ? 'Nada coincide con la búsqueda.'
      : 'Aún no has apuntado ningún décimo.<br>Pulsa el botón <b>+</b> para añadir el primero.'
  }</div>`;
}

/** Explains "Te cuesta" when it is not simply the value of the owner's part. */
function costBreakdown(ticket) {
  const given = myGiftsGiven(ticket);
  const received = myGiftReceived(ticket);
  if (given) return `\n<span class="muted">${formatEuro(myOwnCost(ticket))} tu parte + ${formatEuro(given)} en regalos</span>`;
  if (received) return `\n<span class="muted">te regalan ${formatEuro(received)} de tu parte</span>`;
  return '';
}

export function ticketDetail(state, id) {
  const ticket = state.tickets[id];
  const lines = participants(ticket)
    .map((row) => {
      const parts = [row.share ? `${formatDecimos(row.parts)} · ${formatEuro(row.value)}` : 'sin parte'];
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
    <div class="big">${esc(ticket.number || '·····')}</div>
    <span class="tag">${esc(DRAWS[ticket.draw])}</span>
    <dl class="kv">
      <dt>Dónde</dt><dd>${esc(ticket.place || '—')}</dd>
      <dt>Precio</dt><dd>${ticket.quantity > 1 ? `${ticket.quantity} décimos × ${formatEuro(ticket.price)} = ${formatEuro(ticketTotal(ticket))}` : formatEuro(ticket.price)}</dd>
      <dt>Lo pagó</dt><dd>${esc(personName(state, ticket.paidBy))}</dd>
      <dt>Tu parte</dt><dd>${myRow ? `${formatDecimos(myRow.parts)} (${formatPercent(myRow.percent)}) · ${formatEuro(myShare(ticket))}` : '—'}</dd>
      <dt>Te cuesta</dt><dd>${formatEuro(myCost(ticket))}${costBreakdown(ticket)}</dd>
      <dt>Lo juegan</dt><dd>${lines || '—'}</dd>
      ${ticket.prize ? `<dt>Premio</dt><dd><b>${formatEuro(ticket.prize)}</b> el décimo · para ti ≈ ${formatEuro(estimateNetPrize(ticket))} neto</dd>` : ''}
    </dl>
    ${ticket.notes ? `<div class="note">${esc(ticket.notes)}</div>` : ''}
    ${photos.length ? `<div class="photos">${photos.map(([photoId, p]) => `<button class="ph" data-photo="${esc(photoId)}"><img src="${esc(p.dataUrl)}" alt="Foto del billete"></button>`).join('')}</div>` : ''}
    <div class="foot start">
      <button class="btn sec" id="vEdit">Editar</button>
      <button class="btn sec" id="vCopy">📄 Hacer una copia</button>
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
            <h3>${esc(p.name)}</h3><span class="muted">${count} ${plural(count, 'décimo')}</span>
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
    return '<p class="hint">Guarda grupos como «Familia» o «Los del trabajo» para marcarlos de un toque al apuntar un décimo.</p>';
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
    .filter(([, entry]) => netBalance(entry) !== 0)
    .sort(([, a], [, b]) => netBalance(b) - netBalance(a));

  if (!entries.length) return '<div class="empty">Todo en paz 🎉 Nadie te debe nada y no debes nada.</div>';

  return entries
    .map(([personId, entry]) => {
      const net = netBalance(entry);
      const lines = entry.items
        .map((item) => `<li>${esc(item.ticket.name)}${item.ticket.number ? ` (${esc(item.ticket.number)})` : ''}: ${item.direction === 'owedToMe' ? 'te debe' : 'le debes'} ${formatEuro(item.amount)}</li>`)
        .join('');
      return `
        <div class="person">
          <div class="top">
            <h3 class="named">${avatar(state, personId)}${esc(personName(state, personId))}</h3>
            <span class="bal ${net > 0 ? 'pos' : 'neg'}">${net > 0 ? 'te debe' : 'le debes'} ${formatEuro(Math.abs(net))}</span>
          </div>
          <ul>${lines}</ul>
          <div class="acts">
            <button class="btn sm" data-settle="${esc(personId)}">Marcar como saldado</button>
            <button class="btn sec sm" data-message="${esc(personId)}">Copiar mensaje</button>
          </div>
        </div>`;
    })
    .join('');
}

/** Ready-to-paste WhatsApp message with what someone owes (or is owed). */
export function balanceMessage(state, personId) {
  const entry = computeBalances(ticketList(state))[personId];
  const net = netBalance(entry);
  const lines = entry.items.map(
    (item) => `· ${item.ticket.name}${item.ticket.number ? ` (${item.ticket.number})` : ''}: ${item.direction === 'owedToMe' ? 'me debes' : 'te debo'} ${formatEuro(item.amount)}`,
  );
  return [
    `¡Hola ${personName(state, personId)}! Cuentas de la lotería de Navidad 🎄`,
    ...lines,
    `${net > 0 ? 'En total me debes' : 'En total te debo'} ${formatEuro(Math.abs(net))}`,
  ].join('\n');
}

/* ---------- Summary ---------- */

export function summaryView(state, totals) {
  const tickets = ticketList(state);
  const rows = [
    ['Décimos apuntados', tickets.length],
    ['Décimos en los que llevas parte', tickets.filter((t) => myShare(t) > 0).length],
    ['Lo que te has gastado', formatEuro(totals.spent)],
    ['en tu parte de los décimos', formatEuro(totals.spentOnOwnParts), 'sub'],
    ['en décimos que has regalado', formatEuro(totals.spentOnGifts), 'sub'],
    ['Lo que has adelantado tú', formatEuro(totals.advanced)],
    ['Te deben', formatEuro(totals.owedToMe)],
    ['Debes', formatEuro(totals.iOwe)],
    ['Premio para ti (aprox., neto)', formatEuro(totals.estimatedPrize)],
  ];
  return rows
    .map(([label, value, kind]) => `<div class="sumline${kind ? ` ${kind}` : ''}"><span>${label}</span><b>${esc(value)}</b></div>`)
    .join('');
}

export const prizesTable = () =>
  PRIZES.map(([label, amount]) => `<div class="sumline"><span>${label}</span><b>${formatEuro(amount)}</b></div>`).join('');

export function lastBackupText(meta) {
  if (!meta.lastBackup) return 'Todavía no has guardado ninguna copia.';
  const days = daysSince(meta.lastBackup);
  return `Última copia: hace ${days} ${plural(days, 'día')} (${formatDate(meta.lastBackup)})`;
}

export const daysSince = (timestamp) => Math.floor((Date.now() - timestamp) / 86_400_000);
