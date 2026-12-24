/**
 * The games the app knows: Lotería Nacional (with Navidad and El Niño), the number games
 * (Euromillones, La Primitiva, Bonoloto, El Gordo, EuroDreams) and La Quiniela.
 * Pure: no DOM and no imports, so it can be used from the model and from tests.
 *
 * Draw days and prices per bet are the usual ones and are only defaults: every form
 * field can be changed by hand, because special draws and prices do change.
 *
 * Dates are kept as 'YYYY-MM-DD' strings in local time, so they compare as text.
 */

/**
 * @typedef {{ count: number, min: number, max: number, label: string, mark?: string }} NumberSet
 *   A set of numbers to choose in one bet: `count` different numbers from min to max.
 * @typedef {Object} Game
 * @property {string} name   Full name.
 * @property {string} short  Short name for tags and filters.
 * @property {string} icon
 * @property {'décimo'|'boleto'} unit  What one entry is, in words.
 * @property {number} [betPrice]  Usual price of one bet.
 * @property {number[]} [days]  Draw days of the week (0 = Sunday).
 * @property {NumberSet} [main]
 * @property {NumberSet} [extra]  Stars, the "número clave" or the "sueño".
 * @property {boolean} [reintegro]  Whether the ticket has a reintegro (0 to 9).
 * @property {boolean} [quiniela]  Football pools: 14 matches with 1, X or 2, and the pleno al 15.
 */

/** @type {Object<string, Game>} */
export const GAMES = {
  nacional: { name: 'Lotería Nacional', short: 'Lotería Nacional', icon: '🎫', unit: 'décimo' },
  euromillones: {
    name: 'Euromillones',
    short: 'Euromillones',
    icon: '⭐',
    unit: 'boleto',
    betPrice: 2.5,
    days: [2, 5],
    main: { count: 5, min: 1, max: 50, label: 'Números' },
    extra: { count: 2, min: 1, max: 12, label: 'Estrellas', mark: '★' },
  },
  primitiva: {
    name: 'La Primitiva',
    short: 'Primitiva',
    icon: '🔴',
    unit: 'boleto',
    betPrice: 1,
    days: [1, 4, 6],
    main: { count: 6, min: 1, max: 49, label: 'Números' },
    reintegro: true,
  },
  bonoloto: {
    name: 'Bonoloto',
    short: 'Bonoloto',
    icon: '🟢',
    unit: 'boleto',
    betPrice: 0.5,
    days: [0, 1, 2, 3, 4, 5, 6],
    main: { count: 6, min: 1, max: 49, label: 'Números' },
    reintegro: true,
  },
  gordo: {
    name: 'El Gordo de la Primitiva',
    short: 'Gordo Primitiva',
    icon: '🟡',
    unit: 'boleto',
    betPrice: 1.5,
    days: [0],
    main: { count: 5, min: 1, max: 54, label: 'Números' },
    extra: { count: 1, min: 0, max: 9, label: 'Número clave', mark: 'clave' },
  },
  eurodreams: {
    name: 'EuroDreams',
    short: 'EuroDreams',
    icon: '🌙',
    unit: 'boleto',
    betPrice: 2.5,
    days: [1, 4],
    main: { count: 6, min: 1, max: 40, label: 'Números' },
    extra: { count: 1, min: 1, max: 5, label: 'Sueño', mark: 'sueño' },
  },
  quiniela: {
    name: 'La Quiniela',
    short: 'Quiniela',
    icon: '⚽',
    unit: 'boleto',
    betPrice: 0.75,
    days: [0],
    quiniela: true,
  },
};

/** The draws of the Lotería Nacional. Navidad and El Niño have a fixed date. */
export const NACIONAL_DRAWS = {
  navidad: { name: 'Navidad', icon: '🎄', price: 20, month: 12, day: 22 },
  nino: { name: 'El Niño', icon: '👶', price: 20, month: 1, day: 6 },
  jueves: { name: 'Jueves', icon: '🎫', price: 3, weekday: 4 },
  sabado: { name: 'Sábado', icon: '🎫', price: 6, weekday: 6 },
  // Some Saturdays are special (12 or 15 €) or extraordinary (15 or 20 €): the price can be changed.
  especial: { name: 'Sábado especial', icon: '✨', price: 12, weekday: 6 },
  extraordinario: { name: 'Extraordinario', icon: '🌟', price: 15, weekday: 6 },
};

/**
 * The smallest ticket each game takes, if it has one: Bonoloto 1 € (two bets for a single
 * draw) and La Quiniela two bets. Only used to warn, as the shop would not sell less.
 */
const MIN_TICKET = {
  bonoloto: {
    euros: 1,
    text: 'El boleto de Bonoloto tiene que ser de al menos 1 € (2 apuestas si juegas un solo día).',
  },
  quiniela: { bets: 2, text: 'En la Quiniela el boleto mínimo es de 2 apuestas.' },
};

export const QUINIELA_MATCHES = 14;
export const QUINIELA_SIGNS = ['1', 'X', '2'];
/**
 * Goals of each team in the pleno al 15: 0, 1, 2 or M (three or more). More than one can
 * be marked for a team ("01"), and then the ticket plays one bet for each result.
 */
export const PLENO_GOALS = ['0', '1', '2', 'M'];

export const gameOf = (ticket) => GAMES[ticket?.game] ?? GAMES.nacional;
export const isNacional = (ticket) => (ticket?.game ?? 'nacional') === 'nacional';
export const unitOf = (ticket) => gameOf(ticket).unit;

/* ---------- dates ---------- */

const pad = (n) => String(n).padStart(2, '0');
const stamp = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const isDateStamp = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Today (or a timestamp) as YYYY-MM-DD in local time. */
export function dateStamp(time = Date.now()) {
  const date = new Date(time);
  return stamp(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** Works with dates at noon UTC, so adding days never trips over a change of time. */
const toUtc = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
};
const fromUtc = (utc) => stamp(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
const addDays = (date, days) => {
  const utc = toUtc(date);
  utc.setUTCDate(utc.getUTCDate() + days);
  return fromUtc(utc);
};
const daysBetween = (from, to) => Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);

/** The draw days of a game, as weekdays. */
function drawDays(game, draw) {
  if (game === 'nacional') return NACIONAL_DRAWS[draw]?.weekday !== undefined ? [NACIONAL_DRAWS[draw].weekday] : null;
  return GAMES[game]?.days ?? null;
}

/**
 * The first draw on or after `from`: the next Tuesday or Friday for Euromillones,
 * the next 22 December for Navidad…
 */
export function nextDrawDate(game, draw, from = dateStamp()) {
  const fixed = game === 'nacional' ? NACIONAL_DRAWS[draw] : null;
  if (fixed?.month) {
    const year = Number(from.slice(0, 4));
    const thisYear = stamp(year, fixed.month, fixed.day);
    return thisYear >= from ? thisYear : stamp(year + 1, fixed.month, fixed.day);
  }
  const days = drawDays(game, draw);
  if (!days?.length) return from;
  for (let i = 0; i < 7; i++) {
    const date = addDays(from, i);
    if (days.includes(toUtc(date).getUTCDay())) return date;
  }
  return from;
}

/** The draw after this one: next week's for a weekly game, next year's for Navidad. */
export const drawAfter = (game, draw, date) => nextDrawDate(game, draw, addDays(date, 1));

const longDate = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const longDateYear = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortDateYear = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "martes 22 de diciembre", with the year when it is not this year's. */
export function formatDrawDate(date, today = dateStamp()) {
  if (!isDateStamp(date)) return '';
  return (date.slice(0, 4) === today.slice(0, 4) ? longDate : longDateYear).format(toUtc(date)).replace(',', '');
}

/** "22 dic", with the year when it is not this year's. */
export function formatShortDate(date, today = dateStamp()) {
  if (!isDateStamp(date)) return '';
  return (date.slice(0, 4) === today.slice(0, 4) ? shortDate : shortDateYear).format(toUtc(date)).replace('.', '');
}

/** "hoy", "mañana", "en 3 días", "ayer", "hace 5 días". */
export function relativeDay(date, today = dateStamp()) {
  const days = daysBetween(today, date);
  if (days === 0) return 'hoy';
  if (days === 1) return 'mañana';
  if (days === -1) return 'ayer';
  return days > 0 ? `en ${days} días` : `hace ${-days} días`;
}

/* ---------- bets ---------- */

/** A bet with no numbers yet. */
export const emptyBet = (game) =>
  GAMES[game]?.quiniela ? { signs: Array(QUINIELA_MATCHES).fill(''), pleno: ['', ''] } : { main: [], extra: [] };

/** Keeps whole numbers within range, each once, in order. */
function cleanNumbers(values, set) {
  if (!set || !Array.isArray(values)) return [];
  const numbers = values.map(Number).filter((n) => Number.isInteger(n) && n >= set.min && n <= set.max);
  return [...new Set(numbers)].sort((a, b) => a - b).slice(0, set.count);
}

/** "X2" from "2x", "21": the signs of one match, each once and in the usual order. */
const cleanSigns = (value) =>
  QUINIELA_SIGNS.filter((sign) =>
    String(value ?? '')
      .toUpperCase()
      .includes(sign),
  ).join('');
/** "0M" from "m0": the goals marked for one team of the pleno al 15, each once and in order. */
const cleanGoals = (value) =>
  PLENO_GOALS.filter((goal) =>
    String(value ?? '')
      .toUpperCase()
      .includes(goal),
  ).join('');

/** How many results a pleno al 15 covers: 1 for "1-M", 2 for "01-M", 4 for "01-2M". */
const plenoResults = (pleno) => pleno.reduce((product, goals) => product * Math.max(1, goals.length), 1);

/** "0/1-M": the pleno al 15 as written on a ticket, with "?" for a team not marked. */
export const plenoText = (pleno, sep = '-') =>
  pleno.map((goals) => (goals ? goals.split('').join('/') : '?')).join(sep);

/** Makes stored bets safe and tidy for their game. Number games and La Quiniela only. */
export function cleanBets(game, bets) {
  const info = GAMES[game];
  if (!info || game === 'nacional') return [];
  const list = Array.isArray(bets) ? bets.slice(0, 20) : [];
  const clean = list.map((bet) => {
    if (info.quiniela) {
      const signs = Array.from({ length: QUINIELA_MATCHES }, (_, i) => cleanSigns(bet?.signs?.[i]));
      const pleno = [0, 1].map((i) => cleanGoals(bet?.pleno?.[i]));
      return { signs, pleno };
    }
    return { main: cleanNumbers(bet?.main, info.main), extra: cleanNumbers(bet?.extra, info.extra) };
  });
  return clean.length ? clean : [emptyBet(game)];
}

/** Whether a bet has nothing filled in: the numbers were not written down. */
export function isEmptyBet(bet) {
  if (bet.signs) return bet.signs.every((s) => !s) && bet.pleno.every((g) => !g);
  return !bet.main.length && !bet.extra.length;
}

/**
 * What is wrong with a bet, in words, or '' if it is fine. An empty bet is fine:
 * the numbers can be left out (they are on the photo, or it was an automatic one).
 * @param {string} game
 * @param {object} bet  As typed: main and extra may hold repeated or out-of-range numbers.
 */
export function betProblem(game, bet) {
  const info = GAMES[game];
  if (!info || isEmptyBet(bet)) return '';
  if (info.quiniela || !info.main) return columnProblem(bet);
  return numbersProblem(info.main, bet.main) || (info.extra ? numbersProblem(info.extra, bet.extra) : '');
}

function columnProblem({ signs, pleno }) {
  const missing = signs.filter((s) => !s).length;
  if (missing) return `Falta marcar ${missing === 1 ? '1 partido' : `${missing} partidos`}.`;
  const marked = pleno.filter(Boolean).length;
  return marked > 0 && marked < pleno.length ? 'Marca los goles de los dos equipos del pleno al 15.' : '';
}

function numbersProblem({ label, min, max, count }, values) {
  if (values.some((n) => !Number.isInteger(n) || n < min || n > max)) return `${label}: del ${min} al ${max}.`;
  if (new Set(values).size !== values.length) return `${label}: hay alguno repetido.`;
  if (values.length !== count) return `${label}: ${count === 1 ? 'falta' : `tienen que ser ${count}`}.`;
  return '';
}

/**
 * How many bets a ticket has, which sets its price. In La Quiniela a double (1X) counts
 * twice and a triple (1X2) three times, so a column with two doubles is 4 bets; marking
 * two results in the pleno al 15 doubles them again.
 */
export function betCount(game, bets) {
  if (!GAMES[game] || game === 'nacional') return 1;
  if (!GAMES[game].quiniela) return Math.max(1, bets.length);
  const inColumn = ({ signs, pleno = [] }) =>
    signs.reduce((product, s) => product * Math.max(1, s.length), 1) * plenoResults(pleno);
  return Math.max(
    1,
    bets.reduce((total, bet) => total + inColumn(bet), 0),
  );
}

/** The warning for a ticket below the game's minimum, or ''. */
export function minimumProblem(game, bets, price) {
  const min = MIN_TICKET[game];
  if (!min) return '';
  if (min.euros && roundTo(price) < min.euros) return min.text;
  if (min.bets && betCount(game, bets) < min.bets) return min.text;
  return '';
}
const roundTo = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** The usual price of a ticket: the décimo of that draw, or the bets times the price per bet. */
export function suggestedPrice(game, draw, bets = []) {
  if (game === 'nacional') return NACIONAL_DRAWS[draw]?.price ?? 20;
  return Math.round(betCount(game, bets) * (GAMES[game]?.betPrice ?? 0) * 100) / 100;
}

/** "3 12 25 33 41 ★ 2 9", "1 X 2 1X … · P15 1-M", or '' with no numbers. */
export function betText(game, bet) {
  const info = GAMES[game];
  if (!info || isEmptyBet(bet)) return '';
  if (info.quiniela) {
    const pleno = bet.pleno.some((g) => g) ? ` · P15 ${plenoText(bet.pleno)}` : '';
    return bet.signs.map((s) => s || '·').join(' ') + pleno;
  }
  const extra = info.extra && bet.extra.length ? ` ${info.extra.mark} ${bet.extra.join(' ')}` : '';
  return bet.main.join(' ') + extra;
}

/* ---------- names and labels ---------- */

/** "Navidad", "Lotería Nacional (sábado)", "Euromillones". */
export function drawName(ticket) {
  if (!isNacional(ticket)) return gameOf(ticket).name;
  const draw = NACIONAL_DRAWS[ticket.draw];
  if (!draw || draw.month) return draw?.name ?? 'Lotería Nacional';
  return `Lotería Nacional (${draw.name.toLowerCase()})`;
}

export function drawIcon(ticket) {
  return isNacional(ticket) ? (NACIONAL_DRAWS[ticket.draw]?.icon ?? '🎫') : gameOf(ticket).icon;
}

/** The ticket's own name, or what it is if it has none: "Euromillones". */
export const ticketTitle = (ticket) => ticket.name?.trim() || drawName(ticket);

/** For lists of debts: "Peluquería (12345)" or "Euromillones (22 dic)". */
export function ticketLabel(ticket, today = dateStamp()) {
  const detail = isNacional(ticket) && ticket.number ? ticket.number : formatShortDate(ticket.drawDate, today);
  return detail ? `${ticketTitle(ticket)} (${detail})` : ticketTitle(ticket);
}

/* ---------- what is coming up ---------- */

/** Christmas look: all December and up to El Niño, on 6 January. */
export const isChristmasSeason = (today = dateStamp()) => today.slice(5, 7) === '12' || today.slice(5) <= '01-06';

/**
 * The closest draw still to come among the tickets, with every ticket on that day.
 * @returns {{ date: string, tickets: object[] } | null}
 */
export function nextDraw(tickets, today = dateStamp()) {
  const upcoming = tickets.filter((t) => isDateStamp(t.drawDate) && t.drawDate >= today);
  if (!upcoming.length) return null;
  const date = upcoming.map((t) => t.drawDate).sort()[0];
  return { date, tickets: upcoming.filter((t) => t.drawDate === date) };
}
