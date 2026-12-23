/** A ticket's own dialog: its details, whether it won, copying it, the calendar and its photos. */
import { PRIZES } from './model.js';
import { roundCents } from './calculations.js';
import { $, $$, formatEuro, escapeHtml } from './utils.js';
import { NACIONAL_DRAWS, ticketTitle, drawName, betCount, drawAfter, formatDrawDate, dateStamp } from './games.js';
import { state, commit } from './store.js';
import { toast } from './dialogs.js';
import { drawEvent, eventFileName } from './calendar.js';
import * as views from './views.js';

/** @param {{ openForm: (id: string|null, preset?: object) => void }} deps  Opens the ticket form. */
export function createTicketDetail({ openForm }) {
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
      return openForm(null, {
        ticket: { ...base, number: '' },
        title: 'Copia del décimo',
        hint: 'Es una copia: cambia lo que sea distinto (el número, quién lo juega…) y guárdala.',
      });
    }
    // The draw after the copied one, or the next one from today if that was long ago.
    const after = drawAfter(rest.game, rest.draw, rest.drawDate);
    const drawDate = after >= dateStamp() ? after : drawAfter(rest.game, rest.draw, dateStamp(Date.now() - 86_400_000));
    openForm(null, {
      ticket: { ...base, number, drawDate },
      title: 'Copia para otro sorteo',
      hint: `Es una copia con los mismos números y la misma gente para el ${formatDrawDate(drawDate)}. Cambia lo que sea distinto y guárdala.`,
    });
  }

  let openTicketId = null;
  function open(id) {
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
      openForm(id);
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

  return {
    open,
    /** The ticket on screen may have been deleted on another phone or tab. */
    closeIfGone() {
      if ($('#dView').open && !state.tickets[openTicketId]) $('#dView').close();
    },
  };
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

export function openPhoto(src) {
  $('#lb img').src = src;
  $('#lb').showModal();
}
