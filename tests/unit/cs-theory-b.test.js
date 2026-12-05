import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/cs-theory-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run, defaults } from '../../site/src/core/engine.js';
import {
  parseNumbers, regressionMetrics, vectorMeasures, parseTokens, setMeasures, parseScored, confusionAt, rocCurve, classificationMetrics, thin,
} from '../../site/src/lib/cs-theory-metrics.js';
import { parseLayers, cnnStack } from '../../site/src/lib/cs-theory-cnn.js';
import { parseCounts, parseRatings, functionPoints } from '../../site/src/lib/cs-theory-b-fpa.js';
import { riskBand, graphComplexity, stripCode, decisionCounts } from '../../site/src/lib/cs-theory-b-cyclomatic.js';
import {
  durationText, downFraction, nines, unavailability, exponentialLife, parseReliabilities, systemReliability,
} from '../../site/src/lib/cs-theory-b-reliability.js';

const byId = Object.fromEntries(tools.map((t) => [t.id, t]));

function calc(id, over = {}) {
  const t = byId[id];
  assert.ok(t, `missing tool ${id}`);
  const raw = { ...defaults(t) };
  for (const [k, v] of Object.entries(over)) {
    assert.ok(k in raw, `${id} has no input ${k}`);
    raw[k] = String(v);
  }
  return run(t, raw);
}
const ok = (id, over) => {
  const r = calc(id, over);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const rows = (id, over) => Object.fromEntries(ok(id, over).rows.map((r) => [r.label, r.value]));
const fails = (id, over, pattern) => {
  const r = calc(id, over);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(over)}`);
  if (pattern) assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} != ${b}`);

const GROUPS = {
  'regression-error-metrics': 'AI and machine learning',
  'distance-similarity-measures': 'AI and machine learning',
  'cnn-layer-calculator': 'AI and machine learning',
  'roc-auc-f1': 'AI and machine learning',
  'function-point-calculator': 'Software engineering',
  'cyclomatic-complexity-calculator': 'Software engineering',
  'reliability-availability-calculator': 'Software engineering',
};

test('every cs-theory-b tool sits in a declared topic of the cs category', () => {
  const topics = CATEGORY_BY_ID.cs.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a cs topic`);
  for (const [id, group] of Object.entries(GROUPS)) assert.equal(byId[id]?.group, group, id);
  assert.deepEqual(tools.map((t) => t.id).sort(), Object.keys(GROUPS).sort());
});

/* ---------- regression-error-metrics ---------- */

test('regression metrics: hand-worked default (residuals 0.5, −0.5, 0, −1, 0.2)', () => {
  const r = rows('regression-error-metrics');
  near(r['Mean absolute error (MAE)'], 0.44);
  near(r['Mean squared error (MSE)'], 0.308);
  near(r['Root mean squared error (RMSE)'], Math.sqrt(0.308), 1e-5);
  const r2 = 1 - 1.54 / 30.592;
  near(r['R² (coefficient of determination)'], r2, 1e-5);
  near(r['Adjusted R²'], 1 - ((1 - r2) * 4) / 3, 1e-5);
  near(r['Mean absolute percentage error (MAPE)'], (100 / 5) * (0.5 / 3 + 1 + 0 + 1 / 7 + 0.2 / 4.2), 1e-5);
  near(r['Symmetric MAPE (SMAPE)'], (100 / 5) * (1 / 5.5 + 2 + 0 + 2 / 15 + 0.4 / 8.2), 1e-5);
  assert.equal(r['Median absolute error'], 0.5);
  assert.equal(r['Maximum absolute error'], 1);
  assert.equal(r['Number of points (n)'], 5);
});

test('regression metrics: scikit-learn documentation example', () => {
  const r = rows('regression-error-metrics', { actual: '3, -0.5, 2, 7', predicted: '2.5, 0.0, 2, 8', p: 0 });
  near(r['Mean absolute error (MAE)'], 0.5);
  near(r['Mean squared error (MSE)'], 0.375);
  near(r['Root mean squared error (RMSE)'], 0.6123724, 1e-6);
  near(r['R² (coefficient of determination)'], 0.9486081, 1e-6);
  near(r['Adjusted R²'], 0.9486081, 1e-6);
  near(r['Mean absolute percentage error (MAPE)'], 32.738095, 1e-6);
});

test('regression metrics: adjusted R² needs n > p + 1, MAPE needs no zero actual, R² needs spread', () => {
  const three = rows('regression-error-metrics', { p: 3 });
  near(three['Adjusted R²'], 1 - (1 - (1 - 1.54 / 30.592)) * 4, 1e-4);
  assert.match(rows('regression-error-metrics', { p: 4 })['Adjusted R²'], /Not defined.*n = 5 and p = 4/);
  const zero = rows('regression-error-metrics', { actual: '0, 2, 4', predicted: '0.5, 2, 3' });
  assert.match(zero['Mean absolute percentage error (MAPE)'], /an actual value is 0/);
  near(zero['Mean absolute error (MAE)'], 0.5);
  const flat = rows('regression-error-metrics', { actual: '5 5 5', predicted: '4 5 6' });
  assert.match(flat['R² (coefficient of determination)'], /all actual values are equal/);
  assert.match(flat['Adjusted R²'], /R² is not defined/);
  const perfect = rows('regression-error-metrics', { actual: '1, 2, 3', predicted: '1, 2, 3' });
  assert.equal(perfect['Root mean squared error (RMSE)'], 0);
  assert.equal(perfect['R² (coefficient of determination)'], 1);
  assert.equal(perfect['Symmetric MAPE (SMAPE)'], 0);
  const worse = rows('regression-error-metrics', { actual: '1, 2, 3', predicted: '3, 2, 1' });
  assert.ok(worse['R² (coefficient of determination)'] < 0);
  assert.equal(regressionMetrics([0, 0, 1], [0, 0, 1], 0).smape, 0);
});

test('regression metrics: input checks, the residual table and its row cap', () => {
  fails('regression-error-metrics', { predicted: '1, 2, 3' }, /equal in number \(5 and 3\)/);
  fails('regression-error-metrics', { actual: '7' }, /at least 2 numbers/);
  fails('regression-error-metrics', { actual: '1, two, 3' }, /"two" is not a number/);
  assert.equal(rows('regression-error-metrics', { actual: '−1, 3', predicted: '1, 3' })['Mean absolute error (MAE)'], 1);
  const table = ok('regression-error-metrics').table;
  assert.equal(table.rows.length, 5);
  assert.deepEqual(table.rows[3], [4, 7, 8, -1, 1, 1]);
  const many = Array.from({ length: 300 }, (_, i) => i + 1).join(' ');
  const capped = ok('regression-error-metrics', { actual: many, predicted: many });
  assert.equal(capped.table.rows.length, 200);
  assert.match(capped.table.caption, /first 200 of 300/);
  const tooMany = Array.from({ length: 501 }, (_, i) => i).join(' ');
  fails('regression-error-metrics', { actual: tooMany, predicted: tooMany }, /at most 500/);
  fails('regression-error-metrics', { actual: '1e13, 2', predicted: '1, 2' }, /between -1e12 and 1e12/);
  assert.deepEqual(parseNumbers('1 2;3\n4', 'x'), [1, 2, 3, 4]);
});

/* ---------- distance-similarity-measures ---------- */

test('vector measures: hand-worked default a = (1, 2, 3, 4), b = (2, 4, 6, 9)', () => {
  const r = rows('distance-similarity-measures');
  near(r['Euclidean distance (L2)'], Math.sqrt(39), 1e-5);
  assert.equal(r['Squared Euclidean distance'], 39);
  assert.equal(r['Manhattan distance (L1)'], 11);
  assert.equal(r['Chebyshev distance (L∞)'], 5);
  near(r['Minkowski distance (p = 3)'], Math.cbrt(161), 1e-5);
  near(r['Cosine similarity'], 64 / Math.sqrt(30 * 137), 1e-5);
  near(r['Cosine distance'], 1 - 64 / Math.sqrt(30 * 137), 1e-6);
  near(r['Angle between the vectors'], (Math.acos(64 / Math.sqrt(30 * 137)) * 180) / Math.PI, 1e-5);
  assert.equal(r['Dot product a·b'], 64);
  near(r['Norm ‖a‖'], Math.sqrt(30), 1e-5);
  near(r['Norm ‖b‖'], Math.sqrt(137), 1e-5);
  near(r['Pearson correlation'], 11.5 / Math.sqrt(5 * 26.75), 1e-5);
  assert.equal(r['Hamming distance'], 4);
  assert.equal(r['Hamming distance as a fraction'], 1);
});

test('vector measures: Minkowski order, Hamming positions and the working table', () => {
  assert.equal(rows('distance-similarity-measures', { p: 1 })['Minkowski distance (p = 1)'], 11);
  near(rows('distance-similarity-measures', { p: 2 })['Minkowski distance (p = 2)'], Math.sqrt(39), 1e-5);
  near(rows('distance-similarity-measures', { p: 1000 })['Minkowski distance (p = 1000)'], 5, 1e-3);
  const h = rows('distance-similarity-measures', { a: '1, 2, 3, 4', b: '1, 5, 3, 0' });
  assert.equal(h['Hamming distance'], 2);
  assert.equal(h['Hamming distance as a fraction'], 0.5);
  const table = ok('distance-similarity-measures').table;
  assert.deepEqual(table.rows[3], [4, 4, 9, 5, 25, 36]);
  const huge = vectorMeasures([0, 1e12], [1e12, 0], 1000);
  near(huge.minkowski, 1e12 * 2 ** 0.001, 1e-9);
});

test('vector measures: parallel, orthogonal, zero and constant vectors', () => {
  const parallel = rows('distance-similarity-measures', { a: '1, 2, 3', b: '2, 4, 6' });
  assert.equal(parallel['Cosine similarity'], 1);
  assert.equal(parallel['Cosine distance'], 0);
  assert.equal(parallel['Angle between the vectors'], 0);
  near(parallel['Pearson correlation'], 1);
  const orthogonal = rows('distance-similarity-measures', { a: '1, 0', b: '0, 1' });
  assert.equal(orthogonal['Cosine similarity'], 0);
  assert.equal(orthogonal['Cosine distance'], 1);
  near(orthogonal['Angle between the vectors'], 90);
  const opposite = rows('distance-similarity-measures', { a: '1, 2', b: '-1, -2' });
  assert.equal(opposite['Cosine similarity'], -1);
  near(opposite['Angle between the vectors'], 180);
  const zero = rows('distance-similarity-measures', { a: '0, 0', b: '1, 2' });
  assert.match(zero['Cosine similarity'], /zero vector/);
  assert.match(zero['Angle between the vectors'], /zero vector/);
  assert.equal(zero['Euclidean distance (L2)'], 2.23607);
  const constant = rows('distance-similarity-measures', { a: '3, 3, 3', b: '1, 2, 3' });
  assert.match(constant['Pearson correlation'], /Not defined/);
  assert.match(rows('distance-similarity-measures', { a: '4', b: '5' })['Pearson correlation'], /at least 2 values/);
  fails('distance-similarity-measures', { a: '1, 2, 3', b: '1, 2' }, /same length \(3 and 2\)/);
  fails('distance-similarity-measures', { a: '1, x' }, /"x" is not a number/);
});

test('set measures: Jaccard, Dice and overlap of two sentences', () => {
  const over = { kind: 'set', a: 'The cat sat on the mat', b: 'the cat lay on the rug' };
  const r = rows('distance-similarity-measures', over);
  near(r['Jaccard similarity'], 3 / 7, 1e-5);
  near(r['Jaccard distance'], 4 / 7, 1e-5);
  near(r['Dice coefficient'], 0.6);
  near(r['Overlap coefficient'], 0.6);
  assert.equal(r['Size of the intersection |A ∩ B|'], 3);
  assert.equal(r['Size of the union |A ∪ B|'], 7);
  assert.equal(r['Distinct tokens in A'], 5);
  const table = ok('distance-similarity-measures', over).table.rows;
  assert.equal(table.length, 7);
  assert.deepEqual(table.map((x) => x[0]), ['the', 'cat', 'sat', 'on', 'mat', 'lay', 'rug']);
  assert.deepEqual(table[2], ['sat', 'Yes', '–']);
  assert.deepEqual(table[5], ['lay', '–', 'Yes']);
});

test('set measures: identical, disjoint, nested and non-Latin sets', () => {
  const same = rows('distance-similarity-measures', { kind: 'set', a: 'a, b, b', b: 'B A' });
  assert.equal(same['Jaccard similarity'], 1);
  assert.equal(same['Jaccard distance'], 0);
  assert.equal(same['Distinct tokens in A'], 2);
  const apart = rows('distance-similarity-measures', { kind: 'set', a: 'x y', b: 'p q r' });
  assert.equal(apart['Jaccard similarity'], 0);
  assert.equal(apart['Dice coefficient'], 0);
  assert.equal(apart['Overlap coefficient'], 0);
  const nested = rows('distance-similarity-measures', { kind: 'set', a: 'a b', b: 'a b c d' });
  assert.equal(nested['Overlap coefficient'], 1);
  assert.equal(nested['Jaccard similarity'], 0.5);
  near(rows('distance-similarity-measures', { kind: 'set', a: 'राम सीता', b: 'राम लक्ष्मण' })['Jaccard similarity'], 1 / 3, 1e-5);
  assert.deepEqual(parseTokens('Beta; alpha,BETA  gamma', 'x'), ['beta', 'alpha', 'gamma']);
  assert.deepEqual(setMeasures(['a', 'b'], ['b', 'c']).both, ['b']);
  assert.equal(setMeasures(['a'], ['b']).union, 2);
  fails('distance-similarity-measures', { kind: 'set', a: ' , ; ' }, /Set A: enter at least one word/);
});

/* ---------- cnn-layer-calculator ---------- */

test('CNN: LeNet-5 default has 61,706 parameters and 416,520 multiply–adds', () => {
  const out = ok('cnn-layer-calculator');
  const r = Object.fromEntries(out.rows.map((x) => [x.label, x.value]));
  assert.equal(r['Total parameters'], 61706);
  assert.equal(r['Total multiply–adds (MACs)'], 416520);
  near(r['Parameter memory'], 246824 / 2 ** 20, 1e-3);
  assert.equal(r['Final output shape'], '10');
  const t = out.table.rows;
  assert.deepEqual(t.map((x) => x[1]), ['32×32×1', '28×28×6', '14×14×6', '10×10×16', '5×5×16', '400', '120', '84', '10']);
  assert.deepEqual(t.map((x) => x[2]), [0, 156, 0, 2416, 0, 0, 48120, 10164, 850]);
  assert.deepEqual(t.map((x) => x[3]), [0, 117600, 0, 240000, 0, 0, 48000, 10080, 840]);
  assert.deepEqual(t.map((x) => x[4]), [1, 5, 6, 14, 16, 16, 'whole input', 'whole input', 'whole input']);
  assert.deepEqual(t.map((x) => x[5]), [1, 1, 2, 2, 4, 4, '—', '—', '—']);
});

test('CNN: no bias terms, storage size and a flattened dense layer', () => {
  const r = rows('cnn-layer-calculator', { bias: '' });
  assert.equal(r['Total parameters'], 150 + 2400 + 48000 + 10080 + 840);
  const small = rows('cnn-layer-calculator', { bytes: 1 });
  near(small['Parameter memory'], 61706 / 2 ** 20, 1e-3);
  assert.equal(small['Parameter memory'] < rows('cnn-layer-calculator', { bytes: 2 })['Parameter memory'], true);
  const direct = ok('cnn-layer-calculator', { layers: 'conv 3 4 1 1\ndense 10', h: 8, w: 8, c: 1 });
  assert.equal(direct.table.rows[2][2], (8 * 8 * 4 + 1) * 10);
});

test('CNN: AlexNet first layer and VGG-16 blocks match the published figures', () => {
  const alex = ok('cnn-layer-calculator', { layers: 'conv 11 96 4 0\npool 3 2\nconv 5 256 1 2', h: 227, w: 227, c: 3 }).table.rows;
  assert.equal(alex[1][1], '55×55×96');
  assert.equal(alex[1][2], 34944);
  assert.equal(alex[1][3], 105415200);
  assert.equal(alex[2][1], '27×27×96');
  assert.equal(alex[3][1], '27×27×256');
  assert.equal(alex[3][2], (25 * 96 + 1) * 256);
  const vgg = ok('cnn-layer-calculator', { layers: 'conv 3 64 1 1\nconv 3 64 1 1\npool 2 2\nconv 3 128 1 1\nconv 3 128 1 1\npool 2 2\nconv 3 256 1 1\nconv 3 256 1 1\nconv 3 256 1 1\npool 2 2', h: 224, w: 224, c: 3 }).table.rows;
  assert.deepEqual(vgg.map((x) => x[4]), [1, 3, 5, 6, 10, 14, 16, 24, 32, 40, 44]);
  assert.equal(vgg[1][2], 1792);
  assert.equal(vgg[1][3], 86704128);
  assert.equal(vgg[4][2], 73856);
  assert.equal(vgg[10][1], '28×28×256');
});

test('CNN: fractional sizes warn, impossible layers fail, global pooling and long stacks', () => {
  const frac = ok('cnn-layer-calculator', { layers: 'conv 4 2 3 0', h: 32, w: 32, c: 1 });
  assert.equal(frac.table.rows[1][1], '10×10×2');
  assert.match(frac.note, /Layer 1 .*not a whole number, so the output size is rounded down/);
  assert.doesNotMatch(ok('cnn-layer-calculator').note, /rounded down/);
  fails('cnn-layer-calculator', { layers: 'conv 5 6 1 0', h: 4, w: 4 }, /Layer 1 .*5×5 kernel does not fit the 4×4 input/);
  fails('cnn-layer-calculator', { layers: 'conv 7 2 1 1', h: 4, w: 4 }, /does not fit the 4×4 input even with padding 1/);
  fails('cnn-layer-calculator', { layers: 'flatten\nconv 3 4' }, /already flattened/);
  const gap = ok('cnn-layer-calculator', { layers: 'conv 3 8 1 1\ngap\ndense 3', h: 6, w: 6, c: 3 }).table.rows;
  assert.deepEqual(gap.map((x) => x[1]), ['6×6×3', '6×6×8', '1×1×8', '3']);
  assert.equal(gap[3][2], 27);
  assert.equal(gap[2][4], 'whole input');
  const thirty = Array(30).fill('conv 1 1 1 0').join('\n');
  assert.equal(ok('cnn-layer-calculator', { layers: thirty, h: 4, w: 4 }).table.rows.length, 31);
  fails('cnn-layer-calculator', { layers: `${thirty}\nconv 1 1 1 0` }, /at most 30 layers/);
  fails('cnn-layer-calculator', { layers: 'conv 1024 65536 1 0', h: 4096, w: 4096, c: 2048 }, /too large to count exactly/);
});

test('CNN: layer lines are parsed strictly', () => {
  assert.deepEqual(parseLayers('Conv2D 3, 8\nMaxPool 2\nGAP\nFC 10'), [
    { type: 'conv', k: 3, f: 8, s: 1, p: 0 }, { type: 'pool', k: 2, s: 2 }, { type: 'gap' }, { type: 'dense', units: 10 },
  ]);
  assert.throws(() => parseLayers('constructor 3'), /not a layer type/);
  assert.throws(() => parseLayers('__proto__'), /not a layer type/);
  assert.throws(() => parseLayers(',,'), /not a layer type/);
  assert.throws(() => parseLayers('conv 3'), /Layers \(line 1\): write conv kernel filters \[stride\] \[padding\]/);
  assert.throws(() => parseLayers('pool 2 2 2'), /write pool size \[stride\]/);
  assert.throws(() => parseLayers('flatten 4'), /write flatten$/);
  assert.throws(() => parseLayers('dense 0'), /units must be a whole number from 1 to 1000000/);
  assert.throws(() => parseLayers('conv 2.5 4'), /kernel must be a whole number/);
  assert.throws(() => parseLayers('relu'), /"relu" is not a layer type/);
  assert.throws(() => parseLayers('pool 2\nconv x 4'), /line 2/);
  assert.equal(cnnStack(parseLayers('pool 2'), { h: 5, w: 5, c: 3 }, true).rows[1][1], '2×2×3');
});

/* ---------- roc-auc-f1 ---------- */

test('ROC: default scores give AUC 82/99, best threshold 0.45 and the metrics at 0.5', () => {
  const r = rows('roc-auc-f1');
  near(r['AUC (area under the ROC curve)'], 82 / 99);
  assert.equal(r['Best threshold (Youden’s J)'], 0.45);
  near(r['Sensitivity at the best threshold'], 8 / 9);
  near(r['Specificity at the best threshold'], 7 / 11);
  assert.equal(r['Confusion counts at threshold 0.5'], 'TP 7, FP 3, FN 2, TN 8');
  near(r.Precision, 0.7);
  near(r['Recall (sensitivity)'], 7 / 9);
  near(r['F1 score'], 14 / 19);
  near(r['Matthews correlation (MCC)'], 50 / Math.sqrt(9900));
  near(r['Cohen’s κ'], 0.5);
  near(r['Balanced accuracy'], (7 / 9 + 8 / 11) / 2);
  assert.equal(r.Accuracy, 0.75);
  assert.equal(r['Fβ score (β = 1)'], undefined);
  const table = ok('roc-auc-f1').table;
  assert.equal(table.rows.length, 21);
  assert.deepEqual(table.rows[0], ['above every score', 0, 0, 9, 11, 0, 0, 0]);
  assert.deepEqual(table.rows[20].slice(0, 5), [0.05, 9, 11, 0, 0]);
});

test('ROC: scikit-learn example, ties and perfect or inverted rankings', () => {
  near(rows('roc-auc-f1', { data: '0.1, 0\n0.4, 0\n0.35, 1\n0.8, 1' })['AUC (area under the ROC curve)'], 0.75);
  near(rows('roc-auc-f1', { data: '0.8, 1\n0.5, 1\n0.5, 0\n0.2, 0' })['AUC (area under the ROC curve)'], 0.875);
  assert.equal(rows('roc-auc-f1', { data: '0.5, 1\n0.5, 0' })['AUC (area under the ROC curve)'], 0.5);
  const perfect = rows('roc-auc-f1', { data: '0.9, 1\n0.8, 1\n0.3, 0\n0.1, 0' });
  assert.equal(perfect['AUC (area under the ROC curve)'], 1);
  assert.equal(perfect['Best threshold (Youden’s J)'], 0.8);
  assert.equal(perfect['Specificity at the best threshold'], 1);
  const inverted = rows('roc-auc-f1', { data: '0.9, 0\n0.8, 0\n0.3, 1\n0.1, 1' });
  assert.equal(inverted['AUC (area under the ROC curve)'], 0);
  assert.match(inverted['Best threshold (Youden’s J)'], /None: no threshold does better than chance/);
  assert.equal(inverted['Sensitivity at the best threshold'], undefined);
});

test('ROC: AUC equals the Mann–Whitney count on tied data and curves are monotone', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const data = Array.from({ length: 120 }, () => ({ s: Math.round(rnd() * 10) / 10, y: rnd() < 0.4 ? 1 : 0 }));
  const pos = data.filter((d) => d.y);
  const neg = data.filter((d) => !d.y);
  let wins = 0;
  for (const p of pos) for (const n of neg) wins += p.s > n.s ? 1 : p.s === n.s ? 0.5 : 0;
  const roc = rocCurve(data);
  near(roc.auc, wins / (pos.length * neg.length), 1e-12);
  assert.ok(roc.points.every((q, i) => i === 0 || (q.tp >= roc.points[i - 1].tp && q.fp >= roc.points[i - 1].fp)));
  assert.equal(roc.points.length, new Set(data.map((d) => d.s)).size + 1);
  const c = confusionAt(data, 0.5);
  assert.equal(c.tp + c.fp + c.fn + c.tn, 120);
  assert.equal(c.tp + c.fn, pos.length);
});

test('ROC: a long score list is thinned to 200 table rows and keeps both ends', () => {
  const data = Array.from({ length: 900 }, (_, i) => `${(i + 1) / 1000}, ${i % 3 === 0 ? 1 : 0}`).join('\n');
  const out = ok('roc-auc-f1', { data });
  assert.equal(out.table.rows.length, 200);
  assert.equal(out.table.rows[0][0], 'above every score');
  assert.equal(out.table.rows[199][1], 300);
  assert.match(out.table.caption, /200 of 901 distinct scores/);
  assert.deepEqual(thin([1, 2, 3], 5), [1, 2, 3]);
  assert.deepEqual(thin([...Array(10).keys()], 4), [0, 3, 6, 9]);
});

test('ROC: score lines and classes are validated', () => {
  fails('roc-auc-f1', { data: '0.9, 1\n0.8, 1' }, /at least one positive \(1\) and one negative \(0\)/);
  fails('roc-auc-f1', { data: '0.9, yes\n0.2, 0' }, /\(line 1\): write "score, label"/);
  fails('roc-auc-f1', { data: '0.9, 1\n0.2' }, /line 2/);
  fails('roc-auc-f1', { data: '' }, /enter one "score, label" pair per line/);
  assert.equal(parseScored('−0.5 1\n−1.5; 0', 'x')[1].s, -1.5);
  assert.equal(rows('roc-auc-f1', { threshold: 2 })['Confusion counts at threshold 2'], 'TP 0, FP 0, FN 9, TN 11');
  assert.match(rows('roc-auc-f1', { threshold: 2 }).Precision, /no case is predicted positive/);
  assert.equal(rows('roc-auc-f1', { threshold: 2 })['F1 score'], 0);
  assert.equal(rows('roc-auc-f1', { threshold: 0 })['Confusion counts at threshold 0'], 'TP 9, FP 11, FN 0, TN 0');
});

test('classification metrics: confusion matrix 40 / 10 / 20 / 130', () => {
  const r = rows('roc-auc-f1', { mode: 'matrix' });
  near(r['F1 score'], 80 / 110);
  near(r.Precision, 0.8);
  near(r['Recall (sensitivity)'], 2 / 3);
  near(r.Specificity, 130 / 140);
  near(r['Matthews correlation (MCC)'], 5000 / Math.sqrt(63e6));
  near(r['Cohen’s κ'], 0.625);
  near(r['Balanced accuracy'], (2 / 3 + 130 / 140) / 2);
  assert.equal(r.Accuracy, 0.85);
  near(rows('roc-auc-f1', { mode: 'matrix', beta: 2 })['Fβ score (β = 2)'], 200 / 290);
  near(rows('roc-auc-f1', { mode: 'matrix', beta: 0.5 })['Fβ score (β = 0.5)'], (1.25 * 40) / (1.25 * 40 + 0.25 * 20 + 10));
  const out = ok('roc-auc-f1', { mode: 'matrix' });
  assert.equal(out.rows[0].label, 'F1 score');
  assert.deepEqual(out.table.rows, [['Actual positive', 40, 20, 60], ['Actual negative', 10, 130, 140], ['Total', 50, 150, 200]]);
});

test('classification metrics: degenerate matrices say what is undefined', () => {
  fails('roc-auc-f1', { mode: 'matrix', tp: 0, fp: 0, fn: 0, tn: 0 }, /at least one case/);
  const noPositives = rows('roc-auc-f1', { mode: 'matrix', tp: 0, fp: 0, fn: 0, tn: 25 });
  assert.match(noPositives.Precision, /Not defined/);
  assert.match(noPositives['F1 score'], /Not defined/);
  assert.match(noPositives['Matthews correlation (MCC)'], /Not defined/);
  assert.equal(noPositives.Accuracy, 1);
  assert.match(noPositives['Balanced accuracy'], /one class is missing/);
  assert.match(rows('roc-auc-f1', { mode: 'matrix', tp: 10, fp: 0, fn: 0, tn: 0 })['Cohen’s κ'], /chance agreement is 100%/);
  const perfect = rows('roc-auc-f1', { mode: 'matrix', tp: 5, fp: 0, fn: 0, tn: 5 });
  assert.equal(perfect['Matthews correlation (MCC)'], 1);
  assert.equal(perfect['Cohen’s κ'], 1);
  assert.equal(perfect['F1 score'], 1);
  const worst = classificationMetrics({ tp: 0, fp: 5, fn: 5, tn: 0 });
  assert.equal(worst.mcc, -1);
  assert.equal(worst.f1, 0);
  assert.equal(rows('roc-auc-f1', { mode: 'matrix', tp: 1e9, fp: 1e9, fn: 1e9, tn: 1e9 })['Matthews correlation (MCC)'], 0);
});

/* ---------- function-point-calculator ---------- */

const FPA = 'function-point-calculator';

test('function points: the default counts give UFP 260, ΣGSC 42, VAF 1.07 and AFP 278.2', () => {
  const r = rows(FPA);
  assert.equal(r['Unadjusted function points (UFP)'], 260);
  assert.equal(r['Total degree of influence (ΣGSC)'], 42);
  assert.equal(r['Value adjustment factor (VAF)'], 1.07);
  assert.equal(r['Adjusted function points (AFP)'], 278.2);
  assert.equal(r['Estimated lines of code'], 14745);
  assert.equal(r['Estimated effort'], 27.82);
  const out = ok(FPA);
  assert.equal(out.rows[0].label, 'Adjusted function points (AFP)');
  assert.deepEqual(out.table.head, ['Function type', 'Count: low / average / high', 'Weight: low / average / high', 'Function points']);
  assert.deepEqual(out.table.rows[0], ['External inputs (EI)', '0 / 20 / 0', '3 / 4 / 6', 80]);
  assert.deepEqual(out.table.rows.at(-1), ['Total', '0 / 50 / 0', '', 260]);
});

test('function points: a Pressman-style worked example (UFP 50 and ΣFᵢ = 46 give 55.5)', () => {
  const r = rows(FPA, { counts: 'EI, 3, 0, 0\nEO, 2, 0, 0\nEQ, 2, 0, 0\nILF, 1, 0, 0\nEIF, 4, 0, 0', gsc: '4, 2, 0, 4, 3, 4, 5, 3, 5, 5, 4, 3, 2, 2' });
  assert.equal(r['Unadjusted function points (UFP)'], 50);
  assert.equal(r['Total degree of influence (ΣGSC)'], 46);
  assert.equal(r['Value adjustment factor (VAF)'], 1.11);
  assert.equal(r['Adjusted function points (AFP)'], 55.5);
});

test('function points: every type and complexity uses the IFPUG weights', () => {
  const counts = ['EI', 'EO', 'EQ', 'ILF', 'EIF'].map((t) => `${t}, 1, 1, 1`).join('\n');
  const out = ok(FPA, { counts });
  assert.deepEqual(out.table.rows.map((q) => q[2]), ['3 / 4 / 6', '4 / 5 / 7', '3 / 4 / 6', '7 / 10 / 15', '5 / 7 / 10', '']);
  assert.deepEqual(out.table.rows.map((q) => q[3]), [13, 16, 13, 32, 22, 96]);
});

test('function points: VAF runs from 0.65 to 1.35 and LOC and effort follow the typed factors', () => {
  const zero = rows(FPA, { gsc: Array(14).fill(0).join(', ') });
  assert.equal(zero['Value adjustment factor (VAF)'], 0.65);
  assert.equal(zero['Adjusted function points (AFP)'], 169);
  const five = rows(FPA, { gsc: Array(14).fill(5).join(' ') });
  assert.equal(five['Value adjustment factor (VAF)'], 1.35);
  assert.equal(five['Adjusted function points (AFP)'], 351);
  const typed = rows(FPA, { locfp: 128, prod: 20 });
  assert.equal(typed['Estimated lines of code'], 35610);
  assert.equal(typed['Estimated effort'], 13.91);
});

test('function points: counts accept repeated types, lower case and any separator', () => {
  const counts = 'ei 1 0 0\nEI; 0, 2, 0\nEO,0,0,1';
  const out = ok(FPA, { counts });
  assert.deepEqual(out.table.rows[0].slice(0, 2), ['External inputs (EI)', '1 / 2 / 0']);
  assert.equal(rows(FPA, { counts })['Unadjusted function points (UFP)'], 3 + 8 + 7);
  const none = rows(FPA, { counts: 'EI, 0, 0, 0' });
  assert.equal(none['Adjusted function points (AFP)'], 0);
  assert.equal(none['Estimated effort'], 0);
});

test('function points: bad counts, ratings and factors are rejected', () => {
  fails(FPA, { counts: 'XX, 1, 2, 3' }, /start with EI, EO, EQ, ILF or EIF/);
  fails(FPA, { counts: '__proto__, 1, 2, 3' }, /start with EI, EO, EQ, ILF or EIF/);
  fails(FPA, { counts: 'EI, 1, 2' }, /write "EI, low, average, high"/);
  fails(FPA, { counts: 'EI, 1, 2, 3, 4' }, /write "EI, low, average, high"/);
  fails(FPA, { counts: 'EI, 1, -2, 3' }, /whole numbers from 0 to 1000000/);
  fails(FPA, { counts: 'EI, 1.5, 2, 3' }, /whole numbers/);
  fails(FPA, { counts: 'EI, 1, 2, 2000000' }, /whole numbers/);
  fails(FPA, { gsc: '3, 3, 3' }, /exactly 14 ratings \(you entered 3\)/);
  fails(FPA, { gsc: '3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 6' }, /whole number from 0 to 5/);
  fails(FPA, { gsc: '3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2.5' }, /whole number from 0 to 5/);
  fails(FPA, { gsc: 'x' }, /not a number/);
  fails(FPA, { locfp: 0 }, /greater than 0/);
  fails(FPA, { prod: 0 }, /greater than 0/);
});

test('function point lib: parsing and arithmetic', () => {
  assert.deepEqual(parseCounts('EI 1 2 3\nei, 1, 1, 1'), { EI: [2, 3, 4], EO: [0, 0, 0], EQ: [0, 0, 0], ILF: [0, 0, 0], EIF: [0, 0, 0] });
  assert.deepEqual(parseRatings('1 2 3 4 5 0 1 2 3 4 5 0 1 2'), [1, 2, 3, 4, 5, 0, 1, 2, 3, 4, 5, 0, 1, 2]);
  const fp = functionPoints(parseCounts('EI 1 0 0'), Array(14).fill(0), 100, 5);
  assert.equal(fp.ufp, 3);
  assert.equal(fp.vaf, 0.65);
  near(fp.afp, 1.95);
  near(fp.loc, 195);
  near(fp.effort, 0.39);
});

/* ---------- cyclomatic-complexity-calculator ---------- */

const CC = 'cyclomatic-complexity-calculator';
const vg = (over) => rows(CC, over)['Cyclomatic complexity V(G)'];

test('cyclomatic complexity: E − N + 2P for the default flow graph is 3', () => {
  const out = ok(CC);
  const r = Object.fromEntries(out.rows.map((x) => [x.label, x.value]));
  assert.equal(r['Cyclomatic complexity V(G)'], 3);
  assert.equal(out.rows[0].hint, 'E − N + 2P = 9 − 8 + 2 × 1');
  assert.equal(r['Risk band (SEI)'], 'Simple, low risk');
  assert.equal(r['Independent paths'], 3);
  assert.equal(r['Minimum tests for basis-path coverage'], 3);
  assert.equal(r['Decision points'], 2);
  assert.equal(r['Regions of the flow graph'], 3);
  assert.equal(out.table.rows.length, 4);
});

test('cyclomatic complexity: graphs, decision points, regions and several components', () => {
  assert.equal(vg({ e: 4, n: 5 }), 1);
  assert.equal(vg({ e: 4, n: 4 }), 2);
  assert.equal(vg({ e: 8, n: 7 }), 3);
  assert.equal(vg({ e: 0, n: 1 }), 1);
  assert.equal(vg({ mode: 'decisions', d: 3 }), 4);
  assert.equal(vg({ mode: 'decisions', d: 0 }), 1);
  assert.equal(vg({ mode: 'regions', r: 4 }), 4);
  assert.equal(rows(CC, { mode: 'regions', r: 4 })['Decision points'], 3);
  const two = rows(CC, { e: 10, n: 8, p: 2 });
  assert.equal(two['Cyclomatic complexity V(G)'], 6);
  assert.equal(two['Decision points'], 4);
  assert.equal('Regions of the flow graph' in two, false);
});

test('cyclomatic complexity: the SEI risk bands change at 11, 21 and 51', () => {
  const band = (r) => rows(CC, { mode: 'regions', r })['Risk band (SEI)'];
  assert.equal(band(1), 'Simple, low risk');
  assert.equal(band(10), 'Simple, low risk');
  assert.equal(band(11), 'Moderate complexity, moderate risk');
  assert.equal(band(20), 'Moderate complexity, moderate risk');
  assert.equal(band(21), 'Complex, high risk');
  assert.equal(band(50), 'Complex, high risk');
  assert.equal(band(51), 'Untestable, very high risk');
  assert.equal(riskBand(1e6), 'Untestable, very high risk');
  assert.deepEqual(ok(CC).table.rows.map((q) => q[0]), ['1 to 10', '11 to 20', '21 to 50', 'over 50']);
});

test('cyclomatic complexity (code): the default function has 3 decisions, so V(G) = 4', () => {
  const out = ok(CC, { mode: 'code' });
  const r = Object.fromEntries(out.rows.map((x) => [x.label, x.value]));
  assert.equal(r['Cyclomatic complexity V(G)'], 4);
  assert.equal(r['Decision tokens found'], 3);
  assert.equal(out.rows[0].hint, 'decision tokens + 1 = 3 + 1');
  assert.equal(out.table.rows.length, 8);
  assert.deepEqual(out.table.rows[0], ['if, else if, elif', 2]);
  assert.deepEqual(out.table.rows[5], ['&&, and', 1]);
  assert.match(out.note, /keyword count, not a parser/);
});

test('cyclomatic complexity (code): decision keywords of C, Java, JavaScript, PHP and Python', () => {
  const v = (code) => vg({ mode: 'code', code });
  assert.equal(v('int f() { return 1; }'), 1);
  assert.equal(v('if (a) {} else if (b) {} else {}'), 3);
  assert.equal(v('for (i = 0; i < n; i++) { while (x) { x--; } }'), 3);
  assert.equal(v('switch (c) { case 1: break; case 2: break; case 3: break; default: break; }'), 4);
  assert.equal(v('try { a(); } catch (e) { b(); } finally { c(); }'), 2);
  assert.equal(v('x = a && b || c;'), 3);
  assert.equal(v('x = a ? b : c;'), 2);
  assert.equal(v('x = a ?? b;'), 2);
  assert.equal(v('x = a?.b;'), 1);
  assert.equal(v('do { x++; } while (x < 5);'), 2);
  assert.equal(v('foreach ($a as $b) { if ($b or $c) {} }'), 4);
  assert.equal(v('def f(x):\n    if x > 0 and x < 10:\n        for i in range(x):\n            pass\n    elif x < 0:\n        pass\n    else:\n        try:\n            pass\n        except ValueError:\n            pass'), 6);
});

test('cyclomatic complexity (code): comments and strings are ignored', () => {
  const v = (code) => vg({ mode: 'code', code });
  assert.equal(v('int f() { // if while for\n  char *s = "if (a && b) else";\n  /* else if\n  case */\n  return 0;\n}'), 1);
  assert.equal(v('x = \'if\' + "while" + `for ${a}`;'), 1);
  assert.equal(v('# if while\nx = 1  # and or\n'), 1);
  assert.equal(v('"""docstring if while\nfor"""\ny = 2'), 1);
  assert.equal(v("s = 'it\\'s an if'; if (a) {}"), 2);
  assert.equal(v('s = "unterminated if\nif (a) {}'), 2);
  assert.equal(v('#include <stdio.h>\n#define X 1\nint f() { if (a) {} }'), 2);
  assert.equal(stripCode('a // b\nc /* d */ e').replace(/\s+/g, ' '), 'a c e');
  assert.equal(decisionCounts('if (a && b) { }').total, 2);
  assert.equal(decisionCounts('').total, 0);
});

test('cyclomatic complexity: impossible graphs and empty code are rejected', () => {
  fails(CC, { e: 3, n: 8, p: 1 }, /8 nodes in 1 connected component need at least 7 edges/);
  fails(CC, { e: 4, n: 8, p: 3 }, /8 nodes in 3 connected components need at least 5 edges/);
  fails(CC, { e: 4, n: 2, p: 3 }, /3 connected components need at least 3 nodes/);
  fails(CC, { mode: 'code', code: '  ' }, /paste a function/);
  fails(CC, { p: 0 }, /at least 1/);
  fails(CC, { p: 51 }, /at most 50/);
  fails(CC, { n: 0 }, /at least 1/);
  fails(CC, { code: 'x'.repeat(5001) }, /too long/);
  assert.ok(calc(CC, { mode: 'decisions', code: '' }).ok);
  assert.throws(() => graphComplexity(1, 5, 1), /at least 4 edges/);
});

/* ---------- reliability-availability-calculator ---------- */

const REL = 'reliability-availability-calculator';

test('availability: MTBF 1000 h and MTTR 4 h give 99.60159% and about 2.4 nines', () => {
  const r = rows(REL);
  near(r.Availability, (100 * 1000) / 1004, 1e-7);
  near(r.Unavailability, (100 * 4) / 1004, 1e-5);
  near(r['Number of nines'], 2.4, 1e-3);
  assert.equal(r['Downtime per day'], '5 min 44.2 s');
  assert.equal(r['Downtime per week'], '40 min 9.6 s');
  assert.equal(r['Downtime per month'], '2 h 54 min 30 s');
  assert.equal(r['Downtime per year'], '1 d 10 h 54 min 1 s');
  assert.equal(ok(REL).rows[0].label, 'Availability');
  const perfect = rows(REL, { mttr: 0 });
  assert.equal(perfect.Availability, 100);
  assert.match(perfect['Number of nines'], /Not limited/);
  assert.equal(perfect['Downtime per year'], '0 s');
});

test('uptime targets: 99.9% allows 8 h 45 min 36 s a year and 43 min 48 s a month', () => {
  const r = rows(REL, { mode: 'uptime' });
  assert.equal(r['Allowed downtime per year'], '8 h 45 min 36 s');
  assert.equal(r['Allowed downtime per month'], '43 min 48 s');
  assert.equal(r['Allowed downtime per week'], '10 min 4.8 s');
  assert.equal(r['Allowed downtime per day'], '1 min 26.4 s');
  assert.equal(r['Number of nines'], 3);
  assert.equal(rows(REL, { mode: 'uptime', uptime: 99.999 })['Allowed downtime per year'], '5 min 15.4 s');
  assert.equal(rows(REL, { mode: 'uptime', uptime: 99.99 })['Allowed downtime per year'], '52 min 33.6 s');
  const all = rows(REL, { mode: 'uptime', uptime: 100 });
  assert.equal(all['Allowed downtime per year'], '0 s');
  assert.match(all['Number of nines'], /Not limited/);
  const none = rows(REL, { mode: 'uptime', uptime: 0 });
  assert.equal(none['Allowed downtime per day'], '1 d');
  assert.equal(none['Number of nines'], 0);
});

test('the nines table lists 90% to 99.9999% with the downtime per year, month, week and day', () => {
  const { table } = ok(REL);
  assert.deepEqual(table.head, ['Uptime', 'Nines', 'Downtime per year', 'Downtime per month', 'Downtime per week', 'Downtime per day']);
  assert.deepEqual(table.rows.map((q) => q[0]), ['90%', '95%', '99%', '99.5%', '99.9%', '99.95%', '99.99%', '99.999%', '99.9999%']);
  assert.deepEqual(table.rows.map((q) => q[1]), [1, 1.3, 2, 2.3, 3, 3.3, 4, 5, 6]);
  assert.deepEqual(table.rows[0].slice(2), ['36 d 12 h', '3 d 1 h', '16 h 48 min', '2 h 24 min']);
  assert.deepEqual(table.rows[4].slice(2), ['8 h 45 min 36 s', '43 min 48 s', '10 min 4.8 s', '1 min 26.4 s']);
  assert.deepEqual(table.rows[6].slice(2), ['52 min 33.6 s', '4 min 22.8 s', '1 min 0.5 s', '8.6 s']);
  assert.deepEqual(table.rows[8].slice(2), ['31.5 s', '2.6 s', '605 ms', '86.4 ms']);
  for (const mode of ['uptime', 'life', 'system']) assert.equal(ok(REL, { mode }).table.rows.length, 9);
});

test('reliability over time: R(100 h) = e^(−0.1) = 0.9048 for MTBF 1000 h', () => {
  const r = rows(REL, { mode: 'life' });
  near(r['Reliability R(t)'], Math.exp(-0.1), 1e-6);
  near(r['Failure probability F(t)'], 1 - Math.exp(-0.1), 1e-6);
  assert.equal(r['Failure rate (λ)'], 0.001);
  assert.equal(r.MTTF, 1000);
  near(rows(REL, { mode: 'life', t: 1000 })['Reliability R(t)'], Math.exp(-1), 1e-6);
  assert.equal(rows(REL, { mode: 'life', t: 1e-9 })['Failure probability F(t)'], 1e-12);
  assert.equal(rows(REL, { mode: 'life', t: 1e12, mtbf: 1 })['Reliability R(t)'], 0);
});

test('system reliability: series, parallel and 2-out-of-3 of 0.99, 0.95 and 0.90', () => {
  const sys = (over) => rows(REL, { mode: 'system', ...over });
  assert.equal(sys({ structure: 'series' })['System reliability'], 0.84645);
  assert.equal(sys({ structure: 'parallel' })['System reliability'], 0.99995);
  assert.equal(sys({ structure: 'k', k: 2 })['System reliability'], 0.9936);
  assert.equal(sys({ structure: 'k', k: 1 })['System reliability'], 0.99995);
  assert.equal(sys({ structure: 'k', k: 3 })['System reliability'], 0.84645);
  assert.equal(sys({ structure: 'series' })['System failure probability'], 0.15355);
  assert.equal(sys({})['Weakest component'], 0.9);
  assert.equal(sys({})['Strongest component'], 0.99);
  assert.equal(ok(REL, { mode: 'system' }).rows.find((x) => x.label === 'Weakest component').hint, 'component 3 of 3');
  assert.equal(sys({ rel: '0.99, 0.99', structure: 'parallel' })['System reliability'], 0.9999);
  assert.equal(sys({ rel: '0.9, 0.9, 0.9, 0.9', structure: 'k', k: 3 })['System reliability'], 0.9477);
  assert.equal(sys({ rel: '0.5', structure: 'k', k: 1 })['System reliability'], 0.5);
  assert.equal(sys({ rel: '0, 1', structure: 'series' })['System reliability'], 0);
});

test('reliability: invalid inputs are rejected with a reason', () => {
  fails(REL, { mode: 'system', rel: '0.9, 1.2' }, /between 0 and 1/);
  fails(REL, { mode: 'system', rel: '95%' }, /not a number/);
  fails(REL, { mode: 'system', rel: '' }, /required/);
  fails(REL, { mode: 'system', structure: 'k', k: 4 }, /k = 4 is more than the 3 components/);
  fails(REL, { mode: 'system', rel: Array(101).fill('0.9').join(',') }, /at most 100 components/);
  fails(REL, { mtbf: 0 }, /greater than 0/);
  fails(REL, { mttr: -1 }, /at least 0/);
  fails(REL, { uptime: 101 }, /at most 100/);
  fails(REL, { t: 0 }, /greater than 0/);
  fails(REL, { k: 0 }, /at least 1/);
});

test('reliability lib: durations, nines and unavailability', () => {
  assert.equal(durationText(0), '0 s');
  assert.equal(durationText(8.76), '8 h 45 min 36 s');
  assert.equal(durationText(1 / 3600), '1 s');
  assert.equal(durationText(59.96 / 3600), '1 min');
  assert.equal(durationText(24 * 36.5), '36 d 12 h');
  assert.equal(durationText(0.0000000024), '0.00864 ms');
  assert.equal(downFraction(99.9), 0.001);
  assert.equal(downFraction(100), 0);
  near(nines(0.001), 3, 1e-12);
  assert.equal(nines(0), Infinity);
  near(unavailability(1000, 4), 4 / 1004, 1e-12);
  const life = exponentialLife(100, 1000);
  near(life.r + life.f, 1, 1e-15);
  assert.deepEqual(parseReliabilities('0.5 1; 0'), [0.5, 1, 0]);
  assert.throws(() => systemReliability('k', [0.5, 0.5], 3), /k = 3 is more than the 2 components/);
});

test('k out of n (random): the dynamic programme equals the sum over all 2ⁿ working and failed states', () => {
  let s = 99;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
  for (let t = 0; t < 80; t++) {
    const n = 1 + (t % 8);
    const rs = Array.from({ length: n }, () => Math.round(rand() * 100) / 100);
    const k = 1 + Math.floor(rand() * n);
    let expected = 0;
    for (let state = 0; state < 2 ** n; state++) {
      let up = 0;
      let p = 1;
      for (let i = 0; i < n; i++) {
        if (state & (1 << i)) {
          up++;
          p *= rs[i];
        } else p *= 1 - rs[i];
      }
      if (up >= k) expected += p;
    }
    const got = systemReliability('k', rs, k);
    near(got.r, expected, 1e-12);
    near(got.f, 1 - expected, 1e-12);
  }
});
