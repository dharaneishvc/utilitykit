// Machine-learning teaching algorithms: k-means, ID3 decision trees and gradient descent. Pure: no DOM access.

import { fail, mean, parseList, round, sum } from '../core/kit.js';
import { lines } from './cs-parse.js';

const BOUND = 1e9;
const NBSP = '\u00a0';

/** A point as "(2, 10)", with at most 4 decimals. */
export const pointText = (p) => `(${p.map((x) => round(x, 4)).join(', ')})`;

/** Class counts as "Yes 9 · No 5" (largest first, empty classes left out). */
export const countText = (classes, counts) => classes.map((c, i) => [c, counts[i]]).filter(([, n]) => n)
  .sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(' · ');

/** At most about `cap` rows, always keeping the first and the last. */
export function sampleRows(rows, cap) {
  if (rows.length <= cap) return rows;
  const stride = Math.ceil((rows.length - 1) / (cap - 1));
  return rows.filter((_, i) => i % stride === 0 || i === rows.length - 1);
}

/** Points, one per line, all with the same number (1 to `maxDim`) of coordinates. */
export function parsePoints(text, label, { max = 100, maxDim = 4 } = {}) {
  const ls = lines(text);
  if (!ls.length) fail(`${label}: enter one point per line, e.g. 2, 10`);
  if (ls.length > max) fail(`${label}: at most ${max} points`);
  const pts = ls.map((l, i) => parseList(l, { label: `${label} (line ${i + 1})` }));
  pts.forEach((p, i) => {
    if (p.length > maxDim) fail(`${label} (line ${i + 1}): at most ${maxDim} coordinates per point`);
    if (p.length !== pts[0].length) fail(`${label} (line ${i + 1}): expected ${pts[0].length} coordinates, like line 1`);
    if (p.some((x) => Math.abs(x) > BOUND)) fail(`${label} (line ${i + 1}): coordinates must be between -1e9 and 1e9`);
  });
  return pts;
}

/* ---------- k-means ---------- */

/** Starting centroids: the first k points, or exactly k typed points with as many coordinates as the data. */
export function startCentroids(points, k, init, text) {
  if (init === 'first') {
    if (points.length < k) fail(`k is ${k} but only ${points.length} point${points.length > 1 ? 's were' : ' was'} given`);
    return points.slice(0, k);
  }
  const cents = parsePoints(text, 'Centroids', { max: 10 });
  if (cents.length !== k) fail(`You typed ${cents.length} centroid${cents.length > 1 ? 's' : ''} but k is ${k}: make them agree`);
  if (cents[0].length !== points[0].length) fail(`Centroids need ${points[0].length} coordinate${points[0].length > 1 ? 's' : ''}, like the points`);
  return cents;
}

const sqDist = (a, b) => a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0);
export const METRICS = {
  euclidean: (a, b) => Math.sqrt(sqDist(a, b)),
  squared: sqDist,
  manhattan: (a, b) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0),
};

/**
 * Lloyd's algorithm. Each iteration assigns every point to the nearest centroid (ties go to the lower index),
 * then moves each centroid to the mean of its points (an empty cluster keeps its centroid).
 * `converged` is the iteration whose assignments equal the previous iteration's (0 when the limit was reached first).
 */
export function kmeans(points, start, metric, maxIter) {
  const dist = METRICS[metric];
  const iterations = [];
  let cents = start;
  let prev = null;
  let converged = 0;
  for (let it = 1; it <= maxIter && !converged; it++) {
    const d = points.map((p) => cents.map((c) => dist(p, c)));
    const assign = d.map((row) => row.indexOf(Math.min(...row)));
    const members = cents.map((_, j) => points.filter((__, i) => assign[i] === j));
    const next = cents.map((c, j) => (members[j].length ? c.map((__, k) => mean(members[j].map((p) => p[k]))) : c));
    const sse = sum(points.map((p, i) => sqDist(p, next[assign[i]])));
    iterations.push({ cents, d, assign, members, next, sse, empty: members.flatMap((m, j) => (m.length ? [] : [j])) });
    if (prev && assign.every((a, i) => a === prev[i])) converged = it;
    prev = assign;
    cents = next;
  }
  return { iterations, converged };
}

/* ---------- ID3 decision tree ---------- */

/** CSV (or tab-separated) text with a header row → { cols, rows } of trimmed strings. */
export function parseCsv(text, { maxRows = 200, maxCols = 10 } = {}) {
  const ls = lines(text);
  if (ls.length < 2) fail('Data: enter a header row and at least one data row');
  const sep = ls[0].includes('\t') ? '\t' : ',';
  const cells = (l) => l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
  const cols = cells(ls[0]);
  if (cols.length < 2 || cols.length > maxCols) fail(`Data: the header needs 2 to ${maxCols} columns`);
  if (cols.some((c) => !c) || new Set(cols).size !== cols.length) fail('Data: column names must be filled in and different from each other');
  if (ls.length - 1 > maxRows) fail(`Data: at most ${maxRows} rows`);
  const rows = ls.slice(1).map((l, i) => {
    const r = cells(l);
    if (r.length !== cols.length) fail(`Data (row ${i + 1}): ${r.length} values but the header has ${cols.length} columns`);
    const blank = r.findIndex((c) => !c);
    if (blank >= 0) fail(`Data (row ${i + 1}): "${cols[blank].slice(0, 20)}" is empty`);
    return r;
  });
  return { cols, rows };
}

const entropy = (counts) => {
  const n = sum(counts);
  return counts.reduce((s, c) => (c ? s - (c / n) * Math.log2(c / n) : s), 0);
};
const gini = (counts) => {
  const n = sum(counts);
  return n ? 1 - counts.reduce((s, c) => s + (c / n) ** 2, 0) : 0;
};

/**
 * ID3 on categorical attributes. `criterion`: 'entropy' (information gain), 'gini' (Gini reduction) or 'ratio' (gain ratio).
 * A node is split on the best attribute until it is pure, no attribute separates its rows or `maxDepth` is reached; ties go to the earlier column.
 */
export function buildTree({ cols, rows }, target, criterion, maxDepth) {
  const classes = [...new Set(rows.map((r) => r[target]))];
  const attrs = cols.map((_, i) => i).filter((i) => i !== target);
  const impurity = criterion === 'gini' ? gini : entropy;
  const score = (s) => (criterion === 'ratio' ? s.ratio : s.gain);
  const countsOf = (idx) => classes.map((c) => idx.filter((i) => rows[i][target] === c).length);

  const split = (idx, attr, parent) => {
    const groups = new Map();
    for (const i of idx) groups.set(rows[i][attr], [...(groups.get(rows[i][attr]) ?? []), i]);
    const sizes = [...groups.values()].map((g) => g.length);
    const weighted = sum([...groups.values()].map((g) => (g.length / idx.length) * impurity(countsOf(g))));
    const gain = Math.max(0, parent - weighted);
    const info = entropy(sizes);
    return { attr, groups, weighted, gain, info, ratio: info > 0 ? gain / info : 0 };
  };

  const grow = (idx, avail, depth) => {
    const counts = countsOf(idx);
    const node = { n: idx.length, counts, depth, impurity: impurity(counts), label: classes[counts.indexOf(Math.max(...counts))] };
    const usable = avail.filter((a) => new Set(idx.map((i) => rows[i][a])).size > 1);
    if (counts.filter(Boolean).length < 2) return { ...node, why: 'pure' };
    if (!usable.length) return { ...node, why: 'no attribute separates these rows' };
    if (depth >= maxDepth) return { ...node, why: 'depth limit, majority class' };
    const best = usable.map((a) => split(idx, a, node.impurity)).reduce((b, s) => (score(s) > score(b) + 1e-12 ? s : b));
    const rest = avail.filter((a) => a !== best.attr);
    return { ...node, attr: best.attr, gain: best.gain, kids: [...best.groups].map(([value, sub]) => [value, grow(sub, rest, depth + 1)]) };
  };

  const all = [...rows.keys()];
  const counts = countsOf(all);
  const base = impurity(counts);
  const ranking = attrs.map((a) => split(all, a, base))
    .sort((x, y) => (Math.abs(score(x) - score(y)) > 1e-12 ? score(y) - score(x) : x.attr - y.attr));
  const tree = grow(all, attrs, 0);
  const predict = (row) => {
    let node = tree;
    while (node.kids) node = node.kids.find(([v]) => v === row[node.attr])[1];
    return node.label;
  };
  return { classes, counts, impurity: base, ranking, tree, accuracy: rows.filter((r) => predict(r) === r[target]).length / rows.length };
}

/** Pre-order list of the tree's nodes, each with a drawn branch label: [{ text, node }]. */
export function outline(tree, cols) {
  const out = [{ text: '(all rows)', node: tree }];
  const walk = (node, pad) => node.kids?.forEach(([value, kid], i) => {
    const last = i === node.kids.length - 1;
    out.push({ text: `${pad}${last ? '└─' : '├─'} ${cols[node.attr]} = ${value}`, node: kid });
    walk(kid, pad + (last ? NBSP.repeat(3) : `│${NBSP.repeat(2)}`));
  });
  walk(tree, '');
  return out;
}

/* ---------- gradient descent ---------- */

/** Central-difference derivative, h = 1e-6·max(1, |x|). */
const slope = (f, x) => {
  const h = 1e-6 * Math.max(1, Math.abs(x));
  return (f(x + h) - f(x - h)) / (2 * h);
};

/**
 * Gradient descent with optional momentum on f(x): v ← β·v − η·f′(x), x ← x + v.
 * `end` is 'converged' (|f′| ≤ tol), 'diverging', 'undefined' (f has no value at the next x) or 'limit' (steps used up).
 */
export function descend(f, x0, lr, beta, steps, tol) {
  const fx0 = f(x0);
  const g0 = slope(f, x0);
  if (!Number.isFinite(fx0) || !Number.isFinite(g0)) fail('f(x) has no value at the starting x₀: choose another start or function');
  const rows = [{ step: 0, x: x0, fx: fx0, grad: g0, dx: null }];
  let end = '';
  let v = 0;
  for (let i = 1; i <= steps && !end; i++) {
    const last = rows.at(-1);
    if (Math.abs(last.grad) <= tol) { end = 'converged'; break; }
    v = beta * v - lr * last.grad;
    const x = last.x + v;
    const fx = f(x);
    const grad = slope(f, x);
    if (!(Math.abs(x) <= 1e12)) end = 'diverging';
    else if (!Number.isFinite(fx) || !Number.isFinite(grad)) end = 'undefined';
    else rows.push({ step: i, x, fx, grad, dx: v });
  }
  const last = rows.at(-1);
  if (!end) {
    if (Math.abs(last.grad) <= tol) end = 'converged';
    else end = rows.length > 1 && last.fx > fx0 && last.fx > rows.at(-2).fx ? 'diverging' : 'limit';
  }
  return { rows, end };
}

/** "x, y" lines (2 to `max` points) for a straight-line fit. */
export function parseXY(text, label, max = 200) {
  const pts = parsePoints(text, label, { max, maxDim: 2 });
  if (pts.length < 2 || pts.some((p) => p.length !== 2)) fail(`${label}: enter at least two lines, each "x, y"`);
  return pts;
}

/** Exact least-squares line y = w·x + b and its MSE. */
export function leastSquares(pts) {
  const xs = pts.map((p) => p[0]);
  if (new Set(xs).size < 2) fail('Data: the x values are all equal, so no line can be fitted');
  const mx = mean(xs);
  const my = mean(pts.map((p) => p[1]));
  const w = sum(pts.map(([x, y]) => (x - mx) * (y - my))) / sum(xs.map((x) => (x - mx) ** 2));
  const b = my - w * mx;
  return { w, b, mse: mean(pts.map(([x, y]) => (w * x + b - y) ** 2)) };
}

/** Gradient descent (with momentum) on the MSE of y = w·x + b; stops when the gradient norm is within `tol`. */
export function fitLine(pts, w0, b0, lr, beta, epochs, tol) {
  const n = pts.length;
  const state = (w, b) => {
    let gw = 0;
    let gb = 0;
    let se = 0;
    for (const [x, y] of pts) {
      const e = w * x + b - y;
      gw += (2 * e * x) / n;
      gb += (2 * e) / n;
      se += e * e;
    }
    return { w, b, mse: se / n, gw, gb, grad: Math.hypot(gw, gb) };
  };
  const rows = [{ epoch: 0, ...state(w0, b0) }];
  let end = '';
  let vw = 0;
  let vb = 0;
  for (let e = 1; e <= epochs && !end; e++) {
    const last = rows.at(-1);
    if (last.grad <= tol) { end = 'converged'; break; }
    vw = beta * vw - lr * last.gw;
    vb = beta * vb - lr * last.gb;
    const next = state(last.w + vw, last.b + vb);
    if (!(Math.abs(next.w) <= 1e12 && Math.abs(next.b) <= 1e12 && Number.isFinite(next.mse))) end = 'diverging';
    else rows.push({ epoch: e, ...next });
  }
  const last = rows.at(-1);
  if (!end) {
    if (last.grad <= tol) end = 'converged';
    else end = rows.length > 1 && last.mse > rows[0].mse && last.mse > rows.at(-2).mse ? 'diverging' : 'limit';
  }
  return { rows, end };
}
