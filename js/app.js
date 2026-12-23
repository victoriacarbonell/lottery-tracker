/**
 * Entry point: draws the screens, connects the buttons to what they do and starts the app.
 * The data is in store.js; what each part of the app does, in its own module.
 */
import { computeTotals } from './calculations.js';
import { $, $$, formatEuro } from './utils.js';
import { state, meta, connect, loadStore, commit, scheduleSave, setMeta, followOtherTabs } from './store.js';
import { requestPersistentStorage } from './storage.js';
import { installed } from './install.js';
import { onOldAddress, arrivingMove, moveAnnounced } from './move.js';
import { toast, undo } from './dialogs.js';
import { startCountdown, nextDrawHtml } from './countdown.js';
import { GAMES } from './games.js';
import { createTicketForm } from './ticket-form.js';
import { createTicketDetail, openPhoto } from './ticket-detail.js';
import { createAssistant } from './assistant.js';
import * as views from './views.js';
import { createTour } from './tour.js';
import { createNews, NEWS_VERSION } from './news.js';
import { initTextSize } from './text-size.js';
import { initTheme } from './theme.js';
import { enableSwipe } from './swipe.js';
import { canVibrate, vibrationOn, setVibration } from './haptics.js';
import { cloudConfigured } from './cloud.js';
import {
  addPeople, askAndAddPeople, openGroup, renamePerson, pickAvatar, setAvatar, removeAvatar, deletePerson,
  settle, settleNow, payTicket, sendBalanceMessage,
} from './people-actions.js';
import { renderBackupReminder, backup, copyBackup, openPaste, restorePasted, restoreBackup } from './backup-actions.js';
import {
  cloud, cloudOn, connectAccount, scheduleCloud, followMeta, renderCloud, openAccountDialog, signOutHere, deleteAccount, showInvite,
} from './account.js';
import { hasData, renderMove, openNewAddress, showMove, bindHomeReminder, showHomeReminder, receiveMove } from './move-dialogs.js';

/* ---------- tickets ---------- */

function saveTicket(id, ticket, { added, removedIds }) {
  commit((s) => {
    s.tickets[id] = ticket;
    for (const photo of added) s.photos[photo.id] = { ticketId: id, dataUrl: photo.dataUrl, createdAt: Date.now() };
    for (const photoId of removedIds) delete s.photos[photoId];
  });
  toast('Guardado 🍀');
}

function deleteTicket(id) {
  const ticket = state.tickets[id];
  const photos = views.photosOf(state, id);
  commit((s) => {
    delete s.tickets[id];
    for (const [photoId] of photos) delete s.photos[photoId];
  });
  toast('Borrado', undo(() => commit((s) => {
    s.tickets[id] = ticket;
    for (const [photoId, photo] of photos) s.photos[photoId] = photo;
  })));
}

const ticketForm = createTicketForm({
  getState: () => state,
  onSave: saveTicket,
  onDelete: deleteTicket,
  onAddPeople: askAndAddPeople,
  onOpenPhoto: openPhoto,
});

const assistant = createAssistant({
  getState: () => state,
  onAddPeople: askAndAddPeople,
  onDone: (preset) => ticketForm.open(null, preset),
});

const ticketDetail = createTicketDetail({ openForm: ticketForm.open });

/* ---------- rendering ---------- */

/** The search and filters of the list, which also decide what the totals at the top add up. */
function listFilters() {
  return { query: $('#q').value.trim(), game: $('#fgame').value, year: $('#fyear').value };
}

/** The year filter offers the years with a draw; it shows as soon as there is a ticket. */
function renderYears() {
  const years = views.ticketYears(state);
  const chosen = years.includes($('#fyear').value) ? $('#fyear').value : '';
  $('#fyear').innerHTML = '<option value="">Todos los años</option>' + years.map((y) => `<option value="${y}">${y}</option>`).join('');
  $('#fyear').value = chosen;
  $('#fyear').hidden = !years.length;
}

/** "Solo Euromillones · 2026 · «bar»": what the totals are counting, when it is not everything. */
function renderScope(filters) {
  const parts = [
    filters.game && GAMES[filters.game].short,
    filters.year,
    filters.query && `«${filters.query}»`,
  ].filter(Boolean);
  $('#kScope').hidden = !parts.length;
  $('#kScopeTxt').textContent = parts.length ? `Cuentas de lo filtrado: ${parts.join(' · ')}` : '';
}

function render() {
  ticketDetail.closeIfGone();
  const tickets = views.ticketList(state);
  renderYears();
  const filters = listFilters();
  const totals = computeTotals(views.filterTickets(state, filters));

  $('#kSpent').textContent = formatEuro(totals.spent);
  $('#kOwed').textContent = formatEuro(totals.owedToMe);
  $('#kOwe').textContent = formatEuro(totals.iOwe);
  renderScope(filters);

  $('#tlist').innerHTML = views.ticketsView(state, filters);
  $('#nextDraw').innerHTML = nextDrawHtml(tickets);
  renderMove();
  $('#nextDraw').hidden = !$('#nextDraw').innerHTML;
  $('#plist').innerHTML = views.peopleView(state);
  $('#glist').innerHTML = views.groupsView(state);
  $('#mlist').innerHTML = views.balancesView(state);
  $('.swipe-hint').hidden = !$('#mlist .swipe');
  $('#summary').innerHTML = views.summaryView(state);
  $('#yearChart').innerHTML = views.yearChart(state);
  $('#yearChart').hidden = !$('#yearChart').innerHTML;
  renderBackupReminder(tickets.length);
  renderCloud();
  updateStatus();
}

let durable = false;

function updateStatus() {
  const isInstalled = installed();
  const inCloud = cloudOn();
  const where = isInstalled ? 'Guardado en este móvil' : 'Guardado en este navegador';
  $('#stxt').textContent = inCloud ? `${where} y en la nube` : isInstalled ? where : `${where} · añádela a la pantalla de inicio`;
  $('#sdot').style.background = inCloud || isInstalled || durable ? '#7CFC9A' : '#ffd166';
}

/* ---------- tour, news and reminders ---------- */

/** The welcome tour shows only once. What is new stays unread behind the bell, also for new people. */
const tour = createTour({
  onFinish: () => {
    setMeta({ tourSeen: true });
    news.refresh();
  },
  onAction: (action) => action === 'cloud' && openAccountDialog('signUp'),
  canDo: (action) => action !== 'cloud' || !meta.cloud?.username,
});
/** What is new, behind the bell: a dot when there is something not seen, never a popup. */
const news = createNews({
  getSeen: () => meta.newsSeen ?? 0,
  onSeen: () => setMeta({ newsSeen: NEWS_VERSION }),
  onAction: (action) => action === 'cloud' && openAccountDialog('signUp'),
  canDo: (action) => action !== 'cloud' || !meta.cloud?.username,
});

/**
 * Until someone has an account, every time they open the app (or come back to it after a
 * while) it asks them to make one, so their data is not only on the phone. Whoever signed
 * out on this phone is asked to sign in again instead. "Ahora no" just closes it.
 */
const INVITE_AGAIN_AFTER = 60 * 60 * 1000; // back to the app after an hour away counts as using it again
let hiddenSince = 0;

/** On the old address the move comes first: it also offers to create a user. */
const remind = () => (moveAnnounced() && hasData() ? showMove() : showInvite());

/* ---------- event wiring ---------- */

function showSection(name) {
  $$('nav button').forEach((b) => b.classList.toggle('on', b.dataset.section === name));
  $$('main section').forEach((s) => s.classList.toggle('on', s.id === `s-${name}`));
  $('#fab').hidden = name !== 'tickets';
  scrollTo(0, 0);
}

function bindEvents() {
  bindHomeReminder();
  $('#tourAgain').addEventListener('click', () => tour.open());
  $$('nav button').forEach((b) => b.addEventListener('click', () => showSection(b.dataset.section)));
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  $('#q').addEventListener('input', render);
  $('#fgame').addEventListener('change', render);
  $('#fyear').addEventListener('change', render);
  enableSwipe($('#mlist'), (card) => settleNow(card.dataset.swipeSettle));
  enableSwipe($('#tlist'), (card) => payTicket(card.dataset.swipePaid));
  $('#vibrateCard').hidden = !canVibrate();
  $('#vibrate').checked = vibrationOn();
  $('#vibrate').addEventListener('change', (event) => setVibration(event.target.checked));
  $('#kScopeClear').addEventListener('click', () => {
    $('#q').value = '';
    $('#fgame').value = '';
    $('#fyear').value = '';
    render();
  });
  $('#fab').addEventListener('click', () => assistant.open());
  $('#pMany').addEventListener('click', askAndAddPeople);
  $('#gNew').addEventListener('click', () => openGroup());
  $('#lb').addEventListener('click', () => $('#lb').close());

  $('#pform').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = $('#pname').value.trim();
    if (!name) return;
    const { added } = addPeople([name]);
    $('#pname').value = '';
    toast(added ? `Persona añadida: ${name}` : `${name} ya estaba en la lista`);
  });

  // One delegated listener for the buttons inside rendered lists.
  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-view],[data-photo],[data-rename],[data-delete-person],[data-settle],[data-message],[data-avatar],[data-remove-avatar],[data-edit-group]');
    if (!target) return;
    const d = target.dataset;
    if (d.view) ticketDetail.open(d.view);
    else if (d.photo) openPhoto(state.photos[d.photo]?.dataUrl ?? '');
    else if (d.rename) renamePerson(d.rename);
    else if (d.deletePerson) deletePerson(d.deletePerson);
    else if (d.settle) settle(d.settle);
    else if (d.message) sendBalanceMessage(d.message);
    else if (d.avatar) pickAvatar(d.avatar);
    else if (d.removeAvatar) removeAvatar(d.removeAvatar);
    else if (d.editGroup) openGroup(d.editGroup);
  });
  $('#avIn').addEventListener('change', (event) => setAvatar(event.target.files[0]));

  $('#cloudBody').addEventListener('click', (event) => {
    const action = event.target.closest('[data-cloud]')?.dataset.cloud;
    if (action === 'signUp') openAccountDialog('signUp');
    if (action === 'signIn') openAccountDialog('signIn', meta.cloud?.username ?? '');
    if (action === 'signOut') signOutHere();
    if (action === 'delete') deleteAccount();
  });
  // Closing or leaving the app: upload what is still waiting, if there is time.
  document.addEventListener('visibilitychange', () => document.hidden && meta.cloud?.pending && cloud.now());
  $('#bkDown').addEventListener('click', backup);
  $('#bkBannerBtn').addEventListener('click', backup);
  $('#moveBannerBtn').addEventListener('click', () => (meta.movedAt ? openNewAddress() : showMove()));
  $('#bkCopy').addEventListener('click', copyBackup);
  $('#bkPaste').addEventListener('click', openPaste);
  $('#pasteYes').addEventListener('click', restorePasted);
  $('#bkIn').addEventListener('change', async (event) => {
    const [file] = event.target.files;
    if (file) await restoreBackup(file);
    event.target.value = '';
  });
}

/* ---------- start ---------- */

/**
 * The saved data could not be read. The app stops here, with nothing bound: starting empty
 * would look like everything is lost, and the first change would really delete it.
 */
function showCannotRead() {
  $('#stxt').textContent = 'No se han podido leer tus datos';
  $('#sdot').style.background = '#ff8a80';
  $('#failRetry').onclick = () => location.reload();
  $('#dFail').oncancel = (event) => event.preventDefault();
  $('#dFail').showModal();
}

async function start() {
  initTextSize();
  initTheme();
  $('#fgame').insertAdjacentHTML('beforeend', Object.entries(GAMES).map(([id, g]) => `<option value="${id}">${g.icon} ${g.short}</option>`).join(''));
  startCountdown();
  render();

  let hadData;
  try {
    hadData = await loadStore();
  } catch {
    return showCannotRead();
  }
  // Events are bound only after loading, so nothing can be saved over data not yet read.
  bindEvents();
  render();
  if (hadData) scheduleSave(); // rewrites data from older versions in the current format

  followOtherTabs();
  document.documentElement.classList.toggle('cloud', cloudConfigured());
  if (cloudOn()) {
    connectAccount();
    if (meta.cloud.pending) cloud.schedule(); // a change that had not been uploaded yet
    else cloud.pull(); // what other phones have changed
  }
  render();

  // The welcome tour shows once to new people (and again from Ayuda). What is new does
  // not pop up: the bell shows a dot.
  news.refresh();
  if (arrivingMove()) receiveMove();
  else if (onOldAddress() && meta.movedAt) showMove(); // locked: only points to the new address
  else if (showHomeReminder()) {
    // the new address in the browser: the icon has not been changed yet
  } else if (!meta.tourSeen) tour.open();
  else remind();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenSince = Date.now();
    else cloud.pull();
    if (!document.hidden && hiddenSince && Date.now() - hiddenSince >= INVITE_AGAIN_AFTER) remind();
  });

  durable = await requestPersistentStorage();
  updateStatus();

  if ('serviceWorker' in navigator && isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

connect({ render, onChange: scheduleCloud, onMeta: followMeta });
start();
