import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ME } from '../js/core/model.js';
import { migrateState } from '../js/core/migrate.js';
import {
  nextDrawDate,
  drawAfter,
  betProblem,
  betCount,
  suggestedPrice,
  cleanBets,
  emptyBet,
  betText,
  ticketLabel,
  isChristmasSeason,
  nextDraw,
  relativeDay,
  drawName,
  minimumProblem,
} from '../js/core/games.js';
import { describeTicket } from '../js/tickets/describe.js';
import { computeBalances, estimateNetPrize } from '../js/core/calculations.js';

const state = { people: { lucia: { name: 'Lucía' }, carmen: { name: 'Carmen' } }, tickets: {}, photos: {}, groups: {} };
const plain = (lines) => lines.map((l) => l.replace(/\u00a0/g, ' '));

test('the next draw falls on the days of each game', () => {
  // 20 December 2026 is a Sunday.
  assert.equal(nextDrawDate('euromillones', '', '2026-12-20'), '2026-12-22', 'Tuesday');
  assert.equal(nextDrawDate('primitiva', '', '2026-12-20'), '2026-12-21', 'Monday');
  assert.equal(nextDrawDate('gordo', '', '2026-12-20'), '2026-12-20', 'Sunday: today');
  assert.equal(nextDrawDate('bonoloto', '', '2026-12-20'), '2026-12-20', 'Bonoloto is drawn every day, Sundays too');
  assert.equal(
    nextDrawDate('nacional', 'extraordinario', '2026-12-20'),
    '2026-12-26',
    'special draws are on Saturdays',
  );
  assert.equal(nextDrawDate('nacional', 'jueves', '2026-12-20'), '2026-12-24');
  assert.equal(nextDrawDate('nacional', 'navidad', '2026-12-20'), '2026-12-22');
  assert.equal(nextDrawDate('nacional', 'navidad', '2026-12-23'), '2027-12-22', 'once over, next year');
  assert.equal(nextDrawDate('nacional', 'nino', '2026-12-23'), '2027-01-06');
  assert.equal(drawAfter('euromillones', '', '2026-12-22'), '2026-12-25', 'the draw after Tuesday is Friday');
  assert.equal(drawAfter('gordo', '', '2026-12-27'), '2027-01-03', 'across the new year');
});

test('bets are checked number by number', () => {
  const ok = { main: [3, 12, 25, 33, 41], extra: [2, 9] };
  assert.equal(betProblem('euromillones', ok), '');
  assert.equal(betProblem('euromillones', emptyBet('euromillones')), '', 'leaving the numbers out is fine');
  assert.match(betProblem('euromillones', { main: [3, 12, 25], extra: [2, 9] }), /tienen que ser 5/);
  assert.match(betProblem('euromillones', { main: [3, 12, 25, 33, 51], extra: [2, 9] }), /del 1 al 50/);
  assert.match(betProblem('euromillones', { main: [3, 3, 25, 33, 41], extra: [2, 9] }), /repetido/);
  assert.match(betProblem('euromillones', { main: [3, 12, 25, 33, 41], extra: [2] }), /Estrellas/);
  assert.equal(betProblem('gordo', { main: [1, 2, 3, 4, 5], extra: [0] }), '', 'the número clave can be 0');
  const signs = Array(14).fill('1');
  assert.equal(betProblem('quiniela', { signs, pleno: ['', ''] }), '', 'the pleno al 15 is optional');
  assert.match(betProblem('quiniela', { signs: ['1', ...Array(13).fill('')], pleno: ['', ''] }), /13 partidos/);
  assert.match(betProblem('quiniela', { signs, pleno: ['1', ''] }), /dos equipos/);
});

test('price follows the number of bets, and doubles and triples in La Quiniela', () => {
  const bet = { main: [1, 2, 3, 4, 5], extra: [1, 2] };
  assert.equal(suggestedPrice('euromillones', '', [bet, bet]), 5);
  assert.equal(suggestedPrice('bonoloto', '', [emptyBet('bonoloto')]), 0.5, 'an empty bet still counts as one bet');
  assert.equal(suggestedPrice('nacional', 'sabado'), 6);
  assert.equal(suggestedPrice('nacional', 'navidad'), 20);
  const column = { signs: ['1X', '1X2', ...Array(12).fill('1')], pleno: ['', ''] };
  assert.equal(betCount('quiniela', [column]), 6, 'a double and a triple: 2 × 3');
  assert.equal(betCount('quiniela', [column, column]), 12);
  assert.equal(suggestedPrice('quiniela', '', [column]), 4.5);
  assert.equal(suggestedPrice('nacional', 'especial'), 12);
  assert.equal(suggestedPrice('nacional', 'extraordinario'), 15);
});

test('two results marked in the pleno al 15 double the bets', () => {
  const signs = Array(14).fill('1');
  assert.equal(betCount('quiniela', [{ signs, pleno: ['01', 'M'] }]), 2);
  assert.equal(betCount('quiniela', [{ signs: ['1X', ...signs.slice(1)], pleno: ['01', '2M'] }]), 8, '2 × 2 × 2');
  assert.equal(betText('quiniela', { signs, pleno: ['01', 'M'] }).split(' · ')[1], 'P15 0/1-M');
  const [column] = cleanBets('quiniela', [{ signs, pleno: ['m1', '2'] }]);
  assert.deepEqual(column.pleno, ['1M', '2']);
});

test('tickets below the game minimum get a warning', () => {
  const bet = { main: [1, 2, 3, 4, 5, 6], extra: [] };
  assert.match(minimumProblem('bonoloto', [bet], 0.5), /al menos 1 €/);
  assert.equal(minimumProblem('bonoloto', [bet, bet], 1), '');
  assert.equal(minimumProblem('bonoloto', [bet], 3), '', 'one bet for several days is fine');
  const column = { signs: Array(14).fill('1'), pleno: ['', ''] };
  assert.match(minimumProblem('quiniela', [column], 0.75), /2 apuestas/);
  assert.equal(minimumProblem('quiniela', [column, column], 1.5), '');
  assert.equal(minimumProblem('primitiva', [bet], 1), '');
});

test('stored bets are cleaned for their game', () => {
  assert.deepEqual(cleanBets('primitiva', [{ main: [49, 3, '7', 3, 60, 1.5, 12, 30, 2] }]), [
    { main: [2, 3, 7, 12, 30, 49], extra: [] },
  ]);
  assert.deepEqual(cleanBets('primitiva', 'nonsense'), [{ main: [], extra: [] }]);
  assert.deepEqual(cleanBets('nacional', [{ main: [1] }]), []);
  const [column] = cleanBets('quiniela', [{ signs: ['2x', '<b>', '1'], pleno: ['m', '7'] }]);
  assert.deepEqual(column.signs.slice(0, 3), ['X2', '', '1']);
  assert.equal(column.signs.length, 14);
  assert.deepEqual(column.pleno, ['M', '']);
  assert.equal(betText('euromillones', { main: [3, 12], extra: [2] }), '3 12 ★ 2');
});

test('old tickets become Navidad or El Niño décimos of their season', () => {
  const dec2026 = new Date(2026, 11, 10).getTime();
  const { tickets } = migrateState({
    tickets: {
      a: {
        name: 'Bar',
        number: '12345',
        draw: 'navidad',
        price: 20,
        paidBy: ME,
        shares: [{ personId: ME, parts: 1 }],
        partsUnit: 'decimo',
        createdAt: dec2026,
      },
      b: {
        name: 'Niño',
        number: '54321',
        draw: 'nino',
        price: 20,
        paidBy: ME,
        shares: [{ personId: ME, parts: 1 }],
        partsUnit: 'decimo',
        createdAt: dec2026,
      },
    },
  });
  assert.equal(tickets.a.game, 'nacional');
  assert.equal(tickets.a.drawDate, '2026-12-22');
  assert.equal(tickets.b.drawDate, '2027-01-06', 'bought in December: next January');
  assert.deepEqual(tickets.a.bets, []);
  assert.equal(tickets.a.reintegro, null);

  const again = migrateState({ tickets }).tickets;
  assert.deepEqual(again, tickets, 'migrating twice changes nothing');
});

test('other games are one ticket, with parts of the ticket', () => {
  const { tickets } = migrateState({
    tickets: {
      e: {
        game: 'euromillones',
        drawDate: '2026-12-22',
        number: '99999',
        draw: 'navidad',
        quantity: 3,
        price: 5,
        reintegro: 4,
        bets: [{ main: [1, 2, 3, 4, 5], extra: [1, 2] }],
        paidBy: ME,
        partsUnit: 'decimo',
        shares: [
          { personId: ME, parts: 0.5 },
          { personId: 'lucia', parts: 0.5 },
        ],
      },
      p: {
        game: 'primitiva',
        drawDate: '2026-12-21',
        reintegro: 7,
        price: 1,
        paidBy: ME,
        partsUnit: 'decimo',
        shares: [{ personId: ME, parts: 1 }],
      },
    },
  });
  const e = tickets.e;
  assert.equal(e.quantity, 1);
  assert.equal(e.number, '', 'only the Lotería Nacional has a number');
  assert.equal(e.draw, '');
  assert.equal(e.reintegro, null, 'Euromillones has no reintegro');
  assert.equal(tickets.p.reintegro, 7);
  assert.equal(computeBalances([e]).lucia.owedToMe, 2.5);

  const lines = plain(describeTicket(state, e));
  assert.match(lines[0], /Cuesta 5,00 €/);
  assert.match(lines[1], /½ de boleto/);
  assert.equal(drawName(e), 'Euromillones');
  assert.equal(ticketLabel(e, '2026-12-20'), 'Euromillones (22 dic)', 'with no name, the game and the date');
  assert.equal(ticketLabel({ ...e, name: 'Los del trabajo' }, '2026-12-20'), 'Los del trabajo (22 dic)');
});

test('a prize of another game is the whole ticket, shared by parts', () => {
  const t = {
    game: 'primitiva',
    price: 1,
    quantity: 1,
    paidBy: ME,
    customPayment: false,
    prize: 100,
    shares: [
      { personId: ME, parts: 0.5 },
      { personId: 'lucia', parts: 0.5 },
    ],
  };
  assert.equal(estimateNetPrize(t), 50);
});

test('the Christmas look, the closest draw and days in words', () => {
  assert.equal(isChristmasSeason('2026-12-01'), true);
  assert.equal(isChristmasSeason('2027-01-06'), true);
  assert.equal(isChristmasSeason('2027-01-07'), false);
  assert.equal(isChristmasSeason('2026-11-30'), false);
  const tickets = [
    { drawDate: '2026-12-15' },
    { drawDate: '2026-12-25', id: 'b' },
    { drawDate: '2026-12-22', id: 'c' },
    { drawDate: '2026-12-22', id: 'd' },
  ];
  const next = nextDraw(tickets, '2026-12-20');
  assert.equal(next.date, '2026-12-22');
  assert.deepEqual(
    next.tickets.map((t) => t.id),
    ['c', 'd'],
  );
  assert.equal(nextDraw(tickets, '2026-12-26'), null);
  assert.equal(relativeDay('2026-12-20', '2026-12-20'), 'hoy');
  assert.equal(relativeDay('2026-12-21', '2026-12-20'), 'mañana');
  assert.equal(relativeDay('2026-12-25', '2026-12-20'), 'en 5 días');
  assert.equal(relativeDay('2026-12-18', '2026-12-20'), 'hace 2 días');
});

test('a prize means the ticket was checked; old tickets with no prize are still to check', () => {
  const base = {
    game: 'nacional',
    draw: 'navidad',
    drawDate: '2026-12-22',
    number: '12345',
    price: 20,
    paidBy: ME,
    shares: [{ personId: ME, parts: 1 }],
    createdAt: 1,
  };
  const { tickets } = migrateState({
    tickets: { a: { ...base, prize: 100 }, b: { ...base }, c: { ...base, prizeChecked: true } },
  });
  assert.equal(tickets.a.prizeChecked, true);
  assert.equal(tickets.b.prizeChecked, false);
  assert.equal(tickets.c.prizeChecked, true, 'checked with no prize: it did not win');
});
