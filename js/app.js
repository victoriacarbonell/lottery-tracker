/**
 * Entry point: holds the app state, wires events and renders the screens.
 */
import { ME, emptyState, migrateState, pickColour, PRIZES } from './model.js';
import { snapshot, stampChanges, mergeStates, addBackup } from './merge.js';
import { computeTotals, settleWith, settleTicket, roundCents } from './calculations.js';
import { $, $$, formatEuro, newId, sameName, plural, escapeHtml } from './utils.js';
import { initStorage, loadRawState, loadMeta, saveMeta, saveState, onOtherTabSaved, requestPersistentStorage } from './storage.js';
import { onInstallChange, install, onInstalled } from './install.js';
import { onOldAddress, arrivingMove, moveAnnounced, installed, sendData, receiveData, NEW_HOST } from './move.js';
import { exportBackup, parseBackup } from './backup.js';
import { toast, confirmDialog, promptDialog } from './dialogs.js';
import { startCountdown, nextDrawHtml } from './countdown.js';
import { GAMES, NACIONAL_DRAWS, ticketTitle, drawName, betCount, drawAfter, formatDrawDate, dateStamp } from './games.js';
import { createTicketForm } from './ticket-form.js';
import * as views from './views.js';
import { compressAvatar } from './photos.js';
import { drawEvent, eventFileName } from './calendar.js';
import { createTour } from './tour.js';
import { createNews, NEWS_VERSION } from './news.js';
import { createAssistant } from './assistant.js';
import { askPeople, editGroup } from './people-tools.js';
import { initTextSize } from './text-size.js';
import { initTheme } from './theme.js';
import { enableSwipe } from './swipe.js';
import { canVibrate, vibrationOn, setVibration } from './haptics.js';
import { CLOUD } from './config.js';
import { mountCaptcha } from './captcha.js';
import { CloudError, cloudConfigured, normalizeUsername, MIN_PASSWORD, weakPassword, SCHEME, deriveSecrets, deriveOldKey, signUp, signIn, createAccount, createUploader } from './cloud.js';

const BACKUP_REMINDER_DAYS = 7;

let state = emptyState();
let meta = { lastBackup: 0 };

/* ---------- state changes ---------- */

const mergeRaw = (mine, raw) => mergeStates(mine, migrateState(raw));

/** Saves now. If another tab had saved something new, it ends up here too. */
async function saveNow() {
  const merged = await saveState(state, mergeRaw);
  if (merged) showState(mergeStates(state, merged));
}

/** Saves shortly after the last change, so quick edits become one write. */
let saveTimer;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveNow().catch(() => toast('¡No se ha podido guardar! Puede que el móvil esté sin espacio')), 150);
}

/**
 * Every change by the person goes through here: update memory, date it, re-render, persist.
 * `mutate` must replace the objects it changes, not edit them (see stampChanges).
 */
function commit(mutate) {
  const before = snapshot(state);
  mutate(state);
  stampChanges(before, state);
  render();
  scheduleSave();
  scheduleCloud();
}

/** Shows a state that comes from outside: another phone or another tab. */
function showState(next) {
  state = next;
  // The ticket on screen may have been deleted there.
  if ($('#dView').open && !state.tickets[openTicketId]) $('#dView').close();
  render();
}

/** What another tab saves shows here too, one message at a time. */
let otherTabs = Promise.resolve();
function followOtherTabs() {
  onOtherTabSaved((what) => {
    otherTabs = otherTabs.then(async () => {
      if (what === 'state') showState(mergeRaw(state, await loadRawState()));
      else useMeta(await loadMeta());
    }).catch(() => {});
  });
}

/** Another tab may have signed in or out. */
function useMeta(next) {
  const before = meta.cloud?.username;
  meta = next;
  if (!cloudOn()) {
    cloud.use(null);
    account = null;
  } else if (!cloud.active || before !== meta.cloud.username) connectAccount();
  render();
}

/**
 * Adds people by name and returns their ids, in the same order. Someone whose name is
 * already there (without minding capitals or accents) is not added twice: their id is used.
 */
function addPeople(names) {
  const ids = [];
  let added = 0;
  commit((s) => {
    for (const name of names) {
      const existing = Object.entries(s.people).find(([, p]) => sameName(p.name) === sameName(name));
      if (existing) {
        ids.push(existing[0]);
        continue;
      }
      const id = newId();
      s.people[id] = { name, createdAt: Date.now(), colour: pickColour(s.people) };
      ids.push(id);
      added += 1;
    }
  });
  return { ids, added };
}

/** Saves a group; a new one with the name of an existing group adds to that group instead. */
function saveGroup(groupId, { name, members }) {
  commit((s) => {
    const id = groupId ?? Object.entries(s.groups).find(([, g]) => sameName(g.name) === sameName(name))?.[0] ?? newId();
    const before = groupId ? [] : s.groups[id]?.members ?? [];
    s.groups[id] = { name, members: [...new Set([...before, ...members])], createdAt: s.groups[id]?.createdAt ?? Date.now() };
  });
}

/** The "add people" dialog, from Personas, the ticket form or the assistant. Returns the ids chosen. */
async function askAndAddPeople() {
  const answer = await askPeople();
  if (!answer) return [];
  const { ids, added } = addPeople(answer.names);
  if (answer.groupName) saveGroup(null, { name: answer.groupName, members: ids });
  const repeated = ids.length - added;
  toast(
    [
      added ? `${added} ${plural(added, 'persona añadida', 'personas añadidas')}` : '',
      repeated ? `${repeated} ya ${plural(repeated, 'estaba', 'estaban')}` : '',
      answer.groupName ? `grupo «${answer.groupName}» guardado` : '',
    ].filter(Boolean).join(' · '),
  );
  return ids;
}

async function openGroup(groupId = null) {
  const result = await editGroup(state, groupId);
  if (!result || (groupId && !state.groups[groupId])) return;
  if (result === 'delete') {
    const name = state.groups[groupId].name;
    if (!(await confirmDialog(`¿Borrar el grupo «${name}»? Las personas no se borran.`, { confirmLabel: 'Borrar', danger: true }))) return;
    const group = state.groups[groupId];
    commit((s) => delete s.groups[groupId]);
    return toast('Grupo borrado', undo(() => commit((s) => (s.groups[groupId] = group))));
  }
  saveGroup(groupId, result);
  toast('Grupo guardado 👥');
}

function saveTicket(id, ticket, { added, removedIds }) {
  commit((s) => {
    s.tickets[id] = ticket;
    for (const photo of added) s.photos[photo.id] = { ticketId: id, dataUrl: photo.dataUrl, createdAt: Date.now() };
    for (const photoId of removedIds) delete s.photos[photoId];
  });
  toast('Guardado 🍀');
}

/** The "Deshacer" button of a toast: puts back what was just deleted. */
const undo = (restore) => ({
  label: 'Deshacer',
  run: () => {
    restore();
    toast('Recuperado ✔');
  },
});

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
}

function renderCloud() {
  $('#cloudCard').hidden = !cloudConfigured();
  if (cloudConfigured()) $('#cloudBody').innerHTML = views.cloudView(meta.cloud, { on: cloudOn(), failing: cloudFailing });
  updateStatus();
}

function renderBackupReminder(ticketCount) {
  $('#bklast').textContent = views.lastBackupText(meta);
  const days = meta.lastBackup ? views.daysSince(meta.lastBackup) : null;
  const show = ticketCount > 0 && (days === null || days >= BACKUP_REMINDER_DAYS);
  $('#bkBanner').hidden = !show;
  if (show) {
    $('#bkBannerTxt').textContent =
      days === null ? 'Aún no tienes copia de seguridad de tus loterías' : `Tu última copia es de hace ${days} días`;
  }
}

let durable = false;

function updateStatus() {
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const inCloud = cloudOn();
  const where = installed ? 'Guardado en este móvil' : 'Guardado en este navegador';
  $('#stxt').textContent = inCloud ? `${where} y en la nube` : installed ? where : `${where} · añádela a la pantalla de inicio`;
  $('#sdot').style.background = inCloud || installed || durable ? '#7CFC9A' : '#ffd166';
}

/* ---------- ticket detail & photo viewer ---------- */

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

/**
 * Opens the form for a new ticket that starts as a copy of another. For Navidad and El Niño
 * it is another décimo of the same draw (one per child, say), so the number is left blank.
 * Anything else is usually the same play again, so it keeps the numbers and moves to the
 * following draw.
 */
function copyTicket(id) {
  const { number, prize, shares, createdAt, ...rest } = state.tickets[id];
  const sameDraw = rest.game === 'nacional' && NACIONAL_DRAWS[rest.draw]?.month;
  const base = { ...rest, prize: 0, prizeBets: 1, prizeChecked: false, shares: shares.map((s) => ({ ...s, paid: false })) };
  if (sameDraw) {
    return ticketForm.open(null, {
      ticket: { ...base, number: '' },
      title: 'Copia del décimo',
      hint: 'Es una copia: cambia lo que sea distinto (el número, quién lo juega…) y guárdala.',
    });
  }
  // The draw after the copied one, or the next one from today if that was long ago.
  const after = drawAfter(rest.game, rest.draw, rest.drawDate);
  const drawDate = after >= dateStamp() ? after : drawAfter(rest.game, rest.draw, dateStamp(Date.now() - 86_400_000));
  ticketForm.open(null, {
    ticket: { ...base, number, drawDate },
    title: 'Copia para otro sorteo',
    hint: `Es una copia con los mismos números y la misma gente para el ${formatDrawDate(drawDate)}. Cambia lo que sea distinto y guárdala.`,
  });
}

let openTicketId = null;
function openTicketDetail(id) {
  if (!state.tickets[id]) return;
  openTicketId = id;
  renderTicketDetail(id);
  $('#dView').showModal();
}

/** Fills the detail dialog; also after answering whether it won, so it shows the result. */
function renderTicketDetail(id, askPrize = false) {
  $('#vTitle').textContent = ticketTitle(state.tickets[id]);
  $('#vBody').innerHTML = views.ticketDetail(state, id, { askPrize });
  $('#vEdit').onclick = () => {
    $('#dView').close();
    ticketForm.open(id);
  };
  $('#vCopy').onclick = () => {
    $('#dView').close();
    copyTicket(id);
  };
  if ($('#vCal')) $('#vCal').onclick = () => addToCalendar(id);
  if ($('#vPrizeChange')) {
    $('#vPrizeChange').onclick = () => {
      renderTicketDetail(id, true);
      $('#vPrize').value = state.tickets[id].prize || '';
      $('#vPrize').focus();
    };
  }
  if ($('#vPrizeSave')) wirePrizeBox(id);
}

/** The "¿Ha tocado?" box of a drawn ticket: Navidad's prize buttons add up into the amount. */
function wirePrizeBox(id) {
  const picks = $$('#vBody [data-pick]');
  const update = () => {
    const chosen = picks.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.pick);
    $('#vPrize').value = chosen.length ? PRIZES.filter((p) => chosen.includes(p.id)).reduce((sum, p) => sum + p.amount, 0) : '';
  };
  for (const button of picks) {
    button.onclick = () => {
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
      const prize = PRIZES.find((p) => p.id === button.dataset.pick);
      $('#vPrizeWhy').innerHTML = `<b>${escapeHtml(prize.label)}</b> (${formatEuro(prize.amount)} el décimo): ${escapeHtml(prize.text)}`;
      update();
    };
  }
  if ($('#vPrizeBets')) {
    $('#vPrizeBets').oninput = (event) => (event.target.value = event.target.value.replace(/\D/g, '').slice(0, 3));
  }
  const answer = (prize) => {
    const ticket = state.tickets[id];
    const bets = Math.max(1, Math.round(Number($('#vPrizeBets')?.value) || 1));
    commit((s) => (s.tickets[id] = { ...ticket, prize, prizeChecked: true, prizeBets: prize ? Math.min(bets, betCount(ticket.game, ticket.bets)) : 1 }));
    renderTicketDetail(id);
    toast(prize ? '¡Enhorabuena! 🎉' : 'Apuntado: sin premio', undefined, prize ? 'prize' : 'tap');
  };
  $('#vPrizeSave').onclick = () => {
    const prize = roundCents($('#vPrize').value);
    if (!(prize > 0)) return toast('Pon cuánto ha tocado, o pulsa «No ha tocado»');
    answer(prize);
  };
  $('#vPrizeNone').onclick = () => answer(0);
}

/**
 * Hands the phone an .ics file with the draw. On iPhone and iPad, opening it shows
 * "Añadir al calendario"; elsewhere it downloads, and opening the file adds it.
 */
function addToCalendar(id) {
  const ticket = state.tickets[id];
  const title = `🍀 ${ticketTitle(ticket)}`;
  const people = ticket.shares.map((s) => views.personName(state, s.personId));
  const details = [
    ticket.number ? `Número: ${ticket.number}` : '',
    ticket.name ? drawName(ticket) : '',
    people.length ? `Lo juegan: ${people.join(', ')}` : '',
    ticket.place ? `Comprado en: ${ticket.place}` : '',
  ].filter(Boolean);
  const ics = drawEvent({ id, date: ticket.drawDate, title, details, url: location.origin });
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (apple) location.assign(url);
  else {
    const link = Object.assign(document.createElement('a'), { href: url, download: eventFileName(ticketTitle(ticket), ticket.drawDate) });
    document.body.append(link);
    link.click();
    link.remove();
    toast('Abre el archivo descargado para añadirlo a tu calendario 📅');
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function openPhoto(src) {
  $('#lb img').src = src;
  $('#lb').showModal();
}

/* ---------- actions on people and balances ---------- */

async function renamePerson(id) {
  const name = await promptDialog('Nuevo nombre', state.people[id].name);
  if (name && state.people[id]) commit((s) => (s.people[id] = { ...s.people[id], name }));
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
    ? `${name} aparece en algún décimo o boleto. Si la borras, saldrá como "(borrada)". ¿Borrar igualmente?`
    : `¿Borrar a ${name}?`;
  if (await confirmDialog(message, { confirmLabel: 'Borrar', danger: true })) {
    const person = state.people[id];
    const inGroups = Object.entries(state.groups).filter(([, g]) => g.members.includes(id)).map(([groupId]) => groupId);
    commit((s) => {
      delete s.people[id];
      for (const groupId of inGroups) s.groups[groupId] = { ...s.groups[groupId], members: s.groups[groupId].members.filter((m) => m !== id) };
    });
    toast(`Has borrado a ${name}`, undo(() => commit((s) => {
      s.people[id] = person;
      for (const groupId of inGroups) {
        const group = s.groups[groupId];
        if (group && !group.members.includes(id)) s.groups[groupId] = { ...group, members: [...group.members, id] };
      }
    })));
  }
}

async function settle(personId) {
  if (!(await confirmDialog(`¿Marcar como saldadas todas las cuentas con ${views.personName(state, personId)}?`))) return;
  settleNow(personId);
}

/**
 * Applies `change` to the tickets it returns a new version of, with a toast that can put
 * them back as they were.
 */
function updateTickets(change, message) {
  const before = {};
  commit((s) => {
    for (const [id, ticket] of Object.entries(s.tickets)) {
      const updated = change(ticket, id);
      if (updated) {
        before[id] = ticket;
        s.tickets[id] = updated;
      }
    }
  });
  toast(message, undo(() => commit((s) => {
    for (const [id, ticket] of Object.entries(before)) if (s.tickets[id]) s.tickets[id] = ticket;
  })));
}

/** Everything with someone settled: from the button (after asking) or by swiping. */
const settleNow = (personId) => updateTickets((ticket) => settleWith(ticket, personId), `Cuentas con ${views.personName(state, personId)} saldadas ✔`);

/** One ticket paid, by swiping it in the list. */
const payTicket = (ticketId) => updateTickets((ticket, id) => (id === ticketId ? settleTicket(ticket) : null), 'Marcado como pagado ✔');

/**
 * Sends someone what they owe (or are owed): the phone's share menu, where WhatsApp is,
 * or the clipboard where there is no share menu.
 */
async function sendBalanceMessage(personId) {
  const text = views.balanceMessage(state, personId);
  if (navigator.share) {
    try {
      return await navigator.share({ text });
    } catch (error) {
      if (error?.name === 'AbortError') return; // closed the menu: nothing to do
    }
  }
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

/** Restores a copy kept as text («Copiar copia»): the other half of copyBackup. */
function openPaste() {
  $('#pasteIn').value = '';
  $('#pasteErr').textContent = '';
  $('#dPaste').showModal();
}

async function restorePasted() {
  let imported;
  try {
    imported = parseBackup($('#pasteIn').value.trim());
  } catch {
    $('#pasteErr').textContent = 'Eso no es una copia completa. Cópiala entera, desde la primera llave { hasta la última }.';
    return;
  }
  $('#dPaste').close();
  await restore(imported);
}

async function restoreBackup(file) {
  let imported;
  try {
    imported = parseBackup(await file.text());
  } catch {
    return toast('Ese archivo no es una copia válida');
  }
  await restore(imported);
}

async function restore(imported) {
  const ok = await confirmDialog('Se añadirán los décimos, boletos, personas, grupos y fotos de la copia que no tengas aquí. Lo que ya tienes no se borra y, si algo está en los dos sitios, se queda lo último que cambiaste. ¿Seguir?');
  if (!ok) return;
  commit((s) => addBackup(s, imported));
  toast('Copia restaurada ✔');
}

/* ---------- automatic copy in the cloud ---------- */

// meta.cloud = { username, scheme, session, key, version, lastSync, pending, signedOut } while it is on.
// The key is a CryptoKey kept in IndexedDB, so the password is never stored.
let cloudFailing = false;
let account = null;

const cloud = createUploader({
  getState: () => state,
  onUploaded: ({ pending }) => {
    cloudFailing = false;
    // An automatic copy counts as a backup: no need to remind about saving one by hand.
    meta = { ...meta, lastBackup: Date.now(), cloud: { ...meta.cloud, lastSync: Date.now(), pending } };
    saveMeta(meta).catch(() => {});
    render();
  },
  onFailed: (error) => {
    if (error.reason === 'signedOut' || error.reason === 'key') {
      cloud.use(null);
      meta = { ...meta, cloud: { ...meta.cloud, signedOut: true } };
      saveMeta(meta).catch(() => {});
    } else {
      cloudFailing = true;
    }
    renderCloud();
  },
});

const cloudOn = () => Boolean(cloudConfigured() && meta.cloud?.username && !meta.cloud.signedOut && meta.cloud.key instanceof CryptoKey);

function keepInCloudMeta(changes) {
  if (!meta.cloud) return undefined;
  meta = { ...meta, cloud: { ...meta.cloud, ...changes } };
  return saveMeta(meta).catch(() => {});
}

/** Starts copying for the stored account (after opening the app, signing up or signing in). */
function connectAccount() {
  account = createAccount(meta.cloud.session, {
    onSession: (session) => keepInCloudMeta({ session }),
    latestSession: async () => (await loadMeta()).cloud?.session,
    getVersion: () => meta.cloud?.version,
    onVersion: (version) => keepInCloudMeta({ version }),
    onRemote: async (raw) => {
      showState(mergeRaw(state, raw));
      await saveNow();
    },
  });
  cloud.use(account, meta.cloud.key);
}

/** Uploads a few seconds after the last change. The pending mark survives closing the app. */
function scheduleCloud() {
  if (!cloud.active) return;
  if (!meta.cloud.pending) {
    meta = { ...meta, cloud: { ...meta.cloud, pending: true } };
    saveMeta(meta).catch(() => {});
  }
  cloud.schedule();
}

const ACCOUNT_TEXT = {
  signUp: {
    title: 'Crea tu usuario',
    intro: 'Con tu usuario y tu contraseña recuperas tus datos en cualquier móvil, aunque se borre el historial. No hace falta email.',
    yes: 'Crear y activar',
    other: 'Ya tengo usuario: entrar',
  },
  signIn: {
    title: 'Entra con tu usuario',
    intro: 'Lo que tengas en la nube se juntará con lo de este móvil y, desde ahora, se guardará solo. Si algo está en los dos sitios, se queda lo último que cambiaste.',
    yes: 'Entrar',
    other: 'No tengo usuario: crear uno',
  },
};

const ACCOUNT_ERRORS = {
  taken: 'Ese usuario ya existe. Elige otro o, si es tuyo, entra con él.',
  wrong: 'Usuario o contraseña incorrectos.',
  offline: 'No hay conexión. Prueba de nuevo cuando la tengas.',
  server: 'No se ha podido conectar con el servidor. Prueba más tarde.',
  signedOut: 'Vuelve a entrar con tu usuario.',
  key: 'Has entrado, pero la copia de la nube no se puede leer con esta contraseña.',
  confirm: 'El servidor pide confirmar un email, y aquí no hay email: hay que desactivar «Confirm email» en Supabase.',
  captcha: 'No se ha podido comprobar que no eres un robot. Revisa la conexión y vuelve a pulsar.',
};

/**
 * Shows or hides the password. Safari on iPhone may refuse to change the type of a password
 * field (for example after offering a strong password), so the field is swapped for a new one
 * of the right type, keeping what was typed.
 */
function showPassword(visible) {
  const old = $('#accPass');
  const field = document.createElement('input');
  field.type = visible ? 'text' : 'password';
  for (const name of ['id', 'autocomplete', 'autocapitalize', 'spellcheck']) {
    if (old.hasAttribute(name)) field.setAttribute(name, old.getAttribute(name));
  }
  field.autocomplete = old.autocomplete;
  field.value = old.value;
  const hadFocus = document.activeElement === old;
  old.replaceWith(field);
  if (hadFocus) field.focus();
  $('#accShow').textContent = visible ? '🙈 Ocultar' : '👁️ Ver';
  $('#accShow').setAttribute('aria-pressed', String(visible));
}

/**
 * The username and password dialog. Resolves when the person is in (true) or gives up (false).
 * @param {'signUp'|'signIn'} startMode
 */
function openAccountDialog(startMode, username = '') {
  const dialog = $('#dAccount');
  let mode = startMode;
  const show = () => {
    const t = ACCOUNT_TEXT[mode];
    $('#accTitle').textContent = t.title;
    $('#accIntro').textContent = t.intro;
    $('#accYes').textContent = t.yes;
    $('#accOther').textContent = t.other;
    $('#accOther').hidden = Boolean(meta.cloud?.username); // signing in again: same user
    $('#accAckRow').hidden = mode !== 'signUp';
    $('#accPass').autocomplete = mode === 'signUp' ? 'new-password' : 'current-password';
    $('#accPassHint').hidden = mode !== 'signUp';
    $('#accErr').textContent = '';
  };
  $('#accUser').value = username;
  $('#accUser').readOnly = Boolean(meta.cloud?.username);
  $('#accPass').value = '';
  showPassword(false);
  $('#accAck').checked = false;
  $('#accYes').disabled = false;
  const captcha = mountCaptcha($('#accCaptcha'), CLOUD.captcha);
  show();

  return new Promise((resolve) => {
    const finish = (result) => {
      $('#accForm').onsubmit = $('#accNo').onclick = $('#accOther').onclick = dialog.oncancel = null;
      dialog.close();
      resolve(result);
    };
    $('#accShow').onclick = () => showPassword($('#accPass').type === 'password');
    $('#accOther').onclick = () => {
      mode = mode === 'signUp' ? 'signIn' : 'signUp';
      show();
    };
    $('#accNo').onclick = () => finish(false);
    dialog.oncancel = (event) => {
      event.preventDefault();
      if (!$('#accYes').disabled) finish(false);
    };
    $('#accForm').onsubmit = async (event) => {
      event.preventDefault();
      const error = (text) => {
        $('#accErr').textContent = text;
        $('#accErr').scrollIntoView({ block: 'nearest' }); // with big text it may be out of sight
      };
      const name = normalizeUsername($('#accUser').value);
      const password = $('#accPass').value;
      if (!name) return error('El usuario debe tener de 3 a 30 letras o números (también valen . - _), sin espacios.');
      if (mode === 'signUp') {
        const weak = weakPassword(password, name);
        if (weak) return error(`Esa contraseña es fácil de adivinar. ${weak}`);
      } else if (password.length < MIN_PASSWORD) return error(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`);
      if (mode === 'signUp' && !$('#accAck').checked) return error('Marca que la has apuntado: si la olvidas, no se puede recuperar.');
      $('#accYes').disabled = true;
      $('#accYes').textContent = 'Un momento…';
      try {
        let asked = false;
        /** A fresh answer of the "not a robot" check: each one works only once. */
        const nextCaptcha = async () => {
          if (asked) captcha.reset();
          asked = true;
          return captcha.token().catch(() => { throw new CloudError('captcha'); });
        };
        await (mode === 'signUp' ? startSignUp(name, password, nextCaptcha) : startSignIn(name, password, nextCaptcha));
        finish(true);
      } catch (e) {
        captcha.reset(); // each answer works only once
        // The server's own words help whoever looks after the Supabase project.
        error((ACCOUNT_ERRORS[e.reason] ?? ACCOUNT_ERRORS.server) + (e.reason === 'server' && e.detail ? ` (${e.detail})` : ''));
        $('#accYes').disabled = false;
        $('#accYes').textContent = ACCOUNT_TEXT[mode].yes;
      }
    };
    dialog.showModal();
    setTimeout(() => (username ? $('#accPass') : $('#accUser')).focus(), 50);
  });
}

async function startSignUp(username, password, nextCaptcha) {
  const { key, login } = await deriveSecrets(username, password);
  const session = await signUp(username, login, CLOUD, await nextCaptcha());
  meta = { ...meta, cloud: { username, scheme: SCHEME, session, key, lastSync: 0, pending: true } };
  await saveMeta(meta).catch(() => {});
  connectAccount();
  await cloud.now();
  renderCloud();
  toast(cloudFailing ? 'Activada: la copia se subirá cuando haya conexión' : 'Copia automática activada ✔');
}

/**
 * Signs in. Accounts from before deriveSecrets still have the password itself in Supabase and
 * their copy under the old key: they get in the old way and are moved to the new one. If the
 * move stops halfway, either key may be the good one, so both are always tried.
 * The cost: a mistyped password is also tried in the old way, so Supabase gets that typo. Once
 * no old accounts are left, the second attempt should go.
 */
async function startSignIn(username, password, nextCaptcha) {
  const { key, login } = await deriveSecrets(username, password);
  let old = false;
  let session;
  try {
    session = await signIn(username, login, CLOUD, await nextCaptcha());
  } catch (error) {
    if (error.reason !== 'wrong') throw error;
    session = await signIn(username, password, CLOUD, await nextCaptcha());
    old = true;
  }
  const visit = createAccount(session);
  const found = await visit.download(key).catch(async (error) => {
    if (error.reason !== 'key') throw error;
    return visit.download(await deriveOldKey(username, password));
  });
  meta = { ...meta, cloud: { username, scheme: old ? SCHEME - 1 : SCHEME, session, key, lastSync: meta.cloud?.lastSync ?? 0, pending: true } };
  await saveMeta(meta).catch(() => {});
  connectAccount();
  if (found) {
    showState(mergeRaw(state, found.data));
    await saveNow();
    await keepInCloudMeta({ version: found.version });
  }
  await cloud.now(); // from here on the copy is under the new key
  if (old && !cloudFailing && cloudOn()) {
    // If it cannot be done now, Mi cuenta offers it again.
    await account.changePassword(login, password).then(() => keepInCloudMeta({ scheme: SCHEME }), () => {});
  }
  renderCloud();
  const tickets = Object.keys(state.tickets).length;
  toast(found ? `Todo junto y al día: ${tickets} ${plural(tickets, 'boleto')} ✔` : 'Has entrado. Tus datos se guardarán solos ✔');
}

async function signOutHere() {
  const ok = await confirmDialog(
    'Este móvil dejará de guardar en la nube. Tus datos siguen aquí y la copia de la nube no se borra: puedes volver a entrar cuando quieras. ¿Salir?',
    { confirmLabel: 'Salir' },
  );
  if (!ok) return;
  if (meta.cloud?.pending && cloud.active) await cloud.now(); // the last changes first
  await account?.signOut();
  cloud.use(null);
  account = null;
  cloudFailing = false;
  meta = { ...meta, cloud: null };
  saveMeta(meta).catch(() => {});
  renderCloud();
  toast('Has salido. Tus datos siguen en este móvil');
}

async function deleteAccount() {
  const ok = await confirmDialog(
    `Se borrará tu copia de la nube y el usuario «${meta.cloud.username}». Los datos de este móvil no cambian. ¿Borrar?`,
    { confirmLabel: 'Borrar', danger: true },
  );
  if (!ok) return;
  try {
    await account.deleteAll();
  } catch (e) {
    return toast(e.reason === 'offline' ? 'No hay conexión: prueba más tarde' : 'No se ha podido borrar: prueba más tarde');
  }
  cloud.use(null);
  account = null;
  cloudFailing = false;
  meta = { ...meta, cloud: null };
  saveMeta(meta).catch(() => {});
  renderCloud();
  toast('Copia y usuario borrados');
}

/* ---------- event wiring ---------- */

function showSection(name) {
  $$('nav button').forEach((b) => b.classList.toggle('on', b.dataset.section === name));
  $$('main section').forEach((s) => s.classList.toggle('on', s.id === `s-${name}`));
  $('#fab').hidden = name !== 'tickets';
  scrollTo(0, 0);
}

/**
 * Until someone has an account, every time they open the app (or come back to it after a
 * while) it asks them to make one, so their data is not only on the phone. Whoever signed
 * out on this phone is asked to sign in again instead. "Ahora no" just closes it.
 */
const INVITE_AGAIN_AFTER = 60 * 60 * 1000; // back to the app after an hour away counts as using it again
let hiddenSince = 0;

function needsInvite() {
  return cloudConfigured() && !cloudOn() && !document.querySelector('dialog[open]');
}

/* ---------- moving to the new address ---------- */

const hasData = () => Object.keys(state.tickets).length > 0 || Object.keys(state.people).length > 0;

function renderMove() {
  $('#moveBanner').hidden = !moveAnnounced() || !hasData();
  $('#moveBannerTxt').textContent = meta.movedAt
    ? `✔ Ya te has llevado tus datos. Usa la nueva dirección: ${NEW_HOST}`
    : '📦 La app cambia de dirección. Llévate tus datos a la nueva.';
  $('#moveBannerBtn').textContent = meta.movedAt ? 'Abrir' : 'Ver cómo';
}

const openNewAddress = () => window.open(`https://${NEW_HOST}/`, '_blank');

/** An address that, if it must, breaks after a dot or a dash ("my-lottery-|tracker.|vercel.app"), never mid-word. */
const hostWithBreaks = (host) => escapeHtml(host).replace(/([.-])/g, '$1<wbr>');

/** Old address: explains the move and does it. People with a user just sign in there. */
function showMove() {
  const dialog = $('#dMove');
  const user = meta.cloud?.username;
  const homeScreenIphone = navigator.standalone === true; // its data may not reach Safari
  const locked = Boolean(meta.movedAt);
  const signedIn = cloudOn();
  $('#moveHost').innerHTML = hostWithBreaks(NEW_HOST);
  $('#moveDone').hidden = true;
  $('#moveOther').hidden = false;
  $('#moveIntro').hidden = locked;
  $('#moveSteps').hidden = !locked;
  $('#moveNo').hidden = locked;
  $('#moveTitle').textContent = locked ? 'Esta dirección ya no se usa' : 'La app cambia de dirección';
  if (locked) {
    // After the move the old address can no longer be used: two copies would drift apart.
    // Opening it means the home screen icon still points here.
    $('#moveText').innerHTML = `Tus datos ya están en <b class="move-host">${hostWithBreaks(NEW_HOST)}</b>. Para que no haya dos versiones distintas, aquí ya no se puede apuntar nada. Así se cambia el icono:`;
    $('#moveYes').textContent = 'Abrir la nueva dirección';
    $('#moveOther').textContent = 'Volver a pasar mis datos (si allí faltara algo)';
  } else if (user && !signedIn) {
    $('#moveText').innerHTML = `Tienes el usuario <b>«${escapeHtml(user)}»</b>, pero en este móvil has cerrado la sesión. Entra otra vez aquí para que tus datos se guarden, y luego entra con él en la nueva dirección.`;
    $('#moveYes').textContent = 'Entrar';
    $('#moveOther').textContent = 'Pasarlos sin usuario';
  } else if (user) {
    $('#moveText').innerHTML = `Tienes el usuario <b>«${escapeHtml(user)}»</b>: abre la nueva dirección, pulsa <b>Ya tengo usuario: entrar</b> y tus datos llegan solos.`;
    $('#moveYes').textContent = 'Abrir la nueva dirección';
    $('#moveOther').textContent = 'Pasarlos sin usuario';
  } else if (homeScreenIphone) {
    $('#moveText').innerHTML = 'En el iPhone, con la app en la pantalla de inicio, lo más seguro es <b>crear un usuario</b> aquí. Luego abres la nueva dirección, entras con él y tus datos llegan solos.';
    $('#moveYes').textContent = 'Crear usuario';
    $('#moveOther').textContent = 'Probar a pasarlos directamente';
  } else {
    $('#moveText').innerHTML = 'Pulsa <b>Llevar mis datos</b>: se abre la nueva dirección y te los pasa directamente, sin pasar por la nube. Después, añade la nueva a la pantalla de inicio.';
    $('#moveYes').textContent = 'Llevar mis datos';
    $('#moveOther').textContent = 'Prefiero crear un usuario';
  }
  const direct = () => {
    $('#moveDone').hidden = false;
    $('#moveDone').textContent = 'Abriendo la nueva dirección… Acepta allí para añadir tus datos.';
    sendData(() => state, {
      onDone: ({ tickets }) => {
        lockOldAddress();
        $('#moveDone').hidden = false;
        $('#moveDone').textContent = `✔ Hecho: ${tickets} ${plural(tickets, 'boleto')} en la nueva dirección.`;
        toast('Datos llevados a la nueva dirección ✔', undefined, 'prize');
      },
      onCancel: () => {
        $('#moveDone').textContent = 'No se ha pasado nada: lo has cancelado en la nueva dirección.';
      },
      onNoAnswer: () => {
        $('#moveDone').textContent = 'La nueva dirección no ha contestado. Crea un usuario aquí y luego entra con él en la nueva: es lo más seguro.';
        $('#moveOther').textContent = 'Crear usuario';
        $('#moveOther').onclick = account('signUp');
      },
    });
  };
  const account = (mode) => () => {
    dialog.close();
    openAccountDialog(mode, user ?? '');
  };
  // With a user the data travels through the cloud copy: once it is up to date there,
  // opening the new address is the move, and this one is locked.
  const viaAccount = async () => {
    openNewAddress();
    if (cloud.active) await cloud.now();
    if (cloudFailing) {
      $('#moveDone').hidden = false;
      $('#moveDone').textContent = 'No se ha podido subir lo último a la nube. Vuelve a intentarlo con conexión antes de entrar en la nueva.';
      return;
    }
    lockOldAddress();
  };
  const primary = locked ? openNewAddress : user && !signedIn ? account('signIn') : user ? viaAccount : homeScreenIphone ? account('signUp') : direct;
  const other = locked || user || homeScreenIphone ? direct : account('signUp');
  $('#moveYes').onclick = primary;
  $('#moveOther').onclick = other;
  $('#moveNo').textContent = 'Ahora no';
  $('#moveNo').onclick = () => dialog.close();
  // Locked: no way to close it, not even with the back gesture or Escape.
  dialog.oncancel = (event) => locked && event.preventDefault();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

/** The move is done: from now on the old address only points to the new one. */
function lockOldAddress() {
  meta = { ...meta, movedAt: Date.now() };
  saveMeta(meta).catch(() => {});
  renderMove();
  showMove();
}

/**
 * New address, after a move: until it is opened from its own home screen icon, remind to add
 * it there and to delete the old icon. Opened as the installed app means that is done.
 */
onInstallChange((possible) => {
  $('#homeInstall').hidden = !possible;
  $('#homeOneTap').hidden = !possible;
  $('#homeOk').className = possible ? 'btn sec' : 'btn';
});
onInstalled(() => {
  meta = { ...meta, homePending: false }; // the new address is on the home screen now
  saveMeta(meta).catch(() => {});
});

function showHomeReminder() {
  if (installed() && meta.homePending) {
    meta = { ...meta, homePending: false };
    saveMeta(meta).catch(() => {});
  }
  if (!meta.homePending) return false;
  const dialog = $('#dHome');
  $('#homeOk').onclick = () => dialog.close();
  // Android and computers can add it with one tap; iPhone only with Safari's Share button.
  $('#homeInstall').onclick = async () => {
    if (await install()) toast('Añadida ✔ Ahora borra el icono antiguo', undefined, 'prize');
  };
  dialog.showModal();
  dialog.scrollTop = 0;
  return true;
}

/** New address, opened by the old one: asks, adds what arrives and saves it before answering. */
function receiveMove() {
  receiveData(async (imported) => {
    const tickets = Object.keys(imported.tickets).length;
    const people = Object.keys(imported.people).filter((id) => id !== ME).length;
    const ok = await confirmDialog(
      `Han llegado ${tickets} ${plural(tickets, 'boleto')} y ${people} ${plural(people, 'persona')} de la dirección antigua. Se añadirán a lo que tengas aquí: no se borra nada y, si algo ya estaba, se queda lo último que cambiaste. ¿Añadirlos?`,
    );
    if (!ok) return null;
    commit((s) => addBackup(s, imported));
    await saveNow(); // on disk before the old address is told it is done
    meta = { ...meta, tourSeen: true };
    await saveMeta(meta).catch(() => {});
    toast('Tus datos ya están aquí ✔', undefined, 'prize');
    meta = { ...meta, homePending: !installed() };
    await saveMeta(meta).catch(() => {});
    showHomeReminder();
    return { tickets, people };
  });
}

function showInvite() {
  // On the old address the move comes first: it also offers to create a user.
  if (moveAnnounced() && hasData()) return showMove();
  if (!needsInvite()) return;
  const known = meta.cloud?.username;
  $('#invTitle').textContent = known ? 'Vuelve a entrar en tu usuario' : 'Guarda tus loterías en la nube';
  $('#invText').textContent = known
    ? `En este móvil has cerrado la sesión de «${known}», así que lo que cambies no se está guardando en la nube.`
    : 'Si pierdes el móvil, se rompe o borras la app, tus décimos, tu gente y tus fotos se pierden. Con un usuario y una contraseña se guarda todo solo y cifrado: solo tú lo puedes ver.';
  $('#invYes').textContent = known ? 'Entrar' : 'Crear usuario';
  $('#invOther').hidden = Boolean(known);
  const dialog = $('#dInvite');
  const go = (mode) => {
    dialog.close();
    openAccountDialog(mode, known ?? '');
  };
  $('#invYes').onclick = () => go(known ? 'signIn' : 'signUp');
  $('#invOther').onclick = () => go('signIn');
  $('#invNo').onclick = () => dialog.close();
  dialog.showModal();
  dialog.scrollTop = 0;
  $('#invYes').focus({ preventScroll: true });
}

/** The welcome tour shows only once. What is new stays unread behind the bell, also for new people. */
function markTourSeen() {
  meta = { ...meta, tourSeen: true };
  saveMeta(meta).catch(() => {});
}
const tour = createTour({
  onFinish: () => {
    markTourSeen();
    news.refresh();
  },
  onAction: (action) => action === 'cloud' && openAccountDialog('signUp'),
  canDo: (action) => action !== 'cloud' || !meta.cloud?.username,
});
/** What is new, behind the bell: a dot when there is something not seen, never a popup. */
const news = createNews({
  getSeen: () => meta.newsSeen ?? 0,
  onSeen: () => {
    meta = { ...meta, newsSeen: NEWS_VERSION };
    saveMeta(meta).catch(() => {});
  },
  onAction: (action) => action === 'cloud' && openAccountDialog('signUp'),
  canDo: (action) => action !== 'cloud' || !meta.cloud?.username,
});

function bindEvents() {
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
    if (d.view) openTicketDetail(d.view);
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

  let raw;
  try {
    await initStorage();
    raw = await loadRawState();
    meta = await loadMeta();
    state = migrateState(raw);
  } catch {
    return showCannotRead();
  }
  // Events are bound only after loading, so nothing can be saved over data not yet read.
  bindEvents();
  render();
  if (raw) scheduleSave(); // rewrites data from older versions in the current format

  followOtherTabs();
  document.documentElement.classList.toggle('cloud', cloudConfigured());
  if (cloudOn()) {
    connectAccount();
    if (meta.cloud.pending) cloud.schedule(); // a change that had not been uploaded yet
    else cloud.pull(); // what other phones have changed
  }
  renderCloud();

  // The welcome tour shows once to new people (and again from Ayuda). What is new does
  // not pop up: the bell shows a dot.
  news.refresh();
  renderMove();
  if (arrivingMove()) receiveMove();
  else if (onOldAddress() && meta.movedAt) showMove(); // locked: only points to the new address
  else if (showHomeReminder()) {
    // the new address in the browser: the icon has not been changed yet
  } else if (!meta.tourSeen) tour.open();
  else showInvite();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenSince = Date.now();
    else cloud.pull();
    if (!document.hidden && hiddenSince && Date.now() - hiddenSince >= INVITE_AGAIN_AFTER) showInvite();
  });

  durable = await requestPersistentStorage();
  updateStatus();

  if ('serviceWorker' in navigator && isSecureContext) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

start();
