// Date arithmetic for career tools (work experience, exam age limits) and the sectional mock-test timer. Pure: no DOM access.

import { fail, parseDate, today } from '../core/kit.js';
import { mod, daysInMonth, utc } from './datetime-cal.js';
import { fmtRemaining, phaseAt, totalMs } from './datetime-timer.js';

const DAY = 864e5;
const pad = (n) => String(n).padStart(2, '0');
const plural = (n, word) => `${n.toLocaleString('en-IN')} ${word}${n === 1 ? '' : 's'}`;

export const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const diffDays = (a, b) => Math.round((b - a) / DAY);

/** Add calendar months, clamping to the month end (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(dt, n) {
  const m = dt.getUTCMonth() + n;
  const y = dt.getUTCFullYear() + Math.floor(m / 12);
  if (y < 1 || y > 9999) fail('That date falls outside the years 1–9999');
  const month = mod(m, 12) + 1;
  return utc(y, month, Math.min(dt.getUTCDate(), daysInMonth(y, month)));
}

/** Whole months from a to b (a ≤ b) and the days left over. */
export function ymd(a, b) {
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  while (months > 0 && addMonths(a, months) > b) months--;
  return { y: Math.floor(months / 12), m: months % 12, d: diffDays(addMonths(a, months), b), months };
}

export const ymdText = ({ y, m, d }) => `${plural(y, 'year')}, ${plural(m, 'month')}, ${plural(d, 'day')}`;

// ---------- work experience ----------

const DATE_TOKEN = /\d{4}-\d{2}-\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4}|\b(?:today|present)\b/gi;

function toDate(token, todayIso, label) {
  if (/^(?:today|present)$/i.test(token)) return parseDate(todayIso, label);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(token);
  return parseDate(dmy ? `${dmy[3]}-${pad(dmy[2])}-${pad(dmy[1])}` : token, label);
}

/** Jobs from lines like "TCS: 2019-07-01, 2022-03-31" (dates as YYYY-MM-DD or DD-MM-YYYY; the end may be "today"). */
export function parseStints(text, todayIso = today(), max = 30) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter at least one job, like 2019-07-01, 2022-03-31');
  if (lines.length > max) fail(`Enter at most ${max} jobs`);
  return lines.map((line, i) => {
    const found = [...line.matchAll(DATE_TOKEN)];
    if (found.length !== 2) fail(`Line ${i + 1}: write a start date and an end date, like 2019-07-01, 2022-03-31`);
    const [a, b] = found;
    const start = toDate(a[0], todayIso, `Line ${i + 1} start date`);
    const end = toDate(b[0], todayIso, `Line ${i + 1} end date`);
    if (end < start) fail(`Line ${i + 1}: the end date is before the start date`);
    return { label: line.slice(0, Math.min(a.index, 40)).replace(/[\s:,;|–-]+$/, '') || `Job ${i + 1}`, start, end };
  });
}

/** Sum of calendar durations; days carry into months at 30 days a month, the usual convention for experience certificates. */
function sumSpans(spans) {
  let months = 0;
  let days = 0;
  for (const { start, to } of spans) {
    const r = ymd(start, to);
    months += r.months;
    days += r.d;
  }
  months += Math.floor(days / 30);
  return { y: Math.floor(months / 12), m: months % 12, d: days % 30 };
}

/**
 * Work experience of jobs [{ label, start, end }], sorted by start date. A job runs from `start` to `end`
 * (the end day included when `inclusive`). With `merge`, overlapping or back-to-back jobs count each day once.
 * `gap` is the days between the earlier jobs and this one (negative: this many days overlap them).
 */
export function experience(jobs, { merge = true, inclusive = true } = {}) {
  const spans = jobs
    .map((j) => ({ ...j, to: addDays(j.end, inclusive ? 1 : 0) }))
    .sort((a, b) => a.start - b.start || a.to - b.to);
  let reach = null;
  const detail = spans.map((s) => {
    const days = diffDays(s.start, s.to);
    const gap = reach == null ? null : s.start >= reach ? diffDays(reach, s.start) : -Math.min(diffDays(s.start, reach), days);
    if (reach == null || s.to > reach) reach = s.to;
    return { label: s.label, start: s.start, end: s.end, days, gap, span: ymd(s.start, s.to) };
  });
  const blocks = [];
  for (const s of spans) {
    const last = blocks.at(-1);
    if (last && s.start <= last.to) {
      if (s.to > last.to) last.to = s.to;
    } else blocks.push({ start: s.start, to: s.to });
  }
  const unionDays = blocks.reduce((a, b) => a + diffDays(b.start, b.to), 0);
  const allDays = detail.reduce((a, j) => a + j.days, 0);
  return {
    jobs: detail,
    total: sumSpans(merge ? blocks : spans),
    totalDays: merge ? unionDays : allDays,
    overlapDays: allDays - unionDays,
  };
}

// ---------- sectional mock-test timer ----------

const MAX_SECTIONS = 12;
const MAX_MINUTES = 300;

/** Sections from lines like "Quant, 40" or "40" (a missing name becomes "Section n"). */
export function parseSections(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Add at least one section, like "Quant, 40"');
  if (lines.length > MAX_SECTIONS) fail(`Use at most ${MAX_SECTIONS} sections`);
  return lines.map((line, i) => {
    const m = line.length <= 100 && /^(.*?)[\s,:;=-]*(\d+(?:\.\d+)?)\s*(?:min(?:ute)?s?|m)?$/i.exec(line);
    if (!m) fail(`Line ${i + 1}: write the section name and its minutes, like "Quant, 40"`);
    const minutes = Number(m[2]);
    if (!(minutes > 0 && minutes <= MAX_MINUTES)) fail(`Line ${i + 1}: minutes must be more than 0 and at most ${MAX_MINUTES}`);
    return { label: m[1].trim().slice(0, 40) || `Section ${i + 1}`, minutes };
  });
}

/** Phases for `phaseAt` / `totalMs` in datetime-timer.js. */
export const sectionPhases = (sections) => sections.map(({ label, minutes }) => ({ label, ms: Math.round(minutes * 60000), kind: 'work' }));

/** Schedule rows: section, minutes and the time on the stopwatch when it ends. */
export function planRows(sections) {
  let end = 0;
  return sections.map(({ label, minutes }) => [label, minutes, fmtRemaining((end += Math.round(minutes * 60000)))]);
}

/** Elapsed time at which the next section starts, or null when the last one is over. */
export function nextStart(phases, elapsed) {
  const p = phaseAt(phases, elapsed);
  return p.done ? null : totalMs(phases.slice(0, p.index + 1));
}

/** Pausable stopwatch clock; `now` can be replaced in tests. */
export function createClock(now = () => performance.now()) {
  let base = 0;
  let since = null;
  return {
    get running() { return since !== null; },
    elapsed: () => base + (since === null ? 0 : now() - since),
    start() { if (since === null) since = now(); },
    pause() {
      if (since === null) return;
      base += now() - since;
      since = null;
    },
    reset() { base = 0; since = null; },
    seek(ms) {
      base = ms;
      if (since !== null) since = now();
    },
  };
}
