/** Small DOM and formatting helpers. */
import { roundCents } from './calculations.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/** Escapes text before it goes into an HTML string. Every user value passes through here. */
export function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, (char) => entities[char]);
}

const euro = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
export const formatEuro = (n) => euro.format(roundCents(n));

const FRACTION_GLYPHS = {
  '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '4/5': '⅘',
  '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞', '1/10': '⅒',
};
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** The fraction with the smallest denominator up to maxDen that is that close, or null. */
function closestFraction(rest, maxDen, tolerance, maxNum = Infinity) {
  for (let den = 2; den <= maxDen; den++) {
    const num = Math.round(rest * den);
    if (num > 0 && num < den && num <= maxNum && Math.abs(rest - num / den) < tolerance) {
      const g = gcd(num, den);
      return [num / g, den / g];
    }
  }
  return null;
}

/**
 * Splits 1.5 into [1, 1, 2] (1 + 1/2); null if no fraction fits. First an exact match (parts
 * are kept with six decimals), also for a décimo among hundreds of people (1/150); then the
 * closest simple one, for what was typed with few decimals (0,333 is ⅓).
 */
function toFraction(n) {
  const whole = Math.floor(n + 1e-6);
  const rest = n - whole;
  if (rest < 1e-4) return [whole, 0, 1];
  const found = closestFraction(rest, 100, 1e-6) ?? closestFraction(rest, 1000, 1e-6, 10) ?? closestFraction(rest, 100, 1e-4);
  return found && [whole, ...found];
}

/** 0.5 → "½", 1.333… → "1 ⅓", 1/26 → "1/26", 2 → "2". Falls back to decimals. */
export function formatFraction(n) {
  const parts = toFraction(n);
  if (!parts) return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(n);
  const [whole, num, den] = parts;
  if (!num) return String(whole);
  const fraction = FRACTION_GLYPHS[`${num}/${den}`] ?? `${num}/${den}`;
  return whole ? `${whole} ${fraction}` : fraction;
}

/** The same in plain characters, easy to edit by hand: 1.5 → "1 1/2", 1/26 → "1/26". */
export function fractionText(n) {
  const parts = toFraction(n);
  if (!parts) return String(Math.round(n * 1e4) / 1e4).replace('.', ',');
  const [whole, num, den] = parts;
  if (!num) return String(whole);
  return whole ? `${whole} ${num}/${den}` : `${num}/${den}`;
}

/**
 * Reads what someone typed as a fraction: "1/26", "1 1/2", "½", "0,5", "2".
 * @returns {number} NaN if it cannot be read.
 */
export function parseFraction(text) {
  let s = String(text ?? '').trim().replace(',', '.');
  for (const [plain, glyph] of Object.entries(FRACTION_GLYPHS)) s = s.replace(glyph, ` ${plain}`);
  s = s.trim();
  let m;
  if ((m = s.match(/^(\d+(?:\.\d+)?)$/))) return Number(m[1]);
  if ((m = s.match(/^(\d+)\s*\/\s*(\d+)$/))) return Number(m[2]) ? Number(m[1]) / Number(m[2]) : NaN;
  if ((m = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/))) return Number(m[3]) ? Number(m[1]) + Number(m[2]) / Number(m[3]) : NaN;
  return NaN;
}

/**
 * How much of a ticket someone has: "½ de décimo", "1 décimo", "1 ½ décimos",
 * or "⅓ de boleto" in games other than the Lotería Nacional.
 */
export function formatParts(n, unit = 'décimo') {
  const text = formatFraction(n);
  if (n < 1 - 1e-6) return `${text} de ${unit}`;
  return Math.abs(n - 1) < 1e-6 ? `1 ${unit}` : `${text} ${unit}s`;
}
export const formatDecimos = (n) => formatParts(n, 'décimo');

const percent = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
/** 33.333 → "33,3 %" */
export const formatPercent = (n) => `${percent.format(n)} %`;

export const formatDate = (timestamp) => new Date(timestamp).toLocaleDateString('es-ES');

export const plural = (n, singular, pluralForm = singular + 's') => (n === 1 ? singular : pluralForm);

/**
 * Reads a list of names typed or pasted one per line (or separated by commas), for
 * example copied from a WhatsApp group. Drops bullets and numbering ("- Ana", "2. Luis"),
 * blank lines and repeated names.
 * @returns {string[]}
 */
export function parseNames(text) {
  const seen = new Set();
  const names = [];
  for (const piece of String(text ?? '').split(/[\n,;]+/)) {
    const name = piece.replace(/^[\s\-–•*·]+/, '').replace(/^\d+\s*[.)-]\s*/, '').trim().replace(/\s+/g, ' ');
    const key = sameName(name);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/** Key to compare names without minding capitals or accents: "Lucía" and "lucia" are the same. */
export const sameName = (name) =>
  String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/**
 * Ticks or unticks a whole group at once: if all of its members are ticked, they are
 * unticked; otherwise all of them are ticked. Returns a new set; ids not in `available` are ignored.
 */
export function toggleGroup(ticked, members, available) {
  const result = new Set(ticked);
  const inList = members.filter((id) => available.includes(id));
  const allTicked = inList.length > 0 && inList.every((id) => result.has(id));
  for (const id of inList) {
    if (allTicked) result.delete(id);
    else result.add(id);
  }
  return result;
}

export function newId() {
  const raw = crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
  return raw.replace(/[^a-z0-9-]/gi, '');
}

/** Today's date as YYYY-MM-DD in local time (toISOString would use UTC). */
export function localDateStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
