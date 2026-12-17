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

const percent = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
/** 33.333 → "33,3 %" */
export const formatPercent = (n) => `${percent.format(n)} %`;

export const formatDate = (timestamp) => new Date(timestamp).toLocaleDateString('es-ES');

export const plural = (n, singular, pluralForm = singular + 's') => (n === 1 ? singular : pluralForm);

export function newId() {
  const raw = crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
  return raw.replace(/[^a-z0-9-]/gi, '');
}

/** Today's date as YYYY-MM-DD in local time (toISOString would use UTC). */
export function localDateStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
