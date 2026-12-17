/**
 * Dialogs to add several people at once and to create or edit groups ("Familia",
 * "Los del pueblo"…). They only collect what the user wants; app.js changes the state.
 */
import { $, $$, parseNames } from './utils.js';
import { pickRows } from './views.js';

/**
 * Asks for one or more names, one per line or pasted from a list, and optionally a
 * group to keep them in.
 * @returns {Promise<{ names: string[], groupName: string } | null>} null if cancelled.
 */
export function askPeople() {
  const dialog = $('#dPeople');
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

  return new Promise((resolve) => {
    const finish = (result) => {
      $('#bpYes').onclick = $('#bpNo').onclick = dialog.oncancel = null;
      dialog.close();
      resolve(result);
    };
    $('#bpYes').onclick = () => {
      const list = parseNames(names.value);
      if (!list.length) return names.focus();
      finish({ names: list, groupName: groupOn.checked ? groupName.value.trim() : '' });
    };
    $('#bpNo').onclick = () => finish(null);
    dialog.oncancel = (event) => {
      event.preventDefault();
      finish(null);
    };
    dialog.showModal();
    setTimeout(() => names.focus(), 50);
  });
}

/**
 * Creates or edits a group.
 * @param {object} state
 * @param {string|null} groupId  null for a new group.
 * @returns {Promise<{ name: string, members: string[] } | 'delete' | null>}
 */
export function editGroup(state, groupId = null) {
  const dialog = $('#dGroup');
  const group = groupId ? state.groups[groupId] : null;
  const people = Object.keys(state.people);
  $('#gTitle').textContent = group ? 'Editar grupo' : 'Nuevo grupo';
  $('#gName').value = group?.name ?? '';
  $('#gDel').hidden = !group;
  $('#gList').innerHTML = people.length
    ? pickRows(state, people, new Set(group?.members ?? []), { sortByName: true })
    : '<p class="hint">Todavía no hay nadie. Añade primero a las personas en <i>Personas</i>.</p>';
  $('#gErr').textContent = '';

  return new Promise((resolve) => {
    const finish = (result) => {
      $('#gYes').onclick = $('#gNo').onclick = $('#gDel').onclick = dialog.oncancel = null;
      dialog.close();
      resolve(result);
    };
    $('#gYes').onclick = () => {
      const name = $('#gName').value.trim();
      const members = $$('#gList input:checked').map((input) => input.value);
      if (!name) {
        $('#gErr').textContent = 'Ponle un nombre al grupo.';
        return $('#gName').focus();
      }
      if (!members.length) {
        $('#gErr').textContent = 'Marca al menos a una persona.';
        return;
      }
      finish({ name, members });
    };
    $('#gNo').onclick = () => finish(null);
    $('#gDel').onclick = () => finish('delete');
    dialog.oncancel = (event) => {
      event.preventDefault();
      finish(null);
    };
    dialog.showModal();
    if (!group) setTimeout(() => $('#gName').focus(), 50);
  });
}
