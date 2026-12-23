/**
 * The bets of a ticket in the form: number games have one row of boxes per bet, and La
 * Quiniela one column of 1 X 2 per bet.
 */
import { $, $$, escapeHtml as esc } from './utils.js';
import { GAMES, QUINIELA_MATCHES, QUINIELA_SIGNS, PLENO_GOALS, emptyBet, betProblem } from './games.js';

/**
 * @param {Object} deps
 * @param {() => string} deps.getGame  The game chosen in the form.
 * @param {() => void} deps.onChange  The bets changed, and with them the price.
 */
export function createBetsEditor({ getGame, onChange }) {
  const range = (n) => Array.from({ length: n }, (_, i) => i);

  function numberBet(info, bet, i, total) {
    const boxes = (set, values, kind) =>
      range(set.count)
        .map((j) => `<input class="ball ${kind}" type="text" inputmode="numeric" autocomplete="off" maxlength="${set.max >= 10 ? 2 : 1}"
          value="${esc(values[j] ?? '')}" aria-label="${esc(set.label)}: ${j + 1}.º de la apuesta ${i + 1}">`)
        .join('');
    return `
      <div class="bet" data-bet="${i}">
        <div class="bet-head"><b>Apuesta ${i + 1}</b>${total > 1 ? '<button type="button" class="btn sec sm" data-remove-bet>Quitar</button>' : ''}</div>
        <div class="balls" data-set="main">${boxes(info.main, bet.main, 'main')}</div>
        ${info.extra ? `<div class="balls" data-set="extra"><span class="balls-label">${esc(info.extra.label)}</span>${boxes(info.extra, bet.extra, 'extra')}</div>` : ''}
        <small class="bet-err neg" role="alert"></small>
      </div>`;
  }

  function quinielaBet(bet, i, total) {
    const rows = range(QUINIELA_MATCHES)
      .map((m) => `
        <span class="qn">${m + 1}</span>
        ${QUINIELA_SIGNS.map((sign) => `<button type="button" class="qs" data-match="${m}" data-sign="${sign}" aria-pressed="${bet.signs[m].includes(sign)}" aria-label="Partido ${m + 1}: ${sign}">${sign}</button>`).join('')}`)
      .join('');
    const goals = (team) => `
      <div class="qgoals" role="group" aria-label="Pleno al 15: goles del equipo de ${team ? 'fuera' : 'casa'}">${PLENO_GOALS.map((g) =>
        `<button type="button" class="qs" data-pleno="${team}" data-goals="${g}" aria-pressed="${bet.pleno[team].includes(g)}" aria-label="${team ? 'Fuera' : 'Casa'}: ${g === 'M' ? '3 o más goles' : `${g} ${g === '1' ? 'gol' : 'goles'}`}">${g}</button>`).join('')}</div>`;
    return `
      <div class="bet quini" data-bet="${i}">
        <div class="bet-head"><b>Columna ${i + 1}</b>${total > 1 ? '<button type="button" class="btn sec sm" data-remove-bet>Quitar</button>' : ''}</div>
        <div class="qgrid">${rows}</div>
        <div class="qpleno"><b>Pleno al 15</b>
          <div class="qteam"><span>Casa</span>${goals(0)}</div>
          <div class="qteam"><span>Fuera</span>${goals(1)}</div>
        </div>
        <small class="bet-err neg" role="alert"></small>
      </div>`;
  }

  function render(bets) {
    const info = GAMES[getGame()];
    if (getGame() === 'nacional') return ($('#eBets').innerHTML = '');
    $('#eBets').innerHTML = bets.map((bet, i) => (info.quiniela ? quinielaBet(bet, i, bets.length) : numberBet(info, bet, i, bets.length))).join('');
    $('#eAddBet').hidden = bets.length >= 20;
    update();
  }

  /** The bets as typed. Numbers stay as typed, repeated or out of range, so betProblem can tell. */
  function read() {
    const game = getGame();
    if (game === 'nacional') return [];
    return $$('#eBets .bet').map((el) => {
      if (GAMES[game].quiniela) {
        return {
          signs: range(QUINIELA_MATCHES).map((m) =>
            QUINIELA_SIGNS.filter((sign) => $(`[data-match="${m}"][data-sign="${sign}"]`, el).getAttribute('aria-pressed') === 'true').join('')),
          pleno: [0, 1].map((team) =>
            PLENO_GOALS.filter((g) => $(`[data-pleno="${team}"][data-goals="${g}"]`, el).getAttribute('aria-pressed') === 'true').join('')),
        };
      }
      const values = (kind) => $$(`.ball.${kind}`, el).map((input) => input.value.trim()).filter(Boolean).map(Number);
      return { main: values('main'), extra: values('extra') };
    });
  }

  /** The first problem with the bets, as "Apuesta 2: …", or ''. */
  function problem() {
    const game = getGame();
    const word = GAMES[game].quiniela ? 'Columna' : 'Apuesta';
    const problems = read().map((bet) => betProblem(game, bet));
    const i = problems.findIndex(Boolean);
    return i === -1 ? '' : `${word} ${i + 1}: ${problems[i]}`;
  }

  /** Shows what is wrong with each bet and updates the price. */
  function update() {
    const game = getGame();
    const bets = read();
    $$('#eBets .bet').forEach((el, i) => {
      $('.bet-err', el).textContent = betProblem(game, bets[i]);
    });
    onChange();
  }

  $('#eBets').addEventListener('input', (event) => {
    const input = event.target;
    if (!input.classList.contains('ball')) return;
    input.value = input.value.replace(/\D/g, '').slice(0, input.maxLength);
    // Jumps to the next box once the number is complete: two digits, or one that cannot start a valid one.
    const set = GAMES[getGame()][input.classList.contains('extra') ? 'extra' : 'main'];
    const done = input.value.length >= input.maxLength || Number(input.value) * 10 > set.max;
    if (done) {
      const boxes = $$('.ball', input.closest('.bet'));
      boxes[boxes.indexOf(input) + 1]?.focus();
    }
    update();
  });
  $('#eBets').addEventListener('click', (event) => {
    const sign = event.target.closest('.qs');
    if (sign) {
      sign.setAttribute('aria-pressed', String(sign.getAttribute('aria-pressed') !== 'true'));
      return update();
    }
    const remove = event.target.closest('[data-remove-bet]');
    if (remove) {
      const bets = read();
      bets.splice(Number(remove.closest('.bet').dataset.bet), 1);
      render(bets);
    }
  });
  $('#eAddBet').addEventListener('click', () => {
    const bets = [...read(), emptyBet(getGame())];
    render(bets);
    $$('#eBets .bet').at(-1)?.querySelector('input, button.qs')?.focus();
  });

  return { render, read, problem };
}
