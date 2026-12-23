/**
 * The "new / edit ticket" dialog: the game, draw and numbers, who plays it and their parts,
 * who paid and how much each person puts in, photos and prize. Before saving it tells the
 * ticket in plain words.
 * It works on a draft and only touches app state through the callbacks it receives.
 */
import { ME, PRIZES, payModeOf } from './model.js';
import { roundCents, ticketTotal, totalParts, participants } from './calculations.js';
import { $, $$, escapeHtml as esc, formatEuro, formatPercent, formatParts, fractionText, parseFraction, newId, toggleGroup, plural } from './utils.js';
import {
  GAMES, NACIONAL_DRAWS, QUINIELA_MATCHES, QUINIELA_SIGNS, PLENO_GOALS, emptyBet, cleanBets, betProblem, betCount,
  minimumProblem, suggestedPrice, nextDrawDate, formatDrawDate, relativeDay, dateStamp, isDateStamp, isChristmasSeason,
} from './games.js';
import { compressImage } from './photos.js';
import { toast, confirmDialog } from './dialogs.js';
import { personName, peopleList, photosOf, avatar, groupChips } from './views.js';
import { describeTicket } from './describe.js';

/** The button for each way the money can go (see payModeOf in model.js). */
const PAY_MODES = { parts: '#ePayParts', gift: '#ePayGift', custom: '#ePayCustom' };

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
  let draftPhotos = []; // { id, dataUrl, isNew }
  let removedPhotoIds = [];

  /* ----- participants, payer and payments ----- */

  const NEW_PERSON = '__new__';
  /** Euros typed in "Otro reparto", by person id. Kept while the form is open. */
  let customAmounts = {};
  let payMode = 'parts';
  let lastPayer = ME;

  /** Everyone who can take part: me, my people, and deleted people still in this ticket. */
  function personIds(extra = []) {
    const ids = [ME, ...peopleList(getState()).map((p) => p.id)];
    for (const id of extra) if (!ids.includes(id)) ids.push(id);
    return ids;
  }

  const round6 = (n) => Math.round(n * 1e6) / 1e6;
  /** Each part is kept with six decimals, so with many people the sum may be a little further off. */
  const addsUp = (sum, quantity, count) => Math.abs(sum - quantity) < Math.max(1e-4, count * 1e-6);

  const formGame = () => $('#eGame').value;
  const isNacionalForm = () => formGame() === 'nacional';
  /** "décimo" or "boleto": what the parts are parts of. */
  const unit = () => GAMES[formGame()].unit;
  const parts = (n) => formatParts(n, unit());

  /** Each person's share of the décimos is typed as a fraction: 1/2, 1/26, 1 1/2, 0,5… */
  const partsInput = (row) => $('.frac', row);
  function readParts(row) {
    const input = partsInput(row);
    // Untouched, it is the exact part it was given, not what its text rounds to.
    if (input.value && input.value === input.dataset.text) return Number(input.dataset.parts);
    const value = parseFraction(input.value);
    return Number.isFinite(value) && value > 0 ? round6(value) : 0;
  }
  function setParts(row, parts) {
    const input = partsInput(row);
    input.value = parts > 0 ? fractionText(parts) : '';
    input.dataset.text = input.value;
    input.dataset.parts = parts;
  }

  /** Gives every ticked person the same share of the décimos (⅓ each for three people). */
  function splitEvenly() {
    const rows = checkedRows();
    for (const row of $$('#eShares .share')) {
      setParts(row, rows.includes(row) ? round6(formQuantity() / rows.length) : 0);
    }
  }

  function renderShares(shares, paidBy) {
    const state = getState();
    const ids = personIds([...shares.map((s) => s.personId), paidBy]);
    $('#eShares').innerHTML = ids
      .map((personId) => {
        const share = shares.find((s) => s.personId === personId);
        const name = esc(personName(state, personId));
        return `
          <div class="share" data-person="${esc(personId)}">
            <input type="checkbox" ${share ? 'checked' : ''} aria-label="Juega ${name}">
            ${avatar(state, personId)}
            <span class="who">${name}</span>
            <small class="pv"></small>
            <input class="frac" type="text" inputmode="text" autocomplete="off" placeholder="1/2"
              aria-label="Parte de ${name}" ${share ? '' : 'disabled'}>
          </div>`;
      })
      .join('');
    for (const row of $$('#eShares .share')) setParts(row, shares.find((s) => s.personId === row.dataset.person)?.parts ?? 0);
    $('#eGroups').innerHTML = groupChips(state);

    $('#ePayer').innerHTML =
      ids.map((id) => `<option value="${esc(id)}">${esc(personName(state, id))}</option>`).join('') +
      `<option value="${NEW_PERSON}">+ Nueva persona…</option>`;
    $('#ePayer').value = ids.includes(paidBy) ? paidBy : ME;
    lastPayer = $('#ePayer').value;
    refresh();
  }

  const checkedRows = () => $$('#eShares .share').filter((row) => $('[type=checkbox]', row).checked);

  function readShares() {
    const previous = editingId ? getState().tickets[editingId]?.shares ?? [] : [];
    const paidBy = $('#ePayer').value;
    return checkedRows().map((row) => {
      const personId = row.dataset.person;
      const share = {
        personId,
        parts: readParts(row),
        paid: previous.find((s) => s.personId === personId)?.paid ?? false,
      };
      if (payMode === 'gift' && personId !== paidBy) share.contribution = 0;
      if (payMode === 'custom' && personId !== paidBy) share.contribution = roundCents(customAmounts[personId] ?? 0);
      return share;
    });
  }

  const formQuantity = () => Math.max(1, Math.round(Number($('#eQty').value) || 1));
  /** The ticket as the form has it now, to work out values and gifts with the real calculations. */
  const draftTicket = () => ({
    game: formGame(),
    price: roundCents($('#ePrice').value),
    quantity: formQuantity(),
    paidBy: $('#ePayer').value,
    customPayment: payMode !== 'parts',
    shares: readShares(),
  });

  /** Shows what each part is worth, next to each name. */
  function updatePartValues() {
    const ticket = draftTicket();
    const rows = participants(ticket);
    for (const row of $$('#eShares .share')) {
      const info = rows.find((r) => r.share && r.personId === row.dataset.person);
      const typed = partsInput(row).value.trim();
      const invalid = Boolean(info) && typed !== '' && !readParts(row);
      partsInput(row).classList.toggle('bad', invalid);
      $('.pv', row).textContent = !info
        ? ''
        : invalid
          ? 'Escribe una fracción, por ejemplo 1/3'
          : `${parts(info.parts)} · ${formatPercent(info.percent)} · ${formatEuro(info.value)}`;
    }

    // The parts should cover exactly the décimos bought.
    const sum = totalParts(ticket);
    const quantity = ticket.quantity;
    const count = ticket.shares.length;
    $('#ePartsHint').innerHTML = !count
      ? ''
      : addsUp(sum, quantity, count)
        ? `${count > 1 ? `${count} personas · ` : ''}Entre todos: ${parts(quantity)} ✔`
        : `<span class="neg">Entre todos suman ${parts(sum)} y ${quantity > 1 ? `son ${parts(quantity)}` : `es 1 ${unit()}`}.
           ${sum < quantity ? `Falta ${parts(quantity - sum)}.` : `Sobra ${parts(sum - quantity)}.`}</span>`;
  }

  /** True when the parts add up to the décimos bought. */
  const partsAddUp = () => {
    const { shares, quantity } = draftTicket();
    return addsUp(totalParts({ shares }), quantity, shares.length);
  };

  /** "Otro reparto": one euro field per participant, and the payer covers the rest. */
  function renderPayments() {
    for (const [mode, selector] of Object.entries(PAY_MODES)) $(selector).setAttribute('aria-pressed', String(payMode === mode));
    $('#ePays').hidden = payMode !== 'custom';
    if (payMode !== 'custom') {
      $('#ePays').innerHTML = ''; // a hidden field with a wrong amount would block saving
      return updatePayments();
    }

    const state = getState();
    const ticket = draftTicket();
    $('#ePays').innerHTML = participants(ticket)
      .map((row) => {
        const name = esc(personName(state, row.personId));
        const value = row.isPayer ? '' : `value="${esc(customAmounts[row.personId] ?? '')}"`;
        return `
          <div class="pay" data-person="${esc(row.personId)}">
            ${avatar(state, row.personId)}
            <span class="who">${name}</span>
            <small class="pnote"></small>
            <input type="number" step="0.01" min="0" inputmode="decimal" ${value}
              ${row.isPayer ? 'readonly tabindex="-1"' : ''} aria-label="Lo que pone ${name}">
          </div>`;
      })
      .join('');
    updatePayments();
  }

  /** Updates numbers, notes and the summary in place, so typing is never interrupted. */
  function updatePayments() {
    updatePartValues();
    const ticket = draftTicket();
    const total = ticketTotal(ticket);
    const rows = participants(ticket);
    const payerName = personName(getState(), ticket.paidBy);
    const payerIsMe = ticket.paidBy === ME;

    if (payMode === 'custom') {
      for (const el of $$('#ePays .pay')) {
        const row = rows.find((r) => r.personId === el.dataset.person);
        if (!row) continue;
        if (row.isPayer) $('input', el).value = row.puts.toFixed(2);
        const notes = [row.isPayer ? (row.personId === ME ? 'lo pagaste: pones lo que falta' : 'lo pagó: pone lo que falta') : ''];
        const me = row.personId === ME;
        if (row.giftReceived) notes.push(`${me ? 'recibes' : 'recibe'} ${formatEuro(row.giftReceived)} de regalo`);
        if (row.giftGiven) notes.push(`${me ? 'regalas' : 'regala'} ${formatEuro(row.giftGiven)}`);
        $('.pnote', el).textContent = notes.filter(Boolean).join(' · ');
      }
    }

    const others = roundCents(rows.filter((r) => !r.isPayer).reduce((sum, r) => sum + r.puts, 0));
    if (!ticket.shares.length) $('#ePayHint').textContent = 'Marca al menos a una persona que lo juegue.';
    else if (!totalParts(ticket)) $('#ePayHint').innerHTML = '<span class="neg">Pon al menos una parte a alguien.</span>';
    else if (payMode === 'custom' && others > total) $('#ePayHint').innerHTML = `<span class="neg">Entre todos ponen ${formatEuro(others)} y ${formQuantity() > 1 ? `los ${unit()}s cuestan` : `el ${unit()} cuesta`} ${formatEuro(total)}.</span>`;
    else if (payMode === 'gift') $('#ePayHint').textContent = `${payerIsMe ? 'Lo pagas tú todo y nadie te tiene' : `${payerName} lo paga todo y nadie le tiene`} que devolver nada. El premio es para quien lo juega.`;
    else if (payMode === 'custom') $('#ePayHint').textContent = `${payerIsMe ? `Pagaste ${formatEuro(total)}: los demás te devuelven` : `${payerName} pagó ${formatEuro(total)}: los demás le devuelven`} lo que ponen. El premio se reparte según las partes, ponga cada uno lo que ponga.`;
    else $('#ePayHint').textContent = `Cada uno paga lo que vale su parte y se lo devuelve a ${payerIsMe ? 'ti' : payerName}.`;

    $('#eSummary').innerHTML = `<b>En resumen</b>${describeTicket(getState(), ticket).map((line) => `<p>${esc(line)}</p>`).join('')}`;
  }

  /** Redraws everything that depends on who takes part. */
  function refresh() {
    for (const row of $$('#eShares .share')) {
      const on = $('[type=checkbox]', row).checked;
      partsInput(row).disabled = !on;
      partsInput(row).placeholder = on ? '1/2' : '';
    }
    renderPayments();
  }

  /** Before switching to "Otro reparto" or changing payer, start each person at what their part is worth. */
  function fillMissingAmounts() {
    for (const row of participants({ ...draftTicket(), customPayment: false })) {
      if (!row.isPayer && customAmounts[row.personId] === undefined) customAmounts[row.personId] = row.value.toFixed(2);
    }
  }

  /** After ticking or unticking people: share out evenly again and redraw. */
  function afterTicking() {
    splitEvenly();
    if (payMode === 'custom') fillMissingAmounts();
    refresh();
  }

  // Ticking or unticking someone shares the décimos out evenly again.
  $('#eShares').addEventListener('change', (event) => {
    if (event.target.type === 'checkbox') afterTicking();
    else {
      // Tidy what was typed once the field is left: "0,5" becomes "1/2".
      const row = event.target.closest('.share');
      if (event.target.classList.contains('frac') && readParts(row)) setParts(row, readParts(row));
      updatePayments();
    }
  });
  $('#eShares').addEventListener('input', updatePayments);
  $('#eEqual').addEventListener('click', () => {
    splitEvenly();
    updatePayments();
  });
  $('#ePrice').addEventListener('input', () => {
    priceTouched = true;
    updatePriceHint();
    updatePayments();
  });

  // "Marcar a todos" and saved groups tick (or untick) several people at once.
  $('#eGroups').addEventListener('click', (event) => {
    const chip = event.target.closest('[data-group]');
    if (!chip) return;
    const rows = $$('#eShares .share');
    const ids = rows.map((row) => row.dataset.person);
    const ticked = new Set(checkedRows().map((row) => row.dataset.person));
    const members = chip.dataset.group === '*' ? ids : getState().groups[chip.dataset.group]?.members ?? [];
    const result = toggleGroup(ticked, members, ids);
    for (const row of rows) $('[type=checkbox]', row).checked = result.has(row.dataset.person);
    afterTicking();
  });

  // More décimos (Lotería Nacional): everyone keeps the same proportion (½ of 1 becomes 1 of 2).
  let lastQuantity = 1;
  $('#eQty').addEventListener('input', () => {
    const quantity = formQuantity();
    for (const row of checkedRows()) setParts(row, round6((readParts(row) * quantity) / lastQuantity));
    lastQuantity = quantity;
    updatePayments();
  });

  $('#ePays').addEventListener('input', (event) => {
    const row = event.target.closest('.pay');
    if (!row || event.target.readOnly) return;
    customAmounts[row.dataset.person] = event.target.value;
    updatePayments();
  });

  for (const [mode, selector] of Object.entries(PAY_MODES)) {
    $(selector).addEventListener('click', () => {
      payMode = mode;
      if (mode === 'custom') fillMissingAmounts();
      renderPayments();
    });
  }

  /** Adds people (one or several) ticked as playing, keeping what was already filled in. */
  async function addPeople(paidBy) {
    const shares = readShares();
    const ids = await onAddPeople();
    const fresh = ids.filter((id) => !shares.some((s) => s.personId === id));
    renderShares([...shares, ...fresh.map((id) => ({ personId: id, parts: 1, paid: false }))], paidBy(ids));
    if (fresh.length) splitEvenly();
    if (payMode === 'custom') fillMissingAmounts();
    renderPayments();
  }

  $('#eAddP').addEventListener('click', () => addPeople(() => $('#ePayer').value));

  $('#ePayer').addEventListener('change', async () => {
    if ($('#ePayer').value === NEW_PERSON) {
      // A new person is ticked as playing straight away, and becomes the payer.
      const previous = lastPayer;
      await addPeople((ids) => ids[0] ?? previous);
    }
    lastPayer = $('#ePayer').value;
    if (payMode === 'custom') fillMissingAmounts();
    renderPayments();
  });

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
    isNacionalForm() ? 1 : Math.min(betCount(formGame(), readBets()), Math.max(1, Math.round(Number($('#ePrizeBets').value) || 1)));

  function showPrizeBets() {
    $('#ePrizeBetsBox').hidden = isNacionalForm() || !(Number($('#ePrize').value) > 0) || betCount(formGame(), readBets()) < 2;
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
    if (!priceTouched) $('#ePrice').value = suggestedPrice(formGame(), formDraw(), readBets()).toFixed(2);
    updatePriceHint();
  }

  function updatePriceHint() {
    const game = formGame();
    $('#eMinHint').textContent = game === 'nacional' ? '' : minimumProblem(game, readBets(), $('#ePrice').value);
    if (game === 'nacional') return ($('#ePriceHint').textContent = '');
    const count = betCount(game, readBets());
    const each = GAMES[game].betPrice;
    $('#ePriceHint').textContent = `${count} ${plural(count, 'apuesta')} × ${formatEuro(each)} = ${formatEuro(count * each)}${
      priceTouched && roundCents($('#ePrice').value) !== roundCents(count * each) ? ' (has puesto otro precio)' : ''
    }. Si juegas a varios sorteos o con extras, cambia el precio.`;
  }

  $('#eGame').addEventListener('change', () => {
    if (isNacionalForm()) $('#eDraw').value = defaultDraw();
    showGame();
    renderBets([emptyBet(formGame())]);
    fillDate();
    fillPrice();
    updatePayments();
  });
  $('#eDraw').addEventListener('change', () => {
    showPrizeChips();
    fillDate();
    fillPrice();
    updatePayments();
  });
  $('#eDate').addEventListener('change', () => {
    dateTouched = true;
    updateDateHint();
  });

  /* Bets: number games have one row of boxes per bet; La Quiniela one column of 1 X 2 per bet. */

  const range = (n) => Array.from({ length: n }, (_, i) => i);

  function numberBet(info, bet, i, total) {
    const boxes = (set, values, kind) =>
      range(set.count)
        .map((j) => `<input class="ball ${kind}" type="text" inputmode="numeric" autocomplete="off" maxlength="${set.max >= 10 ? 2 : 1}"
          value="${esc(values[j] ?? '')}" aria-label="${esc(set.label)}: ${j + 1}.º de la apuesta ${i + 1}">`)
        .join('');
    return `
      <div class="bet" data-bet="${i}">
        <div class="bet-head"><b>Apuesta ${i + 1}</b>${total > 1 ? '<button type="button" class="btn sec sm" data-remove-bet>Quitar</button>' : ''}</div>
        <div class="balls" data-set="main">${boxes(info.main, bet.main, 'main')}</div>
        ${info.extra ? `<div class="balls" data-set="extra"><span class="balls-label">${esc(info.extra.label)}</span>${boxes(info.extra, bet.extra, 'extra')}</div>` : ''}
        <small class="bet-err neg" role="alert"></small>
      </div>`;
  }

  function quinielaBet(bet, i, total) {
    const rows = range(QUINIELA_MATCHES)
      .map((m) => `
        <span class="qn">${m + 1}</span>
        ${QUINIELA_SIGNS.map((sign) => `<button type="button" class="qs" data-match="${m}" data-sign="${sign}" aria-pressed="${bet.signs[m].includes(sign)}" aria-label="Partido ${m + 1}: ${sign}">${sign}</button>`).join('')}`)
      .join('');
    const goals = (team) => `
      <div class="qgoals" role="group" aria-label="Pleno al 15: goles del equipo de ${team ? 'fuera' : 'casa'}">${PLENO_GOALS.map((g) =>
        `<button type="button" class="qs" data-pleno="${team}" data-goals="${g}" aria-pressed="${bet.pleno[team].includes(g)}" aria-label="${team ? 'Fuera' : 'Casa'}: ${g === 'M' ? '3 o más goles' : `${g} ${g === '1' ? 'gol' : 'goles'}`}">${g}</button>`).join('')}</div>`;
    return `
      <div class="bet quini" data-bet="${i}">
        <div class="bet-head"><b>Columna ${i + 1}</b>${total > 1 ? '<button type="button" class="btn sec sm" data-remove-bet>Quitar</button>' : ''}</div>
        <div class="qgrid">${rows}</div>
        <div class="qpleno"><b>Pleno al 15</b>
          <div class="qteam"><span>Casa</span>${goals(0)}</div>
          <div class="qteam"><span>Fuera</span>${goals(1)}</div>
        </div>
        <small class="bet-err neg" role="alert"></small>
      </div>`;
  }

  function renderBets(bets) {
    const info = GAMES[formGame()];
    if (formGame() === 'nacional') return ($('#eBets').innerHTML = '');
    $('#eBets').innerHTML = bets.map((bet, i) => (info.quiniela ? quinielaBet(bet, i, bets.length) : numberBet(info, bet, i, bets.length))).join('');
    $('#eAddBet').hidden = bets.length >= 20;
    updateBets();
  }

  /** The bets as typed. Numbers stay as typed, repeated or out of range, so betProblem can tell. */
  function readBets() {
    const game = formGame();
    if (game === 'nacional') return [];
    return $$('#eBets .bet').map((el) => {
      if (GAMES[game].quiniela) {
        return {
          signs: range(QUINIELA_MATCHES).map((m) =>
            QUINIELA_SIGNS.filter((sign) => $(`[data-match="${m}"][data-sign="${sign}"]`, el).getAttribute('aria-pressed') === 'true').join('')),
          pleno: [0, 1].map((team) =>
            PLENO_GOALS.filter((g) => $(`[data-pleno="${team}"][data-goals="${g}"]`, el).getAttribute('aria-pressed') === 'true').join('')),
        };
      }
      const values = (kind) => $$(`.ball.${kind}`, el).map((input) => input.value.trim()).filter(Boolean).map(Number);
      return { main: values('main'), extra: values('extra') };
    });
  }

  /** The first problem with the bets, as "Apuesta 2: …", or ''. */
  function betsProblem() {
    const game = formGame();
    const word = GAMES[game].quiniela ? 'Columna' : 'Apuesta';
    const problems = readBets().map((bet) => betProblem(game, bet));
    const i = problems.findIndex(Boolean);
    return i === -1 ? '' : `${word} ${i + 1}: ${problems[i]}`;
  }

  /** Shows what is wrong with each bet and updates the price. */
  function updateBets() {
    const game = formGame();
    const bets = readBets();
    $$('#eBets .bet').forEach((el, i) => {
      $('.bet-err', el).textContent = betProblem(game, bets[i]);
    });
    fillPrice();
    showPrizeBets();
    updatePayments();
  }

  $('#eBets').addEventListener('input', (event) => {
    const input = event.target;
    if (!input.classList.contains('ball')) return;
    input.value = input.value.replace(/\D/g, '').slice(0, input.maxLength);
    // Jumps to the next box once the number is complete: two digits, or one that cannot start a valid one.
    const set = GAMES[formGame()][input.classList.contains('extra') ? 'extra' : 'main'];
    const done = input.value.length >= input.maxLength || Number(input.value) * 10 > set.max;
    if (done) {
      const boxes = $$('.ball', input.closest('.bet'));
      boxes[boxes.indexOf(input) + 1]?.focus();
    }
    updateBets();
  });
  $('#eBets').addEventListener('click', (event) => {
    const sign = event.target.closest('.qs');
    if (sign) {
      sign.setAttribute('aria-pressed', String(sign.getAttribute('aria-pressed') !== 'true'));
      return updateBets();
    }
    const remove = event.target.closest('[data-remove-bet]');
    if (remove) {
      const bets = readBets();
      bets.splice(Number(remove.closest('.bet').dataset.bet), 1);
      renderBets(bets);
    }
  });
  $('#eAddBet').addEventListener('click', () => {
    const bets = [...readBets(), emptyBet(formGame())];
    renderBets(bets);
    $$('#eBets .bet').at(-1)?.querySelector('input, button.qs')?.focus();
  });
  $('#eReint').addEventListener('input', (event) => {
    event.target.value = event.target.value.replace(/\D/g, '').slice(0, 1);
  });

  /* ----- photos ----- */

  function renderPhotos() {
    const thumbs = draftPhotos
      .map(
        (photo, i) => `
        <div class="ph">
          <button type="button" data-open="${i}"><img src="${esc(photo.dataUrl)}" alt="Foto del billete"></button>
          <button type="button" class="x" data-remove="${i}" aria-label="Quitar foto">✕</button>
        </div>`,
      )
      .join('');
    $('#ePhotos').innerHTML = `${thumbs}<label class="pick">📷<br>Añadir foto<input type="file" accept="image/*" multiple id="eFile"></label>`;
  }

  $('#ePhotos').addEventListener('click', (event) => {
    const open = event.target.closest('[data-open]');
    const remove = event.target.closest('[data-remove]');
    if (open) onOpenPhoto(draftPhotos[open.dataset.open].dataUrl);
    if (remove) {
      const [photo] = draftPhotos.splice(Number(remove.dataset.remove), 1);
      if (!photo.isNew) removedPhotoIds.push(photo.id);
      renderPhotos();
    }
  });

  $('#ePhotos').addEventListener('change', async (event) => {
    if (event.target.id !== 'eFile') return;
    for (const file of event.target.files) {
      try {
        draftPhotos.push({ id: newId(), dataUrl: await compressImage(file), isNew: true });
      } catch {
        toast('No se ha podido leer la foto');
      }
    }
    renderPhotos();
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
    lastQuantity = formQuantity();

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
    const bets = cleanBets(game, ticket.bets);
    // A price that is not the usual one was typed by hand: keep it when the bets change.
    priceTouched = roundCents(ticket.price) !== suggestedPrice(game, ticket.draw, bets);
    dateTouched = isDateStamp(ticket.drawDate);
    $('#eDate').value = dateTouched ? ticket.drawDate : nextDrawDate(game, formDraw());
    updateDateHint();
    renderBets(bets);
    updatePriceHint();
    $('#eNotes').value = ticket.notes;
    $('#ePrize').value = ticket.prize || '';
    setNoPrize(Boolean(id && ticket.prizeChecked && !ticket.prize));
    $('#ePrizeBets').value = ticket.prizeBets ?? 1;
    showPrizeBets();
    payMode = preset.payMode ?? payModeOf(ticket);
    customAmounts = Object.fromEntries(
      ticket.shares.filter((s) => s.contribution !== undefined).map((s) => [s.personId, roundCents(s.contribution).toFixed(2)]),
    );
    renderShares(ticket.shares, ticket.paidBy);
    // Only for oneself (paid and played by the owner alone): who plays and who pays need no
    // questions. «Compartirlo» brings them back. A blank new ticket («Otro caso») asks.
    const onlyMine = ticket.shares.length === 1 && ticket.shares[0].personId === ME && (ticket.paidBy ?? ME) === ME && payMode === 'parts';
    showSolo(onlyMine && Boolean(id || preset.ticket?.shares));

    draftPhotos = id ? photosOf(state, id).map(([photoId, p]) => ({ id: photoId, dataUrl: p.dataUrl, isNew: false })) : [];
    removedPhotoIds = [];
    renderPhotos();

    $('#eDel').hidden = !id;
    dialog.showModal();
    // Always start at the top, even if the form was scrolled the last time it was open.
    dialog.scrollTop = 0;
    for (const el of $$('#dEdit .db')) el.scrollTop = 0;
    // A new ticket starts with its number.
    if (!id) (game === 'nacional' ? $('#eNum') : $('#eBets input, #eBets button.qs'))?.focus();
  }

  function showSolo(solo) {
    $('#eSolo').hidden = !solo;
    $('#eShareBlock').hidden = solo;
  }
  $('#eSoloShare').addEventListener('click', () => {
    showSolo(false);
    $('#eSharesLabel').scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  $('#eform').addEventListener('submit', (event) => {
    event.preventDefault();
    const shares = readShares();
    if (!shares.length) return toast('Marca al menos a una persona que lo juegue');
    if (!totalParts({ shares })) return toast('Pon al menos una parte a alguien');
    if (!partsAddUp()) return toast('Las partes no cuadran: revísalas');
    if (!isDateStamp($('#eDate').value)) return toast('Pon el día del sorteo');
    const problem = isNacionalForm() ? '' : betsProblem();
    if (problem) return toast(problem);
    const draft = draftTicket();
    const othersPut = participants(draft).filter((r) => !r.isPayer).reduce((sum, r) => sum + r.puts, 0);
    if (payMode === 'custom' && roundCents(othersPut) > ticketTotal(draft)) return toast('Entre todos ponen más de lo que cuesta');

    const id = editingId ?? newId();
    const game = formGame();
    const reintegro = $('#eReint').value;
    const ticket = {
      game,
      name: $('#eName').value.trim(),
      number: game === 'nacional' ? $('#eNum').value : '',
      draw: formDraw(),
      drawDate: $('#eDate').value,
      bets: cleanBets(game, readBets()),
      reintegro: GAMES[game].reintegro && reintegro !== '' ? Number(reintegro) : null,
      place: $('#ePlace').value.trim(),
      price: roundCents($('#ePrice').value),
      quantity: formQuantity(),
      paidBy: $('#ePayer').value,
      // With nobody but the payer in it, every mode is the same: keep it simple.
      customPayment: payMode !== 'parts' && shares.some((s) => s.personId !== $('#ePayer').value),
      partsUnit: 'decimo',
      shares,
      notes: $('#eNotes').value,
      prize: roundCents($('#ePrize').value),
      prizeBets: formPrizeBets(),
      // A prize says it was checked; taking it away keeps what was known before.
      prizeChecked: roundCents($('#ePrize').value) > 0 || (noPrize && $('#eDate').value <= dateStamp()) || Boolean(getState().tickets[id]?.prizeChecked),
      createdAt: getState().tickets[id]?.createdAt ?? Date.now(),
    };
    dialog.close();
    onSave(id, ticket, { added: draftPhotos.filter((p) => p.isNew), removedIds: removedPhotoIds });
  });

  $('#eDel').addEventListener('click', async () => {
    if (!editingId) return;
    const ok = await confirmDialog(`¿Borrar este ${unit()} y sus fotos?`, { confirmLabel: 'Borrar', danger: true });
    if (!ok) return;
    dialog.close();
    onDelete(editingId);
  });

  return { open };
}
