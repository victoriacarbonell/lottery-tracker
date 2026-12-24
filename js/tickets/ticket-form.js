/**
 * The "new / edit ticket" dialog: the game, draw, date, price and prize. The simple fields, the
 * bets, the people and the photos have their own modules (ticket-fields.js, bets-editor.js,
 * shares-editor.js, photo-picker.js). It works on a draft and only touches app state through
 * the callbacks it receives.
 */
import { roundCents } from '../core/calculations.js';
import { $, $$, formatEuro, newId, plural } from '../shared/utils.js';
import {
  GAMES,
  NACIONAL_DRAWS,
  emptyBet,
  cleanBets,
  betCount,
  minimumProblem,
  suggestedPrice,
  nextDrawDate,
  dateStamp,
  isDateStamp,
} from '../core/games.js';
import { toast, confirmDialog } from '../shared/dialogs.js';
import { photosOf } from '../shared/views.js';
import {
  formGame,
  isNacional,
  formDraw,
  formPrice,
  formPrize,
  countIn,
  titleFor,
  defaultDraw,
  newTicket,
  fillChoices,
  showGameFields,
  showPrizeChips,
  updateDateHint,
  digitsOnly,
} from './ticket-fields.js';
import { SharesEditor } from './shares-editor.js';
import { BetsEditor } from './bets-editor.js';
import { PhotoPicker } from './photo-picker.js';

export class TicketForm {
  #deps;
  #shares;
  #bets;
  #photos;
  /** @type {string | null} */
  #editingId = null;
  /** Whether the price or the date were changed by hand: then they are not filled in again. */
  #priceTouched = false;
  #dateTouched = false;
  /** «Nada» was pressed: someone looked, and it did not win. */
  #noPrize = false;

  /**
   * @param {Object} deps
   * @param {() => object} deps.getState
   * @param {(id: string, ticket: object, photos: {added: object[], removedIds: string[]}) => void} deps.onSave
   * @param {(id: string) => void} deps.onDelete
   * @param {() => Promise<string[]>} deps.onAddPeople  Asks for one or more people; returns their ids.
   * @param {(src: string) => void} deps.onOpenPhoto
   */
  constructor(deps) {
    this.#deps = deps;
    fillChoices();
    this.#shares = new SharesEditor({
      getState: deps.getState,
      getTicket: () => ({ game: formGame(), price: formPrice(), quantity: countIn('#eQty') }),
      onAddPeople: deps.onAddPeople,
    });
    this.#bets = new BetsEditor({ getGame: formGame, onChange: () => this.#betsChanged() });
    this.#photos = new PhotoPicker({ onOpenPhoto: deps.onOpenPhoto });
    this.#bindGame();
    this.#bindPrize();
    this.#bindActions();
  }

  /* ---------- opening ---------- */

  /**
   * @param {string|null} id  Ticket to edit, or null for a new one.
   * @param {{ ticket?: object, payMode?: string, title?: string, hint?: string }} [preset]
   *   For a new ticket: fields to start with (from the assistant, or a copy of another ticket).
   */
  open(id = null, preset = {}) {
    const state = this.#deps.getState();
    const ticket = id ? state.tickets[id] : newTicket(preset.ticket);
    this.#editingId = id;
    this.#fillGame(ticket);
    this.#fillTitle(ticket.game, preset);
    this.#fillTexts(ticket);
    this.#fillBetsAndPrice(ticket);
    this.#fillPrize(ticket);
    // A blank new ticket («Otro caso») asks who plays it even if for now it is only the owner.
    this.#shares.open(ticket, {
      payMode: preset.payMode,
      saved: Boolean(id),
      solo: Boolean(id || preset.ticket?.shares),
    });
    this.#photos.open(id ? photosOf(state, id).map(([photoId, { dataUrl }]) => ({ id: photoId, dataUrl })) : []);
    this.#show();
  }

  #fillGame({ game, draw, quantity }) {
    $('#eQty').value = quantity;
    $('#eGame').value = game;
    $('#eDraw').value = draw || defaultDraw();
    showGameFields();
    showPrizeChips();
  }

  /** @param {string} game @param {{ title?: string, hint?: string }} preset */
  #fillTitle(game, preset) {
    const { title, hint = '' } = preset;
    $('#eTitle').textContent = title ?? titleFor(game, Boolean(this.#editingId));
    $('#eIntro').textContent = hint;
    $('#eIntro').hidden = !hint;
  }

  #fillTexts({ name, number, place, notes, reintegro, drawDate, game }) {
    $('#eName').value = name;
    $('#eNum').value = number;
    $('#ePlace').value = place;
    $('#eNotes').value = notes;
    $('#eReint').value = reintegro ?? '';
    this.#dateTouched = isDateStamp(drawDate);
    $('#eDate').value = this.#dateTouched ? drawDate : nextDrawDate(game, formDraw());
    updateDateHint();
  }

  #fillBetsAndPrice({ game, draw, bets, price }) {
    const saved = cleanBets(game, bets);
    $('#ePrice').value = roundCents(price).toFixed(2);
    // A price that is not the usual one was typed by hand: keep it when the bets change.
    this.#priceTouched = roundCents(price) !== suggestedPrice(game, draw, saved);
    this.#bets.render(saved);
    this.#updatePriceHint();
  }

  #fillPrize({ prize, prizeBets, prizeChecked }) {
    $('#ePrize').value = prize || '';
    $('#ePrizeBets').value = prizeBets;
    this.#setNoPrize(Boolean(this.#editingId && prizeChecked && !prize));
    this.#showPrizeBets();
  }

  #show() {
    $('#eDel').hidden = !this.#editingId;
    $('#dEdit').showModal();
    // Always start at the top, even if the form was scrolled the last time it was open.
    for (const el of [$('#dEdit'), ...$$('#dEdit .db')]) el.scrollTop = 0;
    // A new ticket starts with its number.
    if (!this.#editingId) $(isNacional() ? '#eNum' : '#eBets input, #eBets button.qs')?.focus();
  }

  /* ---------- game, date and price ---------- */

  #gameChanged() {
    if (isNacional()) $('#eDraw').value = defaultDraw();
    showGameFields();
    if (!this.#editingId) $('#eTitle').textContent = titleFor(formGame());
    this.#bets.render([emptyBet(formGame())]);
    this.#showPrizeBets();
    this.#drawChanged();
  }

  #drawChanged() {
    showPrizeChips();
    this.#fillDate();
    this.#fillPrice();
    this.#shares.update();
  }

  #betsChanged() {
    this.#fillPrice();
    this.#showPrizeBets();
    this.#shares.update();
  }

  #fillDate() {
    const fixed = NACIONAL_DRAWS[formDraw()]?.month;
    if (!this.#dateTouched || fixed) $('#eDate').value = nextDrawDate(formGame(), formDraw());
    updateDateHint();
  }

  #fillPrice() {
    if (!this.#priceTouched) $('#ePrice').value = suggestedPrice(formGame(), formDraw(), this.#bets.read()).toFixed(2);
    this.#updatePriceHint();
  }

  #updatePriceHint() {
    const game = formGame();
    const bets = this.#bets.read();
    $('#eMinHint').textContent = isNacional() ? '' : minimumProblem(game, bets, $('#ePrice').value);
    $('#ePriceHint').textContent = isNacional() ? '' : this.#priceSum(betCount(game, bets), GAMES[game].betPrice);
  }

  /** "2 apuestas × 2,50 € = 5,00 €." */
  #priceSum(count, each) {
    const other = this.#priceTouched && formPrice() !== roundCents(count * each) ? ' (has puesto otro precio)' : '';
    const sum = `${count} ${plural(count, 'apuesta')} × ${formatEuro(each)} = ${formatEuro(count * each)}`;
    return `${sum}${other}. Si juegas a varios sorteos o con extras, cambia el precio.`;
  }

  #bindGame() {
    $('#eGame').addEventListener('change', () => this.#gameChanged());
    $('#eDraw').addEventListener('change', () => this.#drawChanged());
    $('#eDate').addEventListener('change', () => {
      this.#dateTouched = true;
      updateDateHint();
    });
    $('#ePrice').addEventListener('input', () => {
      this.#priceTouched = true;
      this.#updatePriceHint();
      this.#shares.update();
    });
    $('#eQty').addEventListener('input', () => this.#shares.update());
    digitsOnly('#eNum', 5);
    digitsOnly('#eReint', 1);
    digitsOnly('#ePrizeBets', 3);
  }

  /* ---------- prize ---------- */

  #setNoPrize(on) {
    this.#noPrize = on;
    $('#ePrizeChips [data-prize=""]').setAttribute('aria-pressed', String(on));
  }

  /**
   * How many bets of the ticket won. Each winning bet has its own 40.000 € free of tax,
   * so it changes the estimate of what is left after tax. Only for tickets of several bets.
   */
  #showPrizeBets() {
    $('#ePrizeBetsBox').hidden = !(formPrize() > 0) || this.#betCount() < 2;
  }

  /** Always 1 for a décimo. */
  #betCount() {
    return betCount(formGame(), this.#bets.read());
  }

  #bindPrize() {
    $('#ePrizeChips').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-prize]');
      if (!chip) return;
      $('#ePrize').value = chip.dataset.prize;
      this.#setNoPrize(chip.dataset.prize === '');
    });
    $('#ePrize').addEventListener('input', () => {
      this.#setNoPrize(false);
      this.#showPrizeBets();
    });
  }

  /* ---------- saving and deleting ---------- */

  #problem() {
    if (this.#shares.problem()) return this.#shares.problem();
    if (!isDateStamp($('#eDate').value)) return 'Pon el día del sorteo';
    return isNacional() ? '' : this.#bets.problem();
  }

  /** The ticket as it is in the form. */
  #read(before) {
    const game = formGame();
    const reintegro = $('#eReint').value;
    return {
      game,
      name: $('#eName').value.trim(),
      number: isNacional() ? $('#eNum').value : '',
      draw: formDraw(),
      drawDate: $('#eDate').value,
      bets: cleanBets(game, this.#bets.read()),
      reintegro: GAMES[game].reintegro && reintegro !== '' ? Number(reintegro) : null,
      place: $('#ePlace').value.trim(),
      price: formPrice(),
      quantity: countIn('#eQty'),
      ...this.#shares.read(),
      notes: $('#eNotes').value,
      prize: formPrize(),
      prizeBets: Math.min(this.#betCount(), countIn('#ePrizeBets')),
      prizeChecked: this.#isPrizeChecked(before),
      createdAt: before?.createdAt ?? Date.now(),
    };
  }

  /** A prize says it was checked; taking it away keeps what was known before. */
  #isPrizeChecked(before) {
    const saidNoPrize = this.#noPrize && $('#eDate').value <= dateStamp();
    return formPrize() > 0 || saidNoPrize || Boolean(before?.prizeChecked);
  }

  #save() {
    const problem = this.#problem();
    if (problem) {
      toast(problem);
      return;
    }
    const id = this.#editingId ?? newId();
    const ticket = this.#read(this.#deps.getState().tickets[id]);
    $('#dEdit').close();
    this.#deps.onSave(id, ticket, this.#photos.changes());
  }

  async #delete() {
    const id = this.#editingId;
    const ok = await confirmDialog(`¿Borrar este ${GAMES[formGame()].unit} y sus fotos?`, {
      confirmLabel: 'Borrar',
      danger: true,
    });
    if (!ok || !id) return;
    $('#dEdit').close();
    this.#deps.onDelete(id);
  }

  #bindActions() {
    $('#eform').addEventListener('submit', (event) => {
      event.preventDefault();
      this.#save();
    });
    $('#eDel').addEventListener('click', () => this.#delete());
  }
}
