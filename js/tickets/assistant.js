/**
 * New-ticket assistant: before the form, it asks which game it is and who it is for, so
 * the usual cases need no fractions or payment settings: just for me, a gift, or shared
 * with everyone paying their part. Anything else goes straight to the full form.
 */
import { ME } from '../core/model.js';
import { round6 } from '../core/calculations.js';
import { $, $$, escapeHtml as esc, toggleGroup, plural } from '../shared/utils.js';
import { pickRows, groupChips, peopleList, personName } from '../shared/views.js';
import { GAMES, isChristmasSeason, nextDrawDate, dateStamp } from '../core/games.js';
import { listJoin } from './describe.js';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
/** "Martes y viernes", "De lunes a sábado". */
function daysText(days) {
  if (days.length === 7) return 'Todos los días';
  if (days.length === 6 && !days.includes(0)) return 'De lunes a sábado';
  const text = listJoin(days.map((d) => WEEKDAYS[d]));
  return text[0].toUpperCase() + text.slice(1);
}

/**
 * The choices of the first step: each one is a game, and a draw for the Lotería Nacional.
 * @typedef {{ id: string, game: string, draw: string, icon: string, title: string, text: string }} Choice
 * @returns {Choice[]}
 */
function gameChoices(today = dateStamp()) {
  const weekly =
    nextDrawDate('nacional', 'jueves', today) <= nextDrawDate('nacional', 'sabado', today) ? 'jueves' : 'sabado';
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

const choiceButton = (attribute, { id, icon, title, text }) => `
  <button type="button" class="kind" data-${attribute}="${id}">
    <span class="kind-icon" aria-hidden="true">${icon}</span>
    <span><b>${esc(title)}</b><small>${esc(text)}</small></span>
  </button>`;

/** What differs between giving it away and sharing it, once the people are ticked. */
const WITH_PEOPLE = {
  gift: {
    title: '¿A quién se lo regalas?',
    intro: 'Marca a quién es. Si es para varios, se reparte entre ellos.',
    done: 'Ya está apuntado como regalo: nadie te tiene que pagar nada.',
    payMode: 'gift',
  },
  shared: {
    title: '¿Con quién lo compartes?',
    intro: 'Marca a todos los que lo juegan, también a ti.',
    done: 'Ya está repartido a partes iguales y cada uno te paga su parte.',
    payMode: 'parts',
  },
};

export class Assistant {
  #deps;
  #step = 'games';
  /** @type {Choice} */
  #choice = gameChoices()[0];
  #kind = null;
  #ticked = new Set();

  /**
   * @param {Object} deps
   * @param {() => object} deps.getState
   * @param {() => Promise<string[]>} deps.onAddPeople  Asks for people to add; returns their ids.
   * @param {(preset: object) => void} deps.onDone  Opens the form with what was chosen.
   */
  constructor(deps) {
    this.#deps = deps;
    $('#kBody').addEventListener('click', (event) => this.#pressed(event.target));
    $('#kBody').addEventListener('change', ({ target }) => {
      if (!target.matches('.pick-row input')) return;
      if (target.checked) this.#ticked.add(target.value);
      else this.#ticked.delete(target.value);
      this.#updateCount();
    });
    $('#kBack').addEventListener('click', () => this.#back());
    $('#kNext').addEventListener('click', () => this.#next());
  }

  open() {
    this.#showGames();
    $('#dKind').showModal();
  }

  /* ---------- the steps ---------- */

  #show(step, title, body) {
    this.#step = step;
    $('#kTitle').textContent = title;
    $('#kBody').innerHTML = body;
    $('#kBack').textContent = step === 'games' ? 'Cancelar' : 'Atrás';
    $('#kNext').hidden = step !== 'people';
  }

  #showGames() {
    const buttons = gameChoices()
      .map((game) => choiceButton('choice', game))
      .join('');
    this.#show('games', '¿Qué has comprado?', `<div class="kinds games">${buttons}</div>`);
  }

  #showKinds() {
    const buttons = KINDS.map((kind) => choiceButton('kind', kind)).join('');
    this.#show('kinds', `¿Para quién es este ${this.#unit}?`, `<div class="kinds">${buttons}</div>`);
  }

  #showPeople() {
    const state = this.#deps.getState();
    const { title, intro } = WITH_PEOPLE[this.#kind];
    const ids = this.#choosable();
    this.#show(
      'people',
      title,
      `
      <p class="hint">${intro}</p>
      <div class="chips">${groupChips(state)}<button type="button" class="btn sec sm" id="kAdd">+ Añadir personas</button></div>
      ${
        ids.length
          ? `<div class="pick-list">${pickRows(state, ids, this.#ticked)}</div>`
          : '<p class="hint">Todavía no hay nadie: añade a las personas con el botón de arriba.</p>'
      }
      <p class="hint" id="kCount"></p>`,
    );
    this.#updateCount();
  }

  #back() {
    if (this.#step === 'people') this.#showKinds();
    else if (this.#step === 'kinds') this.#showGames();
    else $('#dKind').close();
  }

  /* ---------- choosing ---------- */

  /** "décimo" or "boleto". */
  get #unit() {
    return GAMES[this.#choice.game].unit;
  }

  /** People who can be chosen: the owner too when sharing, not when giving it away. */
  #choosable() {
    const ids = peopleList(this.#deps.getState()).map((p) => p.id);
    return this.#kind === 'shared' ? [ME, ...ids] : ids;
  }

  #pressed(target) {
    const { choice, kind, group } = target.closest('[data-choice],[data-kind],[data-group]')?.dataset ?? {};
    if (choice) {
      this.#choice = gameChoices().find((g) => g.id === choice) ?? this.#choice;
      this.#showKinds();
    } else if (kind) this.#chooseKind(kind);
    else if (group) this.#tickGroup(group);
    else if (target.closest('#kAdd')) this.#addPeople();
  }

  #chooseKind(kind) {
    this.#kind = kind;
    if (kind === 'mine')
      this.#finish({ ticket: { shares: [{ personId: ME, parts: 1, paid: false }] }, payMode: 'parts' });
    else if (kind === 'other') this.#finish({ hint: 'Marca quién lo juega, quién lo pagó y cuánto pone cada uno.' });
    else {
      this.#ticked = new Set(kind === 'shared' ? [ME] : []);
      this.#showPeople();
    }
  }

  #tickGroup(groupId) {
    const ids = this.#choosable();
    const members = groupId === '*' ? ids : (this.#deps.getState().groups[groupId]?.members ?? []);
    this.#ticked = toggleGroup(this.#ticked, members, ids);
    for (const input of $$('#kBody .pick-row input')) input.checked = this.#ticked.has(input.value);
    this.#updateCount();
  }

  async #addPeople() {
    for (const id of await this.#deps.onAddPeople()) this.#ticked.add(id);
    this.#showPeople();
  }

  #updateCount() {
    $('#kCount').textContent = this.#kind === 'gift' ? this.#giftCount() : this.#sharedCount();
  }

  #giftCount() {
    const [first, ...rest] = this.#ticked;
    if (!first) return '';
    if (rest.length) return `Lo regalas entre ${this.#ticked.size} personas.`;
    return `Se lo regalas a ${personName(this.#deps.getState(), first)}.`;
  }

  #sharedCount() {
    const count = this.#ticked.size;
    return count > 1 ? `${count} ${plural(count, 'persona')}: cada una lleva 1/${count} de ${this.#unit}.` : '';
  }

  /* ---------- done ---------- */

  #next() {
    const ids = this.#choosable().filter((id) => this.#ticked.has(id));
    if (!ids.length) {
      $('#kCount').innerHTML = '<span class="neg">Marca al menos a una persona.</span>';
      return;
    }
    const { done, payMode } = WITH_PEOPLE[this.#kind];
    const numbers = this.#choice.game === 'nacional' ? 'el número' : 'los números';
    this.#finish({
      ticket: {
        shares: ids.map((personId) => ({ personId, parts: round6(1 / ids.length), paid: false })),
        customPayment: payMode === 'gift',
      },
      payMode,
      hint: `${done} Rellena ${numbers} y lo demás.`,
    });
  }

  #finish(preset) {
    const { game, draw } = this.#choice;
    $('#dKind').close();
    this.#deps.onDone({ ...preset, ticket: { ...preset.ticket, game, draw } });
  }
}
