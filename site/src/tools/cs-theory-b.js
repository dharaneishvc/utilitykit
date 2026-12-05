// Machine-learning evaluation tools and software-engineering estimators. Logic lives in lib/cs-theory-*.js.

import { fail, round, sum } from '../core/kit.js';
import { N, I, T, TA, C, S } from '../lib/inputs.js';
import {
  parseNumbers, regressionMetrics, vectorMeasures, parseTokens, setMeasures, parseScored, confusionAt, rocCurve, classificationMetrics, thin,
} from '../lib/cs-theory-metrics.js';
import { parseLayers, cnnStack } from '../lib/cs-theory-cnn.js';
import { GSC_COUNT, parseCounts, parseRatings, functionPoints } from '../lib/cs-theory-b-fpa.js';
import { RISK, riskBand, complexityOf } from '../lib/cs-theory-b-cyclomatic.js';
import {
  PERIODS, unavailability, downFraction, nines, exponentialLife, durationText, parseReliabilities, systemReliability,
} from '../lib/cs-theory-b-reliability.js';

const ML = 'AI and machine learning';
const SE = 'Software engineering';
const ROWS = 200;

const sig = (x, digits = 6) => Number(x.toPrecision(digits));
const defined = (x, why) => (x === null ? `Not defined (${why})` : sig(x));
const clip = (s, n = 40) => (s.length > n ? `${[...s].slice(0, n - 1).join('')}…` : s);
const capped = (title, n) => (n > ROWS ? `${title} (first ${ROWS} of ${n})` : title);

const LENET = 'conv 5 6 1 0\npool 2 2\nconv 5 16 1 0\npool 2 2\nflatten\ndense 120\ndense 84\ndense 10';
const SCORES = '0.95, 1\n0.91, 1\n0.85, 1\n0.80, 0\n0.76, 1\n0.70, 1\n0.66, 0\n0.62, 1\n0.58, 0\n0.55, 1\n0.49, 0\n0.45, 1\n0.41, 0\n0.38, 0\n0.33, 1\n0.30, 0\n0.24, 0\n0.18, 0\n0.12, 0\n0.05, 0';
const COUNTS = 'EI, 0, 20, 0\nEO, 0, 12, 0\nEQ, 0, 8, 0\nILF, 0, 6, 0\nEIF, 0, 4, 0';
const GSC_ORDER = 'In the IFPUG order: data communications, distributed data processing, performance, heavily used configuration, transaction rate, online data entry, end-user efficiency, online update, complex processing, reusability, installation ease, operational ease, multiple sites, facilitate change. 0 = no influence, 3 = average, 5 = strong.';
const SAMPLE = 'int classify(int x, int y) {\n  int score = 0;\n  if (x > 0 && y > 0) {\n    score = x + y;\n  } else if (x < 0) {\n    score = -x;\n  }\n  return score;\n}';
const UPTIME_TARGETS = [90, 95, 99, 99.5, 99.9, 99.95, 99.99, 99.999, 99.9999];

/** Downtime of each period for a fraction of time down `u`, as result rows. */
const downtimeRows = (u, label) => PERIODS.map(([name, hours]) => ({ label: `${label} per ${name}`, value: durationText(u * hours), hint: `${sig(u * hours, 4)} hours` }));

const ninesRow = (u) => ({
  label: 'Number of nines',
  value: u > 0 ? sig(nines(u), 4) || 0 : 'Not limited (nothing is ever down)',
  hint: '−log₁₀(unavailability): 99.9% is three nines',
});

const ninesTable = () => ({
  caption: 'Uptime targets and the downtime they allow',
  head: ['Uptime', 'Nines', ...PERIODS.map(([name]) => `Downtime per ${name}`)],
  rows: UPTIME_TARGETS.map((pct) => {
    const u = downFraction(pct);
    return [`${pct}%`, Number(nines(u).toFixed(2)), ...PERIODS.map(([, hours]) => durationText(u * hours))];
  }),
});

/** The SEI risk bands as table rows: "1 to 10", "11 to 20", "21 to 50", "over 50". */
const riskRows = () => RISK.map(([max, label], i) => [i === RISK.length - 1 ? `over ${RISK[i - 1][0]}` : `${i ? RISK[i - 1][0] + 1 : 1} to ${max}`, label]);

/** Named result rows for the classification scores of one confusion matrix; an undefined score says why. */
function classRows(c, beta) {
  const m = classificationMetrics(c, beta);
  const row = (label, x, why, hint) => ({ label, value: x === null ? `Not defined (${why})` : x, fmt: 4, hint });
  return {
    precision: row('Precision', m.precision, 'no case is predicted positive', 'TP ÷ (TP + FP)'),
    recall: row('Recall (sensitivity)', m.recall, 'no case is actually positive', 'TP ÷ (TP + FN)'),
    specificity: row('Specificity', m.specificity, 'no case is actually negative', 'TN ÷ (TN + FP)'),
    f1: row('F1 score', m.f1, 'no positives were found or predicted', '2TP ÷ (2TP + FP + FN)'),
    fbeta: beta !== 1 && row(`Fβ score (β = ${beta})`, m.fbeta, 'no positives were found or predicted', '(1 + β²)TP ÷ ((1 + β²)TP + β²FN + FP)'),
    mcc: row('Matthews correlation (MCC)', m.mcc, 'a row or column of the confusion matrix is empty', '(TP·TN − FP·FN) ÷ √((TP + FP)(TP + FN)(TN + FP)(TN + FN))'),
    kappa: row('Cohen’s κ', m.kappa, 'chance agreement is 100%', '(accuracy − chance agreement) ÷ (1 − chance agreement)'),
    balanced: row('Balanced accuracy', m.balanced, 'one class is missing', '(recall + specificity) ÷ 2'),
    accuracy: row('Accuracy', m.accuracy, 'there are no cases', '(TP + TN) ÷ all cases'),
  };
}

export default [
  {
    id: 'regression-error-metrics', name: 'Regression error metrics (MAE, MSE, RMSE, R², MAPE)', type: 'calc', group: ML,
    desc: 'MAE, MSE, RMSE, MAPE, R² and adjusted R² of predictions against actual values, with a residual table.',
    keywords: ['rmse calculator', 'mse calculator', 'mae calculator', 'r squared calculator', 'mape calculator', 'regression metrics', 'adjusted r squared', 'residuals', 'root mean square error', 'mean absolute error', 'model evaluation', 'coefficient of determination'],
    inputs: [
      TA('actual', 'Actual values (y)', '3, -0.5, 2, 7, 4.2', { rows: 3, maxLength: 20000, help: '2 to 500 numbers separated by commas, spaces or new lines' }),
      TA('predicted', 'Predicted values (ŷ)', '2.5, 0, 2, 8, 4', { rows: 3, maxLength: 20000, help: 'The same number of values, in the same order' }),
      I('p', 'Predictors in the model', 1, { min: 0, max: 50, help: 'Used only for adjusted R²' }),
    ],
    compute({ actual, predicted, p }) {
      const y = parseNumbers(actual, 'Actual values', { min: 2 });
      const yh = parseNumbers(predicted, 'Predicted values');
      if (y.length !== yh.length) fail(`Actual and predicted values must be equal in number (${y.length} and ${yh.length})`);
      const m = regressionMetrics(y, yh, p);
      const r2Why = m.r2 === null ? 'R² is not defined' : `needs n > p + 1, but n = ${m.n} and p = ${p}`;
      return {
        rows: [
          { label: 'Mean absolute error (MAE)', value: sig(m.mae), hint: `Σ|y − ŷ| ÷ n = ${sig(sum(m.ae))} ÷ ${m.n}` },
          { label: 'Mean squared error (MSE)', value: sig(m.mse), hint: `Σ(y − ŷ)² ÷ n = ${sig(m.sse)} ÷ ${m.n}` },
          { label: 'Root mean squared error (RMSE)', value: sig(m.rmse), hint: '√MSE, in the units of y' },
          { label: 'R² (coefficient of determination)', value: defined(m.r2, 'all actual values are equal'), hint: m.r2 === null ? undefined : `1 − SSres ÷ SStot = 1 − ${sig(m.sse)} ÷ ${sig(m.sst)}` },
          { label: 'Adjusted R²', value: defined(m.adjR2, r2Why), hint: `1 − (1 − R²)(n − 1) ÷ (n − p − 1), with p = ${p}` },
          { label: 'Mean absolute percentage error (MAPE)', value: m.mape === null ? 'Not defined (an actual value is 0)' : sig(m.mape), fmt: 'pct', hint: '(100 ÷ n) Σ|y − ŷ| ÷ |y|' },
          { label: 'Symmetric MAPE (SMAPE)', value: sig(m.smape), fmt: 'pct', hint: '(100 ÷ n) Σ 2|y − ŷ| ÷ (|y| + |ŷ|), between 0% and 200%' },
          { label: 'Median absolute error', value: sig(m.medianAe) },
          { label: 'Maximum absolute error', value: sig(m.maxAe) },
          { label: 'Number of points (n)', value: m.n, fmt: 'int' },
        ],
        table: {
          caption: capped('Residuals', m.n),
          head: ['#', 'Actual y', 'Predicted ŷ', 'Error y − ŷ', 'Absolute error', 'Squared error'],
          rows: y.slice(0, ROWS).map((v, i) => [i + 1, v, yh[i], m.e[i], m.ae[i], m.e[i] ** 2]),
          fmt: ['raw'],
        },
        note: 'R² is negative when the model does worse than always predicting the mean of the actual values. MAPE grows without limit as an actual value approaches 0.',
      };
    },
    formula: 'e = y − ŷ;  MAE = Σ|e| ÷ n;  MSE = Σe² ÷ n;  RMSE = √MSE\nMAPE = (100 ÷ n) Σ|e ÷ y|;  SMAPE = (100 ÷ n) Σ 2|e| ÷ (|y| + |ŷ|)\nR² = 1 − SSres ÷ SStot, with SSres = Σe² and SStot = Σ(y − ȳ)²\nAdjusted R² = 1 − (1 − R²)(n − 1) ÷ (n − p − 1)',
  },
  {
    id: 'distance-similarity-measures', name: 'Distance and similarity measures', type: 'calc', group: ML,
    desc: 'Euclidean, Manhattan, Minkowski, Chebyshev, cosine, Jaccard, Hamming and Pearson measures between two vectors or sets.',
    keywords: ['cosine similarity calculator', 'euclidean distance calculator', 'manhattan distance', 'minkowski distance', 'jaccard similarity', 'hamming distance', 'chebyshev distance', 'similarity measure', 'vector distance', 'data mining', 'nlp', 'pearson correlation'],
    inputs: [
      S('kind', 'Compare', [['vector', 'Numeric vectors'], ['set', 'Sets of words or tokens']]),
      TA('a', 'Vector a (or set A)', '1, 2, 3, 4', { rows: 3, maxLength: 20000, help: 'Numbers for vectors, words for sets, separated by commas, spaces or new lines (up to 500)' }),
      TA('b', 'Vector b (or set B)', '2, 4, 6, 9', { rows: 3, maxLength: 20000, help: 'Vectors need the same length as a. Sets ignore case and repeated words.' }),
      N('p', 'Minkowski order p', 3, { min: 1, max: 1000, help: 'Vectors only: p = 1 is Manhattan, p = 2 is Euclidean and a large p approaches Chebyshev' }),
    ],
    compute({ kind, a, b, p }) {
      if (kind === 'set') {
        const A = parseTokens(a, 'Set A');
        const B = parseTokens(b, 'Set B');
        const s = setMeasures(A, B);
        const inB = new Set(B);
        const members = [...A.map((t) => [t, 'Yes', inB.has(t) ? 'Yes' : '–']), ...s.onlyB.map((t) => [t, '–', 'Yes'])];
        return {
          rows: [
            { label: 'Jaccard similarity', value: sig(s.jaccard), hint: `|A ∩ B| ÷ |A ∪ B| = ${s.both.length} ÷ ${s.union}` },
            { label: 'Jaccard distance', value: sig(1 - s.jaccard), hint: '1 − Jaccard similarity' },
            { label: 'Dice coefficient', value: sig(s.dice), hint: `2|A ∩ B| ÷ (|A| + |B|) = ${2 * s.both.length} ÷ ${A.length + B.length}` },
            { label: 'Overlap coefficient', value: sig(s.overlap), hint: `|A ∩ B| ÷ min(|A|, |B|) = ${s.both.length} ÷ ${Math.min(A.length, B.length)}` },
            { label: 'Size of the intersection |A ∩ B|', value: s.both.length, fmt: 'int' },
            { label: 'Size of the union |A ∪ B|', value: s.union, fmt: 'int' },
            { label: 'Distinct tokens in A', value: A.length, fmt: 'int' },
            { label: 'Distinct tokens in B', value: B.length, fmt: 'int' },
          ],
          table: { caption: capped('Tokens of the union', members.length), head: ['Token', 'In A', 'In B'], rows: members.slice(0, ROWS).map(([t, ...rest]) => [clip(t), ...rest]) },
          note: 'Tokens are lower-cased and split on spaces, commas and semicolons; punctuation stays part of a token.',
        };
      }
      const x = parseNumbers(a, 'Vector a');
      const y = parseNumbers(b, 'Vector b');
      if (x.length !== y.length) fail(`The vectors must have the same length (${x.length} and ${y.length})`);
      const v = vectorMeasures(x, y, p);
      return {
        rows: [
          { label: 'Euclidean distance (L2)', value: sig(v.euclidean), hint: '√Σ(aᵢ − bᵢ)²' },
          { label: 'Squared Euclidean distance', value: sig(v.squared), hint: 'Σ(aᵢ − bᵢ)²' },
          { label: 'Manhattan distance (L1)', value: sig(v.manhattan), hint: 'Σ|aᵢ − bᵢ|' },
          { label: 'Chebyshev distance (L∞)', value: sig(v.chebyshev), hint: 'max|aᵢ − bᵢ|' },
          { label: `Minkowski distance (p = ${p})`, value: sig(v.minkowski), hint: '(Σ|aᵢ − bᵢ|ᵖ)^(1/p)' },
          { label: 'Cosine similarity', value: defined(v.cos, 'a zero vector has no direction'), hint: 'a·b ÷ (‖a‖ ‖b‖)' },
          { label: 'Cosine distance', value: defined(v.cos === null ? null : 1 - v.cos, 'a zero vector has no direction'), hint: '1 − cosine similarity' },
          { label: 'Angle between the vectors', value: defined(v.angle, 'a zero vector has no direction'), unit: v.angle === null ? undefined : '°' },
          { label: 'Dot product a·b', value: sig(v.dot) },
          { label: 'Norm ‖a‖', value: sig(v.na) },
          { label: 'Norm ‖b‖', value: sig(v.nb) },
          { label: 'Pearson correlation', value: defined(v.pearson, 'needs at least 2 values and neither vector constant'), hint: 'covariance ÷ (σa σb)' },
          { label: 'Hamming distance', value: v.hamming, fmt: 'int', hint: 'positions where aᵢ ≠ bᵢ' },
          { label: 'Hamming distance as a fraction', value: sig(v.hamming / v.n), hint: `${v.hamming} ÷ ${v.n} positions` },
        ],
        table: {
          caption: capped('Working, position by position', v.n),
          head: ['i', 'aᵢ', 'bᵢ', '|aᵢ − bᵢ|', '(aᵢ − bᵢ)²', 'aᵢ·bᵢ'],
          rows: x.slice(0, ROWS).map((xi, i) => [i + 1, xi, y[i], v.diff[i], v.diff[i] ** 2, xi * y[i]]),
          fmt: ['raw'],
        },
        note: 'Cosine similarity and the angle are undefined for a zero vector, and Pearson correlation for a constant vector. Hamming distance compares positions exactly.',
      };
    },
    formula: 'Euclidean d₂ = √Σ(aᵢ − bᵢ)²;  Manhattan d₁ = Σ|aᵢ − bᵢ|;  Chebyshev d∞ = max|aᵢ − bᵢ|;  Minkowski dₚ = (Σ|aᵢ − bᵢ|ᵖ)^(1/p)\ncos θ = a·b ÷ (‖a‖‖b‖);  cosine distance = 1 − cos θ;  Pearson r = cov(a, b) ÷ (σa σb)\nJaccard = |A ∩ B| ÷ |A ∪ B|;  Dice = 2|A ∩ B| ÷ (|A| + |B|);  overlap = |A ∩ B| ÷ min(|A|, |B|)',
  },
  {
    id: 'cnn-layer-calculator', name: 'CNN layer shapes and parameter count', type: 'calc', group: ML,
    desc: 'Output size, parameters, multiply–adds and receptive field of convolution, pooling and dense layers, layer by layer.',
    keywords: ['cnn output size calculator', 'convolution output size', 'convolution parameters count', 'conv layer calculator', 'receptive field', 'pooling output size', 'padding stride kernel', 'parameters in cnn', 'flops macs', 'lenet parameters', 'deep learning', 'conv2d output shape'],
    inputs: [
      TA('layers', 'Layers, one per line', LENET, { rows: 9, maxLength: 3000, help: 'conv kernel filters [stride] [padding] · pool size [stride] · flatten · gap · dense units. Up to 30 layers; a dense layer after an image flattens it.' }),
      I('h', 'Input height', 32, { unit: 'pixels', min: 1, max: 4096 }),
      I('w', 'Input width', 32, { unit: 'pixels', min: 1, max: 4096 }),
      I('c', 'Input channels', 1, { min: 1, max: 2048, help: '1 for grey-scale, 3 for colour' }),
      C('bias', 'Convolution and dense layers have bias terms', true),
      S('bytes', 'Parameters stored as', [['4', 'float32 (4 bytes)'], ['2', 'float16 (2 bytes)'], ['1', 'int8 (1 byte)']]),
    ],
    compute({ layers, h, w, c, bias, bytes }) {
      const net = cnnStack(parseLayers(layers), { h, w, c }, bias);
      const total = net.params * Number(bytes);
      return {
        rows: [
          { label: 'Total parameters', value: net.params, fmt: 'int' },
          { label: 'Total multiply–adds (MACs)', value: net.macs, fmt: 'int', hint: 'One multiplication plus one addition each; FLOPs ≈ 2 × MACs' },
          { label: 'Parameter memory', value: sig(total / 2 ** 20, 4), unit: 'MB', hint: `${total} bytes; 1 MB = 1,048,576 bytes` },
          { label: 'Final output shape', value: net.rows.at(-1)[1], fmt: 'raw' },
        ],
        table: { caption: 'Layer by layer', head: ['Layer', 'Output shape', 'Parameters', 'Multiply–adds', 'Receptive field', 'Jump'], rows: net.rows, fmt: ['raw', 'raw', 'int', 'int', 'int', 'int'] },
        note: [...net.warnings, 'Square kernels and strides only; batch normalisation, dilation and grouped convolutions are not modelled. Pooling has no parameters.'].join(' '),
      };
    },
    formula: 'Output size = ⌊(W − K + 2P) ÷ S⌋ + 1 for each side\nConv parameters = (K·K·C_in + bias) · filters;  dense parameters = (inputs + bias) · units\nConv multiply–adds = H_out · W_out · K · K · C_in · filters;  dense multiply–adds = inputs · units\nReceptive field r ← r + (K − 1)·jump;  jump ← jump·S (start r = 1, jump = 1)',
  },
  {
    id: 'roc-auc-f1', name: 'ROC curve, AUC, F1 and MCC', type: 'calc', group: ML,
    desc: 'ROC points, AUC, best threshold, F1 and MCC from scores and labels or from a confusion matrix.',
    keywords: ['roc curve', 'auc', 'f1 score', 'precision recall', 'mcc', 'confusion matrix', 'classification metrics', 'youden index', 'cohen kappa', 'machine learning evaluation', 'roc auc calculator', 'matthews correlation coefficient'],
    inputs: [
      S('mode', 'Input', [['scores', 'Scores and labels'], ['matrix', 'Confusion matrix']]),
      TA('data', 'Scores and labels', SCORES, { required: false, rows: 8, maxLength: 10000, help: 'Scores mode: one "score, label" pair per line, label 1 (positive) or 0 (negative); a higher score means more likely positive' }),
      I('tp', 'True positives (TP)', 40, { min: 0, max: 1e9, help: 'Confusion-matrix mode' }),
      I('fp', 'False positives (FP)', 10, { min: 0, max: 1e9, help: 'Confusion-matrix mode' }),
      I('fn', 'False negatives (FN)', 20, { min: 0, max: 1e9, help: 'Confusion-matrix mode' }),
      I('tn', 'True negatives (TN)', 130, { min: 0, max: 1e9, help: 'Confusion-matrix mode' }),
      N('beta', 'β for the Fβ score', 1, { min: 0.1, max: 10, help: 'β = 1 is F1; β above 1 favours recall, below 1 favours precision' }),
      N('threshold', 'Decision threshold', 0.5, { min: -1e12, max: 1e12, help: 'Scores mode: a score at or above it is predicted positive' }),
    ],
    compute({ mode, data, tp, fp, fn, tn, beta, threshold }) {
      if (mode === 'matrix') {
        if (!(tp + fp + fn + tn)) fail('Enter at least one case in the confusion matrix');
        const r = classRows({ tp, fp, fn, tn }, beta);
        return {
          rows: [r.f1, r.fbeta, r.precision, r.recall, r.specificity, r.mcc, r.kappa, r.balanced, r.accuracy],
          table: {
            caption: 'Confusion matrix',
            head: ['', 'Predicted positive', 'Predicted negative', 'Total'],
            rows: [['Actual positive', tp, fn, tp + fn], ['Actual negative', fp, tn, fp + tn], ['Total', tp + fp, fn + tn, tp + fp + fn + tn]],
            fmt: ['raw', 'int', 'int', 'int'],
          },
          note: 'Educational estimate. A single confusion matrix gives one point of the ROC curve, so AUC needs the scores themselves.',
        };
      }
      const pts = parseScored(data, 'Scores and labels');
      const roc = rocCurve(pts);
      const c = confusionAt(pts, threshold);
      const r = classRows(c, beta);
      const best = roc.best;
      const pairs = roc.pos * roc.neg;
      return {
        rows: [
          { label: 'AUC (area under the ROC curve)', value: roc.auc, fmt: 4, hint: `${sig(roc.auc * pairs)} of ${pairs} positive–negative pairs ranked correctly (ties count ½)` },
          best.j > 1e-12
            ? { label: 'Best threshold (Youden’s J)', value: best.t, hint: `Predict positive when score ≥ ${best.t}; J = TPR − FPR = ${sig(best.j, 4)}` }
            : { label: 'Best threshold (Youden’s J)', value: 'None: no threshold does better than chance (J ≤ 0)' },
          best.j > 1e-12 && { label: 'Sensitivity at the best threshold', value: best.tpr, fmt: 4 },
          best.j > 1e-12 && { label: 'Specificity at the best threshold', value: best.tn / roc.neg, fmt: 4 },
          { label: `Confusion counts at threshold ${threshold}`, value: `TP ${c.tp}, FP ${c.fp}, FN ${c.fn}, TN ${c.tn}`, hint: `${roc.pos} positives and ${roc.neg} negatives in all` },
          r.precision, r.recall, r.f1, r.fbeta, r.mcc, r.kappa, r.balanced, r.accuracy,
        ],
        table: {
          caption: roc.points.length > ROWS ? `ROC points, evenly spaced (${ROWS} of ${roc.points.length} distinct scores)` : 'ROC points, one per distinct score',
          head: ['Threshold (score ≥)', 'TP', 'FP', 'FN', 'TN', 'TPR (sensitivity)', 'FPR (1 − specificity)', 'Youden J'],
          rows: thin(roc.points, ROWS).map((q) => [q.t === Infinity ? 'above every score' : q.t, q.tp, q.fp, q.fn, q.tn, q.tpr, q.fpr, q.j]),
          fmt: ['num', 'int', 'int', 'int', 'int', 4, 4, 4],
        },
        note: 'Educational estimate. AUC 0.5 means no better than chance and below 0.5 means the scores rank backwards. Precision, recall and the scores after them use the threshold you typed.',
      };
    },
    formula: 'AUC = P(score⁺ > score⁻) + ½ P(tie), the trapezoid area under the ROC curve (Mann–Whitney)\nTPR = TP ÷ (TP + FN);  FPR = FP ÷ (FP + TN);  Youden J = TPR − FPR\nF1 = 2PR ÷ (P + R);  Fβ = (1 + β²)PR ÷ (β²P + R)\nMCC = (TP·TN − FP·FN) ÷ √((TP + FP)(TP + FN)(TN + FP)(TN + FN));  κ = (pₒ − pₑ) ÷ (1 − pₑ)',
  },
  {
    id: 'function-point-calculator', name: 'Function point calculator (IFPUG)', type: 'calc', group: SE,
    desc: 'Unadjusted function points from EI, EO, EQ, ILF and EIF counts, adjusted by the 14 characteristics, with LOC and effort estimates.',
    keywords: ['function point calculator', 'function point analysis', 'fpa', 'unadjusted function points', 'value adjustment factor', 'general system characteristics', 'ifpug', 'software size estimation', 'ei eo eq ilf eif', 'loc estimation', 'software engineering'],
    inputs: [
      TA('counts', 'Function counts', COUNTS, { rows: 5, maxLength: 2000, help: 'One line per function type: "type, low, average, high", with the type EI, EO, EQ, ILF or EIF. Whole numbers' }),
      T('gsc', 'General system characteristics (14 ratings)', '3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3', { maxLength: 200, help: GSC_ORDER }),
      N('locfp', 'Lines of code per function point', 53, { gt: 0, max: 10000, help: 'Depends on the language: figures often quoted are about 53 for Java and 128 for C. Use your own history if you have it' }),
      N('prod', 'Productivity', 10, { gt: 0, max: 100000, unit: 'FP per person-month', help: 'Function points your team delivers in one person-month' }),
    ],
    compute({ counts, gsc, locfp, prod }) {
      const fp = functionPoints(parseCounts(counts), parseRatings(gsc), locfp, prod);
      const triple = (xs) => xs.join(' / ');
      return {
        rows: [
          { label: 'Adjusted function points (AFP)', value: round(fp.afp, 2), hint: `UFP × VAF = ${fp.ufp} × ${fp.vaf}` },
          { label: 'Unadjusted function points (UFP)', value: fp.ufp, fmt: 'int', hint: 'Σ count × weight over the five function types' },
          { label: 'Total degree of influence (ΣGSC)', value: fp.tdi, fmt: 'int', hint: `${GSC_COUNT} ratings from 0 to 5, so between 0 and ${GSC_COUNT * 5}` },
          { label: 'Value adjustment factor (VAF)', value: fp.vaf, fmt: 2, hint: `0.65 + 0.01 × ${fp.tdi}; always between 0.65 and 1.35` },
          { label: 'Estimated lines of code', value: Math.round(fp.loc), fmt: 'int', hint: `AFP × ${locfp} lines per function point` },
          { label: 'Estimated effort', value: round(fp.effort, 2), unit: 'person-months', hint: `AFP ÷ ${prod} function points per person-month` },
        ],
        table: {
          caption: 'Unadjusted function points by type and complexity',
          head: ['Function type', 'Count: low / average / high', 'Weight: low / average / high', 'Function points'],
          rows: [
            ...fp.rows.map((r) => [r.name, triple(r.counts), triple(r.weights), r.fp]),
            ['Total', triple([0, 1, 2].map((j) => sum(fp.rows.map((r) => r.counts[j])))), '', fp.ufp],
          ],
          fmt: ['raw', 'raw', 'raw', 'int'],
        },
        note: 'Educational estimate. The counts and ratings come from your own analysis: the tool does not decide whether a function is low, average or high. Lines per function point and productivity are typed, not looked up.',
      };
    },
    formula: 'UFP = Σ count × weight, with weights low / average / high of EI 3 / 4 / 6, EO 4 / 5 / 7, EQ 3 / 4 / 6, ILF 7 / 10 / 15, EIF 5 / 7 / 10\nVAF = 0.65 + 0.01 × ΣGSC, the sum of the 14 general system characteristics (each 0 to 5)\nAFP = UFP × VAF;  LOC = AFP × lines per function point;  effort = AFP ÷ function points per person-month',
  },
  {
    id: 'cyclomatic-complexity-calculator', name: 'Cyclomatic complexity (McCabe)', type: 'calc', group: SE,
    desc: 'McCabe cyclomatic complexity from edges and nodes, decision points, regions or pasted code, with a risk band and test-path count.',
    keywords: ['cyclomatic complexity', 'mccabe complexity', 'v(g) = e - n + 2p', 'independent paths', 'control flow graph', 'code complexity', 'basis path testing', 'software metrics', 'software testing', 'ugc net'],
    inputs: [
      S('mode', 'Find V(G) from', [['graph', 'Edges, nodes and components'], ['decisions', 'Decision points'], ['regions', 'Regions'], ['code', 'Count decisions in pasted code']]),
      I('e', 'Edges (E)', 9, { min: 0, max: 1e6, help: 'Edges, nodes and components mode' }),
      I('n', 'Nodes (N)', 8, { min: 1, max: 1e6 }),
      I('p', 'Connected components (P)', 1, { min: 1, max: 50, help: '1 for a single routine' }),
      I('d', 'Decision points', 3, { min: 0, max: 1e6, help: 'Decision points mode: every if, loop, case and short-circuit condition counts one' }),
      I('r', 'Regions', 4, { min: 1, max: 1e6, help: 'Regions mode: the bounded areas of the flow graph plus the outside area' }),
      TA('code', 'Code', SAMPLE, { required: false, rows: 8, maxLength: 5000, help: 'Code mode: a function in a C-style language or Python; comments and strings are ignored' }),
    ],
    compute(values) {
      const { v, how, parts, tokens } = complexityOf(values.mode, values);
      return {
        rows: [
          { label: 'Cyclomatic complexity V(G)', value: v, fmt: 'int', hint: how },
          { label: 'Risk band (SEI)', value: riskBand(v), hint: 'Software Engineering Institute bands: 1 to 10, 11 to 20, 21 to 50, over 50' },
          { label: 'Independent paths', value: v, fmt: 'int', hint: 'the size of a basis set of linearly independent paths' },
          { label: 'Minimum tests for basis-path coverage', value: v, fmt: 'int', hint: 'one test for each independent path; branch coverage needs at most this many' },
          { label: 'Decision points', value: v - parts, fmt: 'int', hint: 'V(G) = decision points + P' },
          parts === 1 && { label: 'Regions of the flow graph', value: v, fmt: 'int', hint: `${v - 1} bounded areas plus the outside area` },
          tokens && { label: 'Decision tokens found', value: tokens.total, fmt: 'int', hint: 'if, loops, case, catch, &&, ||, ?: and similar' },
        ],
        table: tokens
          ? { caption: 'Decision tokens found in the code', head: ['Token', 'Count'], rows: tokens.rows, fmt: ['raw', 'int'] }
          : { caption: 'SEI risk bands for V(G)', head: ['V(G)', 'Risk'], rows: riskRows() },
        note: `${tokens ? 'Code mode is a keyword count, not a parser: else if counts once, each case counts, && and || count one decision each, and comments and strings are ignored. ' : ''}V(G) counts the linearly independent paths through the control-flow graph. The risk bands are guidance, not limits.`,
      };
    },
    formula: 'V(G) = E − N + 2P (edges, nodes, connected components)\nV(G) = decision points + 1 for one routine (+ P for P components)\nV(G) = number of regions of the planar flow graph (bounded areas + 1)\nCode mode: V(G) = decision tokens + 1',
  },
  {
    id: 'reliability-availability-calculator', name: 'Reliability, MTBF and availability (SLA uptime)', type: 'calc', group: SE,
    desc: 'Availability from MTBF and MTTR, downtime for uptime targets (nines), reliability over time, and series, parallel or k-out-of-n systems.',
    keywords: ['uptime calculator', 'sla downtime calculator', 'availability calculator', 'mtbf mttr', 'five nines', '99.9 uptime downtime per year', 'reliability calculator', 'series parallel reliability', 'failure rate lambda', 'high availability', 'k out of n reliability'],
    inputs: [
      S('mode', 'Calculate', [['availability', 'Availability from MTBF and MTTR'], ['uptime', 'Downtime for an uptime target'], ['life', 'Reliability over time'], ['system', 'System of components']]),
      N('mtbf', 'Mean time between failures (MTBF)', 1000, { unit: 'h', gt: 0, max: 1e12, help: 'Availability and reliability-over-time tasks' }),
      N('mttr', 'Mean time to repair (MTTR)', 4, { unit: 'h', min: 0, max: 1e12, help: 'Availability task, in the same unit as MTBF' }),
      N('uptime', 'Uptime target', 99.9, { unit: '%', min: 0, max: 100, help: 'Downtime task' }),
      N('t', 'Mission time (t)', 100, { unit: 'h', gt: 0, max: 1e12, help: 'Reliability-over-time task, in the same unit as MTBF' }),
      T('rel', 'Component reliabilities', '0.99, 0.95, 0.9', { maxLength: 1000, help: 'System task: probabilities from 0 to 1 (write 95% as 0.95), up to 100, separated by commas or spaces' }),
      S('structure', 'Structure', [['series', 'Series (every component must work)'], ['parallel', 'Parallel (one working component is enough)'], ['k', 'k out of n (at least k must work)']]),
      I('k', 'k, the components that must work', 2, { min: 1, max: 30, help: 'k out of n structure' }),
    ],
    compute({ mode, mtbf, mttr, uptime, t, rel, structure, k }) {
      let rows;
      if (mode === 'uptime') {
        const u = downFraction(uptime);
        rows = [...downtimeRows(u, 'Allowed downtime'), ninesRow(u)];
      } else if (mode === 'life') {
        const life = exponentialLife(t, mtbf);
        rows = [
          { label: 'Reliability R(t)', value: sig(life.r), hint: `e^(−t ÷ MTBF) = e^(−${sig(t / mtbf)}): a ${sig(life.r * 100, 5)}% chance of running ${t} h without failure` },
          { label: 'Failure probability F(t)', value: sig(life.f), hint: '1 − R(t)' },
          { label: 'Failure rate (λ)', value: sig(1 / mtbf), unit: 'per hour', hint: '1 ÷ MTBF' },
          { label: 'MTTF', value: mtbf, unit: 'h', hint: '1 ÷ λ, the mean life when the failure rate is constant' },
        ];
      } else if (mode === 'system') {
        const rs = parseReliabilities(rel);
        const s = systemReliability(structure, rs, k);
        const how = { series: 'Π Rᵢ', parallel: '1 − Π (1 − Rᵢ)', k: `chance that at least ${k} of the ${rs.length} components work` }[structure];
        const [low, high] = [Math.min(...rs), Math.max(...rs)];
        rows = [
          { label: 'System reliability', value: sig(s.r, 8), hint: how },
          { label: 'System failure probability', value: sig(s.f, 8), hint: '1 − system reliability' },
          { label: 'Weakest component', value: low, hint: `component ${rs.indexOf(low) + 1} of ${rs.length}` },
          { label: 'Strongest component', value: high, hint: `component ${rs.indexOf(high) + 1} of ${rs.length}` },
        ];
      } else {
        const u = unavailability(mtbf, mttr);
        rows = [
          { label: 'Availability', value: sig((100 * mtbf) / (mtbf + mttr), 7), fmt: 'pct', hint: `MTBF ÷ (MTBF + MTTR) = ${mtbf} ÷ ${sig(mtbf + mttr, 10)}` },
          { label: 'Unavailability', value: sig(100 * u), fmt: 'pct', hint: 'MTTR ÷ (MTBF + MTTR)' },
          ninesRow(u),
          ...downtimeRows(u, 'Downtime'),
        ];
      }
      return {
        rows,
        table: ninesTable(),
        note: 'Educational estimate. Assumes independent components and a constant failure rate. Downtime uses a 365-day year and a month of one twelfth of a year; a real SLA defines its own window and exclusions.',
      };
    },
    formula: 'Availability A = MTBF ÷ (MTBF + MTTR);  downtime = (1 − A) × period;  nines = −log₁₀(1 − A)\nConstant failure rate: λ = 1 ÷ MTBF;  R(t) = e^(−λt);  MTTF = 1 ÷ λ\nSeries: R = Π Rᵢ;  parallel: R = 1 − Π (1 − Rᵢ)\nk out of n: add the chances that exactly j components work for j ≥ k (a Poisson-binomial distribution)',
  },
];
