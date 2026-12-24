import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawEvent, eventFileName } from '../js/tickets/calendar.js';

const event = (extra = {}) =>
  drawEvent({
    id: 'abc',
    date: '2026-12-31',
    title: '🍀 Navidad, la del bar; seguro',
    details: ['Número: 22106', 'Lo juegan: Yo, Lucía'],
    now: Date.UTC(2026, 11, 20, 10),
    ...extra,
  });

test('a draw is an all-day event with a reminder the evening before', () => {
  const ics = event();
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20270101\r\n/, 'ends the next day, across the new year');
  assert.match(ics, /TRIGGER:-PT4H\r\n/, '20:00 the day before');
  assert.match(ics, /DTSTAMP:20261220T100000Z\r\n/);
  assert.match(ics, /UID:abc-20261231@mis-loterias/);
});

test('text is escaped and long lines are folded without breaking characters', () => {
  const ics = event({ details: ['Á'.repeat(100)] });
  assert.match(ics, /SUMMARY:🍀 Navidad\\, la del bar\\; seguro/);
  const lines = ics.split('\r\n');
  assert.ok(
    lines.every((line) => new TextEncoder().encode(line).length <= 75),
    'no line over 75 bytes',
  );
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes(`DESCRIPTION:${'Á'.repeat(100)}`), 'unfolds back to the same text');
  assert.ok(!ics.includes('\uFFFD'));
  assert.match(event({ details: ['a', 'b'] }), /DESCRIPTION:a\\nb/);
});

test('file names are plain', () => {
  assert.equal(eventFileName('🍀 Lotería de Navidad', '2026-12-22'), 'sorteo-loteria-de-navidad-2026-12-22.ics');
  assert.equal(eventFileName('🍀', '2026-12-22'), 'sorteo-loteria-2026-12-22.ics');
});
