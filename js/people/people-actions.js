/** What can be done with people, groups and balances. The dialogs are in people-tools.js. */
import { pickColour } from '../core/model.js';
import { settleWith, settleTicket } from '../core/calculations.js';
import { $, newId, sameName, plural } from '../shared/utils.js';
import { state, commit } from '../core/store.js';
import { toast, undo, confirmDialog, promptDialog } from '../shared/dialogs.js';
import { askPeople, editGroup } from './people-tools.js';
import { compressAvatar } from '../shared/photos.js';
import { personName, ticketList } from '../shared/views.js';
import { balanceMessage } from './money-views.js';

/**
 * Adds people by name and returns their ids, in the same order. Someone whose name is
 * already there (without minding capitals or accents) is not added twice: their id is used.
 */
export function addPeople(names) {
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
    const before = groupId ? [] : (s.groups[id]?.members ?? []);
    s.groups[id] = {
      name,
      members: [...new Set([...before, ...members])],
      createdAt: s.groups[id]?.createdAt ?? Date.now(),
    };
  });
}

/** The "add people" dialog, from Personas, the ticket form or the assistant. Returns the ids chosen. */
export async function askAndAddPeople() {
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
    ]
      .filter(Boolean)
      .join(' · '),
  );
  return ids;
}

async function deleteGroup(groupId) {
  const name = state.groups[groupId].name;
  if (
    !(await confirmDialog(`¿Borrar el grupo «${name}»? Las personas no se borran.`, {
      confirmLabel: 'Borrar',
      danger: true,
    }))
  )
    return;
  const group = state.groups[groupId];
  commit((s) => delete s.groups[groupId]);
  toast(
    'Grupo borrado',
    undo(() =>
      commit((s) => {
        s.groups[groupId] = group;
      }),
    ),
  );
}

export async function openGroup(groupId = null) {
  const result = await editGroup(state, groupId);
  if (!result || (groupId && !state.groups[groupId])) return;
  if (result === 'delete') return deleteGroup(groupId);
  saveGroup(groupId, result);
  toast('Grupo guardado 👥');
}

export async function renamePerson(id) {
  const name = await promptDialog('Nuevo nombre', state.people[id].name);
  if (name && state.people[id])
    commit((s) => {
      s.people[id] = { ...s.people[id], name };
    });
}

/** Asks for a photo from the camera or gallery and uses it as the person's avatar. */
let avatarFor = null;
export function pickAvatar(id) {
  avatarFor = id;
  $('#avIn').value = '';
  $('#avIn').click();
}

export async function setAvatar(file) {
  const id = avatarFor;
  if (!file || !state.people[id]) return;
  try {
    const photo = await compressAvatar(file);
    commit((s) => {
      s.people[id] = { ...s.people[id], photo };
    });
  } catch {
    toast('No se ha podido leer la foto');
  }
}

export async function removeAvatar(id) {
  if (!(await confirmDialog(`¿Quitar la foto de ${personName(state, id)}?`))) return;
  commit((s) => {
    const { photo, ...person } = s.people[id];
    s.people[id] = person;
  });
}

export async function deletePerson(id) {
  const name = personName(state, id);
  const isUsed = ticketList(state).some((t) => t.paidBy === id || t.shares.some((s) => s.personId === id));
  const message = isUsed
    ? `${name} aparece en algún décimo o boleto. Si la borras, saldrá como "(borrada)". ¿Borrar igualmente?`
    : `¿Borrar a ${name}?`;
  if (await confirmDialog(message, { confirmLabel: 'Borrar', danger: true })) {
    const person = state.people[id];
    const inGroups = Object.entries(state.groups)
      .filter(([, g]) => g.members.includes(id))
      .map(([groupId]) => groupId);
    commit((s) => {
      delete s.people[id];
      for (const groupId of inGroups) {
        const group = s.groups[groupId];
        s.groups[groupId] = { ...group, members: group.members.filter((m) => m !== id) };
      }
    });
    toast(
      `Has borrado a ${name}`,
      undo(() =>
        commit((s) => {
          s.people[id] = person;
          for (const groupId of inGroups) {
            const group = s.groups[groupId];
            if (group && !group.members.includes(id)) s.groups[groupId] = { ...group, members: [...group.members, id] };
          }
        }),
      ),
    );
  }
}

export async function settle(personId) {
  if (!(await confirmDialog(`¿Marcar como saldadas todas las cuentas con ${personName(state, personId)}?`))) return;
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
  toast(
    message,
    undo(() =>
      commit((s) => {
        for (const [id, ticket] of Object.entries(before)) if (s.tickets[id]) s.tickets[id] = ticket;
      }),
    ),
  );
}

/** Everything with someone settled: from the button (after asking) or by swiping. */
export const settleNow = (personId) =>
  updateTickets((ticket) => settleWith(ticket, personId), `Cuentas con ${personName(state, personId)} saldadas ✔`);

/** One ticket paid, by swiping it in the list. */
export const payTicket = (ticketId) =>
  updateTickets((ticket, id) => (id === ticketId ? settleTicket(ticket) : null), 'Marcado como pagado ✔');

/**
 * Sends someone what they owe (or are owed): the phone's share menu, where WhatsApp is,
 * or the clipboard where there is no share menu.
 */
export async function sendBalanceMessage(personId) {
  const text = balanceMessage(state, personId);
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
