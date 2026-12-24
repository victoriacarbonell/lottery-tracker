/**
 * A calendar event for a draw, as an .ics file the phone's calendar can add. Pure: the
 * file is built from the ticket and a few words; ticket-detail.js turns it into a download.
 *
 * The event takes the whole day of the draw (draw times change from game to game and
 * from one special draw to another) and reminds the evening before, at 20:00.
 */

/** Text as iCalendar wants it: backslash, semicolon, comma and line breaks escaped. */
const icsText = (value) =>
  String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');

/** Splits a line longer than 75 bytes into continuation lines, without cutting a character in two. */
function fold(line) {
  const encoder = new TextEncoder();
  const parts = [];
  let current = '';
  for (const char of line) {
    const limit = parts.length ? 74 : 75; // continuation lines start with a space
    if (encoder.encode(current + char).length > limit) {
      parts.push(current);
      current = char;
    } else current += char;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

const compact = (date) => date.replace(/-/g, '');
const nextDay = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return `${next.getUTCFullYear()}${String(next.getUTCMonth() + 1).padStart(2, '0')}${String(next.getUTCDate()).padStart(2, '0')}`;
};
const utcStamp = (time) =>
  new Date(time)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/**
 * @param {{ id: string, date: string, title: string, details: string[], url?: string, now?: number }} event
 *   date is the day of the draw, YYYY-MM-DD; details become the description, one per line.
 * @returns {string} The .ics file, with CRLF line ends.
 */
export function drawEvent({ id, date, title, details = [], url = '', now = Date.now() }) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mis loterias//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${id}-${compact(date)}@mis-loterias`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART;VALUE=DATE:${compact(date)}`,
    `DTEND;VALUE=DATE:${nextDay(date)}`,
    `SUMMARY:${icsText(title)}`,
    details.length ? `DESCRIPTION:${icsText(details.join('\n'))}` : '',
    url ? `URL:${url}` : '',
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(`Mañana: ${title}`)}`,
    'TRIGGER:-PT4H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** A file name without characters phones dislike: "sorteo-navidad-2026-12-22.ics". */
export function eventFileName(title, date) {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `sorteo-${slug || 'loteria'}-${date}.ics`;
}
