import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { round, UserError } from '../../site/src/core/kit.js';
import { normCdf, tInv, tTwoTail } from '../../site/src/lib/stats-dist.js';
import { studentizedRange, rangeProb, integrate } from '../../site/src/lib/stats-tukey.js';
import { distribution } from '../../site/src/lib/stats-continuous.js';
import { parseGroups, postHoc, letterGroups, parseCells, twoWayReplicated } from '../../site/src/lib/stats-anova.js';
import { jacobiEigen, parseTable, pca } from '../../site/src/lib/stats-multivariate.js';
import { spcConstants, controlChart, capability, sigmaFromDpmo, dpmoFromSigma } from '../../site/src/lib/stats-quality.js';
import { DIXON_Q, dixon, grubbs, grubbsCritical } from '../../site/src/lib/stats-outlier.js';
import { ss, sampleSd, lines, clip } from '../../site/src/lib/stats-summary.js';

const tools = await loadTools({ cats: ['stats'], strict: true });
// R's ptukey and qtukey: studentized range CDF and quantile for k means and df error degrees of freedom
const ptukey = (q, k, df) => studentizedRange(k, df).cdf(q);
const qtukey = (p, k, df) => studentizedRange(k, df).quantile(p);
const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, raw, label) => {
  const rows = out(id, raw).rows;
  const found = label == null ? rows[0] : rows.find((x) => x.label.startsWith(label));
  assert.ok(found, `${id}: no row "${label}"`);
  return found.value;
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);
const err = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should be rejected`);
  if (pattern) assert.match(r.error, pattern);
};

test('the seven tools sit in declared Statistics topics', () => {
  const topics = CATEGORIES.find((c) => c.id === 'stats')?.topics ?? assert.fail('stats category has no topics');
  const groups = {
    'continuous-distributions-extra': 'Distributions',
    'anova-post-hoc': 'Hypothesis tests',
    'two-way-anova-replication': 'Hypothesis tests',
    'outlier-tests': 'Descriptive statistics',
    pca: 'Multivariate statistics',
    'control-chart-limits': 'Quality control',
    'process-capability': 'Quality control',
  };
  for (const [id, group] of Object.entries(groups)) {
    assert.equal(tool(id).group, group, id);
    assert.ok(topics.includes(group), `${group} is not a stats topic`);
  }
});

// Montgomery, Design and Analysis of Experiments, plasma etching example (etch rate by RF power, n = 5)
const ETCH = '160 W: 575 542 530 539 570\n180 W: 565 593 590 579 610\n200 W: 600 651 610 637 629\n220 W: 725 700 715 685 710';
// Montgomery, battery life by material (A) and temperature (B), n = 4 replicates
const BATTERY = ['M1 | 15F: 130 155 74 180', 'M1 | 70F: 34 40 80 75', 'M1 | 125F: 20 70 82 58', 'M2 | 15F: 150 188 159 126', 'M2 | 70F: 136 122 106 115',
  'M2 | 125F: 25 70 58 45', 'M3 | 15F: 138 110 168 160', 'M3 | 70F: 174 120 150 139', 'M3 | 125F: 96 104 82 60'].join('\n');
// Montgomery, Introduction to Statistical Quality Control: piston ring diameters, 25 samples of 5
const RINGS = `74.030 74.002 74.019 73.992 74.008
73.995 73.992 74.001 74.011 74.004
73.988 74.024 74.021 74.005 74.002
74.002 73.996 73.993 74.015 74.009
73.992 74.007 74.015 73.989 74.014
74.009 73.994 73.997 73.985 73.993
73.995 74.006 73.994 74.000 74.005
73.985 74.003 73.993 74.015 73.988
74.008 73.995 74.009 74.005 74.004
73.998 74.000 73.990 74.007 73.995
73.994 73.998 73.994 73.995 73.990
74.004 74.000 74.007 74.000 73.996
73.983 74.002 73.998 73.997 74.012
74.006 73.967 73.994 74.000 73.984
74.012 74.014 73.998 73.999 74.007
74.000 73.984 74.005 73.998 73.996
73.994 74.012 73.986 74.005 74.007
74.006 74.010 74.018 74.003 74.000
73.984 74.002 74.003 74.005 73.997
74.000 74.010 74.013 74.020 74.003
73.982 74.001 74.015 74.005 73.996
74.004 73.999 73.990 74.006 74.009
74.010 73.989 73.990 74.009 74.014
74.015 74.008 73.993 74.000 74.010
73.982 73.984 73.995 74.017 74.013`;
const OJ = '12 15 8 10 4 7 16 9 14 10 5 6 17 12 22 8 10 5 13 11 20 18 24 15 9 12 7 13 9 6'.split(' ').join('\n'); // 30 samples of 50 cans
const PCB = '21 24 16 12 15 5 28 20 31 25 20 24 16 19 10 17 13 22 18 39 30 24 16 19 17 15'.split(' ').join('\n'); // defects per board
const U_DATA = '6 4 8 10 9 12 16 2 3 10 9 15 8 10 8 2 7 1 7 13'.split(' ').map((c) => `${c}, 5`).join('\n'); // 5 boards per sample
// Lindsay Smith, A tutorial on principal components analysis
const LINDSAY = '2.5 2.4\n0.5 0.7\n2.2 2.9\n1.9 2.2\n3.1 3.0\n2.3 2.7\n2 1.6\n1 1.1\n1.5 1.6\n1.1 0.9';

test('shared helpers: sums of squares, sample SD, line splitting and clipping', () => {
  near(ss([1, 2, 3, 4]), 5, 1e-12);
  near(sampleSd([2, 4, 4, 4, 5, 5, 7, 9]), 2.13809, 1e-5);
  assert.ok(Number.isNaN(sampleSd([5])));
  assert.deepEqual(lines('a\r\n\r\n  b  \nc\n'), ['a', 'b', 'c']);
  assert.equal(clip('short'), 'short');
  assert.equal(clip('x'.repeat(50)), `${'x'.repeat(40)}…`);
  assert.equal(clip('abcdef', 3), 'abc…');
});

test('studentized range reproduces published critical values to 3 decimals', () => {
  assert.equal(round(qtukey(0.95, 3, 12), 3), 3.773);
  assert.equal(round(qtukey(0.95, 4, 20), 3), 3.958);
  assert.equal(round(qtukey(0.99, 3, 10), 3), 5.27);
  assert.equal(round(qtukey(0.95, 4, 16), 2), 4.05);
  assert.equal(round(qtukey(0.95, 3, 1), 2), 26.98);
  // Standard 5% table, k = 2…10 (Harter / Pearson & Hartley), plus the 1% row for 10 df
  const table = {
    5: [3.635, 4.602, 5.218, 5.673, 6.033, 6.33, 6.582, 6.801, 6.995],
    10: [3.151, 3.877, 4.327, 4.654, 4.912, 5.124, 5.304, 5.46, 5.598],
    20: [2.95, 3.578, 3.958, 4.232, 4.445, 4.62, 4.768, 4.895, 5.008],
    30: [2.888, 3.486, 3.845, 4.102, 4.302, 4.464, 4.602, 4.72, 4.824],
    60: [2.829, 3.399, 3.737, 3.977, 4.163, 4.314, 4.441, 4.55, 4.646],
    120: [2.8, 3.356, 3.685, 3.917, 4.096, 4.241, 4.363, 4.468, 4.56],
  };
  for (const [df, row] of Object.entries(table)) row.forEach((q, i) => near(qtukey(0.95, i + 2, +df), q, 6e-4));
  [4.482, 5.27, 5.769, 6.136, 6.428, 6.669, 6.875, 7.055, 7.213].forEach((q, i) => near(qtukey(0.99, i + 2, 10), q, 6e-4));
  // Infinite df is the range of normal samples: 2.772, 3.314, 3.633, 3.858
  [2.772, 3.314, 3.633, 3.858].forEach((q, i) => near(qtukey(0.95, i + 2, Infinity), q, 6e-4));
  near(qtukey(0.95, 4, 1e6), qtukey(0.95, 4, Infinity), 1e-4);
});

test('studentized range is exact for two means and consistent as a distribution', () => {
  // With k = 2 the range is |t|·√2, so q = √2·t(1 − α/2, df)
  for (const df of [1, 2, 5, 12, 30, 120]) {
    for (const alpha of [0.1, 0.05, 0.01]) near(qtukey(1 - alpha, 2, df), Math.SQRT2 * tInv(1 - alpha / 2, df), 1e-9);
  }
  for (const [k, df] of [[3, 12], [5, 7], [10, 40], [20, 1], [8, 500]]) {
    const range = studentizedRange(k, df);
    let prev = 0;
    for (let q = 0.05; q < 60; q += 0.05) {
      const c = range.cdf(q);
      assert.ok(c >= prev - 1e-12 && c <= 1, `cdf not monotone at k=${k} df=${df} q=${q}`);
      prev = c;
    }
    for (const p of [0.01, 0.5, 0.9, 0.95, 0.999]) near(range.cdf(range.quantile(p)), p, 1e-9);
    near(range.sf(3) + range.cdf(3), 1, 1e-12);
    assert.equal(range.cdf(0), 0);
    assert.equal(range.cdf(1e300), 1);
  }
  near(ptukey(3.773, 3, 12), 0.95, 1e-4);
});

test('range-of-normals CDF: interpolant matches direct quadrature', () => {
  for (const k of [2, 3, 5, 10, 20]) {
    const F = studentizedRange(k, Infinity).cdf;
    for (let w = 0.3; w < 15; w += 0.37) near(F(w), rangeProb(w, k), 1e-8);
  }
  // The range of two standard normals is |N(0, 2)|: P(R ≤ w) = erf(w/2)
  near(rangeProb(1.5, 2), 2 * normCdf(1.5 / Math.SQRT2) - 1, 1e-13);
  // Independent check of a k = 3 value by integrating over the whole real line
  const phi = (x) => Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
  near(rangeProb(1.5, 3), 3 * integrate((x) => phi(x) * (normCdf(x) - normCdf(x - 1.5)) ** 2, -9, 11, 40), 1e-12);
});

test('SPC constants: built-in table agrees with the exact range distribution and the published S-chart values', () => {
  for (let n = 2; n <= 25; n++) {
    const F = studentizedRange(n, Infinity).cdf;
    const d2 = integrate((w) => 1 - F(w), 0, 16, 8), d3 = Math.sqrt(integrate((w) => 2 * w * (1 - F(w)), 0, 16, 8) - d2 * d2);
    const c = spcConstants(n);
    near(c.d2, d2, 6e-4);
    near(c.A2, 3 / (d2 * Math.sqrt(n)), 6e-4);
    near(c.D3, Math.max(0, 1 - (3 * d3) / d2), 1e-3);
    near(c.D4, 1 + (3 * d3) / d2, 1e-3);
  }
  assert.deepEqual([2, 5, 7, 25].map((n) => { const c = spcConstants(n); return [c.A2, c.D3, c.D4, c.d2]; }),
    [[1.88, 0, 3.267, 1.128], [0.577, 0, 2.114, 2.326], [0.419, 0.076, 1.924, 2.704], [0.153, 0.459, 1.541, 3.931]]);
  // Published A3, B3, B4 columns (n = 2…25) follow from the exact c4
  const A3 = [2.659, 1.954, 1.628, 1.427, 1.287, 1.182, 1.099, 1.032, 0.975, 0.927, 0.886, 0.85, 0.817, 0.789, 0.763, 0.739, 0.718, 0.698, 0.68, 0.663, 0.647, 0.633, 0.619, 0.606];
  const B3 = [0, 0, 0, 0, 0.03, 0.118, 0.185, 0.239, 0.284, 0.321, 0.354, 0.382, 0.406, 0.428, 0.448, 0.466, 0.482, 0.497, 0.51, 0.523, 0.534, 0.545, 0.555, 0.565];
  const B4 = [3.267, 2.568, 2.266, 2.089, 1.97, 1.882, 1.815, 1.761, 1.716, 1.679, 1.646, 1.618, 1.594, 1.572, 1.552, 1.534, 1.518, 1.503, 1.49, 1.477, 1.466, 1.455, 1.445, 1.435];
  A3.forEach((a3, i) => {
    const c = spcConstants(i + 2);
    assert.equal(round(c.A3, 3), a3);
    assert.equal(round(c.B3, 3), B3[i]);
    assert.equal(round(c.B4, 3), B4[i]);
  });
  near(spcConstants(2).c4, Math.sqrt(2 / Math.PI), 1e-12);
  near(spcConstants(5).c4, 0.94, 5e-5);
  // k-sigma limits scale the 3σ constants
  const c2 = spcConstants(5, 2);
  near(c2.A2, (0.577 * 2) / 3, 1e-12);
  near(c2.D4, 1 + (1.114 * 2) / 3, 1e-12);
  near(c2.D3, 1 - (1.114 * 2) / 3, 1e-12);
});

test('gamma, beta, Weibull, lognormal and Pareto: quantiles round-trip with their CDFs', () => {
  const grid = {
    gamma: [[0.5, 1], [2.5, 1], [9, 0.5], [100, 3], [1e4, 1]],
    beta: [[0.5, 0.5], [2, 3], [5, 1], [30, 70], [0.2, 8]],
    weibull: [[0.5, 100], [1.5, 1000], [3.4, 2], [10, 1]],
    lognormal: [[0, 1], [-1.5, 0.3], [5, 2]],
    pareto: [[1, 0.5], [3, 3.5], [0.1, 10]],
  };
  for (const [kind, params] of Object.entries(grid)) {
    for (const [a, b] of params) {
      const d = distribution(kind, a, b);
      for (const p of [1e-6, 0.001, 0.05, 0.25, 0.5, 0.75, 0.95, 0.999, 1 - 1e-6]) {
        const x = d.quantile(p);
        near(d.cdf(x), p, 1e-9);
        near(d.cdf(x) + d.sf(x), 1, 1e-9);
      }
      const x = d.quantile(0.4), h = Math.abs(x) * 1e-6;
      near((d.cdf(x + h) - d.cdf(x - h)) / (2 * h), d.pdf(x), 1e-5 * Math.max(1, d.pdf(x)));
    }
  }
});

test('continuous distributions: closed-form values and moments', () => {
  near(distribution('gamma', 2, 1).cdf(3), 1 - 4 * Math.exp(-3), 1e-12);
  near(distribution('beta', 2, 3).cdf(0.5), 0.6875, 1e-12);
  near(distribution('weibull', 2, 1).cdf(1), 1 - Math.exp(-1), 1e-14);
  near(distribution('lognormal', 0, 1).cdf(Math.E), normCdf(1), 1e-12);
  near(distribution('pareto', 1, 2).cdf(2), 0.75, 1e-14);
  const g = distribution('gamma', 3, 2);
  assert.deepEqual([g.mean, g.variance, g.mode], [6, 12, 4]);
  near(g.median, 5.348121, 1e-5); // the χ² median with 6 df
  const w = distribution('weibull', 2, 1);
  near(w.mean, Math.sqrt(Math.PI) / 2, 1e-12);
  near(w.variance, 1 - Math.PI / 4, 1e-12);
  near(w.median, Math.sqrt(Math.LN2), 1e-12);
  near(w.mode, Math.SQRT1_2, 1e-12);
  const b = distribution('beta', 2, 5);
  near(b.mean, 2 / 7, 1e-14);
  near(b.variance, 10 / (49 * 8), 1e-14);
  assert.equal(b.mode, 0.2);
  assert.deepEqual([[0.5, 2], [1, 3], [3, 1], [1, 0.5], [0.5, 0.5], [1, 1]].map(([x, y]) => distribution('beta', x, y).mode),
    [0, 0, 1, 1, 'Bimodal at 0 and 1', 'Uniform: no single mode']);
  const ln = distribution('lognormal', 0, 1);
  near(ln.mean, Math.exp(0.5), 1e-12);
  near(ln.variance, (Math.E - 1) * Math.E, 1e-12);
  near(ln.mode, Math.exp(-1), 1e-14);
  const p3 = distribution('pareto', 1, 3);
  assert.deepEqual([p3.mean, p3.variance, p3.mode], [1.5, 0.75, 1]);
  near(p3.median, 2 ** (1 / 3), 1e-14);
  assert.equal(distribution('pareto', 1, 2).variance, Infinity);
  assert.equal(distribution('pareto', 1, 1).mean, Infinity);
  for (const bad of [['gamma', 0, 1], ['beta', 1, -1], ['weibull', 1, 0], ['lognormal', 0, 0], ['pareto', -1, 1]]) {
    assert.throws(() => distribution(...bad), UserError);
  }
});

test('gamma, beta, Weibull, lognormal and Pareto tool', () => {
  const id = 'continuous-distributions-extra';
  near(val(id), 1 - Math.exp(-(0.8 ** 1.5)), 1e-5);
  near(val(id, {}, 'P(X >'), Math.exp(-(0.8 ** 1.5)), 1e-5);
  near(val(id, {}, 'Mean'), 902.745, 1e-3);
  near(val(id, {}, 'Median'), 1000 * Math.LN2 ** (1 / 1.5), 1e-3);
  near(val(id, {}, 'Hazard'), 0.0015 * Math.sqrt(0.8), 1e-8);
  near(val(id, {}, 'B10'), 1000 * (-Math.log(0.9)) ** (1 / 1.5), 1e-3);
  near(val(id, { mode: 'above' }), Math.exp(-(0.8 ** 1.5)), 1e-5);
  near(val(id, { mode: 'between', x: '1200', x2: '800' }), Math.exp(-(0.8 ** 1.5)) - Math.exp(-(1.2 ** 1.5)), 1e-5);
  near(val(id, { mode: 'quantile', prob: '0.9' }), 1000 * Math.log(10) ** (1 / 1.5), 1e-2);
  near(val(id, { dist: 'gamma', p1: '2', p2: '1', x: '3' }), 1 - 4 * Math.exp(-3), 1e-5);
  near(val(id, { dist: 'beta', p1: '2', p2: '3', x: '0.5' }), 0.6875, 1e-5);
  near(val(id, { dist: 'lognormal', p1: '0', p2: '1', x: String(Math.E) }), 0.841345, 1e-6);
  near(val(id, { dist: 'lognormal', p1: '-2', p2: '0.5', x: '0.1' }, 'Median'), Math.exp(-2), 1e-6);
  assert.equal(val(id, { dist: 'pareto', p1: '1', p2: '2', x: '2' }, 'Variance'), 'Infinite');
  assert.equal(val(id, { dist: 'beta', p1: '0.5', p2: '0.5', x: '0.5' }, 'Mode'), 'Bimodal at 0 and 1');
  assert.equal(val(id, { dist: 'gamma', p1: '0.5', p2: '1', x: '0' }, 'Density'), 'Unbounded at this point');
  err(id, { dist: 'gamma', p1: '-1' }, /shape k/);
  err(id, { mode: 'quantile', prob: '1' }, /strictly between/);
  err(id, { mode: 'quantile', prob: '0' }, /strictly between/);
  err(id, { mode: 'between', x2: '' }, /x₂/);
  err(id, { p2: '0' });
});

test('letter groups use insert-and-absorb', () => {
  assert.deepEqual(letterGroups(3, (a, b) => a === 0 && b === 2), ['a', 'ab', 'b']);
  assert.deepEqual(letterGroups(4, (a, b) => b - a >= 2), ['a', 'ab', 'bc', 'c']);
  assert.deepEqual(letterGroups(3, () => false), ['a', 'a', 'a']);
  assert.deepEqual(letterGroups(3, () => true), ['a', 'b', 'c']);
  assert.deepEqual(letterGroups(5, (a, b) => a < 2 && b >= 2), ['a', 'a', 'b', 'b', 'b']);
});

test('post-hoc comparisons reproduce the Montgomery plasma etching example', () => {
  const g = parseGroups(ETCH), r = postHoc(g, 'tukey', 0.05);
  near(r.grand, 617.75, 1e-9);
  near(r.ssb, 66870.55, 1e-6);
  near(r.sse, 5339.2, 1e-6);
  near(r.mse, 333.7, 1e-9);
  near(r.F, 66.8, 5e-3);
  assert.equal(r.dfE, 16);
  near(r.cv, (100 * Math.sqrt(333.7)) / 617.75, 1e-9);
  // HSD = q(0.05; 4, 16)·√(MSE/n) = 4.046 × 8.17 (the book rounds q to 4.05 and gets 33.09)
  near(r.crit * Math.sqrt(333.7 / 5 / 2 * 2), 33.054, 1e-3);
  near(r.pairs[0].diff, 551.2 - 587.4, 1e-9);
  assert.ok(r.pairs.every((p) => p.significant), 'all pairs differ at 5%');
  assert.deepEqual(r.letters, ['d', 'c', 'b', 'a']);
  const p01 = r.pairs[0];
  assert.ok(p01.p > 0.01 && p01.p < 0.05, 'q = 4.43 lies between q(0.05) = 4.05 and q(0.01) = 5.19');
  near(p01.p, 1 - ptukey(p01.stat, 4, 16), 1e-12);
  const lsd = postHoc(g, 'lsd', 0.05);
  near(lsd.crit * Math.sqrt((2 * 333.7) / 5), 24.49, 5e-3); // Montgomery: LSD = 24.49
  const bonf = postHoc(g, 'bonferroni', 0.05);
  near(bonf.crit, -tInv(0.05 / 12, 16), 1e-9);
  bonf.pairs.forEach((p, i) => near(p.p, Math.min(1, 6 * lsd.pairs[i].p), 1e-12));
  assert.ok(lsd.pairs.every((p, i) => p.p <= postHoc(g, 'tukey', 0.05).pairs[i].p));
});

test('with two groups Tukey, LSD and Bonferroni equal the pooled t-test', () => {
  const g = parseGroups('A: 5.1 4.9 5.6 5.3\nB: 6.2 5.8 6.9 6.1 6.4');
  const [x, y] = g.map((q) => q.values), m = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const ss = (a) => a.reduce((s, v) => s + (v - m(a)) ** 2, 0);
  const sp2 = (ss(x) + ss(y)) / (x.length + y.length - 2);
  const t = (m(x) - m(y)) / Math.sqrt(sp2 * (1 / x.length + 1 / y.length)), p = tTwoTail(t, 7);
  for (const kind of ['tukey', 'lsd', 'bonferroni']) near(postHoc(g, kind, 0.05).pairs[0].p, p, 1e-9);
});

test('post-hoc tool: Tukey–Kramer with unequal groups, letters and options', () => {
  const id = 'anova-post-hoc';
  const o = out(id);
  near(o.rows[0].value, 1.1791, 1e-4);
  assert.equal(val(id, {}, 'Letter groups'), 'Chemical fertiliser (23) a · Organic manure (22.1) ab · Control (21.2) b');
  assert.equal(val(id, {}, 'Significant pairs'), '1 of 3');
  near(val(id, {}, 'ANOVA F'), 8.29352, 1e-5);
  near(val(id, {}, 'p-value'), 0.00547108, 1e-8);
  assert.equal(val(id, {}, 'Degrees'), '2, 12');
  assert.deepEqual(o.table.rows.map((r) => r[5]), ['No', 'Yes', 'No']);
  assert.equal(o.table.rows[0][0], 'Control − Organic manure');
  // 4 vs 6 replicates: the critical difference of a pair depends on both sizes
  const unequal = out(id, { data: 'A: 10 12 11 13\nB: 15 16 14 17 15 16\nC: 11 10 12' });
  assert.match(unequal.rows[0].value, /^\d[\d.]* to \d[\d.]*$/);
  const [qa, qb] = unequal.table.rows.map((r) => r[2]);
  near(qa / qb, Math.sqrt(1 / 4 + 1 / 6) / Math.sqrt(1 / 4 + 1 / 3), 1e-4);
  // α = 0.10 flags more pairs than α = 0.01
  const count = (alpha) => Number(val(id, { alpha }, 'Significant pairs').split(' ')[0]);
  assert.ok(count('0.1') >= count('0.05') && count('0.05') >= count('0.01'));
  near(val(id, { method: 'lsd' }), 2.178813 * Math.sqrt((2 * 0.488333) / 5), 1e-4);
  assert.equal(out(id, { method: 'lsd' }).table.head[3], 't statistic');
  assert.equal(out(id).table.head[3], 'q statistic');
  // one group per line, no names
  assert.equal(val(id, { data: '1 2 3 2\n5 6 5 7' }, 'Letter groups').startsWith('Group 2'), true);
  err(id, { data: 'A: 1 2 3' }, /at least 2 groups/);
  err(id, { data: 'A: 1 2\nA: 3 4' }, /different/);
  err(id, { data: 'A: 1\nB: 2' }, /more observations than groups/);
  err(id, { data: 'A: 3 3 3\nB: 5 5 5' }, /no variation/);
  err(id, { data: 'A: 1 2 x\nB: 3 4 5' }, /not a number/);
  err(id, { data: Array.from({ length: 21 }, (_, i) => `G${i}: 1 2 4`).join('\n') }, /At most 20/);
});

test('two-way ANOVA with replication reproduces the Montgomery battery example', () => {
  const { levelsA, levelsB, grid } = parseCells(BATTERY);
  assert.deepEqual([levelsA, levelsB], [['M1', 'M2', 'M3'], ['15F', '70F', '125F']]);
  const r = twoWayReplicated(grid), [A, B, AB] = r.effects;
  near(A.ss, 10683.72, 5e-3); near(B.ss, 39118.72, 5e-3); near(AB.ss, 9613.78, 5e-3);
  near(r.sse, 18230.75, 1e-9); near(r.sst, 77646.97, 5e-3);
  assert.deepEqual([A.df, B.df, AB.df, r.dfE], [2, 2, 4, 27]);
  near(A.F, 7.91, 5e-3); near(B.F, 28.97, 5e-3); near(AB.F, 3.56, 5e-3);
  near(A.p, 0.0020, 5e-5); near(AB.p, 0.0186, 5e-5);
  assert.ok(B.p < 1e-4);
  near(A.ss + B.ss + AB.ss + r.sse, r.sst, 1e-8);
  near(AB.eta2, 9613.78 / (9613.78 + 18230.75), 1e-6);
  // Swapping the factors swaps A and B and leaves the interaction alone
  const swapped = twoWayReplicated(grid[0].map((_, j) => grid.map((row) => row[j])));
  near(swapped.effects[0].F, B.F, 1e-9);
  near(swapped.effects[1].F, A.F, 1e-9);
  near(swapped.effects[2].F, AB.F, 1e-9);
});

test('two-way ANOVA tool', () => {
  const id = 'two-way-anova-replication';
  const o = out(id, { data: BATTERY });
  assert.match(o.rows[0].value, /^F\(4, 27\) = 3\.56, p = 0\.0186: significant$/);
  assert.match(val(id, { data: BATTERY }, 'Factor A'), /^F\(2, 27\) = 7\.911, p = 0\.00198: significant$/);
  assert.match(val(id, { data: BATTERY }, 'Factor B'), /p < 0\.0001/);
  assert.match(val(id, { data: BATTERY }, 'Interpretation'), /interaction is significant/);
  near(val(id, { data: BATTERY }, 'Error mean square'), 675.213, 1e-3);
  assert.deepEqual(o.table.rows.map((r) => [r[0], r[2]]), [['A', 2], ['B', 2], ['A × B', 4], ['Error', 27], ['Total', 35]]);
  near(o.table.rows[2][6], 0.3453, 1e-4);
  assert.equal(o.rows.filter((r) => r.label.startsWith('Cell means')).length, 3);
  // significance follows α: 0.0186 is not significant at 1%
  assert.match(val(id, { data: BATTERY, alpha: '0.01' }, 'Interaction'), /not significant/);
  assert.match(val(id, { data: BATTERY, alpha: '0.01' }, 'Interpretation'), /no significant interaction/);
  // the default example has a strong interaction but no main effect of A
  assert.match(val(id, {}, 'Interaction'), /significant$/);
  assert.match(val(id, {}, 'Factor A'), /not significant$/);
  // the order of the lines does not matter
  assert.deepEqual(out(id, { data: BATTERY.split('\n').reverse().join('\n') }).table.rows.map((r) => r[1]).sort(), o.table.rows.map((r) => r[1]).sort());
  err(id, { data: 'A | B: 1 2\nA | C: 1 2\nD | B: 3 4' }, /missing/);
  err(id, { data: 'A | B: 1 2 3\nA | C: 1 2\nD | B: 3 4\nD | C: 5 7' }, /same number of replicates/);
  err(id, { data: 'A | B: 1 2\nA | B: 3 4\nD | B: 3 4\nD | C: 5 7' }, /twice/);
  err(id, { data: 'A | B: 1 2\nA | C: 3 4' }, /at least 2 levels/);
  err(id, { data: 'A | B: 1\nA | C: 3\nD | B: 3\nD | C: 5' }, /at least 2 numbers/);
  err(id, { data: 'A: 1 2\nB: 3 4' }, /A level \| B level/);
  err(id, { data: 'A | B: 1 1\nA | C: 1 1\nD | B: 1 1\nD | C: 1 1' }, /identical/);
});

test('Jacobi eigen-solver matches hand-checked matrices', () => {
  // Johnson & Wichern, Applied Multivariate Statistical Analysis, example 8.1
  const jw = jacobiEigen([[1, -2, 0], [-2, 5, 0], [0, 0, 2]]);
  [3 + 2 * Math.SQRT2, 2, 3 - 2 * Math.SQRT2].forEach((l, i) => near(jw.values[i], l, 1e-12));
  [[-0.3827, 0.9239, 0], [0, 0, 1], [0.9239, 0.3827, 0]].forEach((v, i) => v.forEach((x, j) => near(jw.vectors[i][j], x, 5e-5)));
  // Tridiagonal (2, −1) matrix: 2 ± √2 and 2 with eigenvectors (1, ±√2, 1)/2 and (1, 0, −1)/√2
  const tri = jacobiEigen([[2, -1, 0], [-1, 2, -1], [0, -1, 2]]);
  [2 + Math.SQRT2, 2, 2 - Math.SQRT2].forEach((l, i) => near(tri.values[i], l, 1e-12));
  near(Math.abs(tri.vectors[1][0]), Math.SQRT1_2, 1e-12);
  near(Math.abs(tri.vectors[0][1]), Math.SQRT1_2, 1e-12);
  // [[a, b], [b, c]] has eigenvalues (a + c)/2 ± √(((a − c)/2)² + b²)
  const two = jacobiEigen([[4, 1.5], [1.5, 2]]), root = Math.sqrt(1 + 2.25);
  near(two.values[0], 3 + root, 1e-12);
  near(two.values[1], 3 - root, 1e-12);
  assert.deepEqual(jacobiEigen([[3, 0], [0, 7]]).values, [7, 3]);
  // A random symmetric 8 × 8: A·v = λ·v, orthonormal vectors, trace preserved
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  const M = Array.from({ length: 8 }, () => Array.from({ length: 8 }, rnd)), A = M.map((row, i) => row.map((_, j) => M[i][j] + M[j][i]));
  const e = jacobiEigen(A);
  e.vectors.forEach((v, m) => {
    A.forEach((row, i) => near(row.reduce((a, x, j) => a + x * v[j], 0), e.values[m] * v[i], 1e-12));
    e.vectors.forEach((w, n) => near(v.reduce((a, x, j) => a + x * w[j], 0), m === n ? 1 : 0, 1e-12));
  });
  near(e.values.reduce((a, b) => a + b, 0), A.reduce((a, row, i) => a + row[i], 0), 1e-12);
  assert.ok(e.values.every((v, i) => i === 0 || e.values[i - 1] >= v));
});

test('PCA reproduces the Lindsay Smith tutorial', () => {
  const t = parseTable(LINDSAY), r = pca(t.data, t.names, false);
  assert.deepEqual(t.names, ['X1', 'X2']);
  near(r.values[0], 1.28402771, 1e-8);
  near(r.values[1], 0.0490833989, 1e-9);
  near(r.explained[0], 0.96318, 1e-5);
  assert.deepEqual(r.vectors[0].map((x) => round(x, 6)), [0.677873, 0.735179]);
  assert.deepEqual(r.vectors[1].map((x) => round(x, 6)), [0.735179, -0.677873]);
  // The tutorial's first component points the other way; the scores agree up to that sign
  [-0.827970186, 1.77758033, -0.992197494, -0.274210416, -1.67580142, -0.912949103, 0.0991094375, 1.14457216, 0.438046137, 1.22382056]
    .forEach((x, i) => near(r.scores[i][0], -x, 1e-7));
  // Standardised: the 2 × 2 correlation matrix has eigenvalues 1 ± r
  const corr = pca(t.data, t.names, true), xs = t.data.map((d) => d[0]), ys = t.data.map((d) => d[1]);
  const mx = xs.reduce((a, b) => a + b) / 10, my = ys.reduce((a, b) => a + b) / 10;
  const rho = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0));
  near(corr.values[0], 1 + rho, 1e-12);
  near(corr.values[1], 1 - rho, 1e-12);
});

test('PCA invariants and tool output', () => {
  const t = parseTable(tool('pca').inputs[0].value), r = pca(t.data, t.names, true);
  near(r.values.reduce((a, b) => a + b, 0), 5, 1e-10);
  // scores are uncorrelated with variance equal to the eigenvalue
  r.values.forEach((l, i) => {
    near(r.scores.reduce((a, s) => a + s[i] ** 2, 0) / (r.n - 1), l, 1e-9);
    near(r.scores.reduce((a, s) => a + s[i] * s[(i + 1) % 5], 0), 0, 1e-8);
  });
  const o = out('pca');
  near(o.rows[0].value, 98.437, 5e-3);
  assert.equal(o.rows[0].fmt, 'pct');
  assert.equal(o.rows.find((x) => x.label.startsWith('Kaiser')).value, 2);
  assert.deepEqual(o.table.head, ['Item', 'PC1', 'PC2']);
  assert.equal(o.table.rows.length, 3 + 1 + 5 + 1 + 12);
  assert.equal(o.table.rows[4][0], 'Maths');
  assert.ok(o.table.rows[4][1] > 0 && o.table.rows[8][1] < 0, 'science and language load on opposite sides of PC1');
  // covariance matrix: eigenvalues add up to the total variance
  const cov = pca(t.data, t.names, false);
  near(cov.values.reduce((a, b) => a + b, 0), cov.total, 1e-9);
  assert.equal(out('pca', { scale: '' }).table.caption, 'Principal components of the covariance matrix');
  assert.equal(out('pca', { comps: '8' }).table.head.length, 6, 'only as many components as variables');
  assert.equal(out('pca', { data: `${LINDSAY}\n`, comps: '1' }).rows[0].label, 'Variance explained by PC1');
  assert.equal(out('pca', { data: 'a,b\n1,2\n2,4\n3,5\n4,9', scale: '1' }).table.rows[4][0], 'a');
  err('pca', { data: '1 2\n3 4' }, /at least 3 rows/);
  err('pca', { data: '1\n2\n3\n4' }, /at least 2 variables/);
  err('pca', { data: Array.from({ length: 4 }, () => '1 2 3 4 5 6 7 8 9').join('\n') }, /At most 8 variables/);
  err('pca', { data: Array.from({ length: 201 }, () => '1 2').join('\n') }, /At most 200 rows/);
  err('pca', { data: '1 2\n3 4 5\n6 7' }, /Row 2 has 3 values/);
  err('pca', { data: '1 2\n3 x\n6 7' }, /"x" is not a number/);
  err('pca', { data: 'a b c\n1 2\n3 4\n5 6' }, /header has 3 names/);
  err('pca', { data: '1 5\n2 5\n3 5' }, /constant/);
  assert.ok(run(tool('pca'), { data: '1 5\n2 5\n3 5', scale: '' }).ok, 'a constant column is fine on the covariance matrix');
  err('pca', { data: '5 5\n5 5\n5 5', scale: '' }, /no variation/);
});

test('control charts reproduce the Montgomery examples', () => {
  const xr = controlChart('xbar-r', RINGS, 3), [xb, rg] = xr.panels;
  near(xb.cl, 74.00118, 1e-5);
  near(rg.cl, 0.02324, 1e-6);
  near(xb.ucl[0], 74.00118 + 0.577 * 0.02324, 1e-5); // 74.014
  near(xb.lcl[0], 73.98777, 1e-5); // 73.988
  near(rg.ucl[0], 2.114 * 0.02324, 1e-6);
  assert.equal(rg.lcl[0], 0);
  assert.ok([...xb.status, ...rg.status].every((s) => s === 'In control'));
  near(xr.sigma, 0.02324 / 2.326, 1e-9);
  const xs = controlChart('xbar-s', RINGS, 3);
  near(xs.panels[1].cl, 0.0094, 5e-5);
  near(xs.panels[0].ucl[0] - xs.panels[0].cl, 1.4273 * xs.panels[1].cl, 1e-6);
  // p chart, 30 samples of 50 cans: p̄ = 347/1500, limits 0.4102 and 0.0524, samples 15 and 23 out of control
  const p = controlChart('p', OJ, 3, 50).panels[0];
  near(p.cl, 347 / 1500, 1e-12);
  near(p.ucl[0], 0.4102, 5e-5);
  near(p.lcl[0], 0.0524, 5e-5);
  assert.deepEqual(p.status.flatMap((s, i) => (s === 'In control' ? [] : [i + 1])), [15, 23]);
  const np = controlChart('np', OJ, 3, 50).panels[0];
  near(np.cl, 50 * 347 / 1500, 1e-12);
  near(np.ucl[0], 50 * 0.4102, 5e-3);
  // c chart, printed circuit boards: c̄ = 19.85, limits 33.2 and 6.48, samples 6 and 20 out of control
  const c = controlChart('c', PCB, 3).panels[0];
  near(c.cl, 516 / 26, 1e-12);
  near(c.ucl[0], 33.21, 5e-3);
  near(c.lcl[0], 6.48, 5e-3);
  assert.deepEqual(c.status.flatMap((s, i) => (s === 'In control' ? [] : [[i + 1, s]])), [[6, 'Below LCL'], [20, 'Above UCL']]);
  // u chart, 5 boards per sample: ū = 1.6, UCL 3.30, LCL negative so 0
  const u = controlChart('u', U_DATA, 3).panels[0];
  near(u.cl, 1.6, 1e-12);
  near(u.ucl[0], 1.6 + 3 * Math.sqrt(1.6 / 5), 1e-12);
  assert.equal(u.lcl[0], 0);
});

test('control charts: individuals, variable sample sizes and k-sigma limits', () => {
  // 10 12 11 13 9: moving ranges 2 1 2 4, MR̄ = 2.25, limits X̄ ± (3/1.128)·MR̄, MR UCL 3.267·MR̄
  const imr = controlChart('imr', '10 12 11 13 9', 3), [x, mr] = imr.panels;
  assert.equal(x.cl, 11);
  near(x.ucl[0], 11 + (3 / 1.128) * 2.25, 1e-9);
  near(x.ucl[0], 16.98, 5e-3);
  near(mr.ucl[0], 3.267 * 2.25, 1e-9);
  assert.deepEqual(mr.values, [null, 2, 1, 2, 4]);
  assert.equal(mr.status[0], '—');
  // 2σ limits are two thirds as wide as 3σ limits
  const wide = controlChart('imr', '10 12 11 13 9', 3).panels[0], narrow = controlChart('imr', '10 12 11 13 9', 2).panels[0];
  near((narrow.ucl[0] - 11) / (wide.ucl[0] - 11), 2 / 3, 1e-12);
  // variable sample sizes give limits that vary by subgroup: n = 100 120 90 110
  const pv = controlChart('p', '5, 100\n8, 120\n3, 90\n20, 110', 3).panels[0];
  near(pv.cl, 36 / 420, 1e-12);
  assert.ok(pv.ucl[2] > pv.ucl[1], 'smaller samples have wider limits');
  near(pv.ucl[3], 36 / 420 + 3 * Math.sqrt(((36 / 420) * (1 - 36 / 420)) / 110), 1e-12);
  assert.equal(pv.status[3], 'Above UCL');
  // a count without a sample size takes n; a sample size on the line wins
  const mixed = controlChart('p', '5\n8, 200\n6', 3, 100);
  assert.deepEqual(mixed.info[0][1], [100, 200, 100]);
  assert.equal(controlChart('p', '0\n0\n0', 3, 20).panels[0].ucl[0], 0);
});

test('control chart tool', () => {
  const id = 'control-chart-limits', o = out(id);
  near(val(id, {}, 'X̄ chart: upper'), 25.0378, 1e-4);
  near(val(id, {}, 'X̄ chart: centre'), 25.0084, 1e-9);
  assert.equal(val(id, {}, 'Points outside'), 'X̄ chart: 8 (above UCL)');
  assert.equal(val(id, {}, 'Constants'), 'n = 5, A₂ = 0.577, D₃ = 0, D₄ = 2.114, d₂ = 2.326');
  near(val(id, {}, 'R chart: upper'), 2.114 * 0.051, 1e-9);
  assert.deepEqual(o.table.head, ['Subgroup', 'X̄', 'X̄ status', 'R', 'R status']);
  assert.equal(o.table.rows.length, 10);
  assert.equal(o.table.rows[7][2], 'Above UCL');
  assert.equal(val(id, { data: RINGS }, 'Points outside'), 'None');
  near(val(id, { chart: 'xbar-s', data: RINGS }, 'S chart: centre'), 0.0094, 5e-5);
  assert.match(val(id, { chart: 'xbar-s', data: RINGS }, 'Constants'), /A₃ = 1\.4273, B₃ = 0, B₄ = 2\.089, c₄ = 0\.94/);
  assert.equal(val(id, { chart: 'p', data: OJ, n: '50' }, 'Points outside'), 'p chart: 15 (above UCL), 23 (above UCL)');
  assert.equal(val(id, { chart: 'c', data: PCB }, 'Points outside'), 'c chart: 6 (below LCL), 20 (above UCL)');
  near(val(id, { chart: 'u', data: U_DATA }, 'u chart: upper'), 3.29706, 1e-5);
  assert.equal(val(id, { chart: 'imr', data: '10 12 11 13 9' }, 'X chart: centre'), 11);
  const varying = out(id, { chart: 'p', data: '5, 100\n8, 120\n3, 90\n20, 110' });
  assert.match(varying.rows[0].value, /to .* \(varies with sample size\)/);
  assert.deepEqual(varying.table.head, ['Subgroup', 'Sample size', 'Count', 'p', 'UCL', 'LCL', 'p status']);
  near(val(id, { k: '2' }, 'X̄ chart: upper'), 25.0084 + ((0.577 * 2) / 3) * 0.051, 1e-4);
  err(id, { data: '1 2 3\n4 5' }, /same number of values/);
  err(id, { data: '1 2 3 4 5' }, /at least 2 subgroups/);
  err(id, { data: Array.from({ length: 3 }, () => Array.from({ length: 26 }, (_, i) => i).join(' ')).join('\n') }, /between 2 and 25/);
  err(id, { chart: 'p', data: '5\n6\n7' }, /sample size/);
  err(id, { chart: 'p', data: '5, 4\n6, 10' }, /cannot exceed/);
  err(id, { chart: 'np', data: '5, 10\n6, 12' }, /same sample size/);
  err(id, { chart: 'c', data: '5, 10\n6, 12' }, /one count per line/);
  err(id, { chart: 'c', data: '5.5\n6' }, /whole number/);
  err(id, { chart: 'imr', data: '1 2' }, /at least 3/);
});

test('capability library: indices, within versus overall σ and extreme processes', () => {
  const base = { lsl: 9.5, usl: 10.5, mean: 10.02, sd: 0.12 }, c = capability(base);
  near(c.cp, 1 / 0.72, 1e-12);
  near(c.cpu, 0.48 / 0.36, 1e-12);
  near(c.cpl, 0.52 / 0.36, 1e-12);
  assert.equal(c.cpk, c.cpu);
  assert.deepEqual([c.pp, c.ppk], [c.cp, c.cpk], 'without a within-subgroup SD the indices coincide');
  near(c.ppmBelow + c.ppmAbove, c.ppm, 1e-12);
  near(c.yieldPct, 100 - c.ppm / 1e4, 1e-9);
  near(normCdf(-c.zBench) * 1e6, c.ppm, 1e-6); // Z bench is the normal quantile of the whole defect fraction
  const within = capability({ ...base, sdw: 0.1 });
  near(within.cp, 1 / 0.6, 1e-12);
  near(within.cpk, 0.48 / 0.3, 1e-12);
  assert.deepEqual([within.pp, within.ppk, within.ppm], [c.pp, c.ppk, c.ppm], 'overall indices and ppm ignore the within SD');
  // one-sided: 4.5σ to the limit is the famous 3.4 ppm, a Z bench of 4.5 and a 6σ process with the 1.5σ shift
  const six = capability({ lsl: -1e9, usl: 4.5, mean: 0, sd: 1 });
  near(six.ppm, 3.3977, 1e-3);
  near(six.zBench, 4.5, 1e-9);
  near(six.cpu, 1.5, 1e-12);
  near(capability({ lsl: -3, usl: 3, mean: 0, sd: 1 }).ppm, 2699.7961, 1e-3);
  assert.equal(capability({ lsl: 0, usl: 1, mean: 0.5, sd: 1e-9 }).zBench, Infinity, 'no defects at all');
  assert.equal(capability({ lsl: 0, usl: 1, mean: 100, sd: 1 }).zBench, -Infinity, 'every item out of specification');
});

test('process capability, ppm and sigma level', () => {
  const id = 'process-capability';
  near(val(id), 1.3333, 1e-4);
  assert.equal(out(id).rows[1].label, 'Cp'); // val() matches label prefixes and "Cp" would find Cpk first
  near(out(id).rows[1].value, 1 / (6 * 0.12), 1e-4);
  near(val(id, {}, 'Cpu'), 0.48 / 0.36, 1e-4);
  near(val(id, {}, 'Cpl'), 0.52 / 0.36, 1e-4);
  near(val(id, {}, 'Pp'), 1.3889, 1e-4);
  near(val(id, {}, 'Expected ppm below'), 1e6 * normCdf(-0.52 / 0.12), 1e-3);
  near(val(id, {}, 'Expected ppm above'), 31.6712, 1e-3);
  near(val(id, {}, 'Expected ppm outside'), 39.0147, 1e-3);
  near(val(id, {}, 'Expected yield'), 99.996099, 1e-6);
  near(val(id, {}, 'Z bench'), 3.95037, 1e-4);
  near(val(id, {}, 'Sigma level'), 5.45037, 1e-4);
  assert.equal(val(id, {}, 'Capability verdict'), 'Capable (Cpk ≥ 1.33)');
  // Textbook correspondences for a centred process: Cp = 1 → 2700 ppm, Cp = 4/3 → 63.3 ppm, Cp = 2 → 0.002 ppm
  const centred = (sd) => ({ usl: '10', lsl: '-10', mean: '0', sd: String(sd) });
  near(val(id, centred(10 / 3), 'Expected ppm outside'), 2699.8, 0.05);
  near(val(id, centred(10 / 3), 'Cpk'), 1, 1e-9);
  near(val(id, centred(2.5), 'Expected ppm outside'), 63.3, 0.05);
  near(val(id, centred(10 / 6), 'Expected ppm outside'), 0.001973, 1e-5);
  assert.equal(val(id, centred(10 / 3), 'Capability verdict').slice(0, 8), 'Marginal');
  assert.equal(val(id, { sd: '0.5' }, 'Capability verdict').slice(0, 3), 'Not');
  assert.equal(val(id, { sd: '0.05' }, 'Capability verdict').slice(0, 9), 'Excellent');
  // an off-centre process has Cpk < Cp; a within-subgroup SD changes Cp and Cpk but not Pp and Ppk
  const within = out(id, { sdw: '0.1' });
  near(within.rows.find((r) => r.label.startsWith('Cp ')).value, 1 / 0.6, 1e-4);
  near(within.rows.find((r) => r.label.startsWith('Cpk')).value, 0.48 / 0.3, 1e-4);
  near(within.rows.find((r) => r.label.startsWith('Pp')).value, 1.3889, 1e-4);
  // raw data: mean 10, SD 0.158114
  const raw = out(id, { source: 'data', data: '9.9 10.1 10.0 10.2 9.8', usl: '10.6', lsl: '9.4' });
  near(raw.rows[0].value, 0.6 / (3 * Math.sqrt(0.025)), 1e-4);
  assert.match(raw.rows.find((r) => r.label.startsWith('Mean and SD')).value, /^10, 0\.158114 \(n = 5\)$/);
  // a mean outside the specification gives a negative Cpk and a Z bench below zero
  assert.ok(val(id, { mean: '11' }) < 0);
  assert.ok(val(id, { mean: '11' }, 'Z bench') < 0);
  // extremes are reported in words instead of infinities
  assert.equal(val(id, { sd: '1e-9' }, 'Z bench'), 'Beyond 38σ');
  assert.equal(val(id, { mean: '100' }, 'Z bench'), 'Below −38σ');
  err(id, { source: 'data', data: '1e300 -1e300' }, /too large/);
});

test('DPMO and sigma level follow the standard Six Sigma table', () => {
  // the printed DPMO values are rounded (e.g. 233 for 232.63), hence the loose relative tolerance
  [[3.4, 6], [233, 5], [6210, 4], [66807, 3], [308538, 2], [691462, 1]].forEach(([dpmo, sigma]) => {
    near(sigmaFromDpmo(dpmo), sigma, 5e-4);
    near(dpmoFromSigma(sigma) / dpmo, 1, 2e-3);
  });
  assert.equal(sigmaFromDpmo(0), Infinity);
  const id = 'process-capability';
  assert.equal(val(id, { defects: '12', units: '1500', opps: '5' }, 'DPMO from'), 1600);
  near(val(id, { defects: '12', units: '1500', opps: '5' }, 'Sigma level from DPMO'), 4.44784, 1e-4);
  assert.equal(val(id, { defects: '6', units: '1000' }, 'DPMO from'), 6000);
  near(val(id, { sigma: '4' }, 'DPMO at 4'), 6209.7, 0.1);
  assert.equal(val(id, { defects: '0', units: '100' }, 'Sigma level from DPMO'), 'Beyond 38σ');
  err(id, { usl: '9', lsl: '10' }, /greater than the lower/);
  err(id, { defects: '5' }, /both the number of defects/);
  err(id, { defects: '5', units: '2' }, /cannot exceed/);
  err(id, { source: 'data', data: '' }, /Data/);
  err(id, { source: 'data', data: '4 4 4' }, /identical/);
  err(id, { source: 'data', data: '5' }, /at least 2/);
});

test('Dixon Q critical values: published table, tail probabilities and worked example', () => {
  assert.deepEqual(Object.keys(DIXON_Q).map(Number), [3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(DIXON_Q[5], [0.642, 0.71, 0.821]);
  assert.deepEqual(DIXON_Q[10], [0.412, 0.466, 0.568]);
  // The table is not exactly the normal quantile (Rorabacher's values differ in the third decimal), but the one-sided
  // tail probability of Q at each entry must be close to 5%, 2.5% and 0.5%.
  const phi = (x) => Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
  const tail = (n, q) => n * (n - 1) * integrate((a) => phi(a) * integrate((c) => phi(c) * (normCdf((1 - q) * c + q * a) - normCdf(a)) ** (n - 2), a, Math.min(a + 14, 9), 4), -9, 9, 12);
  for (const [n, crit] of Object.entries(DIXON_Q)) {
    crit.forEach((q, j) => {
      const nominal = [0.05, 0.025, 0.005][j];
      assert.ok(Math.abs(tail(+n, q) / nominal - 1) < 0.2, `n=${n}, level ${j}: tail ${tail(+n, q)}`);
    });
  }
  const r = dixon([10.2, 10.4, 10.3, 10.5, 11.4], 95);
  assert.deepEqual([r.side, r.value, r.neighbour, r.n], ['high', 11.4, 10.5, 5]);
  near(r.stat, 0.75, 1e-12);
  assert.equal(r.crit, 0.71);
  assert.equal(r.outlier, true);
  assert.equal(dixon([10.2, 10.4, 10.3, 10.5, 11.4], 99).outlier, false);
  // a low outlier is found at the other end
  const low = dixon([3.1, 9.8, 10.0, 10.1, 10.3, 10.2], 95);
  assert.deepEqual([low.side, low.value], ['low', 3.1]);
});

test('Grubbs critical values match the published tables and the NIST example', () => {
  // ISO 5725-2 / ASTM E178 two-sided 5% and 1% columns, and the one-sided 5% column (= 90% two-sided) of Grubbs & Beck;
  // the tables are printed to 3 decimals and come from the exact distribution, the formula is its Bonferroni form
  const five = { 4: 1.481, 5: 1.715, 6: 1.887, 7: 2.02, 8: 2.126, 9: 2.215, 10: 2.29, 15: 2.549, 20: 2.709, 25: 2.822, 30: 2.908, 50: 3.128, 100: 3.384 };
  const one = { 4: 1.496, 5: 1.764, 6: 1.973, 7: 2.139, 8: 2.274, 9: 2.387, 10: 2.482 };
  const ten = { 3: 1.153, 4: 1.463, 5: 1.672, 6: 1.822, 7: 1.938, 8: 2.032, 9: 2.11, 10: 2.176, 15: 2.409, 20: 2.557, 25: 2.663, 30: 2.745 };
  for (const [table, conf] of [[five, 95], [one, 99], [ten, 90]]) {
    for (const [n, g] of Object.entries(table)) near(grubbsCritical(+n, conf), g, 1e-3);
  }
  near(grubbsCritical(3, 95), 1.1543, 1e-4); // the maximum possible G for n = 3 is 2/√3 = 1.1547
  // NIST e-Handbook 1.3.5.17.1: the value 245.57 among eight readings
  const r = grubbs([199.31, 199.53, 200.19, 200.82, 201.92, 201.95, 202.18, 245.57], 95);
  assert.deepEqual([r.side, r.value, r.index], ['high', 245.57, 7]);
  near(r.mean, 206.43, 5e-3);
  near(r.sd, 15.85, 5e-3);
  near(r.stat, 2.4688, 5e-4);
  near(r.crit, 2.1266, 5e-4);
  assert.equal(r.outlier, true);
  assert.ok(r.p < 1e-5);
  const mild = grubbs([10.2, 10.4, 10.3, 10.5, 11.4], 95);
  near(mild.stat, 0.84 / Math.sqrt(0.233), 1e-9);
  assert.equal(mild.outlier, true);
  assert.equal(grubbs([10.2, 10.4, 10.3, 10.5, 11.4], 99).outlier, false);
  assert.ok(mild.p > 0.01 && mild.p < 0.05, 'significant at 5% but not at 1%');
  assert.equal(grubbs([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95).outlier, false);
});

test('outlier tool', () => {
  const id = 'outlier-tests';
  assert.equal(val(id), 'Outlier: 11.4 can be rejected at 95% confidence');
  assert.equal(val(id, { conf: '99' }), 'Not an outlier: 11.4 is retained at 99% confidence');
  near(val(id, {}, 'Q statistic'), 0.75, 1e-12);
  assert.equal(val(id, {}, 'Critical value'), 0.71);
  near(val(id, {}, 'Gap'), 0.9, 1e-12);
  near(val(id, {}, 'Range'), 1.2, 1e-12);
  near(val(id, {}, 'Mean (all'), 10.56, 1e-12);
  near(val(id, {}, 'Mean (without'), 10.35, 1e-12);
  near(val(id, {}, 'SD (without'), Math.sqrt(0.0166666667), 1e-6);
  near(val(id, { test: 'grubbs' }, 'G statistic'), 1.74021, 1e-5);
  near(val(id, { test: 'grubbs' }, 'Critical'), 1.715, 5e-4);
  assert.equal(val(id, { test: 'grubbs', conf: '99' }).slice(0, 3), 'Not');
  assert.ok(out(id, { test: 'grubbs' }).rows.some((r) => r.label.startsWith('Approximate p')));
  assert.equal(val(id, { data: '5.1, 5.2\n5.3, 5.0 1.2', test: 'grubbs' }, 'Suspect'), 1.2);
  assert.match(out(id, { data: '5.1, 5.2\n5.3, 5.0 1.2' }).rows[1].label, /lowest/);
  assert.equal(out(id, { data: Array.from({ length: 30 }, (_, i) => 10 + (i % 5) / 10).join(' ') + ' 14', test: 'grubbs' }).rows[0].value.slice(0, 7), 'Outlier');
  err(id, { data: '1 2' }, /at least 3/);
  err(id, { data: '4 4 4 4' }, /identical/);
  err(id, { data: '1 2 3 4 5 6 7 8 9 10 11' }, /3 to 10 values/);
  assert.ok(run(tool(id), { data: '1 2 3 4 5 6 7 8 9 10 11', test: 'grubbs' }).ok);
  err(id, { data: Array.from({ length: 201 }, (_, i) => i).join(' '), test: 'grubbs' }, /At most 200/);
  err(id, { data: '1 2 abc' }, /not a number/);
});

test('every run stays fast at the input limits', () => {
  const big = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const cases = [
    ['anova-post-hoc', { data: big(20, (g) => `G${g}: ${big(20, (i) => ((g * 7 + i * 13) % 17) + g / 10).join(' ')}`).join('\n') }],
    ['anova-post-hoc', { data: big(20, (g) => `G${g}: ${g % 3 + 1} ${g % 5 + 2}`).join('\n') }],
    ['two-way-anova-replication', { data: big(100, (c) => `A${c % 10} | B${Math.floor(c / 10)}: ${big(8, (i) => (c * i) % 11 + i).join(' ')}`).join('\n') }],
    ['pca', { data: big(200, (r) => big(8, (c) => ((r * (c + 3)) % 29) + c).join(' ')).join('\n'), comps: '8' }],
    ['control-chart-limits', { data: big(200, (r) => big(5, (c) => 10 + ((r * 7 + c * 3) % 11) / 10).join(' ')).join('\n') }],
    ['control-chart-limits', { data: big(60, (r) => big(25, (c) => 10 + ((r * 7 + c * 3) % 11) / 10).join(' ')).join('\n'), chart: 'xbar-s' }],
    ['process-capability', { source: 'data', data: big(1500, (i) => 10 + ((i * 37) % 101) / 100).join(' ') }],
    ['continuous-distributions-extra', { dist: 'gamma', p1: '1000000', p2: '1000000', mode: 'quantile' }],
    ['continuous-distributions-extra', { dist: 'beta', p1: '1000000', p2: '1000000', mode: 'quantile' }],
    ['outlier-tests', { data: big(200, (i) => (i * 7) % 13).join(' '), test: 'grubbs' }],
  ];
  for (const [id, raw] of cases) {
    run(tool(id), raw); // warm up
    const t0 = performance.now(), r = run(tool(id), raw), ms = performance.now() - t0;
    assert.ok(r.ok, `${id}: ${r.error}`);
    assert.ok(ms < 250, `${id} took ${ms.toFixed(0)} ms (budget 100 ms, test limit is looser to stay robust on busy machines)`);
  }
});
