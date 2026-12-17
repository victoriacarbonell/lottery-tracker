/**
 * The "new / edit ticket" dialog: participants and their parts, who paid and how much
 * each person puts in, photos and prize.
 * It works on a draft and only touches app state through the callbacks it receives.
 */
import { ME, PRIZES, DEFAULT_TICKET_PRICE } from './model.js';
import { roundCents, ticketTotal, totalParts, participants } from './calculations.js';
import { $, $$, escapeHtml as esc, formatEuro, formatPercent, newId } from './utils.js';
import { compressImage } from './photos.js';
import { toast, promptDialog, confirmDialog } from './dialogs.js';
import { personName, peopleList, photosOf, avatar } from './views.js';

/**
 * @param {Object} deps
 * @param {() => object} deps.getState
 * @param {(id: string, ticket: object, photos: {added: object[], removedIds: string[]}) => void} deps.onSave
 * @param {(id: string) => void} deps.onDelete
 * @param {(name: string) => string} deps.onAddPerson  Returns the new person's id.
 * @param {(src: string) => void} deps.onOpenPhoto
 */
export function createTicketForm({ getState, onSave, onDelete, onAddPerson, onOpenPhoto }) {
  const dialog = $('#dEdit');
  let editingId = null;
  let draftPhotos = []; // { id, dataUrl, isNew }
  let removedPhotoIds = [];

  /* ----- participants, payer and payments ----- */

  const NEW_PERSON = '__new__';
  /** Euros typed in "Otro reparto", by person id. Kept while the form is open. */
  let customAmounts = {};
  let customPayment = false;
  let lastPayer = ME;

  /** Everyone who can take part: me, my people, and deleted people still in this ticket. */
  function personIds(extra = []) {
    const ids = [ME, ...peopleList(getState()).map((p) => p.id)];
    for (const id of extra) if (!ids.includes(id)) ids.push(id);
    return ids;
  }

  const formatParts = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
  const readParts = (input) => Math.max(0, Number(String(input.value).replace(',', '.')) || 0);

  function renderShares(shares, paidBy) {
    const state = getState();
    const ids = personIds([...shares.map((s) => s.personId), paidBy]);
    $('#eShares').innerHTML = ids
      .map((personId) => {
        const share = shares.find((s) => s.personId === personId);
        const name = esc(personName(state, personId));
        const off = share ? '' : 'disabled';
        return `
          <div class="share" data-person="${esc(personId)}">
            <input type="checkbox" ${share ? 'checked' : ''} aria-label="Participa ${name}">
            ${avatar(state, personId)}
            <span class="who">${name}<small class="pv"></small></span>
            <span class="stepper">
              <button type="button" data-step="-1" aria-label="Una parte menos para ${name}" ${off}>−</button>
              <input type="text" inputmode="decimal" value="${formatParts(share ? share.parts : 1)}" aria-label="Partes de ${name}" ${off}>
              <button type="button" data-step="1" aria-label="Una parte más para ${name}" ${off}>+</button>
            </span>
          </div>`;
      })
      .join('');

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
        parts: readParts($('[type=text]', row)),
        paid: previous.find((s) => s.personId === personId)?.paid ?? false,
      };
      if (customPayment && personId !== paidBy) share.contribution = roundCents(customAmounts[personId] ?? 0);
      return share;
    });
  }

  const formQuantity = () => Math.max(1, Math.round(Number($('#eQty').value) || 1));
  const formTotal = () => ticketTotal({ price: roundCents($('#ePrice').value), quantity: formQuantity() });
  /** The ticket as the form has it now, to work out values and gifts with the real calculations. */
  const draftTicket = () => ({
    price: roundCents($('#ePrice').value),
    quantity: formQuantity(),
    paidBy: $('#ePayer').value,
    customPayment,
    shares: readShares(),
  });

  /** Shows what each part is worth, next to each name. */
  function updatePartValues() {
    const rows = participants(draftTicket());
    for (const row of $$('#eShares .share')) {
      const info = rows.find((r) => r.share && r.personId === row.dataset.person);
      $('.pv', row).textContent = info ? `${formatPercent(info.percent)} · ${formatEuro(info.value)}` : '';
    }
  }

  /** "Otro reparto": one euro field per participant, and the payer covers the rest. */
  function renderPayments() {
    $('#ePayParts').setAttribute('aria-pressed', String(!customPayment));
    $('#ePayCustom').setAttribute('aria-pressed', String(customPayment));
    $('#ePays').hidden = !customPayment;
    if (!customPayment) return updatePayments();

    const state = getState();
    const ticket = draftTicket();
    $('#ePays').innerHTML = participants(ticket)
      .map((row) => {
        const name = esc(personName(state, row.personId));
        const value = row.isPayer ? '' : `value="${esc(customAmounts[row.personId] ?? '')}"`;
        return `
          <div class="pay" data-person="${esc(row.personId)}">
            ${avatar(state, row.personId)}
            <span class="who">${name}<small class="pnote"></small></span>
            <input type="number" step="0.01" min="0" inputmode="decimal" ${value}
              ${row.isPayer ? 'readonly tabindex="-1"' : ''} aria-label="Lo que pone ${name}">
          </div>`;
      })
      .join('');
    updatePayments();
  }

  /** Updates numbers and notes in place, so typing is never interrupted. */
  function updatePayments() {
    updatePartValues();
    const ticket = draftTicket();
    const total = ticketTotal(ticket);
    const rows = participants(ticket);
    const payerName = personName(getState(), ticket.paidBy);

    if (customPayment) {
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

    const others = roundCents(rows.filter((r) => !r.isPayer).reduce((sum, r) => sum + (customPayment ? roundCents(customAmounts[r.personId] ?? 0) : r.value), 0));
    if (!ticket.shares.length) $('#ePayHint').textContent = 'Marca al menos a una persona que participe.';
    else if (!totalParts(ticket)) $('#ePayHint').innerHTML = '<span class="neg">Pon al menos una parte a alguien.</span>';
    else if (others > total) $('#ePayHint').innerHTML = `<span class="neg">Entre todos ponen ${formatEuro(others)} y ${formQuantity() > 1 ? 'los décimos cuestan' : 'el décimo cuesta'} ${formatEuro(total)}.</span>`;
    else if (customPayment) $('#ePayHint').textContent = `${ticket.paidBy === ME ? `Pagaste ${formatEuro(total)}: los demás te devuelven` : `${payerName} pagó ${formatEuro(total)}: los demás le devuelven`} lo que ponen. El premio se reparte según las partes, ponga cada uno lo que ponga.`;
    else $('#ePayHint').textContent = `Cada uno paga lo que vale su parte y se lo devuelve a ${ticket.paidBy === ME ? 'ti' : payerName}. Si alguien pone otra cantidad o le regaláis su parte, elige «Otro reparto».`;
  }

  /** Redraws everything that depends on who takes part. */
  function refresh() {
    for (const row of $$('#eShares .share')) {
      const on = $('[type=checkbox]', row).checked;
      for (const el of $$('button, [type=text]', row)) el.disabled = !on;
    }
    renderPayments();
  }

  /** Before switching to "Otro reparto" or changing payer, start each person at what their part is worth. */
  function fillMissingAmounts() {
    for (const row of participants({ ...draftTicket(), customPayment: false })) {
      if (!row.isPayer && customAmounts[row.personId] === undefined) customAmounts[row.personId] = row.value.toFixed(2);
    }
  }

  $('#eShares').addEventListener('change', (event) => {
    if (event.target.type !== 'checkbox') return;
    const partsInput = $('[type=text]', event.target.closest('.share'));
    if (event.target.checked && !readParts(partsInput)) partsInput.value = '1';
    if (customPayment) fillMissingAmounts();
    refresh();
  });
  $('#eShares').addEventListener('click', (event) => {
    const button = event.target.closest('[data-step]');
    if (!button) return;
    const input = $('[type=text]', button.closest('.share'));
    const parts = readParts(input);
    input.value = formatParts(button.dataset.step === '1' ? Math.floor(parts) + 1 : parts > 1 ? Math.ceil(parts) - 1 : parts);
    updatePayments();
  });
  $('#eShares').addEventListener('input', updatePayments);
  $('#ePrice').addEventListener('input', updatePayments);
  $('#eQty').addEventListener('input', updatePayments);

  $('#ePays').addEventListener('input', (event) => {
    const row = event.target.closest('.pay');
    if (!row || event.target.readOnly) return;
    customAmounts[row.dataset.person] = event.target.value;
    updatePayments();
  });

  $('#ePayParts').addEventListener('click', () => {
    customPayment = false;
    renderPayments();
  });
  $('#ePayCustom').addEventListener('click', () => {
    customPayment = true;
    fillMissingAmounts();
    renderPayments();
  });

  /** Adds a person and redraws the participants, keeping what was already filled in. */
  async function askNewPerson() {
    const name = await promptDialog('Nombre de la nueva persona');
    if (!name) return null;
    const id = onAddPerson(name);
    return id;
  }

  $('#eAddP').addEventListener('click', async () => {
    const shares = readShares();
    const paidBy = $('#ePayer').value;
    const id = await askNewPerson();
    if (!id) return;
    renderShares([...shares, { personId: id, parts: 1, paid: false }], paidBy);
    if (customPayment) {
      fillMissingAmounts();
      renderPayments();
    }
  });

  $('#ePayer').addEventListener('change', async () => {
    if ($('#ePayer').value === NEW_PERSON) {
      const shares = readShares();
      const id = await askNewPerson();
      // The new person paid; they only take part if they are ticked as well.
      renderShares(shares, id ?? lastPayer);
    }
    lastPayer = $('#ePayer').value;
    if (customPayment) fillMissingAmounts();
    renderPayments();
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
    PRIZES.map(([label, amount]) => `<button type="button" class="btn sec sm" data-prize="${amount}">${label}</button>`).join('') +
    '<button type="button" class="btn sec sm" data-prize="">Nada</button>';
  $('#ePrizeChips').addEventListener('click', (event) => {
    const chip = event.target.closest('[data-prize]');
    if (chip) $('#ePrize').value = chip.dataset.prize;
  });

  $('#eNum').addEventListener('input', (event) => {
    event.target.value = event.target.value.replace(/\D/g, '').slice(0, 5);
  });

  /* ----- open / save / delete ----- */

  function open(id = null) {
    const state = getState();
    editingId = id;
    const ticket = id
      ? state.tickets[id]
      : { name: '', number: '', draw: 'navidad', place: '', price: DEFAULT_TICKET_PRICE, quantity: 1, paidBy: ME, notes: '', prize: 0,
          customPayment: false, shares: [{ personId: ME, parts: 1, paid: false }] };

    $('#eTitle').textContent = id ? 'Editar décimo' : 'Nuevo décimo';
    $('#eName').value = ticket.name;
    $('#eNum').value = ticket.number;
    $('#eDraw').value = ticket.draw;
    $('#ePlace').value = ticket.place;
    $('#ePrice').value = ticket.price;
    $('#eQty').value = ticket.quantity ?? 1;
    $('#eNotes').value = ticket.notes;
    $('#ePrize').value = ticket.prize || '';
    customPayment = Boolean(ticket.customPayment);
    customAmounts = Object.fromEntries(
      ticket.shares.filter((s) => s.contribution !== undefined).map((s) => [s.personId, roundCents(s.contribution).toFixed(2)]),
    );
    renderShares(ticket.shares, ticket.paidBy);

    draftPhotos = id ? photosOf(state, id).map(([photoId, p]) => ({ id: photoId, dataUrl: p.dataUrl, isNew: false })) : [];
    removedPhotoIds = [];
    renderPhotos();

    $('#eDel').hidden = !id;
    dialog.showModal();
  }

  $('#eform').addEventListener('submit', (event) => {
    event.preventDefault();
    const shares = readShares();
    if (!shares.length) return toast('Marca al menos a una persona que participe');
    if (!totalParts({ shares })) return toast('Pon al menos una parte a alguien');
    const draft = draftTicket();
    const othersPut = participants(draft).filter((r) => !r.isPayer).reduce((sum, r) => sum + r.puts, 0);
    if (customPayment && roundCents(othersPut) > ticketTotal(draft)) return toast('Entre todos ponen más de lo que cuesta');

    const id = editingId ?? newId();
    const ticket = {
      name: $('#eName').value.trim(),
      number: $('#eNum').value,
      draw: $('#eDraw').value,
      place: $('#ePlace').value.trim(),
      price: roundCents($('#ePrice').value),
      quantity: formQuantity(),
      paidBy: $('#ePayer').value,
      customPayment,
      shares,
      notes: $('#eNotes').value,
      prize: roundCents($('#ePrize').value),
      createdAt: getState().tickets[id]?.createdAt ?? Date.now(),
    };
    dialog.close();
    onSave(id, ticket, { added: draftPhotos.filter((p) => p.isNew), removedIds: removedPhotoIds });
  });

  $('#eDel').addEventListener('click', async () => {
    if (!editingId) return;
    const ok = await confirmDialog('¿Borrar este décimo y sus fotos?', { confirmLabel: 'Borrar', danger: true });
    if (!ok) return;
    dialog.close();
    onDelete(editingId);
  });

  return { open };
}
