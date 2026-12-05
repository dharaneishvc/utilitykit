// Statistical process control: control chart limits and process capability. Pure: no DOM access.
import { fail, sum, mean, parseList } from '../core/kit.js';
import { lgamma, normCdf, normInv } from './stats-dist.js';
import { sampleSd, lines } from './stats-summary.js';

const MAX_POINTS = 200;
export const SIGMA_SHIFT = 1.5; // the Motorola long-term drift convention

// Published SPC constants for subgroup sizes 2–25 and 3σ limits: [d₂, A₂, D₃, D₄]
// (ASTM STP 15D; Montgomery, Introduction to Statistical Quality Control, appendix VI).
const SPC = [
  [1.128, 1.880, 0, 3.267], [1.693, 1.023, 0, 2.574], [2.059, 0.729, 0, 2.282], [2.326, 0.577, 0, 2.114],
  [2.534, 0.483, 0, 2.004], [2.704, 0.419, 0.076, 1.924], [2.847, 0.373, 0.136, 1.864], [2.970, 0.337, 0.184, 1.816],
  [3.078, 0.308, 0.223, 1.777], [3.173, 0.285, 0.256, 1.744], [3.258, 0.266, 0.283, 1.717], [3.336, 0.249, 0.307, 1.693],
  [3.407, 0.235, 0.328, 1.672], [3.472, 0.223, 0.347, 1.653], [3.532, 0.212, 0.363, 1.637], [3.588, 0.203, 0.378, 1.622],
  [3.640, 0.194, 0.391, 1.608], [3.689, 0.187, 0.403, 1.597], [3.735, 0.180, 0.415, 1.585], [3.778, 0.173, 0.425, 1.575],
  [3.819, 0.167, 0.434, 1.566], [3.858, 0.162, 0.443, 1.557], [3.895, 0.157, 0.451, 1.548], [3.931, 0.153, 0.459, 1.541],
];

/**
 * Control chart constants for subgroup size n (2–25) and k-sigma limits. The range-chart constants come from the
 * published table (k = 3) and scale linearly with k; the standard-deviation constants follow from the exact c₄.
 */
export function spcConstants(n, k = 3) {
  const [d2, A2, D3, D4] = SPC[n - 2], f = k / 3;
  const c4 = Math.sqrt(2 / (n - 1)) * Math.exp(lgamma(n / 2) - lgamma((n - 1) / 2)), c5 = Math.sqrt(1 - c4 * c4);
  return {
    d2, A2: A2 * f, D3: k === 3 ? D3 : Math.max(0, 1 - (D4 - 1) * f), D4: 1 + (D4 - 1) * f,
    c4, A3: k / (c4 * Math.sqrt(n)), B3: Math.max(0, 1 - (k * c5) / c4), B4: 1 + (k * c5) / c4,
  };
}

/** One chart: plotted values (null = not defined), centre line, per-point limits and a status per point. */
function panel(name, values, cl, ucl, lcl) {
  const at = (limit, i) => (Array.isArray(limit) ? limit[i] : limit);
  const U = values.map((_, i) => at(ucl, i)), L = values.map((_, i) => at(lcl, i));
  const status = values.map((v, i) => (v == null ? '—' : v > U[i] ? 'Above UCL' : v < L[i] ? 'Below LCL' : 'In control'));
  return { name, values, cl, ucl: U, lcl: L, status };
}

function subgroups(text) {
  const groups = lines(text).map((l, i) => parseList(l, { label: `Subgroup ${i + 1}`, min: 2 }));
  if (groups.length < 2) fail('Enter at least 2 subgroups, one per line');
  if (groups.length > MAX_POINTS) fail(`At most ${MAX_POINTS} subgroups`);
  const n = groups[0].length, odd = groups.findIndex((g) => g.length !== n);
  if (odd >= 0) fail(`Every subgroup needs the same number of values (subgroup 1 has ${n}, subgroup ${odd + 1} has ${groups[odd].length})`);
  if (n > 25) fail('Subgroup size must be between 2 and 25');
  return groups;
}

// X̄ with a spread chart: the statistic, the constants for X̄ limits, spread limits and σ̂, and their labels.
const SPREAD = {
  'xbar-r': { name: 'R', stat: (g) => Math.max(...g) - Math.min(...g), keys: ['A2', 'D3', 'D4', 'd2'], labels: ['A₂', 'D₃', 'D₄', 'd₂'] },
  'xbar-s': { name: 'S', stat: sampleSd, keys: ['A3', 'B3', 'B4', 'c4'], labels: ['A₃', 'B₃', 'B₄', 'c₄'] },
};

function xbarChart(kind, text, k) {
  const { name, stat, keys, labels } = SPREAD[kind], groups = subgroups(text), n = groups[0].length, c = spcConstants(n, k);
  const means = groups.map(mean), spreads = groups.map(stat), grand = mean(means), bar = mean(spreads), [a, lo, hi, scale] = keys.map((key) => c[key]);
  return {
    panels: [panel('X̄', means, grand, grand + a * bar, grand - a * bar), panel(name, spreads, bar, hi * bar, lo * bar)],
    constants: [['n', n], ...keys.map((key, i) => [labels[i], c[key]])], sigma: bar / scale,
  };
}

function individualsChart(text, k) {
  const xs = parseList(text, { min: 3, label: 'Data' });
  if (xs.length > MAX_POINTS) fail(`At most ${MAX_POINTS} values`);
  const c = spcConstants(2, k), mr = xs.slice(1).map((x, i) => Math.abs(x - xs[i]));
  const centre = mean(xs), mrBar = mean(mr), e2 = k / c.d2;
  return {
    panels: [panel('X', xs, centre, centre + e2 * mrBar, centre - e2 * mrBar), panel('MR', [null, ...mr], mrBar, c.D4 * mrBar, c.D3 * mrBar)],
    constants: [['E₂', e2], ['D₃', c.D3], ['D₄', c.D4], ['d₂', c.d2]], sigma: mrBar / c.d2,
  };
}

/** Counts and sample sizes from lines of "count" or "count, sample size"; n fills in a missing sample size. */
function attributeData(kind, text, n) {
  const rows = lines(text).map((l, i) => parseList(l, { label: `Line ${i + 1}` }));
  if (rows.length < 2) fail('Enter at least 2 subgroups, one per line');
  if (rows.length > MAX_POINTS) fail(`At most ${MAX_POINTS} subgroups`);
  const counts = [], sizes = [];
  rows.forEach(([count, size = n], i) => {
    const line = `Line ${i + 1}`;
    if (rows[i].length > (kind === 'c' ? 1 : 2)) fail(kind === 'c' ? `${line}: a c chart takes one count per line (use the u chart when the sample size varies)` : `${line}: enter "count" or "count, sample size"`);
    if (!Number.isInteger(count) || count < 0) fail(`${line}: the count must be a whole number, 0 or more`);
    if (kind !== 'c') {
      if (size == null) fail('Enter the sample size n, or give "count, sample size" on every line');
      if (!(size > 0) || (kind !== 'u' && !Number.isInteger(size))) fail(`${line}: the sample size must be ${kind === 'u' ? 'positive' : 'a positive whole number'}`);
      if (kind !== 'u' && count > size) fail(`${line}: the count (${count}) cannot exceed the sample size (${size})`);
    }
    counts.push(count);
    sizes.push(size);
  });
  return { counts, sizes };
}

function attributeChart(kind, text, k, n) {
  const { counts, sizes } = attributeData(kind, text, n);
  const total = sum(counts), cells = counts.length;
  if (kind === 'c') {
    const bar = total / cells, half = k * Math.sqrt(bar);
    return { panels: [panel('c', counts, bar, bar + half, Math.max(0, bar - half))], info: [] };
  }
  const info = [[kind === 'u' ? 'Units' : 'Sample size', sizes], ['Count', counts]];
  if (kind === 'u') {
    const bar = total / sum(sizes), half = sizes.map((m) => k * Math.sqrt(bar / m));
    return { panels: [panel('u', counts.map((c, i) => c / sizes[i]), bar, half.map((h) => bar + h), half.map((h) => Math.max(0, bar - h)))], info };
  }
  const bar = total / sum(sizes), spread = (m) => k * Math.sqrt((bar * (1 - bar)) / m);
  if (kind === 'p') {
    return { panels: [panel('p', counts.map((c, i) => c / sizes[i]), bar, sizes.map((m) => Math.min(1, bar + spread(m))), sizes.map((m) => Math.max(0, bar - spread(m))))], info };
  }
  const m = sizes[0];
  if (sizes.some((s) => s !== m)) fail('An np chart needs the same sample size in every subgroup (use the p chart when it varies)');
  const half = m * spread(m);
  return { panels: [panel('np', counts, m * bar, Math.min(m, m * bar + half), Math.max(0, m * bar - half))], info };
}

/** Control chart of `kind` (xbar-r | xbar-s | imr | p | np | c | u) from the entered data with k-sigma limits. */
export function controlChart(kind, text, k, n) {
  if (kind in SPREAD) return { info: [], ...xbarChart(kind, text, k) };
  if (kind === 'imr') return { info: [], ...individualsChart(text, k) };
  return attributeChart(kind, text, k, n);
}

/** Fraction of a normal process outside the specification, plus capability indices (within σ for Cp/Cpk, overall σ for Pp/Ppk). */
export function capability({ lsl, usl, mean: mu, sd, sdw }) {
  const indices = (s) => ({ cp: (usl - lsl) / (6 * s), cpu: (usl - mu) / (3 * s), cpl: (mu - lsl) / (3 * s) });
  const within = indices(sdw ?? sd), overall = indices(sd);
  const below = normCdf((lsl - mu) / sd), above = normCdf((mu - usl) / sd), outside = below + above;
  return {
    ...within, cpk: Math.min(within.cpu, within.cpl),
    pp: overall.cp, ppk: Math.min(overall.cpu, overall.cpl),
    ppmBelow: below * 1e6, ppmAbove: above * 1e6, ppm: outside * 1e6, yieldPct: (1 - outside) * 100,
    zBench: outside <= 0 ? Infinity : -normInv(Math.min(1, outside)),
  };
}

/** Sigma level (with the 1.5σ shift) for a defect rate in parts per million; Infinity when there are no defects. */
export const sigmaFromDpmo = (dpmo) => (dpmo <= 0 ? Infinity : -normInv(dpmo / 1e6) + SIGMA_SHIFT);
/** Defects per million opportunities at a sigma level (with the 1.5σ shift). */
export const dpmoFromSigma = (sigma) => normCdf(SIGMA_SHIFT - sigma) * 1e6;
