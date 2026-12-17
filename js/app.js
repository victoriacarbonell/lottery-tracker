/**
 * Entry point: holds the app state, wires events and renders the screens.
 */
import { emptyState, migrateState, pickColour } from './model.js';
import { computeTotals, settleWith } from './calculations.js';
import { $, $$, formatEuro, newId } from './utils.js';
import { initStorage, loadRawState, loadMeta, saveMeta, createDebouncedSaver, requestPersistentStorage } from './storage.js';
import { exportBackup, parseBackup } from './backup.js';
import { toast, confirmDialog, promptDialog } from './dialogs.js';
import { startCountdown } from './countdown.js';
import { createTicketForm } from './ticket-form.js';
import * as views from './views.js';
import { compressAvatar } from './photos.js';
import { createTour } from './tour.js';
import { initTextSize } from './text-size.js';

const BACKUP_REMINDER_DAYS = 7;

let state = emptyState();
let meta = { lastBackup: 0 };

/* ---------- state changes ---------- */

const scheduleSave = createDebouncedSaver(
  () => state,
  () => toast('¡No se ha podido guardar! Puede que el móvil esté sin espacio'),
);

/** Every change goes through here: update memory, re-render, persist. */
function commit(mutate) {
  mutate(state);
  render();
  scheduleSave();
}

function addPerson(name) {
  const id = newId();
  commit((s) => (s.people[id] = { name, createdAt: Date.now(), colour: pickColour(s.people) }));
  return id;
}

function saveTicket(id, ticket, { added, removedIds }) {
  commit((s) => {
    s.tickets[id] = ticket;
    for (const photo of added) s.photos[photo.id] = { ticketId: id, dataUrl: photo.dataUrl, createdAt: Date.now() };
    for (const photoId of removedIds) delete s.photos[photoId];
  });
  toast('Décimo guardado 🍀');
}

function deleteTicket(id) {
  commit((s) => {
    delete s.tickets[id];
    for (const [photoId] of views.photosOf(s, id)) delete s.photos[photoId];
  });
  toast('Décimo borrado');
}

/* ---------- rendering ---------- */

function render() {
  const tickets = views.ticketList(state);
  const totals = computeTotals(tickets);

  $('#kSpent').textContent = formatEuro(totals.spent);
  $('#kOwed').textContent = formatEuro(totals.owedToMe);
  $('#kOwe').textContent = formatEuro(totals.iOwe);

  $('#tlist').innerHTML = views.ticketsView(state, { query: $('#q').value.trim().toLowerCase(), draw: $('#fdraw').value });
  $('#plist').innerHTML = views.peopleView(state);
  $('#mlist').innerHTML = views.balancesView(state);
  $('#summary').innerHTML = views.summaryView(state, totals);
  renderBackupReminder(tickets.length);
}

function renderBackupReminder(ticketCount) {
  $('#bklast').textContent = views.lastBackupText(meta);
  const days = meta.lastBackup ? views.daysSince(meta.lastBackup) : null;
  const show = ticketCount > 0 && (days === null || days >= BACKUP_REMINDER_DAYS);
  $('#bkBanner').hidden = !show;
  if (show) {
    $('#bkBannerTxt').textContent =
      days === null ? 'Aún no tienes copia de seguridad de tus décimos' : `Tu última copia es de hace ${days} días`;
  }
}

function setStatus(text, color) {
  $('#stxt').textContent = text;
  $('#sdot').style.background = color;
}

/* ---------- ticket detail & photo viewer ---------- */

const ticketForm = createTicketForm({
  getState: () => state,
  onSave: saveTicket,
  onDelete: deleteTicket,
  onAddPerson: addPerson,
  onOpenPhoto: openPhoto,
});

function openTicketDetail(id) {
  if (!state.tickets[id]) return;
  $('#vTitle').textContent = state.tickets[id].name;
  $('#vBody').innerHTML = views.ticketDetail(state, id);
  $('#vEdit').onclick = () => {
    $('#dView').close();
    ticketForm.open(id);
  };
  $('#dView').showModal();
}

function openPhoto(src) {
  $('#lb img').src = src;
  $('#lb').classList.add('on');
}

/* ---------- actions on people and balances ---------- */

async function renamePerson(id) {
  const name = await promptDialog('Nuevo nombre', state.people[id].name);
  if (name) commit((s) => (s.people[id] = { ...s.people[id], name }));
}

/** Asks for a photo from the camera or gallery and uses it as the person's avatar. */
let avatarFor = null;
function pickAvatar(id) {
  avatarFor = id;
  $('#avIn').value = '';
  $('#avIn').click();
}

async function setAvatar(file) {
  const id = avatarFor;
  if (!file || !state.people[id]) return;
  try {
    const photo = await compressAvatar(file);
    commit((s) => (s.people[id] = { ...s.people[id], photo }));
  } catch {
    toast('No se ha podido leer la foto');
  }
}

async function removeAvatar(id) {
  if (!(await confirmDialog(`¿Quitar la foto de ${views.personName(state, id)}?`))) return;
  commit((s) => {
    const { photo, ...person } = s.people[id];
    s.people[id] = person;
  });
}

async function deletePerson(id) {
  const name = views.personName(state, id);
  const isUsed = views.ticketList(state).some((t) => t.paidBy === id || t.shares.some((s) => s.personId === id));
  const message = isUsed
    ? `${name} aparece en algún décimo. Si la borras, saldrá como "(borrada)". ¿Borrar igualmente?`
    : `¿Borrar a ${name}?`;
  if (await confirmDialog(message, { confirmLabel: 'Borrar', danger: true })) {
    commit((s) => delete s.people[id]);
  }
}

async function settle(personId) {
  if (!(await confirmDialog(`¿Marcar como saldadas todas las cuentas con ${views.personName(state, personId)}?`))) return;
  commit((s) => {
    for (const [id, ticket] of Object.entries(s.tickets)) {
      const updated = settleWith(ticket, personId);
      if (updated) s.tickets[id] = updated;
    }
  });
  toast('Cuentas saldadas ✔');
}

async function copyBalanceMessage(personId) {
  const text = views.balanceMessage(state, personId);
  try {
    await navigator.clipboard.writeText(text);
    toast('Mensaje copiado, pégalo en WhatsApp');
  } catch {
    await confirmDialog(text); // shows the text so it can be copied by hand
  }
}

/* ---------- backups ---------- */

async function backup() {
  const result = await exportBackup(state);
  if (result === 'cancelled') return;
  meta = { ...meta, lastBackup: Date.now() };
  saveMeta(meta).catch(() => {});
  render();
  toast(result === 'shared' ? 'Copia guardada ✔' : 'Copia descargada ✔');
}

async function copyBackup() {
  try {
    await navigator.clipboard.writeText(JSON.stringify({ app: 'loteria-navidad', version: 2, ...state }));
    meta = { ...meta, lastBackup: Date.now() };
    saveMeta(meta).catch(() => {});
    render();
    toast('Copia copiada: pégala en una nota o mándatela por correo');
  } catch {
    toast('No se ha podido copiar');
  }
}

async function restoreBackup(file) {
  let imported;
  try {
    imported = parseBackup(await file.text());
  } catch {
    return toast('Ese archivo no es una copia válida');
  }
  const ok = await confirmDialog('Se añadirán los décimos, personas y fotos de la copia (lo que ya tienes no se borra). ¿Seguir?');
  if (!ok) return;
  commit((s) => {
    for (const key of ['people', 'tickets', 'photos']) Object.assign(s[key], imported[key]);
  });
  toast('Copia restaurada ✔');
}

/* ---------- event wiring ---------- */

function showSection(name) {
  $$('nav button').forEach((b) => b.classList.toggle('on', b.dataset.section === name));
  $$('main section').forEach((s) => s.classList.toggle('on', s.id === `s-${name}`));
  $('#fab').hidden = name !== 'tickets';
  scrollTo(0, 0);
}

function markTourSeen() {
  meta = { ...meta, tourSeen: true };
  saveMeta(meta).catch(() => {});
}
const tour = createTour({ onFinish: markTourSeen });

function bindEvents() {
  $('#tourAgain').addEventListener('click', () => tour.open());
  $$('nav button').forEach((b) => b.addEventListener('click', () => showSection(b.dataset.section)));
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  $('#q').addEventListener('input', render);
  $('#fdraw').addEventListener('change', render);
  $('#fab').addEventListener('click', () => ticketForm.open());
  $('#lb').addEventListener('click', () => $('#lb').classList.remove('on'));

  $('#pform').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = $('#pname').value.trim();
    if (!name) return;
    addPerson(name);
    $('#pname').value = '';
    toast(`${name} añadida`);
  });

  // One delegated listener for the buttons inside rendered lists.
  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-view],[data-photo],[data-rename],[data-delete-person],[data-settle],[data-message],[data-avatar],[data-remove-avatar]');
    if (!target) return;
    const d = target.dataset;
    if (d.view) openTicketDetail(d.view);
    else if (d.photo) openPhoto(state.photos[d.photo]?.dataUrl ?? '');
    else if (d.rename) renamePerson(d.rename);
    else if (d.deletePerson) deletePerson(d.deletePerson);
    else if (d.settle) settle(d.settle);
    else if (d.message) copyBalanceMessage(d.message);
    else if (d.avatar) pickAvatar(d.avatar);
    else if (d.removeAvatar) removeAvatar(d.removeAvatar);
  });
  $('#avIn').addEventListener('change', (event) => setAvatar(event.target.files[0]));

  $('#bkDown').addEventListener('click', backup);
  $('#bkBannerBtn').addEventListener('click', backup);
  $('#bkCopy').addEventListener('click', copyBackup);
  $('#bkIn').addEventListener('change', async (event) => {
    const [file] = event.target.files;
    if (file) await restoreBackup(file);
    event.target.value = '';
  });
}

/* ---------- start ---------- */

async function start() {
  initTextSize();
  $('#prizes').innerHTML = views.prizesTable();
  startCountdown();
  render();

  await initStorage();
  const raw = await loadRawState();
  state = migrateState(raw);
  meta = await loadMeta();
  // Events are bound only after loading, so nothing can be saved over data not yet read.
  bindEvents();
  render();
  if (raw) scheduleSave(); // rewrites data from older versions in the current format

  // The welcome tour shows once to everyone, new or not; it can be opened again from Ayuda.
  if (!meta.tourSeen) tour.open();

  const durable = await requestPersistentStorage();
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  setStatus(
    installed ? 'Guardado en este móvil' : 'Guardado en este navegador · añádela a la pantalla de inicio',
    installed || durable ? '#7CFC9A' : '#ffd166',
  );

  if ('serviceWorker' in navigator && isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

start();
