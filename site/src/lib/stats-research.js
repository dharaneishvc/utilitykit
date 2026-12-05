// Likert scoring and sampling plans for research-methods work. Pure: no DOM access.
import { fail, round, sum } from '../core/kit.js';
import { lines, clip } from './stats-summary.js';
import { toNumber } from './stats-entry.js';

// ---------- Likert scale ----------

export const MAX_ITEMS = 100;
export const MAX_RESPONDENTS = 5000;

export const SCALE_LABELS = {
  3: ['Disagree', 'Neutral', 'Agree'],
  4: ['Strongly disagree', 'Disagree', 'Agree', 'Strongly agree'],
  5: ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'],
  6: ['Strongly disagree', 'Disagree', 'Slightly disagree', 'Slightly agree', 'Agree', 'Strongly agree'],
  7: ['Strongly disagree', 'Disagree', 'Slightly disagree', 'Neutral', 'Slightly agree', 'Agree', 'Strongly agree'],
};

/** Equal-range bands of a k-point scale: width (k − 1)/k, limits shown to 2 decimals (1.00–1.80, 1.81–2.60, … for k = 5). */
export function likertBands(k) {
  const width = (k - 1) / k;
  let lo = 1;
  return Array.from({ length: k }, (_, j) => {
    const hi = round(1 + (j + 1) * width, 2);
    const band = { lo, hi };
    lo = round(hi + 0.01, 2);
    return band;
  });
}

/** Index of the band holding a mean (the mean is rounded to 2 decimals first, as the printed limits are). */
export function bandIndex(bands, mean) {
  const m = round(mean, 2);
  const i = bands.findIndex((b) => m <= b.hi + 1e-9);
  return i < 0 ? bands.length - 1 : i;
}

/** Labels typed by the user, or the standard ones when the box is blank or does not have one label per point. */
export function scaleLabels(text, k) {
  const given = String(text ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return given.length === k ? { labels: given, replaced: false } : { labels: SCALE_LABELS[k], replaced: given.length > 0, given: given.length };
}

/** Item numbers to reverse-code, as a Set of 1-based numbers. */
export function parseItemNumbers(text, count) {
  const out = new Set();
  for (const t of String(text ?? '').split(/[\s,;]+/).filter(Boolean)) {
    const n = Number(t);
    if (!/^\d+$/.test(t) || n < 1 || n > count) fail(`Reverse-coded items: "${clip(t)}" is not an item number from 1 to ${count}`);
    out.add(n);
  }
  return out;
}

/** "label, n1, …, nk" per line (the label may be left out); the last k fields are the counts. */
export function parseCounts(text, k) {
  const rows = lines(text);
  if (!rows.length) fail('Enter at least one item');
  if (rows.length > MAX_ITEMS) fail(`At most ${MAX_ITEMS} items`);
  return rows.map((line, i) => {
    const comma = /[,\t]/.test(line);
    const parts = (comma ? line.split(/[,\t]/) : line.split(/\s+/)).map((s) => s.trim());
    if (parts.length < k) fail(`Item ${i + 1}: enter the label followed by ${k} counts, e.g. "Label, ${Array.from({ length: k }, (_, j) => 10 + j).join(', ')}"`);
    const counts = parts.slice(-k).map((t) => {
      if (!/^\d{1,9}$/.test(t)) fail(`Item ${i + 1}: "${clip(t)}" is not a whole-number count (each line is a label followed by ${k} counts)`);
      return Number(t);
    });
    return { label: parts.slice(0, -k).join(comma ? ', ' : ' ').trim() || `Item ${i + 1}`, counts };
  });
}

const MISSING = /^(?:|-|–|—|na|n\/a)$/i;

/** One respondent per line, one answer (1…k) per item; "-" or a blank marks a missing answer. */
export function parseRaw(text, k) {
  const rows = lines(text);
  if (!rows.length) fail('Enter at least one respondent');
  if (rows.length > MAX_RESPONDENTS) fail(`At most ${MAX_RESPONDENTS} respondents`);
  const answers = rows.map((line, r) => (/[,\t;]/.test(line) ? line.split(/[,\t;]/) : line.split(/\s+/)).map((s, c) => {
    const t = s.trim();
    if (MISSING.test(t)) return null;
    const v = Number(t);
    if (!/^\d+$/.test(t) || v < 1 || v > k) fail(`Respondent ${r + 1}, answer ${c + 1}: "${clip(t)}" is not a whole number from 1 to ${k} (use - for a missing answer)`);
    return v;
  }));
  const m = answers[0].length;
  if (m > MAX_ITEMS) fail(`At most ${MAX_ITEMS} items per respondent`);
  const bad = answers.findIndex((a) => a.length !== m);
  if (bad >= 0) fail(`Respondent ${bad + 1} has ${answers[bad].length} answers but respondent 1 has ${m}`);
  const items = Array.from({ length: m }, (_, j) => {
    const counts = new Array(k).fill(0);
    for (const a of answers) if (a[j] != null) counts[a[j] - 1]++;
    return { label: `Item ${j + 1}`, counts };
  });
  return { items, answers };
}

/**
 * Per-item mean, SD, % in the top boxes, band and rank (after reversing the items in `reverse`), the grand mean
 * and, for raw answers, each complete respondent's total score.
 */
export function analyseLikert(items, k, reverse, answers = null) {
  const bands = likertBands(k), top = k === 3 ? 1 : 2;
  const stats = items.map((it, i) => {
    const reversed = reverse.has(i + 1);
    const f = reversed ? [...it.counts].reverse() : it.counts;
    const n = sum(f);
    if (!n) fail(`Item ${i + 1} (${clip(it.label)}) has no responses`);
    const mean = sum(f.map((c, j) => c * (j + 1))) / n;
    const sd = n > 1 ? Math.sqrt(sum(f.map((c, j) => c * (j + 1 - mean) ** 2)) / (n - 1)) : null;
    return { label: it.label, reversed, n, mean, sd, agree: (100 * sum(f.slice(k - top))) / n, band: bandIndex(bands, mean) };
  });
  for (const s of stats) s.rank = 1 + stats.filter((o) => o.mean > s.mean + 1e-9).length;
  const grand = sum(stats.map((s) => s.mean)) / stats.length;
  const out = { k, top, bands, items: stats, grand, grandBand: bandIndex(bands, grand) };
  if (answers) {
    out.totals = answers.map((a) => (a.every((v) => v != null) ? sum(a.map((v, i) => (reverse.has(i + 1) ? k + 1 - v : v))) : null));
    out.complete = out.totals.filter((t) => t != null);
  }
  return out;
}

// ---------- sampling plans ----------

/** Unit number ⌊start + (i − 1)·N/n⌋ of a systematic sample (i from 1), in exact integer arithmetic. */
export const systematicUnit = (N, n, start, i) => start + Number((BigInt(i - 1) * BigInt(N)) / BigInt(n));

/** Whole numbers close to `shares` that add up to `total` (largest remainders get the extra units). */
export function roundToTotal(shares, total) {
  const base = shares.map((x) => Math.floor(x + 1e-9));
  let left = total - sum(base);
  const order = shares.map((x, i) => [x - base[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    base[i] += 1;
    left -= 1;
  }
  return base;
}

const WEIGHT = {
  proportional: (s) => s.size,
  equal: () => 1,
  neyman: (s) => s.size * s.sd,
  cost: (s) => (s.size * s.sd) / Math.sqrt(s.cost),
};

/** Strata "name, size, SD, cost" per line (SD and cost optional). */
export function parseStrata(text) {
  const rows = lines(text);
  if (rows.length < 2) fail('Enter at least 2 strata, one per line');
  if (rows.length > 50) fail('At most 50 strata');
  return rows.map((line, i) => {
    const [name, size, sd, cost] = line.split(/[,\t]/).map((s) => s.trim());
    const label = name || `Stratum ${i + 1}`;
    if (!/^\d{1,12}$/.test(size ?? '') || Number(size) < 1) fail(`${clip(label)}: the size must be a whole number of at least 1 (line format: name, size, SD, cost)`);
    const opt = (t, what, ok) => {
      if (!t) return null;
      const v = toNumber(t);
      if (!ok(v)) fail(`${clip(label)}: the ${what} must be a number${what === 'cost' ? ' above 0' : ' of 0 or more'}`);
      return v;
    };
    return { name: label, size: Number(size), sd: opt(sd, 'standard deviation', (v) => v >= 0), cost: opt(cost, 'cost', (v) => v > 0) };
  });
}

const NEEDS = { neyman: ['sd'], cost: ['sd', 'cost'] };
const NEED_NAMES = { sd: 'SD', cost: 'cost per unit' };

/** Whole-number allocation of n units to strata; a stratum never gets more than its size and the surplus moves to the others. */
export function allocate(strata, n, method) {
  if (n > sum(strata.map((s) => s.size))) fail('The total sample cannot be larger than the population (the sum of the stratum sizes)');
  const need = NEEDS[method] ?? [];
  if (strata.some((s) => need.some((f) => s[f] == null))) fail(`This allocation needs the ${need.map((f) => NEED_NAMES[f]).join(' and ')} of every stratum (line format: name, size, SD, cost)`);
  const alloc = new Array(strata.length).fill(null);
  let open = strata.map((_, i) => i), left = n;
  while (open.length) {
    if (left === 0) {
      for (const i of open) alloc[i] = 0;
      break;
    }
    const w = open.map((i) => WEIGHT[method](strata[i])), total = sum(w);
    if (!(total > 0)) fail(open.length === strata.length ? 'The standard deviations are all zero, so this allocation is undefined' : `After taking whole strata, the others have a standard deviation of 0, so the remaining ${left} units cannot be allocated this way`);
    const share = w.map((x) => (left * x) / total);
    const over = open.filter((i, j) => share[j] > strata[i].size + 1e-9);
    if (!over.length) {
      roundToTotal(share, left).forEach((v, j) => { alloc[open[j]] = v; });
      break;
    }
    for (const i of over) {
      alloc[i] = strata[i].size;
      left -= strata[i].size;
    }
    open = open.filter((i) => !over.includes(i));
  }
  return alloc;
}

/** Design effect 1 + (m − 1)ρ, the inflated sample and the number of clusters of size m. */
export function clusterDesign(m, icc, nSrs) {
  const deff = 1 + (m - 1) * icc;
  const clusters = Math.ceil(round((nSrs * deff) / m, 9));
  return { deff, adjusted: Math.ceil(round(nSrs * deff, 9)), clusters, whole: clusters * m };
}
