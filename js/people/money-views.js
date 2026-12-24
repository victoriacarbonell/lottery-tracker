/** HTML builders for Saldos: who owes what, the summary and the chart by year. See views.js. */
import { GAMES, ticketLabel } from '../core/games.js';
import {
  roundCents,
  myShare,
  myCost,
  computeBalances,
  computeTotals,
  netBalance,
  estimateNetPrize,
} from '../core/calculations.js';
import { escapeHtml as esc, formatEuro } from '../shared/utils.js';
import { personName, avatar, ticketList, swipeable } from '../shared/views.js';

/* ---------- balances ---------- */

export function balancesView(state) {
  const entries = Object.entries(computeBalances(ticketList(state))).sort(
    ([, a], [, b]) => netBalance(b) - netBalance(a),
  );
  if (!entries.length) return '<div class="empty">Todo en paz 🎉 Nadie te debe nada y no debes nada.</div>';
  return entries.map(([personId, entry]) => balanceCard(state, personId, entry)).join('');
}

/** What is left between the owner and someone, in words, and its colour. */
function balanceText(net) {
  if (net === 0) return ['muted', 'estáis en paz'];
  return net > 0 ? ['pos', `te debe ${formatEuro(net)}`] : ['neg', `le debes ${formatEuro(-net)}`];
}

function balanceCard(state, personId, entry) {
  const net = netBalance(entry);
  const [colour, words] = balanceText(net);
  const line = (item) =>
    `<li>${esc(ticketLabel(item.ticket))}: ${item.direction === 'owedToMe' ? 'te debe' : 'le debes'} ${formatEuro(item.amount)}</li>`;
  // Debts both ways that cancel out: nobody pays, but the tickets are still to be settled.
  const even = net === 0;
  return swipeable(
    `
        <div class="person">
          <div class="top">
            <h3 class="named">${avatar(state, personId)}${esc(personName(state, personId))}</h3>
            <span class="bal ${colour}">${words}</span>
          </div>
          <ul>${entry.items.map(line).join('')}</ul>
          ${even ? '<p class="hint">Lo que os debéis se compensa. Márcalo como saldado para cerrarlo.</p>' : ''}
          <div class="acts">
            <button class="btn sm" data-settle="${esc(personId)}">Marcar como saldado</button>
            ${even ? '' : `<button class="btn sec sm" data-message="${esc(personId)}">💬 Enviar mensaje</button>`}
          </div>
        </div>`,
    '✔ Saldado',
    `data-swipe-settle="${esc(personId)}"`,
  );
}

/** Ready-to-paste WhatsApp message with what someone owes (or is owed). */
export function balanceMessage(state, personId) {
  const entry = computeBalances(ticketList(state))[personId];
  const net = netBalance(entry);
  const lines = entry.items.map(
    (item) =>
      `· ${ticketLabel(item.ticket)}: ${item.direction === 'owedToMe' ? 'me debes' : 'te debo'} ${formatEuro(item.amount)}`,
  );
  return [
    `¡Hola ${personName(state, personId)}! Cuentas de la lotería 🍀`,
    ...lines,
    `${net > 0 ? 'En total me debes' : 'En total te debo'} ${formatEuro(Math.abs(net))}`,
  ].join('\n');
}

/* ---------- summary ---------- */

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
  /** @param {(string | number)[]} row  The label, the value and, if it is a detail of the one above, 'sub'. */
  const line = ([label, value, kind]) =>
    `<div class="sumline${kind ? ` ${kind}` : ''}"><span>${label}</span><b>${esc(value)}</b></div>`;
  return rows.map(line).join('') + gamesSummary(tickets, line);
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
      [
        `${game.icon} ${esc(game.name)} (${list.length})`,
        `${formatEuro(roundCents(list.reduce((sum, t) => sum + myCost(t), 0)))} gastado`,
      ],
      ...(prize ? [['premio para ti (aprox.)', formatEuro(prize), 'sub']] : []),
    ];
  });
  return `<h3 class="sum-head">Por juego</h3>${rows.map(line).join('')}`;
}

/* ---------- chart by year ---------- */

/** What the owner spent and won (approx., after tax) each year, the latest first. */
function moneyByYear(tickets) {
  const byYear = new Map();
  for (const t of tickets) {
    const year = t.drawDate.slice(0, 4);
    if (!/^\d{4}$/.test(year)) continue;
    const row = byYear.get(year) ?? { spent: 0, won: 0 };
    byYear.set(year, { spent: row.spent + myCost(t), won: row.won + estimateNetPrize(t) });
  }
  return [...byYear]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([year, r]) => ({ year, spent: roundCents(r.spent), won: roundCents(r.won) }));
}

/**
 * A bar chart by year: two bars per year on one scale, both in euros, with the amount
 * written next to each bar so the colour is never the only clue.
 */
export function yearChart(state) {
  const years = moneyByYear(ticketList(state));
  const max = Math.max(0, ...years.flatMap((y) => [y.spent, y.won]));
  if (!max) return '';
  return `
    <h3>Por año</h3>
    <p class="ylegend" aria-hidden="true"><span class="ykeyrow"><span class="ykey spent"></span> Gastado</span> <span class="ykeyrow"><span class="ykey won"></span> Premio para ti (aprox.)</span></p>
    ${years.map((y) => yearRow(y, max)).join('')}`;
}

function yearRow({ year, spent, won }, max) {
  const balance = roundCents(won - spent);
  const [colour, words] =
    balance >= 0 ? ['pos', `ganas ${formatEuro(balance)}`] : ['muted', `pierdes ${formatEuro(-balance)}`];
  return `<div class="yrow" role="group" aria-label="${year}: gastado ${formatEuro(spent)}, premio ${formatEuro(won)}">
        <div class="yhead"><b>${year}</b><small class="${colour}">${words}</small></div>
        ${yearBar('spent', 'Gastado', spent, max)}${yearBar('won', 'Premio', won, max)}
      </div>`;
}

function yearBar(kind, label, value, max) {
  const width = value ? Math.max(1.5, (value / max) * 100) : 0;
  return `<div class="ybar ${kind}"><span class="ybar-name">${label}</span><span class="ybar-track"><span class="ybar-fill" style="width:${width.toFixed(1)}%"></span></span><b>${formatEuro(value)}</b></div>`;
}
