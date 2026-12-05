import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import * as D from '../../site/src/lib/stats-dist.js';
import { randInt, shuffle, sampleDistinct } from '../../site/src/lib/stats-random.js';

const tools = await loadTools({ cats: ['stats'], strict: true });
const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, raw, label) => {
  const rows = out(id, raw).rows;
  const row = label == null ? rows[0] : rows.find((x) => x.label.startsWith(label));
  assert.ok(row, `${id}: no row "${label}"`);
  return row.value;
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const err = (id, raw) => assert.equal(run(tool(id), raw).ok, false);

test('special functions match textbook values', () => {
  near(D.normCdf(1.96), 0.9750021, 1e-7);
  near(D.normCdf(-3), 0.0013499, 1e-7);
  near(D.normInv(0.975), 1.959964, 1e-6);
  near(D.normInv(0.01), -2.326348, 1e-6);
  near(D.tTwoTail(2.228, 10), 0.05, 2e-4);
  near(D.tInv(0.975, 10), 2.228139, 1e-5);
  near(D.tInv(0.975, 1), 12.7062, 1e-3);
  near(D.chi2Sf(3.841, 1), 0.05, 1e-4);
  near(D.chi2Inv(0.95, 10), 18.307, 1e-3);
  near(D.fSf(3.89, 2, 12), 0.05, 1e-3);
  near(D.lgamma(10), Math.log(362880), 1e-12);
  near(D.binomCdf(5, 10, 0.5), 0.623046875, 1e-12);
  near(D.poissonCdf(2, 3), 0.4231901, 1e-7);
});

test('descriptive statistics', () => {
  assert.equal(val('mean-median-mode', { data: '4, 8, 15, 16, 23, 42, 8' }, 'Mean'), 16.571428571428573);
  assert.equal(val('mean-median-mode', { data: '4, 8, 15, 16, 23, 42, 8' }, 'Median'), 15);
  assert.equal(val('mean-median-mode', { data: '4, 8, 15, 16, 23, 42, 8' }, 'Sum'), 116);
  assert.equal(val('mean-median-mode', { data: '4, 8, 15, 16, 23, 42, 8' }, 'Minimum'), 4);
  assert.equal(val('mean-median-mode', { data: '4, 8, 15, 16, 23, 42, 8' }, 'Maximum'), 42);
  assert.match(val('mean-median-mode', { data: '1 2 2 3 3' }, 'Mode'), /^2, 3/);
  assert.match(val('mean-median-mode', { data: '1 2 3' }, 'Mode'), /No mode/);
  const data = '6, 7, 15, 36, 39, 40, 41, 42, 43, 47, 49';
  assert.equal(val('quartile-iqr-calculator', { data, method: 'tukey' }, 'Q1'), 15);
  assert.equal(val('quartile-iqr-calculator', { data, method: 'tukey' }, 'Q3'), 43);
  assert.equal(val('quartile-iqr-calculator', { data, method: 'inc' }, 'Q1'), 25.5);
  assert.equal(val('quartile-iqr-calculator', { data, method: 'inc' }, 'Q3'), 42.5);
  assert.equal(val('quartile-iqr-calculator', { data, method: 'exc' }, 'Q1'), 15);
  assert.equal(val('quartile-iqr-calculator', { data, method: 'tukey' }, 'Mid-range'), 27.5);
  assert.equal(val('quartile-iqr-calculator', { data, method: 'tukey' }, 'Five-number summary'), '6, 15, 40, 43, 49');
  near(val('standard-deviation-calculator', { data: '2 4 4 4 5 5 7 9', kind: 'pop' }), 2);
  near(val('standard-deviation-calculator', { data: '2 4 4 4 5 5 7 9', kind: 'sample' }), 2.1380899);
  err('standard-deviation-calculator', { data: '5', kind: 'sample' });
  near(val('z-score-calculator', { x: 85, mu: 70, sd: 10 }), 1.5);
  near(val('z-score-calculator', { x: 85, mu: 70, sd: 10 }, 'Percentile'), 93.3193, 1e-3);
  assert.equal(val('percentile-calculator', { data: '1 2 3 4 5', p: 50, method: 'inc' }), 3);
  near(val('percentile-calculator', { data: '1 2 3 4 5 6 7 8 9 10', p: 90, method: 'exc' }), 9.9);
  assert.equal(val('percentile-calculator', { data: '1 2 3 4', p: 50, x: 3 }, 'Percentile rank'), 62.5);
  err('percentile-calculator', { data: '1 2 3', p: 10, method: 'exc' });
  near(val('standard-error-calculator', { src: 'summary', s: 10, n: 25 }), 2);
});

test('distributions', () => {
  near(val('normal-distribution-calculator', { mode: 'below', mu: 0, sd: 1, x: 1.96 }), 0.975, 1e-4);
  near(val('normal-distribution-calculator', { mode: 'between', mu: 100, sd: 15, x: 85, x2: 115 }), 0.682689, 1e-6);
  near(val('normal-distribution-calculator', { mode: 'inverse', mu: 100, sd: 15, p: 0.95 }), 124.6728, 1e-3);
  err('normal-distribution-calculator', { mode: 'between', x2: '' });
  near(val('binomial-distribution-calculator', { n: 10, p: 0.5, k: 5 }), 0.24609375, 1e-12);
  near(val('binomial-distribution-calculator', { n: 10, p: 0.5, k: 5 }, 'P(X ≥'), 0.623046875, 1e-12);
  near(val('binomial-distribution-calculator', { n: 10, p: 0, k: 0 }), 1);
  err('binomial-distribution-calculator', { n: 5, k: 6 });
  near(val('poisson-distribution-calculator', { l: 3, k: 2 }), 0.2240418, 1e-7);
  near(val('geometric-distribution-calculator', { p: 0.2, k: 3, def: 'trials' }), 0.128);
  near(val('geometric-distribution-calculator', { p: 0.2, k: 3, def: 'failures' }), 0.1024);
  // P(exactly one ace in a 5-card hand)
  near(val('hypergeometric-distribution-calculator', { N: 52, K: 4, n: 5, k: 1 }), 0.2994736, 1e-7);
  err('hypergeometric-distribution-calculator', { N: 10, K: 11 });
  near(val('exponential-distribution-calculator', { l: 0.5, x: 2 }), 1 - Math.exp(-1));
  near(val('uniform-distribution-calculator', { a: 0, b: 10, x: 3 }), 0.3);
  err('uniform-distribution-calculator', { a: 5, b: 5 });
});

test('inference', () => {
  near(val('confidence-interval-calculator', { type: 't', m: 50, sd: 10, n: 30, level: 95 }, 'Margin'), 3.734, 1e-3);
  near(val('confidence-interval-calculator', { type: 'z', m: 50, sd: 10, n: 100, level: 95 }, 'Margin'), 1.959964, 1e-5);
  assert.equal(val('sample-size-calculator', { type: 'prop', level: 95, moe: 5, p: 50 }), 385);
  assert.equal(val('sample-size-calculator', { type: 'prop', level: 95, moe: 5, p: 50, pop: 10000 }), 370);
  near(val('margin-of-error-calculator', { n: 1000, p: 50, level: 95 }), 3.099, 1e-3);
  err('margin-of-error-calculator', { n: 1000, pop: 500 });
  const tt = out('t-test-calculator', { test: 'pooled', a: '1 2 3 4 5', b: '2 3 4 5 6', tails: 'two' }).rows;
  near(tt[0].value, -1);
  near(tt[1].value, 0.346594, 1e-5);
  assert.equal(tt[2].value, 8);
  near(val('t-test-calculator', { test: 'welch', a: '1 2 3 4 5', b: '2 4 6 8 10' }, 'Degrees'), 5.882, 1e-3);
  near(val('t-test-calculator', { test: 'paired', a: '1 2 3 4', b: '2 4 5 7', mu0: 0 }), -4.898979, 1e-5);
  err('t-test-calculator', { test: 'paired', a: '1 2 3', b: '1 2' });
  near(val('chi-square-test-calculator', { mode: 'gof', obs: '16 18 16 14 12 12' }), 2, 1e-9);
  near(val('chi-square-test-calculator', { mode: 'ind', obs: '10 20\n30 40' }), 0.7936508, 1e-6);
  err('chi-square-test-calculator', { mode: 'ind', obs: '1 2\n3' });
  near(val('one-way-anova-calculator', { groups: '1 2 3\n4 5 6\n7 8 9' }), 27);
  near(val('one-way-anova-calculator', { groups: '1 2 3\n4 5 6\n7 8 9' }, 'p-value'), 0.001, 1e-6);
  near(val('correlation-coefficient-calculator', { x: '1 2 3 4 5', y: '2 4 5 4 5' }), 0.7745967, 1e-6);
  near(val('correlation-coefficient-calculator', { x: '1 2 3 4 5', y: '1 4 9 16 25' }, 'Spearman'), 1);
  err('correlation-coefficient-calculator', { x: '1 2 3', y: '1 2' });
  near(val('linear-regression-calculator', { x: '1 2 3 4 5', y: '2 4 5 4 5' }, 'Slope'), 0.6);
  near(val('linear-regression-calculator', { x: '1 2 3 4 5', y: '2 4 5 4 5' }, 'Intercept'), 2.2);
  near(val('linear-regression-calculator', { x: '1 2 3 4 5', y: '2 4 5 4 5', x0: 6 }, 'Predicted'), 5.8);
  near(val('p-value-calculator', { dist: 'z', stat: 1.96, tails: 'two' }), 0.05, 1e-4);
  near(val('p-value-calculator', { dist: 't', stat: 2.228, df1: 10, tails: 'two' }), 0.05, 2e-4);
  near(val('p-value-calculator', { dist: 'chi2', stat: 3.841, df1: 1 }), 0.05, 1e-4);
  err('p-value-calculator', { dist: 'chi2', stat: -1 });
});

test('probability and counting', () => {
  assert.equal(val('permutation-calculator', { n: 10, r: 3 }), 720);
  assert.equal(val('permutation-calculator', { n: 10, r: 3, rep: '1' }), 1000);
  assert.match(val('permutation-calculator', { n: 100, r: 100 }), /^9\.332622 × 10\^157$/);
  assert.equal(val('combination-calculator', { n: 52, r: 5 }), 2598960);
  assert.equal(val('combination-calculator', { n: 5, r: 3, rep: '1' }), 35);
  err('combination-calculator', { n: 3, r: 5 });
  near(val('event-probability-calculator', { pa: 50, pb: 30, rel: 'ind' }, 'P(A or B)'), 65);
  err('event-probability-calculator', { pa: 70, pb: 50, rel: 'excl' });
  err('event-probability-calculator', { pa: 50, pb: 30, rel: 'given', pab: 40 });
  near(val('expected-value-calculator', { x: '0 100 1000', p: '0.89 0.1 0.01' }), 20);
  near(val('expected-value-calculator', { x: '1 2', p: '50 50' }), 1.5);
  err('expected-value-calculator', { x: '1 2', p: '0.5 0.6' });
  near(val('odds-probability-converter', { from: 'odds', a: 1, b: 4 }), 20);
  assert.equal(val('odds-probability-converter', { from: 'prob', prob: 20 }, 'Odds against'), '4 : 1');
  near(val('bayes-theorem-calculator', { prior: 1, tpr: 99, fpr: 5 }), 16.6667, 1e-3);
  near(val('birthday-paradox-calculator', { n: 23, d: 365 }), 50.7297, 1e-3);
  assert.equal(val('birthday-paradox-calculator', { n: 23, d: 365 }, 'Group size'), 23);
  near(val('dice-probability-calculator', { dice: 2, sides: 6, target: 7 }), 100 / 6, 1e-9);
  near(val('dice-probability-calculator', { dice: 3, sides: 6, target: 18 }, 'P(total ≥'), 100 / 216, 1e-9);
  assert.equal(val('lottery-odds-calculator', { n: 49, k: 6 }), 13983816);
  assert.equal(val('lottery-odds-calculator', { n: 69, k: 5, bonus: 26 }), 292201338);
});

test('random tools stay in range and are fair-ish', () => {
  for (let i = 0; i < 200; i++) {
    const x = val('random-number-generator', { min: 5, max: 7 });
    assert.ok([5, 6, 7].includes(x));
  }
  const u = val('random-number-generator', { min: 1, max: 10, count: 10, unique: '1', sort: '1' });
  assert.equal(u, '1, 2, 3, 4, 5, 6, 7, 8, 9, 10');
  err('random-number-generator', { min: 1, max: 3, count: 5, unique: '1' });
  assert.match(String(val('random-number-generator', { min: 0, max: 1, dp: 2 })), /^0(\.\d{1,2})?$|^1$/);
  const counts = [0, 0, 0];
  for (let i = 0; i < 3000; i++) counts[randInt(3)]++;
  assert.ok(counts.every((c) => c > 850 && c < 1150), String(counts));
  assert.deepEqual(shuffle([1, 2, 3, 4]).sort(), [1, 2, 3, 4]);
  assert.equal(new Set(sampleDistinct(1e9, 50)).size, 50);
  assert.equal(out('team-splitter', { names: 'a\nb\nc\nd\ne', teams: 2 }).table.rows.map((r) => r[2]).sort().join(), '2,3');
  err('team-splitter', { names: 'a\nb', teams: 3 });
  assert.equal(out('card-draw', { n: 52 }).table.rows.length, 52);
  err('card-draw', { n: 53 });
  assert.equal(val('random-name-picker', { names: 'a, b, c', n: 3 }).split(', ').sort().join(), 'a,b,c');
  assert.match(val('dice-roller', { dice: 3, sides: 6 }, 'Rolls'), /^[1-6] \+ [1-6] \+ [1-6]$/);
});
