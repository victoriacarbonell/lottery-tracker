/**
 * New-ticket assistant: before the form, it asks what the ticket is for, so the usual
 * cases need no fractions or payment settings: just for me, a gift, or shared with
 * everyone paying their part. Anything else goes straight to the full form.
 */
import { ME } from './model.js';
import { $, $$, toggleGroup, plural } from './utils.js';
import { pickRows, groupChips, peopleList, personName } from './views.js';

const KINDS = [
  { id: 'mine', icon: '🙋', title: 'Es solo para mí', text: 'Lo juegas tú entero.' },
  { id: 'gift', icon: '🎁', title: 'Lo regalo', text: 'Lo pagas tú y es para otra persona.' },
  { id: 'shared', icon: '🤝', title: 'Lo compartimos', text: 'Lo jugáis entre varios y cada uno paga su parte.' },
  { id: 'other', icon: '⚙️', title: 'Otro caso', text: 'Me lo han regalado, lo pagó otra persona, partes distintas…' },
];

const round6 = (n) => Math.round(n * 1e6) / 1e6;

/**
 * @param {Object} deps
 * @param {() => object} deps.getState
 * @param {() => Promise<string[]>} deps.onAddPeople  Asks for one or more people; returns their ids.
 * @param {(preset: object) => void} deps.onDone  Opens the ticket form with this preset.
 */
export function createAssistant({ getState, onAddPeople, onDone }) {
  const dialog = $('#dKind');
  let kind = null;
  let ticked = new Set();

  function showKinds() {
    kind = null;
    $('#kTitle').textContent = '¿Para quién es este décimo?';
    $('#kBody').innerHTML = `<div class="kinds">${KINDS.map(
      (k) => `
        <button type="button" class="kind" data-kind="${k.id}">
          <span class="kind-icon" aria-hidden="true">${k.icon}</span>
          <span><b>${k.title}</b><small>${k.text}</small></span>
        </button>`,
    ).join('')}</div>`;
    $('#kBack').textContent = 'Cancelar';
    $('#kNext').hidden = true;
  }

  /** People who can be chosen: the owner too when sharing, not when giving it away. */
  const choosable = () => [...(kind === 'shared' ? [ME] : []), ...peopleList(getState()).map((p) => p.id)];

  function showPeople() {
    const state = getState();
    const ids = choosable();
    $('#kTitle').textContent = kind === 'gift' ? '¿A quién se lo regalas?' : '¿Con quién lo compartes?';
    $('#kBody').innerHTML = `
      <p class="hint">${kind === 'gift' ? 'Marca a quién es. Si es para varios, se reparte entre ellos.' : 'Marca a todos los que lo juegan, también a ti.'}</p>
      <div class="chips">${groupChips(state)}<button type="button" class="btn sec sm" id="kAdd">+ Añadir personas</button></div>
      ${ids.length ? `<div class="pick-list">${pickRows(state, ids, ticked)}</div>` : '<p class="hint">Todavía no hay nadie: añade a las personas con el botón de arriba.</p>'}
      <p class="hint" id="kCount"></p>`;
    $('#kBack').textContent = 'Atrás';
    $('#kNext').hidden = false;
    updateCount();
  }

  function updateCount() {
    const count = ticked.size;
    const state = getState();
    let text = '';
    if (kind === 'gift' && count === 1) text = `Se lo regalas a ${personName(state, [...ticked][0])}.`;
    else if (kind === 'gift' && count > 1) text = `Lo regalas entre ${count} personas.`;
    else if (kind === 'shared' && count > 1) text = `${count} ${plural(count, 'persona')}: cada una lleva 1/${count} de décimo.`;
    const el = $('#kCount');
    if (el) el.textContent = text;
  }

  function choose(id) {
    kind = id;
    if (kind === 'mine') {
      return finish({ ticket: { shares: [{ personId: ME, parts: 1, paid: false }] }, payMode: 'parts' });
    }
    if (kind === 'other') {
      return finish({ hint: 'Marca quién lo juega, quién lo pagó y cuánto pone cada uno.' });
    }
    ticked = new Set(kind === 'shared' ? [ME] : []);
    showPeople();
  }

  function next() {
    const ids = choosable().filter((id) => ticked.has(id));
    if (!ids.length) return ($('#kCount').innerHTML = '<span class="neg">Marca al menos a una persona.</span>');
    const shares = ids.map((personId) => ({ personId, parts: round6(1 / ids.length), paid: false }));
    finish(
      kind === 'gift'
        ? {
            ticket: { shares, customPayment: true },
            payMode: 'gift',
            hint: 'Ya está apuntado como regalo: nadie te tiene que pagar nada. Rellena el número y lo demás.',
          }
        : {
            ticket: { shares },
            payMode: 'parts',
            hint: 'Ya está repartido a partes iguales y cada uno te paga su parte. Rellena el número y lo demás.',
          },
    );
  }

  function finish(preset) {
    dialog.close();
    onDone(preset);
  }

  $('#kBody').addEventListener('click', async (event) => {
    const kindButton = event.target.closest('[data-kind]');
    if (kindButton) return choose(kindButton.dataset.kind);

    const chip = event.target.closest('[data-group]');
    if (chip) {
      const ids = choosable();
      const members = chip.dataset.group === '*' ? ids : getState().groups[chip.dataset.group]?.members ?? [];
      ticked = toggleGroup(ticked, members, ids);
      for (const input of $$('#kBody .pick-row input')) input.checked = ticked.has(input.value);
      return updateCount();
    }

    if (event.target.closest('#kAdd')) {
      const added = await onAddPeople();
      for (const id of added) ticked.add(id);
      showPeople();
    }
  });
  $('#kBody').addEventListener('change', (event) => {
    if (!event.target.matches('.pick-row input')) return;
    if (event.target.checked) ticked.add(event.target.value);
    else ticked.delete(event.target.value);
    updateCount();
  });
  $('#kBack').addEventListener('click', () => (kind ? showKinds() : dialog.close()));
  $('#kNext').addEventListener('click', next);

  return {
    open() {
      showKinds();
      dialog.showModal();
    },
  };
}
