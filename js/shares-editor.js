/**
 * The part of the ticket form about people: who plays and their parts, who paid, how much each
 * one puts in, and the ticket told in plain words.
 */
import { ME, payModeOf } from './model.js';
import { roundCents, round6, ticketTotal, totalParts, participants } from './calculations.js';
import { $, $$, escapeHtml as esc, formatEuro, formatPercent, formatParts, fractionText, parseFraction, toggleGroup } from './utils.js';
import { GAMES } from './games.js';
import { personName, peopleList, avatar, groupChips } from './views.js';
import { describeTicket } from './describe.js';

/** The button for each way the money can go (see payModeOf in model.js). */
const PAY_MODES = { parts: '#ePayParts', gift: '#ePayGift', custom: '#ePayCustom' };

/**
 * @param {Object} deps
 * @param {() => object} deps.getState
 * @param {() => { game: string, price: number, quantity: number }} deps.getTicket  The rest of the form, as it is now.
 * @param {() => Promise<string[]>} deps.onAddPeople  Asks for one or more people; returns their ids.
 */
export function createSharesEditor({ getState, getTicket, onAddPeople }) {
  const NEW_PERSON = '__new__';
  /** The shares as they were saved, to keep who had already paid. */
  let savedShares = [];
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

  /** Each part is kept with six decimals, so with many people the sum may be a little further off. */
  const addsUp = (sum, quantity, count) => Math.abs(sum - quantity) < Math.max(1e-4, count * 1e-6);

  /** "décimo" or "boleto": what the parts are parts of. */
  const unit = () => GAMES[getTicket().game].unit;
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
      setParts(row, rows.includes(row) ? round6(getTicket().quantity / rows.length) : 0);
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
    const paidBy = $('#ePayer').value;
    return checkedRows().map((row) => {
      const personId = row.dataset.person;
      const share = {
        personId,
        parts: readParts(row),
        paid: savedShares.find((s) => s.personId === personId)?.paid ?? false,
      };
      if (payMode === 'gift' && personId !== paidBy) share.contribution = 0;
      if (payMode === 'custom' && personId !== paidBy) share.contribution = roundCents(customAmounts[personId] ?? 0);
      return share;
    });
  }

  /** The ticket as the form has it now, to work out values and gifts with the real calculations. */
  const draftTicket = () => ({
    ...getTicket(),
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
    else if (payMode === 'custom' && others > total) $('#ePayHint').innerHTML = `<span class="neg">Entre todos ponen ${formatEuro(others)} y ${getTicket().quantity > 1 ? `los ${unit()}s cuestan` : `el ${unit()} cuesta`} ${formatEuro(total)}.</span>`;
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

  /** The number of décimos the parts shown are for. */
  let lastQuantity = 1;
  /** Price, game or number of décimos changed. With more décimos everyone keeps the same proportion (½ of 1 becomes 1 of 2). */
  function update() {
    const { quantity } = getTicket();
    if (quantity !== lastQuantity) for (const row of checkedRows()) setParts(row, round6((readParts(row) * quantity) / lastQuantity));
    lastQuantity = quantity;
    updatePayments();
  }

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

  function showSolo(solo) {
    $('#eSolo').hidden = !solo;
    $('#eShareBlock').hidden = solo;
  }
  $('#eSoloShare').addEventListener('click', () => {
    showSolo(false);
    $('#eSharesLabel').scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  return {
    update,
    /** @param {{ payMode?: string, saved?: boolean, solo?: boolean }} options  saved: it is not a new ticket. */
    open(ticket, { payMode: mode, saved = false, solo = false } = {}) {
      savedShares = saved ? ticket.shares : [];
      lastQuantity = getTicket().quantity;
      payMode = mode ?? payModeOf(ticket);
      customAmounts = Object.fromEntries(
        ticket.shares.filter((s) => s.contribution !== undefined).map((s) => [s.personId, roundCents(s.contribution).toFixed(2)]),
      );
      renderShares(ticket.shares, ticket.paidBy);
      // Only for oneself (paid and played by the owner alone): who plays and who pays need no
      // questions. «Compartirlo» brings them back.
      const onlyMine = ticket.shares.length === 1 && ticket.shares[0].personId === ME && (ticket.paidBy ?? ME) === ME && payMode === 'parts';
      showSolo(onlyMine && solo);
    },
    /** What keeps it from being saved, in words, or ''. */
    problem() {
      const ticket = draftTicket();
      if (!ticket.shares.length) return 'Marca al menos a una persona que lo juegue';
      if (!totalParts(ticket)) return 'Pon al menos una parte a alguien';
      if (!partsAddUp()) return 'Las partes no cuadran: revísalas';
      const othersPut = participants(ticket).filter((r) => !r.isPayer).reduce((sum, r) => sum + r.puts, 0);
      return payMode === 'custom' && roundCents(othersPut) > ticketTotal(ticket) ? 'Entre todos ponen más de lo que cuesta' : '';
    },
    /** The fields of the ticket this part fills in. */
    read() {
      const paidBy = $('#ePayer').value;
      const list = readShares();
      // With nobody but the payer in it, every mode is the same: keep it simple.
      return { paidBy, customPayment: payMode !== 'parts' && list.some((s) => s.personId !== paidBy), partsUnit: 'decimo', shares: list };
    },
  };
}
