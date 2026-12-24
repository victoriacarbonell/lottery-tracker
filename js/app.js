/**
 * Entry point: draws the screens, connects the buttons to what they do and starts the app.
 * The data is in store.js; what each part of the app does, in its own module.
 */
import { computeTotals } from './calculations.js';
import { $, $$, formatEuro } from './utils.js';
import { state, meta, connect, loadStore, scheduleSave, setMeta, followOtherTabs } from './store.js';
import { requestPersistentStorage } from './storage.js';
import { installed } from './install.js';
import { onOldAddress, arrivingMove, moveAnnounced } from './move.js';
import { toast } from './dialogs.js';
import { startCountdown, nextDrawHtml } from './countdown.js';
import { GAMES } from './games.js';
import { saveTicket, deleteTicket } from './ticket-actions.js';
import { TicketForm } from './ticket-form.js';
import { TicketDetail, openPhoto } from './ticket-detail.js';
import { Assistant } from './assistant.js';
import { ticketList, peopleView, groupsView } from './views.js';
import { ticketsView, filterTickets, ticketYears } from './ticket-views.js';
import { balancesView, summaryView, yearChart } from './money-views.js';
import { Tour } from './tour.js';
import { News, NEWS_VERSION } from './news.js';
import { initTextSize } from './text-size.js';
import { initTheme } from './theme.js';
import { enableSwipe } from './swipe.js';
import { canVibrate, vibrationOn, setVibration } from './haptics.js';
import { cloudConfigured } from './cloud.js';
import {
  addPeople,
  askAndAddPeople,
  openGroup,
  renamePerson,
  pickAvatar,
  setAvatar,
  removeAvatar,
  deletePerson,
  settle,
  settleNow,
  payTicket,
  sendBalanceMessage,
} from './people-actions.js';
import { renderBackupReminder, backup, copyBackup, openPaste, restorePasted, restoreBackup } from './backup-actions.js';
import {
  cloud,
  cloudOn,
  connectAccount,
  scheduleCloud,
  followMeta,
  renderCloud,
  openAccountDialog,
  signOutHere,
  deleteAccount,
  showInvite,
} from './account.js';
import {
  hasData,
  renderMove,
  openNewAddress,
  showMove,
  bindHomeReminder,
  showHomeReminder,
  receiveMove,
} from './move-dialogs.js';

/* ---------- the dialogs of a ticket ---------- */

const ticketForm = new TicketForm({
  getState: () => state,
  onSave: saveTicket,
  onDelete: deleteTicket,
  onAddPeople: askAndAddPeople,
  onOpenPhoto: openPhoto,
});

const assistant = new Assistant({
  getState: () => state,
  onAddPeople: askAndAddPeople,
  onDone: (preset) => ticketForm.open(null, preset),
});

const ticketDetail = new TicketDetail({ openForm: (id, preset) => ticketForm.open(id, preset) });

/* ---------- rendering ---------- */

/** The search and filters of the list, which also decide what the totals at the top add up. */
function listFilters() {
  return { query: $('#q').value.trim(), game: $('#fgame').value, year: $('#fyear').value };
}

/** The year filter offers the years with a draw; it shows as soon as there is a ticket. */
function renderYears() {
  const years = ticketYears(state);
  const chosen = years.includes($('#fyear').value) ? $('#fyear').value : '';
  $('#fyear').innerHTML =
    '<option value="">Todos los años</option>' + years.map((y) => `<option value="${y}">${y}</option>`).join('');
  $('#fyear').value = chosen;
  $('#fyear').hidden = !years.length;
}

/** "Solo Euromillones · 2026 · «bar»": what the totals are counting, when it is not everything. */
function renderScope(filters) {
  const parts = [filters.game && GAMES[filters.game].short, filters.year, filters.query && `«${filters.query}»`].filter(
    Boolean,
  );
  $('#kScope').hidden = !parts.length;
  $('#kScopeTxt').textContent = parts.length ? `Cuentas de lo filtrado: ${parts.join(' · ')}` : '';
}

function render() {
  ticketDetail.closeIfGone();
  const tickets = ticketList(state);
  renderYears();
  const filters = listFilters();
  const totals = computeTotals(filterTickets(state, filters));

  $('#kSpent').textContent = formatEuro(totals.spent);
  $('#kOwed').textContent = formatEuro(totals.owedToMe);
  $('#kOwe').textContent = formatEuro(totals.iOwe);
  renderScope(filters);

  $('#tlist').innerHTML = ticketsView(state, filters);
  $('#nextDraw').innerHTML = nextDrawHtml(tickets);
  renderMove();
  $('#nextDraw').hidden = !$('#nextDraw').innerHTML;
  $('#plist').innerHTML = peopleView(state);
  $('#glist').innerHTML = groupsView(state);
  $('#mlist').innerHTML = balancesView(state);
  $('.swipe-hint').hidden = !$('#mlist .swipe');
  $('#summary').innerHTML = summaryView(state);
  $('#yearChart').innerHTML = yearChart(state);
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
  const more = isInstalled ? '' : ' · añádela a la pantalla de inicio';
  $('#stxt').textContent = where + (inCloud ? ' y en la nube' : more);
  $('#sdot').style.background = inCloud || isInstalled || durable ? '#7CFC9A' : '#ffd166';
}

/* ---------- tour, news and reminders ---------- */

/** The welcome tour shows only once. What is new stays unread behind the bell, also for new people. */
const tour = new Tour({
  onFinish: () => {
    setMeta({ tourSeen: true });
    news.refresh();
  },
  onAction: (action) => action === 'cloud' && openAccountDialog('signUp'),
  canDo: (action) => action !== 'cloud' || !meta.cloud?.username,
});
/** What is new, behind the bell: a dot when there is something not seen, never a popup. */
const news = new News({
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
let hiddenSince = Infinity; // never yet

/** On the old address the move comes first: it also offers to create a user. */
const remind = () => (moveAnnounced() && hasData() ? showMove() : showInvite());

/* ---------- event wiring ---------- */

function showSection(name) {
  $$('nav button').forEach((b) => b.classList.toggle('on', b.dataset.section === name));
  $$('main section').forEach((s) => s.classList.toggle('on', s.id === `s-${name}`));
  $('#fab').hidden = name !== 'tickets';
  scrollTo(0, 0);
}

/** The buttons inside rendered lists: what each data attribute does with its id. */
const LIST_ACTIONS = {
  view: (id) => ticketDetail.open(id),
  photo: (id) => openPhoto(state.photos[id]?.dataUrl ?? ''),
  rename: renamePerson,
  deletePerson,
  settle,
  message: sendBalanceMessage,
  avatar: pickAvatar,
  removeAvatar,
  editGroup: openGroup,
};

/** The buttons of the automatic copy, in Mi cuenta. */
const CLOUD_ACTIONS = {
  signUp: () => openAccountDialog('signUp'),
  signIn: () => openAccountDialog('signIn', meta.cloud?.username),
  signOut: signOutHere,
  delete: deleteAccount,
};

function bindLists() {
  // One listener for all of them: the lists are drawn again on every change.
  document.addEventListener('click', (event) => {
    const { dataset = {} } = event.target.closest('button') ?? {};
    const action = Object.keys(LIST_ACTIONS).find((name) => dataset[name]);
    if (action) LIST_ACTIONS[action](dataset[action]);
  });
  enableSwipe($('#mlist'), (card) => settleNow(card.dataset.swipeSettle));
  enableSwipe($('#tlist'), (card) => payTicket(card.dataset.swipePaid));
  $('#lb').addEventListener('click', () => $('#lb').close());
}

function bindNavigation() {
  $$('nav button').forEach((b) => b.addEventListener('click', () => showSection(b.dataset.section)));
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  $('#fab').addEventListener('click', () => assistant.open());
  $('#tourAgain').addEventListener('click', () => tour.open());
  $('#moveBannerBtn').addEventListener('click', () => (meta.movedAt ? openNewAddress() : showMove()));
  bindHomeReminder();
}

function bindFilters() {
  const filters = ['#q', '#fgame', '#fyear'];
  for (const filter of filters) $(filter).addEventListener('input', render);
  $('#kScopeClear').addEventListener('click', () => {
    for (const filter of filters) $(filter).value = '';
    render();
  });
}

function bindPeople() {
  $('#pform').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = $('#pname').value.trim();
    if (!name) return;
    const { added } = addPeople([name]);
    $('#pname').value = '';
    toast(added ? `Persona añadida: ${name}` : `${name} ya estaba en la lista`);
  });
  $('#pMany').addEventListener('click', askAndAddPeople);
  $('#gNew').addEventListener('click', () => openGroup());
  $('#avIn').addEventListener('change', (event) => setAvatar(event.target.files[0]));
}

function bindAccount() {
  $('#cloudBody').addEventListener('click', (event) =>
    CLOUD_ACTIONS[event.target.closest('[data-cloud]')?.dataset.cloud]?.(),
  );
  $('#bkDown').addEventListener('click', backup);
  $('#bkBannerBtn').addEventListener('click', backup);
  $('#bkCopy').addEventListener('click', copyBackup);
  $('#bkPaste').addEventListener('click', openPaste);
  $('#pasteYes').addEventListener('click', restorePasted);
  $('#bkIn').addEventListener('change', async ({ target }) => {
    if (target.files[0]) await restoreBackup(target.files[0]);
    target.value = '';
  });
}

function bindSettings() {
  $('#vibrateCard').hidden = !canVibrate();
  $('#vibrate').checked = vibrationOn();
  $('#vibrate').addEventListener('change', (event) => setVibration(event.target.checked));
}

/** Leaving the app uploads what is still waiting, if there is time. Coming back looks for what is new. */
function bindVisibility() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenSince = Date.now();
      if (meta.cloud?.pending) cloud.now();
      return;
    }
    cloud.pull();
    if (Date.now() - hiddenSince >= INVITE_AGAIN_AFTER) remind();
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

/** Before the data is there: how the app looks, and what does not depend on it. */
function prepareScreen() {
  initTextSize();
  initTheme();
  document.documentElement.classList.toggle('cloud', cloudConfigured());
  const games = Object.entries(GAMES).map(([id, g]) => `<option value="${id}">${g.icon} ${g.short}</option>`);
  $('#fgame').insertAdjacentHTML('beforeend', games.join(''));
  startCountdown();
  render();
}

/** Events are bound only after loading, so nothing can be saved over data not yet read. */
function bindEvents() {
  bindNavigation();
  bindLists();
  bindFilters();
  bindPeople();
  bindAccount();
  bindSettings();
  bindVisibility();
  followOtherTabs();
}

function startCloud() {
  if (!cloudOn()) return;
  connectAccount();
  if (meta.cloud.pending)
    cloud.schedule(); // a change that had not been uploaded yet
  else cloud.pull(); // what other phones have changed
}

/**
 * What to show on opening the app: one thing at most. The welcome tour shows once to new
 * people (and again from Ayuda). What is new does not pop up: the bell shows a dot.
 */
function greet() {
  news.refresh();
  if (arrivingMove()) return receiveMove();
  if (onOldAddress() && meta.movedAt) return showMove(); // locked: only points to the new address
  if (showHomeReminder()) return undefined; // the icon has not been changed yet
  return meta.tourSeen ? remind() : tour.open();
}

async function start() {
  prepareScreen();
  let hadData;
  try {
    hadData = await loadStore();
  } catch {
    showCannotRead();
    return;
  }
  bindEvents();
  if (hadData) scheduleSave(); // rewrites data from older versions in the current format
  startCloud();
  render();
  greet();

  durable = await requestPersistentStorage();
  updateStatus();
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
}

connect({ render, onChange: scheduleCloud, onMeta: followMeta });
start();
