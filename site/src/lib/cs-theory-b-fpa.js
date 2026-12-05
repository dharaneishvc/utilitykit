// IFPUG function point analysis: counts and ratings in, unadjusted and adjusted function points out. Pure.

import { fail, parseList, sum } from '../core/kit.js';
import { lines } from './cs-parse.js';

// Weights for low, average and high complexity (IFPUG Counting Practices Manual).
export const TYPES = {
  EI: ['External inputs (EI)', [3, 4, 6]],
  EO: ['External outputs (EO)', [4, 5, 7]],
  EQ: ['External inquiries (EQ)', [3, 4, 6]],
  ILF: ['Internal logical files (ILF)', [7, 10, 15]],
  EIF: ['External interface files (EIF)', [5, 7, 10]],
};
export const GSC_COUNT = 14;
const MAX_COUNT = 1e6;

/** "type, low, average, high" lines. A type may be repeated and its counts add up; the result is { EI: [low, average, high], ... }. */
export function parseCounts(text) {
  const counts = Object.fromEntries(Object.keys(TYPES).map((t) => [t, [0, 0, 0]]));
  const ls = lines(text);
  if (!ls.length) fail('Counts: enter one line per function type, e.g. EI, 0, 20, 0');
  ls.forEach((l, i) => {
    const [type, ...nums] = l.split(/[\s,;]+/).filter(Boolean);
    const key = String(type).toUpperCase();
    const where = `Counts (line ${i + 1})`;
    if (!Object.hasOwn(TYPES, key)) fail(`${where}: start with EI, EO, EQ, ILF or EIF`);
    if (nums.length !== 3) fail(`${where}: write "${key}, low, average, high"`);
    nums.forEach((x, j) => {
      const n = Number(x);
      if (!Number.isInteger(n) || n < 0 || n > MAX_COUNT) fail(`${where}: counts are whole numbers from 0 to ${MAX_COUNT}`);
      counts[key][j] += n;
    });
  });
  return counts;
}

/** The 14 general system characteristics, each rated 0 to 5. */
export function parseRatings(text) {
  const xs = parseList(text, { min: 1, label: 'General system characteristics' });
  if (xs.length !== GSC_COUNT) fail(`General system characteristics: enter exactly ${GSC_COUNT} ratings (you entered ${xs.length})`);
  if (xs.some((x) => !Number.isInteger(x) || x < 0 || x > 5)) fail('General system characteristics: every rating is a whole number from 0 to 5');
  return xs;
}

/**
 * UFP = Σ count × weight; VAF = 0.65 + 0.01 × ΣFᵢ; AFP = UFP × VAF; LOC = AFP × LOC per FP; effort = AFP ÷ FP per person-month.
 * `rows` holds each type's counts, weights and function points.
 */
export function functionPoints(counts, ratings, locPerFp, perMonth) {
  const rows = Object.entries(TYPES).map(([key, [name, weights]]) => {
    const c = counts[key];
    return { key, name, counts: c, weights, fp: sum(c.map((n, j) => n * weights[j])) };
  });
  const ufp = sum(rows.map((r) => r.fp));
  const tdi = sum(ratings);
  const afp = (ufp * (65 + tdi)) / 100;
  return { rows, ufp, tdi, vaf: (65 + tdi) / 100, afp, loc: afp * locPerFp, effort: afp / perMonth };
}
