/**
 * The header. From December to 6 January it counts down to the Christmas draw and then to
 * El Niño. All year round it also tells the closest draw among the user's own tickets.
 */
import { $, escapeHtml as esc, plural } from './utils.js';
import { isChristmasSeason, nextDraw, drawIcon, drawName, formatDrawDate, relativeDay, dateStamp } from './games.js';

/**
 * Start times in Madrid. Navidad starts at 9:00 and lasts most of the morning; El Niño
 * starts at about 12:00 and is shorter.
 */
const SEASON_DRAWS = [
  { name: 'Sorteo de Navidad', the: 'el sorteo de Navidad', month: 12, day: 22, hour: '09:00', hours: 6 },
  { name: 'Sorteo del Niño', the: 'el sorteo del Niño', month: 1, day: 6, hour: '12:00', hours: 3 },
];

/** Madrid's offset in winter, when both draws are held. */
const madrid = (year, { month, day, hour }) => new Date(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${hour}:00+01:00`);

/** The Christmas draw that is next or running: Navidad until it is over, then El Niño. */
function seasonDraw(now = new Date()) {
  const year = now.getFullYear();
  const candidates = [
    { ...SEASON_DRAWS[1], start: madrid(year, SEASON_DRAWS[1]) },
    { ...SEASON_DRAWS[0], start: madrid(year, SEASON_DRAWS[0]) },
    { ...SEASON_DRAWS[1], start: madrid(year + 1, SEASON_DRAWS[1]) },
  ];
  // In January it is always El Niño, also once it is over.
  if (now.getMonth() === 0) return candidates[0];
  return candidates.find((d) => now < d.start.getTime() + d.hours * 3_600_000) ?? candidates[2];
}

const dateFormat = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' });

/** Applies the Christmas look (red) or the everyday one (blue) to the whole app. */
export function applySeason(today = dateStamp()) {
  const christmas = isChristmasSeason(today);
  document.documentElement.classList.toggle('xmas', christmas);
  $('meta[name=theme-color]')?.setAttribute('content', christmas ? '#c4122f' : '#2b59c3');
  // Red icon with holly at Christmas, blue the rest of the year.
  const icons = christmas ? 'icons/xmas/' : 'icons/';
  $('link[rel=manifest]')?.setAttribute('href', christmas ? 'manifest-xmas.webmanifest' : 'manifest.webmanifest');
  $('link[rel=icon]')?.setAttribute('href', `${icons}icon-192.png`);
  $('link[rel=apple-touch-icon]')?.setAttribute('href', `${icons}apple-touch-icon.png`);
  return christmas;
}

/** "Tu próximo sorteo: <b>⭐ Euromillones</b>, el martes 22 de diciembre (mañana)", or '' if there is none. */
export function nextDrawHtml(tickets, today = dateStamp()) {
  // At Christmas the countdown already covers Navidad and El Niño.
  const christmas = isChristmasSeason(today);
  const next = nextDraw(christmas ? tickets.filter((t) => !(t.game === 'nacional' && ['navidad', 'nino'].includes(t.draw))) : tickets, today);
  if (!next) return '';
  const names = [...new Set(next.tickets.map((t) => `${drawIcon(t)} ${drawName(t)}`))];
  const what = names.length > 2 ? `${next.tickets.length} ${plural(next.tickets.length, 'boleto')}` : names.join(' y ');
  return `Tu próximo sorteo: <b>${esc(what)}</b>, el ${esc(formatDrawDate(next.date, today))} (${esc(relativeDay(next.date, today))})`;
}

let timer = null;

export function startCountdown() {
  clearInterval(timer);
  const christmas = applySeason();
  $('#cd').hidden = !christmas;
  if (!christmas) {
    $('#cdmsg').textContent = '';
    return;
  }
  const draw = seasonDraw();
  $('#cdmsg').textContent = `${draw.name} · ${dateFormat.format(draw.start)}`;
  const update = () => {
    const ms = draw.start - Date.now();
    if (ms <= 0) {
      $('#cd').hidden = true;
      $('#cdmsg').textContent =
        ms > -draw.hours * 3_600_000
          ? `¡${draw.the[0].toUpperCase()}${draw.the.slice(1)} está en marcha! Mucha suerte 🍀`
          : `${draw.the[0].toUpperCase()}${draw.the.slice(1)} ya ha pasado. Apunta los premios en cada décimo.`;
      clearInterval(timer);
      return;
    }
    const seconds = Math.floor(ms / 1000);
    $('#cdD').textContent = Math.floor(seconds / 86400);
    $('#cdH').textContent = Math.floor((seconds % 86400) / 3600);
    $('#cdM').textContent = Math.floor((seconds % 3600) / 60);
    $('#cdS').textContent = seconds % 60;
  };
  timer = setInterval(update, 1000);
  update();
}
