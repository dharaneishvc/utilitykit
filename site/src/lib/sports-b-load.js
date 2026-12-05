// Training load from a session log: session-RPE load, weekly load, monotony, strain and the acute:chronic workload ratio (ACWR). Pure: no DOM.

import { fail, mean, round, sum } from '../core/kit.js';

export const MAX_LINES = 120;
export const MAX_DAY = 200;

/** Daily loads (RPE × minutes, in arbitrary units) from lines of "day, RPE, minutes"; days without a line are 0 and sessions on one day add up. */
export function parseLog(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter at least one session: day, RPE, minutes');
  if (lines.length > MAX_LINES) fail(`Enter at most ${MAX_LINES} sessions, one per line`);
  const loads = [];
  lines.forEach((line, i) => {
    const who = `Line ${i + 1}: `;
    const tokens = line.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length !== 3) fail(`${who}use "day, RPE, minutes", for example 3, 7, 60`);
    const [day, rpe, minutes] = tokens.map((t) => {
      const n = Number(t);
      return Number.isFinite(n) ? n : fail(`${who}"${t.slice(0, 20)}" is not a number`);
    });
    if (!Number.isInteger(day) || day < 1 || day > MAX_DAY) fail(`${who}the day must be a whole number from 1 to ${MAX_DAY}`);
    if (rpe < 0 || rpe > 10) fail(`${who}the RPE must be between 0 and 10`);
    if (!(minutes > 0 && minutes <= 1440)) fail(`${who}the minutes must be above 0 and at most 1440`);
    loads[day - 1] = (loads[day - 1] ?? 0) + rpe * minutes;
  });
  return Array.from(loads, (x) => x ?? 0);
}

// Moving averages of `xs` over `n` days; null until a full window of days is behind each day.
const rolling = (xs, n) => xs.map((_, t) => (t + 1 >= n ? mean(xs.slice(t + 1 - n, t + 1)) : null));

// Exponentially weighted moving average with λ = 2 ÷ (n + 1), started from the first day's load.
function ewma(xs, n) {
  const lambda = 2 / (n + 1);
  let e = xs[0];
  return xs.map((x, t) => {
    if (t) e = lambda * x + (1 - lambda) * e;
    return t + 1 >= n ? e : null;
  });
}

/** One row per day: its load, the acute and chronic loads and their ratio (null where the window is not yet full or the chronic load is 0). */
export function workload(loads, { acute, chronic, method }) {
  const average = method === 'ewma' ? ewma : rolling;
  const a = average(loads, acute);
  const c = average(loads, chronic);
  return loads.map((load, t) => ({ day: t + 1, load, acute: a[t], chronic: c[t], acwr: c[t] > 0 ? a[t] / c[t] : null }));
}

/** Load, monotony (mean ÷ sample standard deviation) and strain (load × monotony) of the 7 days ending on the last day; monotony is null when the days do not vary. */
export function week(loads) {
  const days = loads.slice(-7);
  const total = sum(days);
  const m = total / 7;
  const sd = Math.sqrt(sum(days.map((x) => (x - m) ** 2)) / 6);
  const monotony = sd > 1e-9 * m ? m / sd : null;
  return { total, monotony, strain: monotony == null ? null : total * monotony };
}

/** Change (%) of the last 7 days' load on the 7 days before; null without 14 days or when the earlier week was 0. */
export function weekChange(loads) {
  if (loads.length < 14) return null;
  const earlier = sum(loads.slice(-14, -7));
  return earlier > 0 ? ((sum(loads.slice(-7)) - earlier) / earlier) * 100 : null;
}

/** Zone of an ACWR, judged on the value as shown (two decimals). */
export function acwrBand(acwr) {
  const x = round(acwr, 2);
  if (x < 0.8) return 'Low (below 0.8)';
  if (x <= 1.3) return 'Sweet spot (0.8 to 1.3)';
  return x <= 1.5 ? 'Caution (1.3 to 1.5)' : 'High (above 1.5)';
}

export const MONOTONY_FLAG = 2;

/** Everything the tool shows, from the log text. */
export function monitor(text, { acute, chronic, method }) {
  if (acute >= chronic) fail('The chronic window must be longer than the acute window');
  const loads = parseLog(text);
  if (loads.length < 7) fail(`The log must cover at least 7 days, but its last day is day ${loads.length}`);
  const days = workload(loads, { acute, chronic, method });
  return { days, last: days[days.length - 1], week: week(loads), change: weekChange(loads) };
}
