// Legal deadline arithmetic on whole days (days since 1970-01-01 UTC), so time zones and daylight saving never matter.

import { fail, parseDate, today, longDate, DAY_NAMES } from '../core/kit.js';
import { plural } from './humanities-text.js';

const DAY_MS = 86400000;
export const MAX_PERIODS = 8;
export const MAX_HOLIDAYS = 100;
const MAX_COUNT = 100000;
const RANGE = 'The deadline falls outside the years 1 to 9999.';

export const OFF_DAYS = { 'sat-sun': [0, 6], sun: [0], 'fri-sat': [5, 6], none: [] };
export const dayOf = (iso, label) => Math.round(parseDate(iso, label).getTime() / DAY_MS);
const MIN_DAY = dayOf('0001-01-01');
const MAX_DAY = dayOf('9999-12-31');

export const dateOf = (day) => new Date(day * DAY_MS);
/** 'YYYY-MM-DD' for a day number. */
export function isoOf(day) {
  if (!(day >= MIN_DAY && day <= MAX_DAY)) fail(RANGE);
  return dateOf(day).toISOString().slice(0, 10);
}
/** 0 = Sunday … 6 = Saturday (1970-01-01 was a Thursday). */
export const weekday = (day) => (((day % 7) + 7) % 7 + 4) % 7;

const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const monthDays = (y, m) => [31, leap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m];

/** The same day number n months later, clamped to the end of a shorter month (31 Jan + 1 month = 28 or 29 Feb). */
export function addMonths(day, n) {
  const d = dateOf(day);
  const t = d.getUTCFullYear() * 12 + d.getUTCMonth() + n;
  const y = Math.floor(t / 12);
  const m = t - y * 12;
  if (y < 1 || y > 9999) fail(RANGE);
  const dom = Math.min(d.getUTCDate(), monthDays(y, m));
  const out = new Date(Date.UTC(2000, m, dom));
  out.setUTCFullYear(y); // Date.UTC maps years 0–99 to 1900–1999
  return { day: Math.round(out.getTime() / DAY_MS), clamped: dom < d.getUTCDate() };
}

const UNITS = {
  day: 'day', d: 'day', week: 'week', w: 'week', month: 'month', m: 'month', year: 'year', y: 'year', yr: 'year',
  'working day': 'work', 'business day': 'work', 'work day': 'work', workday: 'work', wd: 'work',
};
export const UNIT_NAMES = { day: 'day', week: 'week', month: 'month', year: 'year', work: 'working day' };

/** Lines such as "30 days" or "2 months" into [{ n, unit }]. */
export function parsePeriods(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter at least one period, such as "30 days".');
  if (lines.length > MAX_PERIODS) fail(`Enter at most ${MAX_PERIODS} periods, one per line.`);
  return lines.map((line, i) => {
    const m = /^(\d+)\s*([a-z ]+?)$/i.exec(line);
    const unit = m && UNITS[m[2].toLowerCase().replace(/\s+/g, ' ').replace(/s$/, '')];
    if (!unit) fail(`Period ${i + 1}: write a whole number and a unit, such as "30 days", "2 weeks", "3 months", "1 year" or "10 working days".`);
    const n = Number(m[1]);
    if (n < 1 || n > MAX_COUNT) fail(`Period ${i + 1}: use a number from 1 to ${MAX_COUNT}.`);
    return { n, unit };
  });
}

/** Holiday dates (YYYY-MM-DD, separated by lines, spaces or commas) as a Set of day numbers. */
export function parseHolidays(text) {
  const tokens = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (tokens.length > MAX_HOLIDAYS) fail(`Enter at most ${MAX_HOLIDAYS} holidays.`);
  return new Set(tokens.map((t) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) fail(`Holiday "${t.slice(0, 20)}" is not a date. Write it as YYYY-MM-DD.`);
    return dayOf(t, 'Holiday');
  }));
}

/** Last day of one period. `anchor` is the date counted from: day 0 of the count, or day 1 when the first day is included. */
function lastDay(anchor, { n, unit }, include, closed) {
  const back = include ? 1 : 0;
  if (unit === 'day' || unit === 'week') return { day: anchor + n * (unit === 'week' ? 7 : 1) - back };
  if (unit === 'work') {
    let d = anchor - back;
    for (let c = 0; c < n; ) if (!closed(++d)) c++;
    return { day: d };
  }
  const r = addMonths(anchor, unit === 'year' ? 12 * n : n);
  return { day: r.day - back, clamped: r.clamped };
}

/**
 * Chain the periods from `start`. Each period starts after the previous one ends (after its adjusted last day).
 * `roll` is 'next', 'previous' or 'none': where a last day on an off day or holiday moves to.
 * Returns one entry per period: { from, raw, last, clamped, closedBy } with day numbers.
 */
export function chainDeadlines({ start, periods, include, offDays, roll, holidays }) {
  const off = new Set(offDays);
  const closed = (d) => off.has(weekday(d)) || holidays.has(d);
  let anchor = dayOf(start);
  return periods.map((p) => {
    const { day: raw, clamped } = lastDay(anchor, p, include, closed);
    if (!(raw >= MIN_DAY && raw <= MAX_DAY)) fail(RANGE);
    let last = raw;
    if (roll !== 'none') for (let i = 0; closed(last); i++) {
      if (i > 1000) fail('Every day around the deadline is a holiday or off day.');
      last += roll === 'previous' ? -1 : 1;
    }
    const step = { ...p, from: anchor, raw, last, clamped: !!clamped, closedBy: closed(raw) ? (holidays.has(raw) ? 'holiday' : 'weekly off day') : '' };
    anchor = include ? last + 1 : last;
    return step;
  });
}

/** "Sunday, moved to Monday" style remark for one step. */
export function stepNote(s) {
  const wd = DAY_NAMES[weekday(s.raw)];
  const notes = [];
  if (s.closedBy) notes.push(s.last !== s.raw ? `${s.closedBy === 'holiday' ? 'Holiday' : wd}, moved to ${DAY_NAMES[weekday(s.last)]}` : `${wd} is a ${s.closedBy}, not moved`);
  if (s.clamped) notes.push('day of month clamped to the end of a shorter month');
  const text = notes.join('; ');
  return text && text[0].toUpperCase() + text.slice(1);
}

/** Rows and table for the deadline tool; `now` is today's day number (a parameter so that tests can fix it). */
export function deadlineOutput({ start, periods, first, offdays, roll, holidays }, now = dayOf(today())) {
  const steps = chainDeadlines({ start, periods: parsePeriods(periods), include: first === 'include', offDays: OFF_DAYS[offdays], roll, holidays: parseHolidays(holidays) });
  const { last } = steps.at(-1);
  const left = last - now;
  return {
    rows: [
      { label: 'Final deadline', value: longDate(dateOf(last)) },
      { label: 'From today', value: left > 0 ? `${plural(left, 'day')} remaining` : left < 0 ? `${plural(-left, 'day')} overdue` : 'Due today' },
      { label: 'Calendar days from the event date', value: last - dayOf(start), fmt: 'int' },
    ],
    table: {
      caption: 'Steps (each period starts after the previous one ends)',
      head: ['Step', 'Period', 'Counted from', 'Last day before adjustment', 'Last day after adjustment', 'Weekday', 'Note'],
      rows: steps.map((s, i) => [String(i + 1), plural(s.n, UNIT_NAMES[s.unit]), isoOf(s.from), isoOf(s.raw), isoOf(s.last), DAY_NAMES[weekday(s.last)], stepNote(s)]),
    },
  };
}
