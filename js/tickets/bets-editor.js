/**
 * The bets of a ticket in the form: number games have one row of boxes per bet, and La
 * Quiniela one column of 1 X 2 per bet.
 */
import { $, $$, escapeHtml as esc } from '../shared/utils.js';
import { GAMES, QUINIELA_MATCHES, QUINIELA_SIGNS, PLENO_GOALS, emptyBet, betProblem } from '../core/games.js';
/** @import { NumberSet } from '../core/games.js' */

const MAX_BETS = 20;
const range = (n) => Array.from({ length: n }, (_, i) => i);

/* ---------- drawing a bet ---------- */

function betHead(title, total) {
  const remove = total > 1 ? '<button type="button" class="btn sec sm" data-remove-bet>Quitar</button>' : '';
  return `<div class="bet-head"><b>${title}</b>${remove}</div>`;
}

function numberBox({ label, max }, kind, value, where) {
  return `<input class="ball ${kind}" type="text" inputmode="numeric" autocomplete="off" maxlength="${max >= 10 ? 2 : 1}"
    value="${esc(value ?? '')}" aria-label="${esc(label)}: ${where}">`;
}

/** @param {{ main?: NumberSet, extra?: NumberSet }} game */
function numberBet({ main, extra }, bet, i, total) {
  const boxes = (kind, set) =>
    range(set.count)
      .map((j) => numberBox(set, kind, bet[kind][j], `${j + 1}.º de la apuesta ${i + 1}`))
      .join('');
  const extras = extra
    ? `<div class="balls" data-set="extra"><span class="balls-label">${esc(extra.label)}</span>${boxes('extra', extra)}</div>`
    : '';
  return `
    <div class="bet" data-bet="${i}">
      ${betHead(`Apuesta ${i + 1}`, total)}
      <div class="balls" data-set="main">${boxes('main', main)}</div>
      ${extras}
      <small class="bet-err neg" role="alert"></small>
    </div>`;
}

/** A button of La Quiniela that can be pressed or not. */
const signButton = (data, text, pressed, label) =>
  `<button type="button" class="qs" ${data} aria-pressed="${pressed}" aria-label="${label}">${text}</button>`;

function matchRow(signs, match) {
  const buttons = QUINIELA_SIGNS.map((sign) =>
    signButton(
      `data-match="${match}" data-sign="${sign}"`,
      sign,
      signs[match].includes(sign),
      `Partido ${match + 1}: ${sign}`,
    ),
  );
  return `<span class="qn">${match + 1}</span>${buttons.join('')}`;
}

const GOALS_IN_WORDS = { 0: '0 goles', 1: '1 gol', 2: '2 goles', M: '3 o más goles' };

function goalsRow(pleno, team) {
  const where = team === 0 ? 'Casa' : 'Fuera';
  const buttons = PLENO_GOALS.map((goals) =>
    signButton(
      `data-pleno="${team}" data-goals="${goals}"`,
      goals,
      pleno[team].includes(goals),
      `${where}: ${GOALS_IN_WORDS[goals]}`,
    ),
  );
  return `
    <div class="qteam"><span>${where}</span>
      <div class="qgoals" role="group" aria-label="Pleno al 15: goles del equipo de ${where.toLowerCase()}">${buttons.join('')}</div>
    </div>`;
}

function quinielaBet({ signs, pleno }, i, total) {
  return `
    <div class="bet quini" data-bet="${i}">
      ${betHead(`Columna ${i + 1}`, total)}
      <div class="qgrid">${range(QUINIELA_MATCHES)
        .map((match) => matchRow(signs, match))
        .join('')}</div>
      <div class="qpleno"><b>Pleno al 15</b>${goalsRow(pleno, 0)}${goalsRow(pleno, 1)}</div>
      <small class="bet-err neg" role="alert"></small>
    </div>`;
}

/* ---------- reading a bet ---------- */

const isPressed = (button) => button.getAttribute('aria-pressed') === 'true';

function readColumn(el) {
  const pressed = (options, selector) => options.filter((option) => isPressed($(selector(option), el))).join('');
  return {
    signs: range(QUINIELA_MATCHES).map((match) =>
      pressed(QUINIELA_SIGNS, (sign) => `[data-match="${match}"][data-sign="${sign}"]`),
    ),
    pleno: [0, 1].map((team) => pressed(PLENO_GOALS, (goals) => `[data-pleno="${team}"][data-goals="${goals}"]`)),
  };
}

/** Numbers stay as typed, repeated or out of range, so betProblem can tell. */
function readNumbers(el) {
  const values = (kind) =>
    $$(`.ball.${kind}`, el)
      .map((input) => input.value.trim())
      .filter(Boolean)
      .map(Number);
  return { main: values('main'), extra: values('extra') };
}

export class BetsEditor {
  #getGame;
  #onChange;

  /**
   * @param {Object} deps
   * @param {() => string} deps.getGame  The game chosen in the form.
   * @param {() => void} deps.onChange  The bets changed, and with them the price.
   */
  constructor({ getGame, onChange }) {
    this.#getGame = getGame;
    this.#onChange = onChange;
    $('#eBets').addEventListener('input', (event) => this.#typed(event.target));
    $('#eBets').addEventListener('click', (event) => this.#pressed(event.target));
    $('#eAddBet').addEventListener('click', () => this.#add());
  }

  render(bets) {
    const game = this.#getGame();
    if (game === 'nacional') {
      $('#eBets').innerHTML = '';
      return;
    }
    const info = GAMES[game];
    const draw = (bet, i) => (info.quiniela ? quinielaBet(bet, i, bets.length) : numberBet(info, bet, i, bets.length));
    $('#eBets').innerHTML = bets.map(draw).join('');
    $('#eAddBet').hidden = bets.length >= MAX_BETS;
    this.#update();
  }

  /** The bets as they are in the form. */
  read() {
    const game = this.#getGame();
    if (game === 'nacional') return [];
    const readBet = (el) => (GAMES[game].quiniela ? readColumn(el) : readNumbers(el));
    return $$('#eBets .bet').map(readBet);
  }

  /** The first problem with the bets, as "Apuesta 2: …", or ''. */
  problem() {
    const game = this.#getGame();
    const problems = this.read().map((bet) => betProblem(game, bet));
    const i = problems.findIndex(Boolean);
    return i === -1 ? '' : `${GAMES[game].quiniela ? 'Columna' : 'Apuesta'} ${i + 1}: ${problems[i]}`;
  }

  /** Shows what is wrong with each bet and tells the form. */
  #update() {
    const bets = this.read();
    $$('#eBets .bet').forEach((el, i) => {
      $('.bet-err', el).textContent = betProblem(this.#getGame(), bets[i]);
    });
    this.#onChange();
  }

  #typed(input) {
    if (!input.classList.contains('ball')) return;
    input.value = input.value.replace(/\D/g, '').slice(0, input.maxLength);
    // Jumps to the next box once the number is complete: two digits, or one that cannot start a valid one.
    const max = GAMES[this.#getGame()][input.classList.contains('extra') ? 'extra' : 'main']?.max ?? 0;
    if (input.value.length >= input.maxLength || Number(input.value) * 10 > max) {
      const boxes = $$('.ball', input.closest('.bet'));
      boxes[boxes.indexOf(input) + 1]?.focus();
    }
    this.#update();
  }

  #pressed(target) {
    const sign = target.closest('.qs');
    if (sign) {
      sign.setAttribute('aria-pressed', String(!isPressed(sign)));
      this.#update();
    } else if (target.closest('[data-remove-bet]')) {
      const removed = Number(target.closest('.bet').dataset.bet);
      this.render(this.read().filter((_, i) => i !== removed));
    }
  }

  #add() {
    this.render([...this.read(), emptyBet(this.#getGame())]);
    $$('#eBets .bet').at(-1)?.querySelector('input, button.qs')?.focus();
  }
}
