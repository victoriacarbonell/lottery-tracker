/**
 * HTML builders for people and groups, and the pieces every screen uses. The other screens
 * are in ticket-views.js, money-views.js and account-views.js. All of them read the state and
 * return strings; every user-provided value goes through escapeHtml.
 */
import { ME, ME_COLOUR } from '../core/model.js';
import { escapeHtml as esc, plural } from './utils.js';

export const personName = (state, id) => (id === ME ? 'Yo' : state.people[id]?.name || '(borrada)');

/** A person's photo in a circle, or a coloured circle with 👤 if they have none. */
export function avatar(state, id, extraClass = '') {
  const photo = id === ME ? '' : state.people[id]?.photo;
  if (photo) return `<span class="av ${extraClass}"><img src="${esc(photo)}" alt=""></span>`;
  const colour = id === ME ? ME_COLOUR : (state.people[id]?.colour ?? '');
  return `<span class="av ${extraClass}" ${colour ? `style="--av:${esc(colour)}"` : ''} aria-hidden="true">👤</span>`;
}

/** The things of one kind as a list, each one with its id. */
const listOf = (items) => Object.entries(items ?? {}).map(([id, item]) => ({ id, ...item }));
const byName = (a, b) => a.name.localeCompare(b.name, 'es');

export const ticketList = (state) => listOf(state.tickets).sort((a, b) => b.createdAt - a.createdAt);
export const peopleList = (state) => listOf(state.people).sort(byName);
const groupList = (state) => listOf(state.groups).sort(byName);

/** The owner first, and then everyone else by name. */
const sortPeople = (state, ids) => [
  ...ids.filter((id) => id === ME),
  ...ids.filter((id) => id !== ME).sort((a, b) => personName(state, a).localeCompare(personName(state, b), 'es')),
];

/** One row with a checkbox per person, to choose people (groups, the new-ticket assistant). */
export function pickRows(state, ids, checked, { sortByName = false } = {}) {
  return (sortByName ? sortPeople(state, ids) : ids)
    .map(
      (id) => `
      <label class="pick-row">
        <input type="checkbox" value="${esc(id)}" ${checked.has(id) ? 'checked' : ''}>
        ${avatar(state, id)}<span>${esc(personName(state, id))}</span>
      </label>`,
    )
    .join('');
}

/** Buttons to tick everyone, or a whole group, at once. */
export function groupChips(state) {
  return [
    '<button type="button" class="btn sec sm" data-group="*">✔ Marcar a todos</button>',
    ...groupList(state)
      .filter((g) => g.members.length)
      .map((g) => `<button type="button" class="btn sec sm" data-group="${esc(g.id)}">👥 ${esc(g.name)}</button>`),
  ].join('');
}

export const photosOf = (state, ticketId) =>
  Object.entries(state.photos).filter(([, photo]) => photo.ticketId === ticketId);

/** Wraps a card so it can be swiped to the left; the label shows behind it. */
export const swipeable = (card, label, data) =>
  `<div class="swipe" data-swipe-label="${esc(label)}" ${data}>${card}</div>`;

export function peopleView(state) {
  const people = peopleList(state);
  if (!people.length) return '<div class="empty">Todavía no hay nadie. Añade a tu familia, amigos o compañeros.</div>';
  const tickets = ticketList(state);
  return people
    .map((p) => {
      const count = tickets.filter((t) => t.paidBy === p.id || t.shares.some((s) => s.personId === p.id)).length;
      return `
        <div class="person">
          <div class="top">
            <button class="avbtn" data-avatar="${esc(p.id)}" aria-label="${p.photo ? 'Cambiar' : 'Añadir'} foto de ${esc(p.name)}">
              ${avatar(state, p.id, 'lg')}<span class="cam" aria-hidden="true">📷</span>
            </button>
            <h3>${esc(p.name)}</h3><span class="muted">${count} ${plural(count, 'boleto')}</span>
          </div>
          <div class="acts">
            <button class="btn sec sm" data-rename="${esc(p.id)}">Cambiar nombre</button>
            ${p.photo ? `<button class="btn sec sm" data-remove-avatar="${esc(p.id)}">Quitar foto</button>` : ''}
            <button class="btn danger sm" data-delete-person="${esc(p.id)}">Borrar</button>
          </div>
        </div>`;
    })
    .join('');
}

export function groupsView(state) {
  const groups = groupList(state);
  if (!groups.length) {
    return '<p class="hint">Guarda grupos como «Familia» o «Los del trabajo» para marcarlos de un toque al apuntar un décimo o un boleto.</p>';
  }
  return groups
    .map(
      (g) => `
      <div class="group">
        <div class="group-top">
          <h3>👥 ${esc(g.name)}</h3>
          <button class="btn sec sm" data-edit-group="${esc(g.id)}">Editar</button>
        </div>
        <div class="group-members">${g.members.map((id) => `<span class="member">${avatar(state, id)}${esc(personName(state, id))}</span>`).join('')}</div>
      </div>`,
    )
    .join('');
}
