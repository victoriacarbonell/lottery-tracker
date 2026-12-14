/**
 * The "new / edit ticket" dialog: participants and amounts, photos and prize.
 * It works on a draft and only touches app state through the callbacks it receives.
 */
import { ME, PRIZES, DEFAULT_TICKET_PRICE } from './model.js';
import { roundCents, splitEvenly, ticketTotal } from './calculations.js';
import { $, $$, escapeHtml as esc, formatEuro, newId } from './utils.js';
import { compressImage } from './photos.js';
import { toast, promptDialog, confirmDialog } from './dialogs.js';
import { personName, peopleList, photosOf } from './views.js';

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

  /* ----- participants ----- */

  function renderShares(shares, paidBy) {
    const state = getState();
    const ids = [ME, ...peopleList(state).map((p) => p.id)];
    for (const s of shares) if (!ids.includes(s.personId)) ids.push(s.personId); // deleted people still in this ticket

    $('#eShares').innerHTML = ids
      .map((personId) => {
        const share = shares.find((s) => s.personId === personId);
        const name = esc(personName(state, personId));
        const paidBadge = share?.paid && personId !== paidBy ? ' <small class="pos">✔ pagado</small>' : '';
        return `
          <div class="share" data-person="${esc(personId)}">
            <input type="checkbox" ${share ? 'checked' : ''} aria-label="Participa ${name}">
            <span>${name}${paidBadge}</span>
            <input type="number" step="0.01" min="0" inputmode="decimal" value="${share ? esc(share.amount) : ''}" ${share ? '' : 'disabled'} aria-label="Cantidad de ${name}">
            <button type="button" class="gift" aria-pressed="${share?.gift ? 'true' : 'false'}" aria-label="Su parte es un regalo: ${name}" title="Regalo">🎁</button>
          </div>`;
      })
      .join('');

    $('#ePayer').innerHTML = ids.map((id) => `<option value="${esc(id)}">${esc(personName(state, id))}</option>`).join('');
    $('#ePayer').value = ids.includes(paidBy) ? paidBy : ME;
    syncGiftButtons();
    updateSumHint();
  }

  /** A gift only makes sense for someone taking part who did not pay for the ticket. */
  function syncGiftButtons() {
    const paidBy = $('#ePayer').value;
    for (const row of $$('#eShares .share')) {
      const button = $('.gift', row);
      button.disabled = !$('[type=checkbox]', row).checked || row.dataset.person === paidBy;
      if (button.disabled) button.setAttribute('aria-pressed', 'false');
    }
  }

  const checkedRows = () => $$('#eShares .share').filter((row) => $('[type=checkbox]', row).checked);

  function readShares() {
    const previous = editingId ? getState().tickets[editingId]?.shares ?? [] : [];
    return checkedRows().map((row) => {
      const personId = row.dataset.person;
      return {
        personId,
        amount: roundCents($('[type=number]', row).value),
        paid: previous.find((s) => s.personId === personId)?.paid ?? false,
        gift: $('.gift', row).getAttribute('aria-pressed') === 'true',
      };
    });
  }

  function updateSumHint() {
    const total = roundCents(readShares().reduce((sum, s) => sum + s.amount, 0));
    const price = formTotal();
    $('#eSumHint').innerHTML =
      total === price
        ? `Suma ${formatEuro(total)} · cuadra con el precio ✔`
        : `<span class="neg">Suma ${formatEuro(total)} y ${formQuantity() > 1 ? 'los décimos cuestan' : 'el décimo cuesta'} ${formatEuro(price)}</span>`;
  }

  const formQuantity = () => Math.max(1, Math.round(Number($('#eQty').value) || 1));
  const formTotal = () => ticketTotal({ price: roundCents($('#ePrice').value), quantity: formQuantity() });

  function splitPriceEvenly() {
    const rows = checkedRows();
    const amounts = splitEvenly(formTotal(), rows.length);
    rows.forEach((row, i) => ($('[type=number]', row).value = amounts[i].toFixed(2)));
    updateSumHint();
  }

  $('#eShares').addEventListener('change', (event) => {
    if (event.target.type !== 'checkbox') return updateSumHint();
    const amountInput = $('[type=number]', event.target.closest('.share'));
    amountInput.disabled = !event.target.checked;
    if (!event.target.checked) amountInput.value = '';
    syncGiftButtons();
    splitPriceEvenly();
  });
  $('#eShares').addEventListener('click', (event) => {
    const button = event.target.closest('.gift');
    if (!button || button.disabled) return;
    button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
  });
  $('#ePayer').addEventListener('change', syncGiftButtons);
  $('#eShares').addEventListener('input', updateSumHint);
  $('#ePrice').addEventListener('input', splitPriceEvenly);
  $('#eQty').addEventListener('input', splitPriceEvenly);
  $('#eEqual').addEventListener('click', splitPriceEvenly);

  $('#eAddP').addEventListener('click', async () => {
    const name = await promptDialog('Nombre de la nueva persona');
    if (!name) return;
    const currentShares = readShares();
    const paidBy = $('#ePayer').value;
    const id = onAddPerson(name);
    renderShares([...currentShares, { personId: id, amount: 0, paid: false }], paidBy);
    splitPriceEvenly();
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
          shares: [{ personId: ME, amount: DEFAULT_TICKET_PRICE, paid: false }] };

    $('#eTitle').textContent = id ? 'Editar décimo' : 'Nuevo décimo';
    $('#eName').value = ticket.name;
    $('#eNum').value = ticket.number;
    $('#eDraw').value = ticket.draw;
    $('#ePlace').value = ticket.place;
    $('#ePrice').value = ticket.price;
    $('#eQty').value = ticket.quantity ?? 1;
    $('#eNotes').value = ticket.notes;
    $('#ePrize').value = ticket.prize || '';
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

    const id = editingId ?? newId();
    const ticket = {
      name: $('#eName').value.trim(),
      number: $('#eNum').value,
      draw: $('#eDraw').value,
      place: $('#ePlace').value.trim(),
      price: roundCents($('#ePrice').value),
      quantity: formQuantity(),
      paidBy: $('#ePayer').value,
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
