/**
 * New-ticket assistant: before the form, it asks which game it is and who it is for, so
 * the usual cases need no fractions or payment settings: just for me, a gift, or shared
 * with everyone paying their part. Anything else goes straight to the full form.
 */
import { ME } from './model.js';
import { $, $$, escapeHtml as esc, toggleGroup, plural } from './utils.js';
import { pickRows, groupChips, peopleList, personName } from './views.js';
import { GAMES, NACIONAL_DRAWS, isChristmasSeason, nextDrawDate, dateStamp } from './games.js';
import { listJoin } from './describe.js';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
/** "Martes y viernes", "De lunes a sábado". */
function daysText(days) {
  if (days.length === 7) return 'Todos los días';
  if (days.length === 6 && !days.includes(0)) return 'De lunes a sábado';
  const text = listJoin(days.map((d) => WEEKDAYS[d]));
  return text[0].toUpperCase() + text.slice(1);
}

/** The choices of the first step: each one is a game, and a draw for the Lotería Nacional. */
function gameChoices(today = dateStamp()) {
  const weekly = nextDrawDate('nacional', 'jueves', today) <= nextDrawDate('nacional', 'sabado', today) ? 'jueves' : 'sabado';
  const christmas = [
    { id: 'navidad', game: 'nacional', draw: 'navidad', icon: '🎄', title: 'Navidad', text: '22 de diciembre' },
    { id: 'nino', game: 'nacional', draw: 'nino', icon: '👶', title: 'El Niño', text: '6 de enero' },
  ];
  const others = [
    { id: 'nacional', game: 'nacional', draw: weekly, icon: '🎫', title: 'Lotería Nacional', text: 'Jueves y sábados' },
    ...Object.entries(GAMES)
      .filter(([id]) => id !== 'nacional')
      .map(([id, g]) => ({ id, game: id, draw: '', icon: g.icon, title: g.name, text: daysText(g.days) })),
  ];
  return isChristmasSeason(today) ? [...christmas, ...others] : [...others, ...christmas];
}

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
  let step = 'games';
  let choice = null;
  let kind = null;
  let ticked = new Set();

  const unit = () => GAMES[choice?.game ?? 'nacional'].unit;

  function showGames() {
    step = 'games';
    choice = null;
    $('#kTitle').textContent = '¿Qué has comprado?';
    $('#kBody').innerHTML = `<div class="kinds games">${gameChoices().map(
      (g) => `
        <button type="button" class="kind" data-choice="${g.id}">
          <span class="kind-icon" aria-hidden="true">${g.icon}</span>
          <span><b>${esc(g.title)}</b><small>${esc(g.text)}</small></span>
        </button>`,
    ).join('')}</div>`;
    $('#kBack').textContent = 'Cancelar';
    $('#kNext').hidden = true;
  }

  function showKinds() {
    step = 'kinds';
    kind = null;
    $('#kTitle').textContent = `¿Para quién es este ${unit()}?`;
    $('#kBody').innerHTML = `<div class="kinds">${KINDS.map(
      (k) => `
        <button type="button" class="kind" data-kind="${k.id}">
          <span class="kind-icon" aria-hidden="true">${k.icon}</span>
          <span><b>${k.title}</b><small>${k.text}</small></span>
        </button>`,
    ).join('')}</div>`;
    $('#kBack').textContent = 'Atrás';
    $('#kNext').hidden = true;
  }

  /** People who can be chosen: the owner too when sharing, not when giving it away. */
  const choosable = () => [...(kind === 'shared' ? [ME] : []), ...peopleList(getState()).map((p) => p.id)];

  function showPeople() {
    step = 'people';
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
    else if (kind === 'shared' && count > 1) text = `${count} ${plural(count, 'persona')}: cada una lleva 1/${count} de ${unit()}.`;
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

  const numbersWord = () => (choice.game === 'nacional' ? 'el número' : 'los números');

  function next() {
    const ids = choosable().filter((id) => ticked.has(id));
    if (!ids.length) return ($('#kCount').innerHTML = '<span class="neg">Marca al menos a una persona.</span>');
    const shares = ids.map((personId) => ({ personId, parts: round6(1 / ids.length), paid: false }));
    finish(
      kind === 'gift'
        ? {
            ticket: { shares, customPayment: true },
            payMode: 'gift',
            hint: `Ya está apuntado como regalo: nadie te tiene que pagar nada. Rellena ${numbersWord()} y lo demás.`,
          }
        : {
            ticket: { shares },
            payMode: 'parts',
            hint: `Ya está repartido a partes iguales y cada uno te paga su parte. Rellena ${numbersWord()} y lo demás.`,
          },
    );
  }

  function finish(preset) {
    dialog.close();
    onDone({ ...preset, ticket: { ...preset.ticket, game: choice.game, draw: choice.draw } });
  }

  $('#kBody').addEventListener('click', async (event) => {
    const choiceButton = event.target.closest('[data-choice]');
    if (choiceButton) {
      choice = gameChoices().find((g) => g.id === choiceButton.dataset.choice);
      return showKinds();
    }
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
  $('#kBack').addEventListener('click', () => {
    if (step === 'people') showKinds();
    else if (step === 'kinds') showGames();
    else dialog.close();
  });
  $('#kNext').addEventListener('click', next);

  return {
    open() {
      showGames();
      dialog.showModal();
    },
  };
}
