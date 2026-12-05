// Depreciation of one asset up to its date of sale, with part-year purchase and sale (asset-sale-depreciation). Pure: no DOM access.

import { fail, parseDate, round, MONTH_NAMES } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';

const DAY = 864e5;
export const MAX_YEARS = 100;

const dayOf = (iso) => Math.round(parseDate(iso).getTime() / DAY);
const calendarYear = (d) => new Date(d * DAY).getUTCFullYear();
const isoOf = (d) => new Date(d * DAY).toISOString().slice(0, 10);

/** "31 Mar 2023" from a day number. */
export function dayLabel(d) {
  const t = new Date(d * DAY);
  return `${t.getUTCDate()} ${MONTH_NAMES[t.getUTCMonth()].slice(0, 3)} ${t.getUTCFullYear()}`;
}

/**
 * Accounting years of ownership, from the purchase date up to the day before the sale date.
 * fyMonth is the month (1-12) whose last day ends the accounting year. Days are counted from 1970-01-01.
 */
export function accountingYears(buyDate, saleDate, fyMonth) {
  const buy = dayOf(buyDate);
  const sale = dayOf(saleDate);
  if (!(sale > buy)) fail('The sale date must be after the purchase date');
  if (calendarYear(buy) < 1000) fail('Enter a purchase date from the year 1000 onwards');
  const yearEnd = (y) => Date.UTC(y, fyMonth, 0) / DAY;
  let y = calendarYear(buy);
  if (yearEnd(y) < buy) y++;
  const years = [];
  for (; ; y++) {
    const start = yearEnd(y - 1) + 1;
    if (start >= sale) return years;
    if (years.length >= MAX_YEARS) fail(`Keep the period of ownership within ${MAX_YEARS} accounting years`);
    const end = yearEnd(y);
    const lo = Math.max(buy, start);
    const hi = Math.min(sale, end + 1);
    years.push({ end, lo, hi, days: hi - lo, yearDays: end + 1 - start });
  }
}

/** Calendar months in [lo, hi) that count: a month counts when the asset is held for 15 days or more of it. */
export function monthsUsed(lo, hi) {
  const first = new Date(lo * DAY);
  let n = 0;
  for (let y = first.getUTCFullYear(), m = first.getUTCMonth(); Date.UTC(y, m, 1) / DAY < hi; m++) {
    const start = Date.UTC(y, m, 1) / DAY;
    const next = Date.UTC(y, m + 1, 1) / DAY;
    if (Math.min(hi, next) - Math.max(lo, start) >= 15) n++;
  }
  return n;
}

/** Units used per accounting year from "year ending, units" lines (a date like 2024-03-31 or just the year 2024). */
export function parseUnits(text, years) {
  const lines = String(text ?? '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  if (!lines.length) fail('Enter the units used in each year, one line per year: year ending, units');
  const units = years.map(() => 0);
  const seen = new Set();
  const first = years[0];
  const last = years[years.length - 1];
  lines.forEach((line, k) => {
    const [key, value, extra] = line.split(/\s*[,\t;|]\s*/);
    const where = `Units line ${k + 1}`;
    if (value === undefined || extra !== undefined) fail(`${where}: write "year ending, units" (for example ${isoOf(last.end)}, 5000)`);
    const i = years.findIndex((y) => isoOf(y.end) === key || String(calendarYear(y.end)) === key);
    if (i < 0) fail(`${where}: "${key.slice(0, 20)}" is not one of the accounting years (${isoOf(first.end)} to ${isoOf(last.end)})`);
    if (seen.has(i)) fail(`${where}: the year ending ${isoOf(years[i].end)} is listed twice`);
    seen.add(i);
    const n = parseNumber(value);
    if (Number.isNaN(n)) fail(`${where}: "${value.slice(0, 20)}" is not a number`);
    if (n < 0) fail(`${where}: units cannot be negative`);
    units[i] = n;
  });
  return units;
}

/**
 * Depreciation for each accounting year up to the sale date, never taking the book value below scrap.
 * method: 'slm' | 'wdv' | 'units'. A part year is months/12 (by months) or days ÷ days in that year (by days).
 * Returns { rows: [{ end, open, dep, close, used }], total, bookValue }, where used is months, days or units.
 */
export function depreciate({ cost, scrap, method, life, rate, buyDate, saleDate, fyMonth, byDays, unitsText, unitsTotal }) {
  if (scrap > cost) fail('The scrap value cannot be more than the cost');
  const years = accountingYears(buyDate, saleDate, fyMonth);
  const units = method === 'units' ? parseUnits(unitsText, years) : [];
  const unitsSum = units.reduce((a, b) => a + b, 0);
  if (unitsSum > unitsTotal) fail(`The units used (${unitsSum}) are more than the total units expected over the asset's life (${unitsTotal})`);
  let book = cost;
  const rows = years.map((y, i) => {
    const months = monthsUsed(y.lo, y.hi);
    const part = byDays ? y.days / y.yearDays : months / 12;
    let dep;
    if (method === 'units') dep = ((cost - scrap) * units[i]) / unitsTotal;
    else if (method === 'wdv') dep = ((book * rate) / 100) * part;
    else dep = ((cost - scrap) / life) * part;
    dep = round(Math.min(dep, book - scrap), 2);
    const row = { end: y.end, open: book, dep, close: round(book - dep, 2), used: method === 'units' ? units[i] : byDays ? y.days : months };
    book = row.close;
    return row;
  });
  return { rows, total: round(cost - book, 2), bookValue: book };
}
