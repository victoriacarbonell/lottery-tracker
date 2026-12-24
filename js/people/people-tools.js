/**
 * Dialogs to add several people at once and to create or edit groups ("Familia",
 * "Los del pueblo"…). They only collect what the user wants; people-actions.js changes the state.
 */
import { $, $$, parseNames } from '../shared/utils.js';
import { pickRows } from '../shared/views.js';
import { openDialog } from '../shared/dialogs.js';

/**
 * Asks for one or more names, one per line or pasted from a list, and optionally a
 * group to keep them in.
 * @returns {Promise<{ names: string[], groupName: string } | null>} null if cancelled.
 */
export function askPeople() {
  const names = $('#bpNames');
  const groupOn = $('#bpGroupOn');
  const groupName = $('#bpGroup');
  names.value = '';
  groupOn.checked = false;
  groupName.value = '';
  groupName.hidden = true;

  const update = () => {
    const count = parseNames(names.value).length;
    $('#bpCount').textContent = count ? `${count} ${count === 1 ? 'persona' : 'personas'}` : '';
    $('#bpYes').textContent = count > 1 ? `Añadir ${count}` : 'Añadir';
    groupName.hidden = !groupOn.checked;
  };
  names.oninput = update;
  groupOn.onchange = () => {
    update();
    if (groupOn.checked) groupName.focus();
  };
  update();

  const answer = openDialog($('#dPeople'), {
    '#bpYes': () => {
      const list = parseNames(names.value);
      if (list.length) return { names: list, groupName: groupOn.checked ? groupName.value.trim() : '' };
      names.focus();
      return undefined;
    },
    '#bpNo': () => null,
  });
  names.focus();
  return answer;
}

/** The group as typed, or undefined after saying what is missing. */
function readGroup() {
  const name = $('#gName').value.trim();
  const members = $$('#gList input:checked').map((input) => input.value);
  if (name && members.length) return { name, members };
  $('#gErr').textContent = name ? 'Marca al menos a una persona.' : 'Ponle un nombre al grupo.';
  if (!name) $('#gName').focus();
  return undefined;
}

/**
 * Creates or edits a group.
 * @param {object} state
 * @param {string|null} groupId  null for a new group.
 * @returns {Promise<{ name: string, members: string[] } | 'delete' | null>}
 */
export function editGroup(state, groupId = null) {
  const group = groupId ? state.groups[groupId] : null;
  const people = Object.keys(state.people);
  $('#gTitle').textContent = group ? 'Editar grupo' : 'Nuevo grupo';
  $('#gName').value = group?.name ?? '';
  $('#gDel').hidden = !group;
  $('#gList').innerHTML = people.length
    ? pickRows(state, people, new Set(group?.members ?? []), { sortByName: true })
    : '<p class="hint">Todavía no hay nadie. Añade primero a las personas en <i>Personas</i>.</p>';
  $('#gErr').textContent = '';

  return openDialog($('#dGroup'), { '#gYes': readGroup, '#gNo': () => null, '#gDel': () => 'delete' });
}
