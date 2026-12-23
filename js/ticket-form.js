/**
 * The "new / edit ticket" dialog: the game, draw, date, price and prize. The bets, the people
 * and the photos have their own modules (bets-editor.js, shares-editor.js, photo-picker.js).
 * It works on a draft and only touches app state through the callbacks it receives.
 */
import { ME, PRIZES } from './model.js';
import { roundCents } from './calculations.js';
import { $, $$, escapeHtml as esc, formatEuro, newId, plural } from './utils.js';
import {
  GAMES, NACIONAL_DRAWS, emptyBet, cleanBets, betCount,
  minimumProblem, suggestedPrice, nextDrawDate, formatDrawDate, relativeDay, dateStamp, isDateStamp, isChristmasSeason,
} from './games.js';
import { toast, confirmDialog } from './dialogs.js';
import { photosOf } from './views.js';
import { createSharesEditor } from './shares-editor.js';
import { createBetsEditor } from './bets-editor.js';
import { createPhotoPicker } from './photo-picker.js';

/**
 * @param {Object} deps
 * @param {() => object} deps.getState
 * @param {(id: string, ticket: object, photos: {added: object[], removedIds: string[]}) => void} deps.onSave
 * @param {(id: string) => void} deps.onDelete
 * @param {() => Promise<string[]>} deps.onAddPeople  Asks for one or more people; returns their ids.
 * @param {(src: string) => void} deps.onOpenPhoto
 */
export function createTicketForm({ getState, onSave, onDelete, onAddPeople, onOpenPhoto }) {
  const dialog = $('#dEdit');
  let editingId = null;

  const formGame = () => $('#eGame').value;
  const isNacionalForm = () => formGame() === 'nacional';
  const formQuantity = () => Math.max(1, Math.round(Number($('#eQty').value) || 1));

  const shares = createSharesEditor({
    getState,
    getTicket: () => ({ game: formGame(), price: roundCents($('#ePrice').value), quantity: formQuantity() }),
    onAddPeople,
  });
  const bets = createBetsEditor({
    getGame: formGame,
    onChange() {
      fillPrice();
      showPrizeBets();
      shares.update();
    },
  });
  const photos = createPhotoPicker({ onOpenPhoto });

  /* ----- game, draw, date and numbers ----- */

  /** Whether the price or the date were changed by hand: then they are not filled in again. */
  let priceTouched = false;
  let dateTouched = false;

  // Short names with no icon, so the longest one still fits with the biggest text on a small phone.
  $('#eGame').innerHTML = Object.entries(GAMES).map(([id, g]) => `<option value="${id}">${esc(g.short)}</option>`).join('');
  $('#eDraw').innerHTML = Object.entries(NACIONAL_DRAWS).map(([id, d]) => `<option value="${id}">${esc(d.name)}</option>`).join('');

  /** The draw of the Lotería Nacional that makes sense today: Navidad, then El Niño, then a Saturday. */
  function defaultDraw(today = dateStamp()) {
    if (!isChristmasSeason(today)) return 'sabado';
    return today.slice(5, 7) === '12' && today.slice(8) <= '22' ? 'navidad' : 'nino';
  }

  const formDraw = () => (isNacionalForm() ? $('#eDraw').value : '');

  /** Shows the fields of the chosen game and words its labels. */
  function showGame() {
    const game = formGame();
    const info = GAMES[game];
    const nacional = game === 'nacional';
    $('#eNacional').hidden = !nacional;
    $('#eNum').disabled = !nacional; // hidden and half typed, it would block saving without saying why
    $('#eBetsBox').hidden = nacional;
    $('#eReintBox').hidden = !info.reintegro;
    $('#eAddBet').textContent = info.quiniela ? '+ Añadir columna' : '+ Añadir apuesta';
    $('#eBetsHint').textContent = nacional ? '' : info.quiniela
      ? 'Toca 1, X o 2 en cada partido. Para una doble o una triple, toca más de uno. Si no los quieres apuntar, déjalo en blanco.'
      : `${info.main.count} números del ${info.main.min} al ${info.main.max}${info.extra ? ` y ${info.extra.count === 1 ? `el ${info.extra.label.toLowerCase()}` : `${info.extra.count} ${info.extra.label.toLowerCase()}`} (del ${info.extra.min} al ${info.extra.max})` : ''}. Si no los quieres apuntar, déjalos en blanco.`;
    $('#eQtyBox').hidden = !nacional;
    $('#eQtyHint').hidden = !nacional;
    $('#ePriceRow').classList.toggle('single', !nacional);
    $('#ePriceLabel').textContent = nacional ? 'Precio por décimo (€)' : 'Precio del boleto (€)';
    $('#eSharesLabel').textContent = nacional ? '¿Quién juega este décimo?' : '¿Quién juega este boleto?';
    $('#eSharesHint').textContent = `Marca a quién lo juega y se reparte a partes iguales. Si alguien lleva más, escribe su parte: 1/2, 1/3, 1/26… Es también su parte del premio.`;
    $('#ePrizeLabel').textContent = nacional ? 'Premio por décimo tras el sorteo (€)' : 'Premio total del boleto tras el sorteo (€)';
    showPrizeBets();
    $('#eName').placeholder = nacional ? 'Ej.: peluquería' : 'Ej.: la peña';
    if (!nacional) $('#eQty').value = 1;
    showPrizeChips();
    if (!editingId) $('#eTitle').textContent = titleFor(game);
  }

  /** "Nuevo décimo", "Editar décimo", or the game for other games: "⭐ Euromillones" (short, for big text sizes). */
  const titleFor = (game, editing = false) =>
    game === 'nacional' ? `${editing ? 'Editar' : 'Nuevo'} décimo` : `${GAMES[game].icon} ${GAMES[game].short}`;

  /**
   * How many bets of the ticket won. Each winning bet has its own 40.000 € free of tax,
   * so it changes the estimate of what is left after tax. Only for tickets of several bets.
   */
  const formPrizeBets = () =>
    isNacionalForm() ? 1 : Math.min(betCount(formGame(), bets.read()), Math.max(1, Math.round(Number($('#ePrizeBets').value) || 1)));

  function showPrizeBets() {
    $('#ePrizeBetsBox').hidden = isNacionalForm() || !(Number($('#ePrize').value) > 0) || betCount(formGame(), bets.read()) < 2;
  }

  /** The prize shortcuts are the official prizes of Navidad, so they only show for it. */
  function showPrizeChips() {
    $('#ePrizeChips').hidden = !(isNacionalForm() && $('#eDraw').value === 'navidad');
  }

  function fillDate() {
    const fixed = NACIONAL_DRAWS[formDraw()]?.month;
    if (!dateTouched || fixed) $('#eDate').value = nextDrawDate(formGame(), formDraw());
    updateDateHint();
  }

  function updateDateHint() {
    const date = $('#eDate').value;
    $('#eDateHint').textContent = isDateStamp(date) ? `${formatDrawDate(date)} · ${relativeDay(date)}` : '';
  }

  function fillPrice() {
    if (!priceTouched) $('#ePrice').value = suggestedPrice(formGame(), formDraw(), bets.read()).toFixed(2);
    updatePriceHint();
  }

  function updatePriceHint() {
    const game = formGame();
    $('#eMinHint').textContent = game === 'nacional' ? '' : minimumProblem(game, bets.read(), $('#ePrice').value);
    if (game === 'nacional') return ($('#ePriceHint').textContent = '');
    const count = betCount(game, bets.read());
    const each = GAMES[game].betPrice;
    $('#ePriceHint').textContent = `${count} ${plural(count, 'apuesta')} × ${formatEuro(each)} = ${formatEuro(count * each)}${
      priceTouched && roundCents($('#ePrice').value) !== roundCents(count * each) ? ' (has puesto otro precio)' : ''
    }. Si juegas a varios sorteos o con extras, cambia el precio.`;
  }

  $('#ePrice').addEventListener('input', () => {
    priceTouched = true;
    updatePriceHint();
    shares.update();
  });
  $('#eQty').addEventListener('input', () => shares.update());
  $('#eGame').addEventListener('change', () => {
    if (isNacionalForm()) $('#eDraw').value = defaultDraw();
    showGame();
    bets.render([emptyBet(formGame())]);
    fillDate();
    fillPrice();
    shares.update();
  });
  $('#eDraw').addEventListener('change', () => {
    showPrizeChips();
    fillDate();
    fillPrice();
    shares.update();
  });
  $('#eDate').addEventListener('change', () => {
    dateTouched = true;
    updateDateHint();
  });

  $('#eReint').addEventListener('input', (event) => {
    event.target.value = event.target.value.replace(/\D/g, '').slice(0, 1);
  });

  /* ----- prize shortcuts & number field ----- */

  $('#ePrizeChips').innerHTML =
    PRIZES.map((p) => `<button type="button" class="btn sec sm" data-prize="${p.amount}">${p.label}</button>`).join('') +
    '<button type="button" class="btn sec sm" data-prize="" aria-pressed="false">Nada</button>';
  /** «Nada» was pressed: someone looked, and it did not win. */
  let noPrize = false;
  function setNoPrize(on) {
    noPrize = on;
    $('#ePrizeChips [data-prize=""]').setAttribute('aria-pressed', String(on));
  }
  $('#ePrizeChips').addEventListener('click', (event) => {
    const chip = event.target.closest('[data-prize]');
    if (!chip) return;
    $('#ePrize').value = chip.dataset.prize;
    setNoPrize(chip.dataset.prize === '');
  });
  $('#ePrize').addEventListener('input', () => {
    setNoPrize(false);
    showPrizeBets();
  });
  $('#ePrizeBets').addEventListener('input', (event) => {
    event.target.value = event.target.value.replace(/\D/g, '').slice(0, 3);
  });

  $('#eNum').addEventListener('input', (event) => {
    event.target.value = event.target.value.replace(/\D/g, '').slice(0, 5);
  });

  /* ----- open / save / delete ----- */

  const blankTicket = () => ({
    game: 'nacional', name: '', number: '', draw: defaultDraw(), drawDate: '', bets: [], reintegro: null,
    place: '', price: 0, quantity: 1, paidBy: ME, notes: '', prize: 0, prizeBets: 1,
    customPayment: false, shares: [{ personId: ME, parts: 1, paid: false }],
  });

  /**
   * @param {string|null} id  Ticket to edit, or null for a new one.
   * @param {{ ticket?: object, payMode?: string, title?: string, hint?: string }} [preset]
   *   For a new ticket: fields to start with (from the assistant, or a copy of another ticket).
   */
  function open(id = null, preset = {}) {
    const state = getState();
    editingId = id;
    const ticket = id ? state.tickets[id] : { ...blankTicket(), ...preset.ticket };
    const game = GAMES[ticket.game] ? ticket.game : 'nacional';
    // A new ticket starts at the usual price of its game and draw.
    if (!id && preset.ticket?.price === undefined) ticket.price = suggestedPrice(game, ticket.draw, cleanBets(game, ticket.bets));
    $('#eQty').value = ticket.quantity ?? 1;

    $('#eGame').value = game;
    $('#eDraw').value = NACIONAL_DRAWS[ticket.draw] ? ticket.draw : defaultDraw();
    showGame();
    $('#eTitle').textContent = id ? titleFor(game, true) : preset.title ?? titleFor(game);
    $('#eIntro').textContent = id ? '' : preset.hint ?? '';
    $('#eIntro').hidden = !$('#eIntro').textContent;
    $('#eName').value = ticket.name;
    $('#eNum').value = ticket.number;
    $('#ePlace').value = ticket.place;
    $('#ePrice').value = roundCents(ticket.price).toFixed(2);
    $('#eReint').value = ticket.reintegro ?? '';
    const savedBets = cleanBets(game, ticket.bets);
    // A price that is not the usual one was typed by hand: keep it when the bets change.
    priceTouched = roundCents(ticket.price) !== suggestedPrice(game, ticket.draw, savedBets);
    dateTouched = isDateStamp(ticket.drawDate);
    $('#eDate').value = dateTouched ? ticket.drawDate : nextDrawDate(game, formDraw());
    updateDateHint();
    bets.render(savedBets);
    updatePriceHint();
    $('#eNotes').value = ticket.notes;
    $('#ePrize').value = ticket.prize || '';
    setNoPrize(Boolean(id && ticket.prizeChecked && !ticket.prize));
    $('#ePrizeBets').value = ticket.prizeBets ?? 1;
    showPrizeBets();
    // A blank new ticket («Otro caso») asks who plays it even if for now it is only the owner.
    shares.open(ticket, { payMode: preset.payMode, saved: Boolean(id), solo: Boolean(id || preset.ticket?.shares) });
    photos.open(id ? photosOf(state, id).map(([photoId, p]) => ({ id: photoId, dataUrl: p.dataUrl })) : []);

    $('#eDel').hidden = !id;
    dialog.showModal();
    // Always start at the top, even if the form was scrolled the last time it was open.
    dialog.scrollTop = 0;
    for (const el of $$('#dEdit .db')) el.scrollTop = 0;
    // A new ticket starts with its number.
    if (!id) (game === 'nacional' ? $('#eNum') : $('#eBets input, #eBets button.qs'))?.focus();
  }

  $('#eform').addEventListener('submit', (event) => {
    event.preventDefault();
    const problem = shares.problem()
      || (isDateStamp($('#eDate').value) ? '' : 'Pon el día del sorteo')
      || (isNacionalForm() ? '' : bets.problem());
    if (problem) return toast(problem);

    const id = editingId ?? newId();
    const game = formGame();
    const reintegro = $('#eReint').value;
    const ticket = {
      game,
      name: $('#eName').value.trim(),
      number: game === 'nacional' ? $('#eNum').value : '',
      draw: formDraw(),
      drawDate: $('#eDate').value,
      bets: cleanBets(game, bets.read()),
      reintegro: GAMES[game].reintegro && reintegro !== '' ? Number(reintegro) : null,
      place: $('#ePlace').value.trim(),
      price: roundCents($('#ePrice').value),
      quantity: formQuantity(),
      ...shares.read(),
      notes: $('#eNotes').value,
      prize: roundCents($('#ePrize').value),
      prizeBets: formPrizeBets(),
      // A prize says it was checked; taking it away keeps what was known before.
      prizeChecked: roundCents($('#ePrize').value) > 0 || (noPrize && $('#eDate').value <= dateStamp()) || Boolean(getState().tickets[id]?.prizeChecked),
      createdAt: getState().tickets[id]?.createdAt ?? Date.now(),
    };
    dialog.close();
    onSave(id, ticket, photos.changes());
  });

  $('#eDel').addEventListener('click', async () => {
    if (!editingId) return;
    const ok = await confirmDialog(`¿Borrar este ${GAMES[formGame()].unit} y sus fotos?`, { confirmLabel: 'Borrar', danger: true });
    if (!ok) return;
    dialog.close();
    onDelete(editingId);
  });

  return { open };
}
