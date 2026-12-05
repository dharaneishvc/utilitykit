// Pure date and discount helpers for bills of exchange (Negotiable Instruments Act, 1881, ss. 22–25).
import { fail, longDate } from '../core/kit.js';

const DAY = 86400000;
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monthLength = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m];

/** UTC date at a year, month (0–11) and day; years 0–99 stay as typed instead of becoming 19xx. */
function utc(y, m, d) {
  const dt = new Date(Date.UTC(2000, m, d));
  dt.setUTCFullYear(y);
  return dt;
}

/** Adds whole calendar months; a day that the target month lacks becomes that month's last day (s. 23). */
export function addMonths(d, n) {
  const t = d.getUTCFullYear() * 12 + d.getUTCMonth() + n;
  const y = Math.floor(t / 12);
  const m = t - y * 12;
  return utc(y, m, Math.min(d.getUTCDate(), monthLength(y, m)));
}

export const addDays = (d, n) => new Date(d.getTime() + n * DAY);

/** Complete calendar months from one date to a later one; the days left over are ignored. */
export function wholeMonths(from, to) {
  const m = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  return Math.max(0, addMonths(from, m) > to ? m - 1 : m);
}

/**
 * Nominal and legal due dates, the unexpired period at the discount date, the discount and the net proceeds.
 * `unit` is 'months' or 'days'; `basis` is 'days' (actual days ÷ 365) or 'months' (whole months ÷ 12).
 * With `sunday`, a legal due date that falls on a Sunday moves back to the preceding day (s. 25).
 */
export function billTerms({ draw, term, unit, grace, face, discountDate, rate, basis, noting, sunday }) {
  const nominal = unit === 'months' ? addMonths(draw, term) : addDays(draw, term);
  const afterGrace = addDays(nominal, grace);
  const moved = sunday && afterGrace.getUTCDay() === 0;
  const legal = moved ? addDays(afterGrace, -1) : afterGrace;
  if (discountDate < draw) fail('The bill cannot be discounted before its date: the discount date is earlier than the date of the bill');
  if (discountDate > legal) fail(`The bill falls due on ${longDate(legal)}, before the discount date: discount it on or before the legal due date`);
  const days = Math.round((legal - discountDate) / DAY);
  const months = wholeMonths(discountDate, legal);
  const discount = basis === 'months' ? (face * rate * months) / 1200 : (face * rate * days) / 36500;
  return { nominal, afterGrace, legal, moved, days, months, discount, proceeds: face - discount, recoverable: face + noting };
}
