/**
 * The part of the ticket form about people: who plays and their parts, who paid and how much
 * each one puts in. What it says in words is in shares-text.js.
 */
import { ME, payModeOf } from '../core/model.js';
import { roundCents, round6, participants } from '../core/calculations.js';
import { $, $$, escapeHtml as esc, fractionText, parseFraction, toggleGroup } from '../shared/utils.js';
import { personName, peopleList, avatar, groupChips } from '../shared/views.js';
import { describeTicket } from './describe.js';
import { partValueText, partsHint, paymentNote, paymentHint, sharesProblem } from './shares-text.js';
/** @import { Ticket } from '../core/model.js' */

/** The button for each way the money can go (see payModeOf in model.js). */
const PAY_MODES = { parts: '#ePayParts', gift: '#ePayGift', custom: '#ePayCustom' };
/** The last choice of "¿Quién lo pagó?". */
const NEW_PERSON = '__new__';

/* ---------- the row of each person ---------- */

const rows = () => $$('#eShares .share');
const checkbox = (row) => $('[type=checkbox]', row);
const checkedRows = () => rows().filter((row) => checkbox(row).checked);
/** Each person's share of the décimos is typed as a fraction: 1/2, 1/26, 1 1/2, 0,5… */
const partsInput = (row) => $('.frac', row);

function readParts(row) {
  const input = partsInput(row);
  // Untouched, it is the exact part it was given, not what its text rounds to.
  if (input.value && input.value === input.dataset.text) return Number(input.dataset.parts);
  const value = parseFraction(input.value);
  return value > 0 && Number.isFinite(value) ? round6(value) : 0;
}

function setParts(row, parts) {
  const input = partsInput(row);
  input.value = parts > 0 ? fractionText(parts) : '';
  input.dataset.text = input.value;
  input.dataset.parts = parts;
}

function shareRow(state, personId, checked) {
  const name = esc(personName(state, personId));
  return `
    <div class="share" data-person="${esc(personId)}">
      <input type="checkbox" ${checked ? 'checked' : ''} aria-label="Juega ${name}">
      ${avatar(state, personId)}
      <span class="who">${name}</span>
      <small class="pv"></small>
      <input class="frac" type="text" inputmode="text" autocomplete="off" placeholder="1/2"
        aria-label="Parte de ${name}" ${checked ? '' : 'disabled'}>
    </div>`;
}

/** With "Otro reparto", what each person puts in. The payer covers the rest. */
function paymentRow(state, { personId, isPayer }, amount = '') {
  const name = esc(personName(state, personId));
  return `
    <div class="pay" data-person="${esc(personId)}">
      ${avatar(state, personId)}
      <span class="who">${name}</span>
      <small class="pnote"></small>
      <input type="number" step="0.01" min="0" inputmode="decimal"
        ${isPayer ? 'readonly tabindex="-1"' : `value="${esc(amount)}"`} aria-label="Lo que pone ${name}">
    </div>`;
}

function showSolo(solo) {
  $('#eSolo').hidden = !solo;
  $('#eShareBlock').hidden = solo;
}

export class SharesEditor {
  #getState;
  #getTicket;
  #onAddPeople;
  /** The shares as they were saved, to keep who had already paid. */
  #savedShares = [];
  /** Euros typed in "Otro reparto", by person id. Kept while the form is open. */
  #customAmounts = {};
  #payMode = 'parts';
  #lastPayer = ME;
  /** The number of décimos the parts shown are for. */
  #lastQuantity = 1;

  /**
   * @param {Object} deps
   * @param {() => object} deps.getState
   * @param {() => { game: string, price: number, quantity: number }} deps.getTicket  The rest of the form, as it is now.
   * @param {() => Promise<string[]>} deps.onAddPeople  Asks for one or more people; returns their ids.
   */
  constructor({ getState, getTicket, onAddPeople }) {
    this.#getState = getState;
    this.#getTicket = getTicket;
    this.#onAddPeople = onAddPeople;
    this.#bindShares();
    this.#bindPayments();
  }

  /* ---------- for the form ---------- */

  /**
   * @param {Ticket} ticket
   * @param {{ payMode?: string, saved?: boolean, solo?: boolean }} [options]  saved: it is not a new ticket.
   */
  open(ticket, { payMode = payModeOf(ticket), saved = false, solo = false } = {}) {
    this.#savedShares = saved ? ticket.shares : [];
    this.#lastQuantity = this.#getTicket().quantity;
    this.#payMode = payMode;
    this.#customAmounts = Object.fromEntries(
      ticket.shares
        .filter((s) => s.contribution !== undefined)
        .map((s) => [s.personId, roundCents(s.contribution).toFixed(2)]),
    );
    this.#render(ticket.shares, ticket.paidBy);
    // Only for oneself (paid and played by the owner alone): who plays and who pays need no
    // questions. «Compartirlo» brings them back.
    const onlyMine = ticket.paidBy === ME && ticket.shares.length === 1 && ticket.shares[0].personId === ME;
    showSolo(solo && onlyMine && payMode === 'parts');
  }

  /** Price, game or number of décimos changed. With more décimos everyone keeps the same proportion (½ of 1 becomes 1 of 2). */
  update() {
    const { quantity } = this.#getTicket();
    if (quantity !== this.#lastQuantity) {
      for (const row of checkedRows()) setParts(row, round6((readParts(row) * quantity) / this.#lastQuantity));
    }
    this.#lastQuantity = quantity;
    this.#refreshNumbers();
  }

  /** What keeps it from being saved, in words, or ''. */
  problem() {
    return sharesProblem(this.#draft(), this.#payMode);
  }

  /** The fields of the ticket this part fills in. */
  read() {
    const { paidBy, shares } = this.#draft();
    // With nobody but the payer in it, every mode is the same: keep it simple.
    const customPayment = this.#payMode !== 'parts' && shares.some((s) => s.personId !== paidBy);
    return { paidBy, customPayment, partsUnit: 'decimo', shares };
  }

  /* ---------- reading ---------- */

  /** The ticket as the form has it now, to work out values and gifts with the real calculations. */
  #draft() {
    const paidBy = $('#ePayer').value;
    return {
      ...this.#getTicket(),
      paidBy,
      customPayment: this.#payMode !== 'parts',
      shares: checkedRows().map((row) => this.#readShare(row, paidBy)),
    };
  }

  #readShare(row, paidBy) {
    const personId = row.dataset.person;
    const paid = this.#savedShares.find((s) => s.personId === personId)?.paid ?? false;
    const share = { personId, parts: readParts(row), paid };
    if (this.#payMode === 'parts' || personId === paidBy) return share;
    const contribution = this.#payMode === 'gift' ? 0 : roundCents(this.#customAmounts[personId]);
    return { ...share, contribution };
  }

  /* ---------- drawing ---------- */

  #render(shares, paidBy) {
    const state = this.#getState();
    // Everyone who can take part: me, my people, and deleted people still in this ticket.
    const ids = [...new Set([ME, ...peopleList(state).map((p) => p.id), ...shares.map((s) => s.personId), paidBy])];
    const partsOf = new Map(shares.map((s) => [s.personId, s.parts]));
    $('#eShares').innerHTML = ids.map((id) => shareRow(state, id, partsOf.has(id))).join('');
    for (const row of rows()) setParts(row, partsOf.get(row.dataset.person) ?? 0);
    $('#eGroups').innerHTML = groupChips(state);
    $('#ePayer').innerHTML = [
      ...ids.map((id) => `<option value="${esc(id)}">${esc(personName(state, id))}</option>`),
      `<option value="${NEW_PERSON}">+ Nueva persona…</option>`,
    ].join('');
    $('#ePayer').value = paidBy;
    this.#lastPayer = paidBy;
    this.#refresh();
  }

  /** Redraws everything that depends on who takes part. */
  #refresh() {
    for (const row of rows()) {
      const on = checkbox(row).checked;
      partsInput(row).disabled = !on;
      partsInput(row).placeholder = on ? '1/2' : '';
    }
    this.#renderPayments();
  }

  #renderPayments() {
    for (const [mode, selector] of Object.entries(PAY_MODES))
      $(selector).setAttribute('aria-pressed', String(this.#payMode === mode));
    const custom = this.#payMode === 'custom';
    $('#ePays').hidden = !custom;
    // Empty when hidden: a field nobody sees with a wrong amount would block saving.
    $('#ePays').innerHTML = custom
      ? participants(this.#draft())
          .map((row) => paymentRow(this.#getState(), row, this.#customAmounts[row.personId]))
          .join('')
      : '';
    this.#refreshNumbers();
  }

  /** Updates numbers, notes and the summary in place, so typing is never interrupted. */
  #refreshNumbers() {
    const state = this.#getState();
    const ticket = this.#draft();
    const people = participants(ticket);
    for (const row of rows()) this.#showPartValue(row, ticket, people);
    $('#ePartsHint').innerHTML = partsHint(ticket);
    for (const el of $$('#ePays .pay')) this.#showPayment(el, people);
    $('#ePayHint').innerHTML = paymentHint(state, ticket, this.#payMode);
    $('#eSummary').innerHTML = `<b>En resumen</b>${describeTicket(state, ticket)
      .map((line) => `<p>${esc(line)}</p>`)
      .join('')}`;
  }

  #showPartValue(row, ticket, people) {
    const info = people.find((r) => r.share && r.personId === row.dataset.person);
    const invalid = Boolean(info && partsInput(row).value.trim() && !readParts(row));
    partsInput(row).classList.toggle('bad', invalid);
    const value = info ? partValueText(ticket, info) : '';
    $('.pv', row).textContent = invalid ? 'Escribe una fracción, por ejemplo 1/3' : value;
  }

  #showPayment(el, people) {
    const info = people.find((r) => r.personId === el.dataset.person);
    if (!info) return;
    if (info.isPayer) $('input', el).value = info.puts.toFixed(2);
    $('.pnote', el).textContent = paymentNote(info);
  }

  /* ---------- changing ---------- */

  /** Gives every ticked person the same share of the décimos (⅓ each for three people). */
  #splitEvenly() {
    const each = round6(this.#getTicket().quantity / checkedRows().length);
    for (const row of rows()) setParts(row, checkbox(row).checked ? each : 0);
  }

  /** Before switching to "Otro reparto" or changing payer, start each person at what their part is worth. */
  #fillMissingAmounts() {
    if (this.#payMode !== 'custom') return;
    for (const row of participants({ ...this.#draft(), customPayment: false })) {
      if (!row.isPayer) this.#customAmounts[row.personId] ??= row.value.toFixed(2);
    }
  }

  /** After ticking or unticking people: share out evenly again and redraw. */
  #afterTicking() {
    this.#splitEvenly();
    this.#fillMissingAmounts();
    this.#refresh();
  }

  #tickGroup(groupId) {
    const ids = rows().map((row) => row.dataset.person);
    const ticked = new Set(checkedRows().map((row) => row.dataset.person));
    const members = groupId === '*' ? ids : (this.#getState().groups[groupId]?.members ?? []);
    const result = toggleGroup(ticked, members, ids);
    for (const row of rows()) checkbox(row).checked = result.has(row.dataset.person);
    this.#afterTicking();
  }

  /**
   * Adds people (one or several) ticked as playing, keeping what was already filled in.
   * @param {(ids: string[]) => string} choosePayer
   */
  async #addPeople(choosePayer) {
    const { shares } = this.#draft();
    const ids = await this.#onAddPeople();
    const fresh = ids.filter((id) => !shares.some((s) => s.personId === id));
    this.#render([...shares, ...fresh.map((id) => ({ personId: id, parts: 1, paid: false }))], choosePayer(ids));
    if (fresh.length) this.#splitEvenly();
    this.#fillMissingAmounts();
    this.#renderPayments();
  }

  async #payerChanged() {
    if ($('#ePayer').value === NEW_PERSON) {
      // A new person is ticked as playing straight away, and becomes the payer.
      const previous = this.#lastPayer;
      await this.#addPeople((ids) => ids[0] ?? previous);
    }
    this.#lastPayer = $('#ePayer').value;
    this.#fillMissingAmounts();
    this.#renderPayments();
  }

  /* ---------- events ---------- */

  #bindShares() {
    $('#eShares').addEventListener('change', ({ target }) => {
      if (target.type === 'checkbox') return this.#afterTicking();
      // Tidy what was typed once the field is left: "0,5" becomes "1/2".
      const row = target.closest('.share');
      if (readParts(row)) setParts(row, readParts(row));
      this.#refreshNumbers();
    });
    $('#eShares').addEventListener('input', () => this.#refreshNumbers());
    $('#eEqual').addEventListener('click', () => {
      this.#splitEvenly();
      this.#refreshNumbers();
    });
    // "Marcar a todos" and saved groups tick (or untick) several people at once.
    $('#eGroups').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-group]');
      if (chip) this.#tickGroup(chip.dataset.group);
    });
    $('#eAddP').addEventListener('click', () => this.#addPeople(() => this.#lastPayer));
    $('#eSoloShare').addEventListener('click', () => {
      showSolo(false);
      $('#eSharesLabel').scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  }

  #bindPayments() {
    $('#ePayer').addEventListener('change', () => this.#payerChanged());
    $('#ePays').addEventListener('input', ({ target }) => {
      if (target.readOnly) return;
      this.#customAmounts[target.closest('.pay').dataset.person] = target.value;
      this.#refreshNumbers();
    });
    for (const [mode, selector] of Object.entries(PAY_MODES)) {
      $(selector).addEventListener('click', () => {
        this.#payMode = mode;
        this.#fillMissingAmounts();
        this.#renderPayments();
      });
    }
  }
}
