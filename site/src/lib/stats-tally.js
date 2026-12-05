// Pie-chart angles, frequency tables and cross-tabulations from pasted data. Pure: no DOM access.
import { fail, sum } from '../core/kit.js';
import { lines, clip } from './stats-summary.js';
import { labelValue } from './stats-entry.js';
import { chi2Sf } from './stats-dist.js';

export const MAX_SLICES = 30;
export const MAX_RESPONSES = 2000;
export const MAX_CATEGORIES = 200;
export const MAX_CROSS = 12;

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const isWhole = (x) => Math.abs(x - Math.round(x)) <= 1e-9 * Math.max(1, Math.abs(x));

// ---------- pie chart ----------

/** Lines "label, value" with a value of 0 or more (a trailing ° is ignored). */
export function parseSlices(text) {
  const rows = lines(text);
  if (rows.length < 2) fail('Enter at least 2 categories, one "label, value" pair per line');
  if (rows.length > MAX_SLICES) fail(`At most ${MAX_SLICES} categories`);
  return rows.map((line, i) => {
    const point = labelValue(line.replace(/\s*°$/, ''));
    if (!point) fail(`Line ${i + 1} ("${clip(line)}"): enter a label and a number, for example "Rent, 12000"`);
    if (point.value < 0) fail(`Line ${i + 1} ("${clip(line)}"): a pie-chart value cannot be negative`);
    return { label: point.label || `Category ${i + 1}`, value: point.value };
  });
}

/** part/whole as a reduced fraction such as "2/5"; "—" when the numbers have more than 6 decimals. */
export function fractionText(part, whole) {
  const scale = [1, 10, 100, 1e3, 1e4, 1e5, 1e6].find((k) => isWhole(part * k) && isWhole(whole * k));
  if (scale === undefined || whole * scale > Number.MAX_SAFE_INTEGER) return '—';
  const n = Math.round(part * scale), d = Math.round(whole * scale), g = gcd(n, d);
  if (n === 0) return '0';
  return n === d ? '1' : `${n / g}/${d / g}`;
}

/**
 * Each category's share of the circle. "values" turns values into shares of their sum;
 * "angles" reads angles in degrees and turns them into values of a given total.
 */
export function pieSlices(slices, mode, total) {
  const given = sum(slices.map((s) => s.value));
  if (!(given > 0)) fail(`The ${mode === 'angles' ? 'angles' : 'values'} must add up to more than 0`);
  if (mode === 'angles') {
    if (given > 360 + 1e-9) fail(`The angles add up to ${Number(given.toFixed(6))}°, more than a full circle (360°). In this mode enter each category's angle in degrees.`);
    return { total, listed: given, rows: slices.map((s) => ({ label: s.label, value: (s.value * total) / 360, pct: (100 * s.value) / 360, angle: s.value, fraction: fractionText(s.value, 360) })) };
  }
  return { total: given, listed: 360, rows: slices.map((s) => ({ label: s.label, value: s.value, pct: (100 * s.value) / given, angle: (360 * s.value) / given, fraction: fractionText(s.value, given) })) };
}

// ---------- frequency table and cross-tabulation ----------

/** Responses split at new lines, tabs and commas, trimmed; blanks stay so that two lists keep their positions. */
export function splitResponses(text) {
  const t = String(text).trim();
  const values = t ? t.split(/\r?\n|[\t,]/).map((s) => s.trim()) : [];
  if (values.length > MAX_RESPONSES) fail(`At most ${MAX_RESPONSES} responses`);
  return values;
}

const SORTS = {
  count: (a, b) => b.count - a.count,
  first: () => 0,
  alpha: (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }),
};

const fold = (v, caseSensitive) => (caseSensitive ? v : v.toLowerCase());

/** Categories with counts. A repeated answer keeps the spelling of its first appearance when case is ignored. */
function tally(values, caseSensitive, sort) {
  const seen = new Map();
  for (const v of values) {
    const key = fold(v, caseSensitive), entry = seen.get(key);
    if (entry) entry.count += 1;
    else seen.set(key, { key, label: v, count: 1 });
  }
  return [...seen.values()].sort(SORTS[sort]);
}

/** Counts, percentages, cumulative percentages and pie angles of the non-blank responses. */
export function frequencyTable(values, { caseSensitive, sort }) {
  const answers = values.filter(Boolean), cats = tally(answers, caseSensitive, sort), n = answers.length;
  if (n < 2) fail('Enter at least 2 responses, one per line or separated by commas');
  if (cats.length > MAX_CATEGORIES) fail(`There are ${cats.length} different answers, which is too many for a frequency table of categories. For numbers, use the frequency distribution table (class intervals).`);
  const top = Math.max(...cats.map((c) => c.count));
  let cum = 0;
  return {
    n, blanks: values.length - n, distinct: cats.length, top,
    modes: cats.filter((c) => c.count === top).map((c) => c.label),
    rows: cats.map((c) => { cum += c.count; return { label: c.label, count: c.count, pct: (100 * c.count) / n, cumPct: (100 * cum) / n, angle: (360 * c.count) / n }; }),
  };
}

/** Contingency table of two equally long lists (pairs with a blank answer are left out) with χ², its p-value and Cramér's V. */
export function crosstab(first, second, { caseSensitive, sort }) {
  if (first.length !== second.length) fail(`The two lists must have the same number of responses (${first.length} and ${second.length}); leave an answer blank where it is missing`);
  const pairs = first.map((a, i) => [a, second[i]]).filter(([a, b]) => a && b), n = pairs.length;
  if (n < 2) fail('At least 2 complete pairs of responses are needed');
  const rows = tally(pairs.map((p) => p[0]), caseSensitive, sort), cols = tally(pairs.map((p) => p[1]), caseSensitive, sort);
  if (rows.length > MAX_CROSS || cols.length > MAX_CROSS) fail(`A cross-tabulation can have at most ${MAX_CROSS} categories per variable; combine some answers first`);
  if (rows.length < 2 || cols.length < 2) fail('Each list needs at least 2 different answers to cross-tabulate');
  const at = (cats) => new Map(cats.map((c, i) => [c.key, i]));
  const ri = at(rows), ci = at(cols);
  const counts = rows.map(() => cols.map(() => 0));
  for (const [a, b] of pairs) counts[ri.get(fold(a, caseSensitive))][ci.get(fold(b, caseSensitive))] += 1;
  const rowTotals = counts.map(sum), colTotals = cols.map((_, j) => sum(counts.map((r) => r[j])));
  const expected = rowTotals.map((r) => colTotals.map((c) => (r * c) / n));
  const chi = sum(counts.flatMap((r, i) => r.map((o, j) => (o - expected[i][j]) ** 2 / expected[i][j])));
  const df = (rows.length - 1) * (cols.length - 1);
  return {
    n, dropped: first.length - n, rows: rows.map((r) => r.label), cols: cols.map((c) => c.label),
    counts, rowTotals, colTotals, expected, chi, df, p: chi2Sf(chi, df),
    v: Math.sqrt(chi / (n * Math.min(rows.length - 1, cols.length - 1))),
    small: expected.flat().filter((e) => e < 5).length,
  };
}
