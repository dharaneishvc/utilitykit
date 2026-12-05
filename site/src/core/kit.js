// Helpers shared by every tool definition. Pure: no DOM access.

/** Error whose message is safe and meant to be shown to the user. */
export class UserError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UserError';
  }
}

/** Throw a user-facing validation error. */
export function fail(message) {
  throw new UserError(message);
}

/** Round to `dp` decimal places without binary-float artefacts (1.005 → 1.01). */
export function round(x, dp = 0) {
  if (!Number.isFinite(x)) return x;
  const r = Number(Math.round(Number(`${x}e${dp}`)) + `e-${dp}`);
  return Number.isFinite(r) ? r : Math.round(x * 10 ** dp) / 10 ** dp;
}

export const sum = (xs) => xs.reduce((a, b) => a + b, 0);
export const mean = (xs) => (xs.length ? sum(xs) / xs.length : NaN);
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * Parse a list of numbers separated by commas, spaces, semicolons or newlines.
 * Throws UserError on any invalid token or when fewer than `min` numbers are given.
 */
export function parseList(text, { min = 1, label = 'List' } = {}) {
  const tokens = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  const xs = tokens.map((t) => {
    const n = Number(t.replace(/[−–]/g, '-'));
    if (!Number.isFinite(n)) fail(`${label}: "${t.length > 24 ? `${t.slice(0, 24)}…` : t}" is not a number`);
    return n;
  });
  if (xs.length < min) fail(`${label}: enter at least ${min} number${min > 1 ? 's' : ''}`);
  return xs;
}

/** Parse 'YYYY-MM-DD' into a UTC Date (avoids local time-zone shifts). */
export function parseDate(s, label = 'Date') {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? ''));
  if (!m) fail(`${label}: enter a valid date`);
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(Date.UTC(2000, mo - 1, d));
  dt.setUTCFullYear(y); // Date.UTC maps years 0–99 to 1900–1999
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    fail(`${label}: ${s} is not a real date`);
  }
  return dt;
}

/** Format a UTC Date as 'YYYY-MM-DD'. */
export const isoDate = (d) => d.toISOString().slice(0, 10);

/** Today's local date as 'YYYY-MM-DD'. */
export function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Human date like "Monday, 5 January 2026" from a UTC Date. */
export const longDate = (d) =>
  `${DAY_NAMES[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
