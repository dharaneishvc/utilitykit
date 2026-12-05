// Grouped (frequency-distribution) statistics, as taught in NCERT Class 10–11. Pure: no DOM access.
import { fail, sum } from '../core/kit.js';

const NUM = '[-+\u2212]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?';
const SEP = '\\s*(?:[,:;=|]\\s*|\\s+)';
const CLASS_RE = new RegExp(`^(${NUM})\\s*(?:-|\u2013|\u2014|to)\\s*(${NUM})${SEP}(${NUM})$`, 'i');
const VALUE_RE = new RegExp(`^(${NUM})${SEP}(${NUM})$`, 'i');
const num = (s) => Number(s.replace('\u2212', '-'));

/**
 * Parse a frequency table, one row per line: "10-20 5" (class and frequency) or "12 5" (value and frequency).
 * Returns { rows: [{ lo, hi, x, f, bl, bu }], discrete, adjusted }. bl/bu are true class boundaries:
 * inclusive classes such as 10-19, 20-29 are widened by half the gap (9.5-19.5, ...).
 */
export function parseFreqTable(text, { discrete: allowDiscrete = true, label = 'Frequency table' } = {}) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) fail(`${label}: enter at least 2 rows, one per line (e.g. "10-20 5")`);
  if (lines.length > 500) fail(`${label}: at most 500 rows`);
  const rows = lines.map((l, i) => {
    let m = CLASS_RE.exec(l);
    if (m) return { lo: num(m[1]), hi: num(m[2]), f: num(m[3]) };
    m = VALUE_RE.exec(l);
    if (m) return { x: num(m[1]), f: num(m[2]) };
    return fail(`${label}, line ${i + 1}: write "lower-upper frequency" (e.g. "10-20 5") or "value frequency"`);
  });
  const discrete = rows[0].lo == null;
  if (rows.some((r) => (r.lo == null) !== discrete)) fail(`${label}: use either class intervals or single values on every line, not both`);
  if (discrete && !allowDiscrete) fail(`${label}: enter class intervals such as "10-20 5"`);
  if (rows.some((r) => ![r.f, r.lo ?? r.x, r.hi ?? r.x].every(Number.isFinite))) fail(`${label}: numbers are too large`);
  if (rows.some((r) => r.f < 0)) fail(`${label}: frequencies cannot be negative`);
  if (!(sum(rows.map((r) => r.f)) > 0)) fail(`${label}: total frequency must be greater than 0`);
  let adjusted = false;
  if (discrete) {
    for (const r of rows) { r.bl = r.bu = r.x; }
  } else {
    rows.forEach((r, i) => {
      if (!(r.hi > r.lo)) fail(`${label}, line ${i + 1}: upper limit must be greater than lower limit`);
      if (i && r.lo < rows[i - 1].hi) fail(`${label}, line ${i + 1}: classes must be in increasing order without overlapping`);
      r.x = (r.lo + r.hi) / 2;
    });
    const gaps = rows.slice(1).map((r, i) => r.lo - rows[i].hi);
    const g = gaps.length && gaps.every((v) => Math.abs(v - gaps[0]) < 1e-9) ? gaps[0] : 0;
    if (g > 0) adjusted = true;
    else if (gaps.some((v) => v > 0)) fail(`${label}: gaps between classes must be equal (e.g. 10-19, 20-29) or absent (10-20, 20-30)`);
    for (const r of rows) { r.bl = r.lo - g / 2; r.bu = r.hi + g / 2; }
  }
  return { rows, discrete, adjusted };
}

export const classLabel = (r) => (r.lo == null ? String(r.x) : `${r.lo}–${r.hi}`);

/** Cumulative frequencies of the rows. */
export function cumulative(rows) {
  let c = 0;
  return rows.map((r) => (c += r.f));
}

/** Mean, population and sample variance of a frequency table (class midpoints for intervals). */
export function groupedMoments(rows) {
  const N = sum(rows.map((r) => r.f));
  const m = sum(rows.map((r) => r.f * r.x)) / N;
  const ss = sum(rows.map((r) => r.f * (r.x - m) ** 2));
  return { N, mean: m, ss, varP: ss / N, varS: N > 1 ? ss / (N - 1) : NaN };
}

/**
 * Value below which a fraction p of observations lie: L + (pN − cf)/f × h.
 * Returns { value, i, L, cf, f, h, target }.
 */
export function groupedQuantile(rows, p) {
  const cf = cumulative(rows), N = cf[cf.length - 1], target = p * N;
  let i = cf.findIndex((c, k) => c >= target && rows[k].f > 0);
  if (i < 0) i = rows.length - 1;
  const r = rows[i], prev = i ? cf[i - 1] : 0, h = r.bu - r.bl;
  return { value: r.bl + ((target - prev) / r.f) * h, i, L: r.bl, cf: prev, f: r.f, h, target };
}

/** Mode of grouped data: L + (f₁ − f₀)/(2f₁ − f₀ − f₂) × h. */
export function groupedMode(rows) {
  const top = Math.max(...rows.map((r) => r.f));
  const i = rows.findIndex((r) => r.f === top);
  const f1 = top, f0 = i ? rows[i - 1].f : 0, f2 = i < rows.length - 1 ? rows[i + 1].f : 0;
  const r = rows[i], h = r.bu - r.bl, den = 2 * f1 - f0 - f2;
  if (!(den > 0)) fail('Mode is undefined: the modal class has the same frequency as both neighbouring classes');
  return { value: r.bl + ((f1 - f0) / den) * h, i, L: r.bl, f0, f1, f2, h, modalCount: rows.filter((x) => x.f === top).length };
}

/** Build exclusive classes [start + k·w, start + (k+1)·w) covering the data. */
export function buildClasses(xs, width, start) {
  const max = Math.max(...xs);
  const k = Math.floor((max - start) / width) + 1;
  if (k > 200) fail('That would make more than 200 classes; use a larger class width');
  const counts = new Array(k).fill(0);
  for (const x of xs) counts[Math.min(k - 1, Math.floor((x - start) / width + 1e-9))]++;
  return counts.map((f, i) => ({ lo: start + i * width, hi: start + (i + 1) * width, f }));
}
