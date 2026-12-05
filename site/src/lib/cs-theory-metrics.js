// Evaluation and similarity measures for machine learning: regression errors, distances, ROC and classification scores. Pure.

import { clamp, fail, parseList, round, sum } from '../core/kit.js';
import { lines } from './cs-parse.js';

const BOUND = 1e12;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** At most `cap` rows, evenly spaced, always keeping the first and the last. */
export function thin(rows, cap = 200) {
  if (rows.length <= cap) return rows;
  const step = (rows.length - 1) / (cap - 1);
  return Array.from({ length: cap }, (_, i) => rows[Math.round(i * step)]);
}

/** Numbers separated by commas, spaces or new lines, between min and max in count and within ±1e12. */
export function parseNumbers(text, label, { min = 1, max = 500 } = {}) {
  const xs = parseList(text, { min, label });
  if (xs.length > max) fail(`${label}: enter at most ${max} numbers`);
  if (xs.some((x) => Math.abs(x) > BOUND)) fail(`${label}: values must be between -1e12 and 1e12`);
  return xs;
}

/** MAE, MSE, RMSE, MAPE, SMAPE, R² and adjusted R² of predictions ŷ against actual values y. A metric that is undefined is null. */
export function regressionMetrics(y, yhat, p) {
  const n = y.length;
  const e = y.map((v, i) => v - yhat[i]);
  const ae = e.map(Math.abs);
  const sse = sum(e.map((v) => v * v));
  const my = sum(y) / n;
  const sst = sum(y.map((v) => (v - my) ** 2));
  const flat = Math.min(...y) === Math.max(...y);
  const r2 = flat ? null : 1 - sse / sst;
  return {
    n, e, ae, sse, sst,
    mae: sum(ae) / n,
    mse: sse / n,
    rmse: Math.sqrt(sse / n),
    medianAe: median(ae),
    maxAe: Math.max(...ae),
    mape: y.includes(0) ? null : (100 / n) * sum(e.map((v, i) => Math.abs(v / y[i]))),
    smape: (100 / n) * sum(ae.map((v, i) => { const d = Math.abs(y[i]) + Math.abs(yhat[i]); return d ? (2 * v) / d : 0; })),
    r2,
    adjR2: r2 !== null && n > p + 1 ? 1 - ((1 - r2) * (n - 1)) / (n - p - 1) : null,
  };
}

/** Distance and similarity measures between two equal-length numeric vectors (null where undefined). */
export function vectorMeasures(a, b, p) {
  const n = a.length;
  const diff = a.map((x, i) => Math.abs(x - b[i]));
  const top = Math.max(...diff);
  const dot = sum(a.map((x, i) => x * b[i]));
  const na = Math.sqrt(sum(a.map((x) => x * x)));
  const nb = Math.sqrt(sum(b.map((x) => x * x)));
  const cos = na && nb ? round(clamp(dot / (na * nb), -1, 1), 12) : null; // 12 decimals hide float noise: parallel vectors give exactly 1
  const ma = sum(a) / n;
  const mb = sum(b) / n;
  const va = sum(a.map((x) => (x - ma) ** 2));
  const vb = sum(b.map((x) => (x - mb) ** 2));
  const cov = sum(a.map((x, i) => (x - ma) * (b[i] - mb)));
  const hamming = a.filter((x, i) => x !== b[i]).length;
  const squared = sum(diff.map((d) => d * d));
  return {
    n, diff, dot, na, nb, cos, squared,
    angle: cos === null ? null : (Math.acos(cos) * 180) / Math.PI,
    euclidean: Math.sqrt(squared),
    manhattan: sum(diff),
    chebyshev: top,
    // scaled by the largest difference so that a large p cannot overflow
    minkowski: top === 0 ? 0 : top * sum(diff.map((d) => (d / top) ** p)) ** (1 / p),
    pearson: n > 1 && va > 0 && vb > 0 ? clamp(cov / Math.sqrt(va * vb), -1, 1) : null,
    hamming,
  };
}

/** Words or tokens (lower case, split on commas, semicolons and spaces) as a list without duplicates. */
export function parseTokens(text, label, max = 500) {
  const ts = [...new Set(String(text ?? '').normalize('NFC').toLowerCase().split(/[\s,;]+/).filter(Boolean))];
  if (!ts.length) fail(`${label}: enter at least one word or token`);
  if (ts.length > max) fail(`${label}: at most ${max} different tokens`);
  return ts;
}

/** Jaccard, Dice and overlap measures of two sets (null where the denominator is 0). */
export function setMeasures(A, B) {
  const sb = new Set(B);
  const both = A.filter((x) => sb.has(x));
  const sa = new Set(A);
  const onlyA = A.filter((x) => !sb.has(x));
  const onlyB = B.filter((x) => !sa.has(x));
  const union = both.length + onlyA.length + onlyB.length;
  const ratio = (num, den) => (den ? num / den : null);
  return {
    both, onlyA, onlyB, union,
    jaccard: ratio(both.length, union),
    dice: ratio(2 * both.length, A.length + B.length),
    overlap: ratio(both.length, Math.min(A.length, B.length)),
  };
}

/* ---------- classification ---------- */

/** "score, label" lines with label 1 (positive) or 0 (negative). */
export function parseScored(text, label, max = 5000) {
  const ls = lines(text);
  if (!ls.length) fail(`${label}: enter one "score, label" pair per line, e.g. 0.9, 1`);
  if (ls.length > max) fail(`${label}: at most ${max} lines`);
  return ls.map((l, i) => {
    const t = l.split(/[\s,;]+/).filter(Boolean);
    const s = Number(t[0]?.replace(/[−–]/g, '-'));
    if (t.length !== 2 || !Number.isFinite(s) || Math.abs(s) > BOUND || (t[1] !== '1' && t[1] !== '0')) {
      fail(`${label} (line ${i + 1}): write "score, label" with the label 1 (positive) or 0 (negative)`);
    }
    return { s, y: Number(t[1]) };
  });
}

/** Confusion counts when every score ≥ `t` is predicted positive. */
export function confusionAt(data, t) {
  const c = { tp: 0, fp: 0, fn: 0, tn: 0 };
  for (const d of data) c[d.y ? (d.s >= t ? 'tp' : 'fn') : (d.s >= t ? 'fp' : 'tn')]++;
  return c;
}

/**
 * ROC points for every distinct threshold (score ≥ t is positive), from "nothing positive" to "everything positive".
 * AUC is the trapezoid area, equal to P(score⁺ > score⁻) + ½·P(tie). `best` is the highest threshold with the largest Youden J = TPR − FPR.
 */
export function rocCurve(data) {
  const pos = data.filter((d) => d.y).length;
  const neg = data.length - pos;
  if (!pos || !neg) fail('Scores and labels: include at least one positive (1) and one negative (0) to draw a ROC curve');
  const sorted = [...data].sort((x, y) => y.s - x.s);
  const raw = [{ t: Infinity, tp: 0, fp: 0 }];
  let tp = 0;
  let fp = 0;
  sorted.forEach((d, i) => {
    if (d.y) tp++; else fp++;
    if (i === sorted.length - 1 || sorted[i + 1].s !== d.s) raw.push({ t: d.s, tp, fp });
  });
  const points = raw.map((q) => ({ ...q, fn: pos - q.tp, tn: neg - q.fp, tpr: q.tp / pos, fpr: q.fp / neg, j: q.tp / pos - q.fp / neg }));
  const auc = sum(points.slice(1).map((q, i) => ((q.fpr - points[i].fpr) * (q.tpr + points[i].tpr)) / 2));
  const best = points.slice(1).reduce((b, q) => (q.j > b.j + 1e-12 ? q : b));
  return { points, auc, best, pos, neg };
}

/** Precision, recall, Fβ, MCC, Cohen's κ and accuracy measures from confusion counts (null where undefined). */
export function classificationMetrics({ tp, fp, fn, tn }, beta = 1) {
  const n = tp + fp + fn + tn;
  const ratio = (num, den) => (den ? num / den : null);
  const b2 = beta * beta;
  const recall = ratio(tp, tp + fn);
  const specificity = ratio(tn, tn + fp);
  const root = Math.sqrt((tp + fp) * (tp + fn) * (tn + fp) * (tn + fn));
  const pe = ((tp + fp) * (tp + fn) + (fn + tn) * (fp + tn)) / (n * n);
  return {
    n,
    precision: ratio(tp, tp + fp),
    recall,
    specificity,
    f1: ratio(2 * tp, 2 * tp + fp + fn),
    fbeta: ratio((1 + b2) * tp, (1 + b2) * tp + b2 * fn + fp),
    mcc: root ? (tp * tn - fp * fn) / root : null,
    kappa: pe < 1 ? ((tp + tn) / n - pe) / (1 - pe) : null,
    accuracy: ratio(tp + tn, n),
    balanced: recall !== null && specificity !== null ? (recall + specificity) / 2 : null,
  };
}
