/** A ticket's own dialog: its details, whether it won, copying it, the calendar and its photos. */
import { PRIZES } from '../core/model.js';
import { roundCents } from '../core/calculations.js';
import { $, $$, formatEuro, escapeHtml } from '../shared/utils.js';
import {
  NACIONAL_DRAWS,
  ticketTitle,
  drawName,
  betCount,
  drawAfter,
  formatDrawDate,
  dateStamp,
} from '../core/games.js';
import { state, commit } from '../core/store.js';
import { toast } from '../shared/dialogs.js';
import { drawEvent, eventFileName } from './calendar.js';
import { personName } from '../shared/views.js';
import { ticketDetail } from './ticket-views.js';
/** @import { Ticket } from '../core/model.js' */

/**
 * What the form starts with to copy a ticket. For Navidad and El Niño it is another décimo of
 * the same draw (one per child, say), so the number is left blank. Anything else is usually
 * the same play again, so it keeps the numbers and moves to the following draw.
 * @param {Ticket} ticket
 */
function copyOf({ prize, createdAt, updatedAt, shares, ...ticket }) {
  const copy = {
    ...ticket,
    prize: 0,
    prizeBets: 1,
    prizeChecked: false,
    shares: shares.map((s) => ({ ...s, paid: false })),
  };
  if (NACIONAL_DRAWS[ticket.draw]?.month) {
    return {
      ticket: { ...copy, number: '' },
      title: 'Copia del décimo',
      hint: 'Es una copia: cambia lo que sea distinto (el número, quién lo juega…) y guárdala.',
    };
  }
  const drawDate = followingDraw(ticket);
  return {
    ticket: { ...copy, drawDate },
    title: 'Copia para otro sorteo',
    hint: `Es una copia con los mismos números y la misma gente para el ${formatDrawDate(drawDate)}. Cambia lo que sea distinto y guárdala.`,
  };
}

/** The draw after the ticket's, or the next one from today if that was long ago. */
function followingDraw({ game, draw, drawDate }) {
  const after = drawAfter(game, draw, drawDate);
  return after >= dateStamp() ? after : drawAfter(game, draw, dateStamp(Date.now() - 86_400_000));
}

export class TicketDetail {
  #openForm;
  #id = '';

  /** @param {{ openForm: (id: string|null, preset?: object) => void }} deps  Opens the ticket form. */
  constructor({ openForm }) {
    this.#openForm = openForm;
    $('#vBody').addEventListener('click', (event) => this.#pressed(event.target.closest('button')));
    $('#vBody').addEventListener('input', ({ target }) => {
      if (target.id === 'vPrizeBets') target.value = target.value.replace(/\D/g, '').slice(0, 3);
    });
  }

  open(id) {
    if (!state.tickets[id]) return;
    this.#id = id;
    this.#render();
    $('#dView').showModal();
  }

  /** The ticket on screen may have been deleted on another phone or tab. */
  closeIfGone() {
    if ($('#dView').open && !this.#ticket) $('#dView').close();
  }

  get #ticket() {
    return state.tickets[this.#id];
  }

  #render(askPrize = false) {
    $('#vTitle').textContent = ticketTitle(this.#ticket);
    $('#vBody').innerHTML = ticketDetail(state, this.#id, { askPrize });
  }

  /** What each button of the detail does. The photos open from app.js, like in the rest of the app. */
  #actions = {
    vEdit: () => this.#leaveFor(this.#id),
    vCopy: () => this.#leaveFor(null, copyOf(this.#ticket)),
    vCal: () => addToCalendar(this.#id),
    vPrizeChange: () => {
      this.#render(true);
      $('#vPrize').value = this.#ticket.prize || '';
      $('#vPrize').focus();
    },
    vPrizeSave: () => this.#savePrize(),
    vPrizeNone: () => this.#answer(0),
  };

  #pressed(button) {
    if (button?.dataset.pick) this.#pickPrize(button);
    else this.#actions[button?.id]?.();
  }

  #leaveFor(id, preset) {
    $('#dView').close();
    this.#openForm(id, preset);
  }

  /** Navidad's prize buttons add up into the amount, and each one explains itself. */
  #pickPrize(button) {
    button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
    const { label, amount, text } = PRIZES.filter((p) => p.id === button.dataset.pick)[0];
    $('#vPrizeWhy').innerHTML = `<b>${escapeHtml(label)}</b> (${formatEuro(amount)} el décimo): ${escapeHtml(text)}`;
    const chosen = $$('#vBody [data-pick][aria-pressed=true]').map((b) => b.dataset.pick);
    $('#vPrize').value = PRIZES.filter((p) => chosen.includes(p.id)).reduce((sum, p) => sum + p.amount, 0) || '';
  }

  #savePrize() {
    const prize = roundCents($('#vPrize').value);
    if (prize > 0) this.#answer(prize);
    else toast('Pon cuánto ha tocado, o pulsa «No ha tocado»');
  }

  /** @param {number} prize  0: it did not win. */
  #answer(prize) {
    const ticket = this.#ticket;
    const typed = Math.max(1, Math.round(Number($('#vPrizeBets')?.value) || 1));
    const prizeBets = prize ? Math.min(typed, betCount(ticket.game, ticket.bets)) : 1;
    commit((s) => {
      s.tickets[this.#id] = { ...ticket, prize, prizeChecked: true, prizeBets };
    });
    this.#render();
    toast(prize ? '¡Enhorabuena! 🎉' : 'Apuntado: sin premio', undefined, prize ? 'prize' : 'tap');
  }
}

/**
 * Hands the phone an .ics file with the draw. On iPhone and iPad, opening it shows
 * "Añadir al calendario"; elsewhere it downloads, and opening the file adds it.
 */
function addToCalendar(id) {
  const ticket = state.tickets[id];
  const title = `🍀 ${ticketTitle(ticket)}`;
  const people = ticket.shares.map((s) => personName(state, s.personId));
  const details = [
    ticket.number ? `Número: ${ticket.number}` : '',
    ticket.name ? drawName(ticket) : '',
    people.length ? `Lo juegan: ${people.join(', ')}` : '',
    ticket.place ? `Comprado en: ${ticket.place}` : '',
  ].filter(Boolean);
  const ics = drawEvent({ id, date: ticket.drawDate, title, details, url: location.origin });
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (apple) location.assign(url);
  else {
    const link = Object.assign(document.createElement('a'), {
      href: url,
      download: eventFileName(ticketTitle(ticket), ticket.drawDate),
    });
    document.body.append(link);
    link.click();
    link.remove();
    toast('Abre el archivo descargado para añadirlo a tu calendario 📅');
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function openPhoto(src) {
  $('#lb img').src = src;
  $('#lb').showModal();
}
