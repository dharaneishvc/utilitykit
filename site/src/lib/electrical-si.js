// Engineering-notation parsing/formatting and IEC 60063 preferred-number (E-series) values. Pure.

import { fail } from '../core/kit.js';

const PREFIX = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, m: 1e-3, R: 1, r: 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
const PREFIX_OUT = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];

/** Parse "4.7k", "4k7", "100n", "2.2uF", "10Ω", "1e3" to a number in base units (NaN if invalid). */
export function parseSI(token) {
  const s = String(token).trim().replace(/(ohms?|Ω|F|H|A|V|W)$/i, '').replace(/[−–]/g, '-');
  if (s === '') return NaN;
  if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return Number(s);
  const m = /^([+-]?)(\d*\.?\d*)([pnuµμmRrkKMG])(\d*)$/.exec(s);
  if (!m || (!m[2] && !m[4])) return NaN;
  if (m[4] && m[2].includes('.')) return NaN;
  const v = Number(`${m[2] || '0'}${m[4] ? `.${m[4]}` : ''}`);
  return (m[1] === '-' ? -1 : 1) * v * PREFIX[m[3]];
}

/** Parse a comma/space/newline separated list of SI values. */
export function parseSIList(text, { label = 'Values', min = 1 } = {}) {
  const tokens = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (tokens.length > 1000) fail(`${label}: enter at most 1000 values`);
  const xs = tokens.map((t) => {
    const v = parseSI(t);
    if (!Number.isFinite(v)) fail(`${label}: "${t.slice(0, 20)}" is not a valid value (use e.g. 4.7k, 100n, 2.2u)`);
    return v;
  });
  if (xs.length < min) fail(`${label}: enter at least ${min} value${min > 1 ? 's' : ''}`);
  return xs;
}

/** 4700 → "4.7 kΩ" (4 significant digits). */
export function eng(x, unit = '', digits = 4) {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return `0 ${unit}`.trim();
  const a = Math.abs(x);
  const [f, p] = PREFIX_OUT.find(([f]) => a >= f * 0.99995) || PREFIX_OUT[PREFIX_OUT.length - 1];
  if (a >= 1e12 || a < 1e-15) return `${x.toExponential(digits - 1)} ${unit}`.trim();
  return `${Number((x / f).toPrecision(digits))} ${p}${unit}`.trim();
}

const E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91];
const E96 = [
  100, 102, 105, 107, 110, 113, 115, 118, 121, 124, 127, 130, 133, 137, 140, 143, 147, 150, 154, 158, 162, 165, 169, 174,
  178, 182, 187, 191, 196, 200, 205, 210, 215, 221, 226, 232, 237, 243, 249, 255, 261, 267, 274, 280, 287, 294, 301, 309,
  316, 324, 332, 340, 348, 357, 365, 374, 383, 392, 402, 412, 422, 432, 442, 453, 464, 475, 487, 499, 511, 523, 536, 549,
  562, 576, 590, 604, 619, 634, 649, 665, 681, 698, 715, 732, 750, 768, 787, 806, 825, 845, 866, 887, 909, 931, 953, 976,
];
const every = (xs, k) => xs.filter((_, i) => i % k === 0);

/** Mantissas (1 ≤ m < 10) of each series. */
export const E_SERIES = {
  E6: every(E24, 4).map((x) => x / 10),
  E12: every(E24, 2).map((x) => x / 10),
  E24: E24.map((x) => x / 10),
  E48: every(E96, 2).map((x) => x / 100),
  E96: E96.map((x) => x / 100),
};
export const E_TOLERANCE = { E6: '±20%', E12: '±10%', E24: '±5%', E48: '±2%', E96: '±1%' };

function candidates(x, series) {
  const e = Math.floor(Math.log10(x));
  const out = [];
  for (const d of [e - 1, e, e + 1]) for (const m of E_SERIES[series]) out.push(Number((m * 10 ** d).toPrecision(3)));
  return out;
}

/** Nearest preferred value (log distance). */
export function nearestE(x, series = 'E24') {
  if (!(x > 0)) return NaN;
  return candidates(x, series).reduce((b, c) => (Math.abs(Math.log(c / x)) < Math.abs(Math.log(b / x)) ? c : b));
}

/** Smallest preferred value ≥ x. */
export function nextE(x, series = 'E24') {
  if (!(x > 0)) return NaN;
  return candidates(x, series).find((c) => c >= x * (1 - 1e-9));
}

/** Largest preferred value ≤ x. */
export function prevE(x, series = 'E24') {
  if (!(x > 0)) return NaN;
  return candidates(x, series).filter((c) => c <= x * (1 + 1e-9)).pop();
}
