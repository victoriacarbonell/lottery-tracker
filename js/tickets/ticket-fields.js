/**
 * The simple fields of the ticket form: reading them, their words and what a new ticket starts
 * with. What needs to remember something while the form is open is in ticket-form.js.
 */
import { ME, PRIZES } from '../core/model.js';
import { roundCents } from '../core/calculations.js';
import { $, escapeHtml as esc } from '../shared/utils.js';
import {
  GAMES,
  NACIONAL_DRAWS,
  cleanBets,
  suggestedPrice,
  formatDrawDate,
  relativeDay,
  dateStamp,
  isDateStamp,
  isChristmasSeason,
} from '../core/games.js';
/** @import { Game } from '../core/games.js' */

/* ---------- what is in the fields ---------- */

export const formGame = () => $('#eGame').value;
export const isNacional = () => formGame() === 'nacional';
export const formDraw = () => (isNacional() ? $('#eDraw').value : '');
export const formPrice = () => roundCents($('#ePrice').value);
export const formPrize = () => roundCents($('#ePrize').value);
/** A whole number from 1 up, whatever is typed. */
export const countIn = (selector) => Math.max(1, Math.round(Number($(selector).value) || 1));

/* ---------- words and defaults ---------- */

/** The labels that change between a décimo and a ticket of another game. */
const LABELS = {
  '#ePriceLabel': ['Precio por décimo (€)', 'Precio del boleto (€)'],
  '#eSharesLabel': ['¿Quién juega este décimo?', '¿Quién juega este boleto?'],
  '#ePrizeLabel': ['Premio por décimo tras el sorteo (€)', 'Premio total del boleto tras el sorteo (€)'],
};

/** "Nuevo décimo", "Editar décimo", or the game for other games: "⭐ Euromillones" (short, for big text sizes). */
export function titleFor(game, editing = false) {
  if (game === 'nacional') return `${editing ? 'Editar' : 'Nuevo'} décimo`;
  return `${GAMES[game].icon} ${GAMES[game].short}`;
}

/**
 * How to fill in the bets of a game: how many numbers, and from which to which.
 * @param {Game} game
 */
function betsHint({ quiniela, main, extra }) {
  if (quiniela || !main)
    return 'Toca 1, X o 2 en cada partido. Para una doble o una triple, toca más de uno. Si no los quieres apuntar, déjalo en blanco.';
  const numbers = `${main.count} números del ${main.min} al ${main.max}`;
  return `${numbers}${extra ? ` y ${extraHint(extra)}` : ''}. Si no los quieres apuntar, déjalos en blanco.`;
}

function extraHint({ count, label, min, max }) {
  return `${count === 1 ? 'el' : count} ${label.toLowerCase()} (del ${min} al ${max})`;
}

/** The draw of the Lotería Nacional that makes sense today: Navidad, then El Niño, then a Saturday. */
export function defaultDraw(today = dateStamp()) {
  if (!isChristmasSeason(today)) return 'sabado';
  return today.slice(5, 7) === '12' && today.slice(8) <= '22' ? 'navidad' : 'nino';
}

const blankTicket = () => ({
  game: 'nacional',
  name: '',
  number: '',
  draw: defaultDraw(),
  drawDate: '',
  bets: [],
  reintegro: null,
  place: '',
  price: 0,
  quantity: 1,
  paidBy: ME,
  notes: '',
  prize: 0,
  prizeBets: 1,
  customPayment: false,
  shares: [{ personId: ME, parts: 1, paid: false }],
});

/** A new ticket starts at the usual price of its game and draw, unless it is a copy of another. */
export function newTicket(fields = {}) {
  const ticket = { ...blankTicket(), ...fields };
  return {
    ...ticket,
    price: fields.price ?? suggestedPrice(ticket.game, ticket.draw, cleanBets(ticket.game, ticket.bets)),
  };
}

/* ---------- fields that depend only on others ---------- */

const optionsHtml = (items, text) =>
  Object.entries(items)
    .map(([id, item]) => `<option value="${id}">${esc(text(item))}</option>`)
    .join('');

export function fillChoices() {
  // Short names with no icon, so the longest one still fits with the biggest text on a small phone.
  $('#eGame').innerHTML = optionsHtml(GAMES, (game) => game.short);
  $('#eDraw').innerHTML = optionsHtml(NACIONAL_DRAWS, (draw) => draw.name);
  $('#ePrizeChips').innerHTML = [...PRIZES.map((p) => [p.amount, p.label]), ['', 'Nada']]
    .map(([amount, label]) => `<button type="button" class="btn sec sm" data-prize="${amount}">${label}</button>`)
    .join('');
}

/** Shows the fields of the chosen game and words its labels. */
export function showGameFields() {
  const info = GAMES[formGame()];
  const nacional = isNacional();
  for (const id of ['#eNacional', '#eQtyBox', '#eQtyHint']) $(id).hidden = !nacional;
  $('#eNum').disabled = !nacional; // hidden and half typed, it would block saving without saying why
  $('#eBetsBox').hidden = nacional;
  $('#eReintBox').hidden = !info.reintegro;
  $('#ePriceRow').classList.toggle('single', !nacional);
  for (const [id, [decimo, other]] of Object.entries(LABELS)) $(id).textContent = nacional ? decimo : other;
  $('#eName').placeholder = nacional ? 'Ej.: peluquería' : 'Ej.: la peña';
  if (nacional) return;
  $('#eAddBet').textContent = info.quiniela ? '+ Añadir columna' : '+ Añadir apuesta';
  $('#eBetsHint').textContent = betsHint(info);
  $('#eQty').value = 1;
}

/** The prize shortcuts are the official prizes of Navidad, so they only show for it. */
export function showPrizeChips() {
  $('#ePrizeChips').hidden = formDraw() !== 'navidad';
}

export function updateDateHint() {
  const date = $('#eDate').value;
  $('#eDateHint').textContent = isDateStamp(date) ? `${formatDrawDate(date)} · ${relativeDay(date)}` : '';
}

/** Keeps only digits in a field, up to so many. */
export function digitsOnly(selector, max) {
  $(selector).addEventListener('input', ({ target }) => {
    target.value = target.value.replace(/\D/g, '').slice(0, max);
  });
}
