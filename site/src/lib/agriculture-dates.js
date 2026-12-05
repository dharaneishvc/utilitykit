// Small date helpers for the agriculture tools. Pure: no DOM access.

import { fail, MONTH_NAMES } from '../core/kit.js';

const DAY = 864e5;

/** The UTC date `n` days after `date`. */
export function addDays(date, n) {
  const d = new Date(date.getTime() + n * DAY);
  if (d.getUTCFullYear() < 1 || d.getUTCFullYear() > 9999) fail('That date falls outside the years 1–9999');
  return d;
}

/** Whole days from a to b (both UTC dates). */
export const daysBetween = (a, b) => Math.round((b - a) / DAY);

/** "5 Jan 2026" from a UTC date. */
export const shortDate = (d) => `${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`;
