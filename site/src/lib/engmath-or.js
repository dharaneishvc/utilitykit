// Operations research algorithms: 2-variable LP, simplex, transportation,
// assignment (Hungarian), CPM/PERT, matrix games and Markov chains. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { fnum } from './math-num.js';
import { compile } from './math-expr.js';
import { solve } from './engmath-num.js';

// ---------- Linear expressions in x, y ----------

/** Parse a linear expression like "3x + 5y - 2" into [a, b, c] meaning a·x + b·y + c. */
export function linear2(src, label) {
  const f = compile(String(src).trim() || '?', { vars: ['x', 'y'] });
  const at = (x, y) => f({ x, y });
  const c = at(0, 0);
  const a = at(1, 0) - c;
  const b = at(0, 1) - c;
  const ok = [[2, -3], [0.5, 7], [-4, 1.5]].every(([x, y]) => Math.abs(at(x, y) - (a * x + b * y + c)) <= 1e-9 * (1 + Math.abs(a * x) + Math.abs(b * y) + Math.abs(c)));
  if (![a, b, c].every(Number.isFinite) || !ok) fail(`${label}: must be linear in x and y (like 2x + 3y)`);
  return [a, b, c];
}

const REL = /(<=|>=|≤|≥|=<|=>|<|>|=)/;
const NORM = { '<=': '<=', '≤': '<=', '=<': '<=', '<': '<=', '>=': '>=', '≥': '>=', '=>': '>=', '>': '>=', '=': '=' };

/** Parse "2x + 3y <= 12" into { a, b, op, c } with a·x + b·y op c. */
export function parseConstraint(line, i) {
  const parts = line.split(REL);
  if (parts.length !== 3) fail(`Constraint ${i}: write it like "2x + 3y <= 12" (one of <=, >=, =)`);
  const [l, op, r] = parts;
  const [a1, b1, c1] = linear2(l, `Constraint ${i}`);
  const [a2, b2, c2] = linear2(r, `Constraint ${i}`);
  const a = a1 - a2;
  const b = b1 - b2;
  if (a === 0 && b === 0) fail(`Constraint ${i}: needs x or y`);
  return { a, b, op: NORM[op], c: c2 - c1, text: line.trim() };
}

/** Graphical LP: all corner points of the feasible region and the optimum. */
export function lpGraphical(obj, cons, goal) {
  const big = 1e3 * Math.max(1, ...cons.flatMap((k) => [Math.abs(k.c) / Math.max(Math.abs(k.a), Math.abs(k.b))]));
  const box = [{ a: 1, b: 0, op: '<=', c: big }, { a: 0, b: 1, op: '<=', c: big }, { a: 1, b: 0, op: '>=', c: -big }, { a: 0, b: 1, op: '>=', c: -big }];
  const all = [...cons, ...box];
  const scale = (k) => 1e-9 * (1 + Math.abs(k.c) + Math.abs(k.a) + Math.abs(k.b)) * Math.max(1, big / 1e3);
  const feasible = (x, y) => cons.every((k) => {
    const v = k.a * x + k.b * y - k.c;
    const t = scale(k) * Math.max(1, Math.abs(x), Math.abs(y));
    return k.op === '<=' ? v <= t : k.op === '>=' ? v >= -t : Math.abs(v) <= t;
  });
  const pts = [];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const p = all[i];
      const q = all[j];
      const det = p.a * q.b - p.b * q.a;
      if (Math.abs(det) < 1e-12 * (Math.abs(p.a * q.b) + Math.abs(p.b * q.a) + 1e-300)) continue;
      const x = (p.c * q.b - p.b * q.c) / det;
      const y = (p.a * q.c - p.c * q.a) / det;
      if (!feasible(x, y)) continue;
      const onBox = Math.abs(x) >= big * (1 - 1e-9) || Math.abs(y) >= big * (1 - 1e-9);
      const cx = Math.abs(x) < 1e-12 * big ? 0 : x;
      const cy = Math.abs(y) < 1e-12 * big ? 0 : y;
      if (!pts.some((s) => Math.abs(s.x - cx) <= 1e-9 * Math.max(1, Math.abs(cx)) && Math.abs(s.y - cy) <= 1e-9 * Math.max(1, Math.abs(cy)))) pts.push({ x: cx, y: cy, onBox });
    }
  }
  if (!pts.length) fail('The constraints have no common feasible region (infeasible problem)');
  for (const p of pts) p.z = obj[0] * p.x + obj[1] * p.y + obj[2];
  const sgn = goal === 'max' ? 1 : -1;
  const best = pts.reduce((m, p) => (sgn * p.z > sgn * m.z ? p : m));
  const tol = 1e-9 * Math.max(1, Math.abs(best.z));
  if (best.onBox && Math.abs(best.z - (pts.filter((p) => !p.onBox).reduce((m, p) => (sgn * p.z > sgn * m ? p.z : m), -sgn * Infinity))) > tol) {
    fail(`The objective is unbounded: Z can be made arbitrarily ${goal === 'max' ? 'large' : 'small'} in the feasible region`);
  }
  const corners = pts.filter((p) => !p.onBox);
  const ties = corners.filter((p) => Math.abs(p.z - best.z) <= tol);
  return { corners, best: ties[0] || best, ties, unboundedRegion: pts.some((p) => p.onBox) };
}

// ---------- Simplex (maximise cᵀx, Ax ≤ b, x ≥ 0, b ≥ 0) ----------

export function simplex(c, A, b, maxIter = 50) {
  const m = A.length;
  const n = c.length;
  if (b.some((v) => v < 0)) fail('Right-hand sides must be ≥ 0 for the ≤-form simplex (no artificial variables needed)');
  const T = A.map((r, i) => [...r, ...Array.from({ length: m }, (_, j) => +(i === j)), b[i]]);
  const z = [...c.map((v) => -v), ...new Array(m).fill(0), 0];
  const basis = Array.from({ length: m }, (_, i) => n + i);
  const snaps = [];
  const snap = (it, enter, leave) => snaps.push({ it, enter, leave, T: T.map((r) => [...r]), z: [...z], basis: [...basis] });
  const scale = Math.max(1, ...A.flat().map(Math.abs), ...c.map(Math.abs));
  const eps = 1e-10 * scale;
  for (let it = 0; it <= maxIter; it++) {
    let e = -1;
    for (let j = 0; j < n + m; j++) if (z[j] < -eps && (e < 0 || z[j] < z[e])) e = j;
    if (e < 0) { snap(it, -1, -1); return { x: Array.from({ length: n }, (_, j) => { const r = basis.indexOf(j); return r < 0 ? 0 : T[r][n + m]; }), z: z[n + m], dual: z.slice(n, n + m), snaps }; }
    let l = -1;
    for (let i = 0; i < m; i++) if (T[i][e] > eps && (l < 0 || T[i][n + m] / T[i][e] < T[l][n + m] / T[l][e] - 1e-12)) l = i;
    snap(it, e, l);
    if (l < 0) fail('The problem is unbounded: the objective can increase without limit');
    const pv = T[l][e];
    T[l] = T[l].map((v) => v / pv);
    for (let i = 0; i < m; i++) if (i !== l && T[i][e]) { const f = T[i][e]; T[i] = T[i].map((v, j) => v - f * T[l][j]); }
    const f = z[e];
    for (let j = 0; j <= n + m; j++) z[j] -= f * T[l][j];
    basis[l] = e;
  }
  fail(`No optimum after ${maxIter} iterations (the problem may be cycling)`);
}

// ---------- Transportation ----------

/** Balance by adding a dummy row/column of zero cost. */
export function balance(cost, supply, demand) {
  const S = supply.reduce((a, b) => a + b, 0);
  const D = demand.reduce((a, b) => a + b, 0);
  const C = cost.map((r) => [...r]);
  const s = [...supply];
  const d = [...demand];
  let dummy = null;
  if (S > D) { C.forEach((r) => r.push(0)); d.push(S - D); dummy = 'column'; }
  else if (D > S) { C.push(new Array(d.length).fill(0)); s.push(D - S); dummy = 'row'; }
  return { C, s, d, dummy, S, D };
}

/** Initial basic feasible solution by 'nwc', 'lcm' or 'vam'. Returns allocation matrix X. */
export function transport(C, supply, demand, method) {
  const m = C.length;
  const n = C[0].length;
  const s = [...supply];
  const d = [...demand];
  const X = C.map((r) => r.map(() => 0));
  const rowOn = new Array(m).fill(true);
  const colOn = new Array(n).fill(true);
  const alloc = (i, j) => {
    const q = Math.min(s[i], d[j]);
    X[i][j] += q;
    s[i] -= q;
    d[j] -= q;
    // Cross out exactly one line (the row on ties unless it's the last open row), to keep m+n−1 basic cells.
    if (s[i] === 0 && (d[j] !== 0 || rowOn.filter(Boolean).length > 1)) rowOn[i] = false;
    else colOn[j] = false;
  };
  const open = () => rowOn.some(Boolean) && colOn.some(Boolean);
  if (method === 'nwc') {
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      alloc(i, j);
      if (!rowOn[i]) i++;
      else j++;
    }
    return X;
  }
  let guard = 0;
  while (open() && guard++ < m + n + 5) {
    let bi = -1;
    let bj = -1;
    if (method === 'lcm') {
      for (let i = 0; i < m; i++) if (rowOn[i]) for (let j = 0; j < n; j++) if (colOn[j]) {
        if (bi < 0 || C[i][j] < C[bi][bj] || (C[i][j] === C[bi][bj] && Math.min(s[i], d[j]) > Math.min(s[bi], d[bj]))) { bi = i; bj = j; }
      }
    } else {
      const pen = (vals) => { const v = [...vals].sort((a, b) => a - b); return v.length > 1 ? v[1] - v[0] : v[0]; };
      let best = -Infinity;
      const consider = (p, i, j) => {
        if (p > best || (p === best && (C[i][j] < C[bi][bj] || (C[i][j] === C[bi][bj] && Math.min(s[i], d[j]) > Math.min(s[bi], d[bj]))))) { best = p; bi = i; bj = j; }
      };
      const cols = [...Array(n).keys()].filter((j) => colOn[j]);
      const rows = [...Array(m).keys()].filter((i) => rowOn[i]);
      for (const i of rows) {
        const j = cols.reduce((a, b) => (C[i][b] < C[i][a] ? b : a));
        consider(pen(cols.map((k) => C[i][k])), i, j);
      }
      for (const j of cols) {
        const i = rows.reduce((a, b) => (C[b][j] < C[a][j] ? b : a));
        consider(pen(rows.map((k) => C[k][j])), i, j);
      }
    }
    alloc(bi, bj);
  }
  return X;
}

export const totalCost = (C, X) => C.reduce((s, r, i) => s + r.reduce((t, c, j) => t + c * X[i][j], 0), 0);

// ---------- Assignment (Hungarian, O(n³) with potentials) ----------

/** Minimum-cost assignment of a square matrix. Returns col[i] for each row i. */
export function hungarian(a) {
  const n = a.length;
  const INF = Infinity;
  const u = new Array(n + 1).fill(0);
  const v = new Array(n + 1).fill(0);
  const p = new Array(n + 1).fill(0);
  const way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(n + 1).fill(INF);
    const used = new Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = INF;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = a[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const col = new Array(n);
  for (let j = 1; j <= n; j++) col[p[j] - 1] = j - 1;
  return col;
}

// ---------- CPM / PERT ----------

/** Parse activity lines "name duration [predecessors]" (or "name a m b [preds]" when pert). */
export function parseActivities(text, pert = false) {
  const lines = String(text ?? '').split(/\n|;/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter one activity per line');
  if (lines.length > 60) fail('At most 60 activities');
  const acts = [];
  const nums = pert ? 3 : 1;
  for (const [i, line] of lines.entries()) {
    const t = line.split(/\s+/);
    if (t.length < 1 + nums || t.length > 2 + nums) fail(`Line ${i + 1}: write "${pert ? 'name a m b' : 'name duration'} predecessors" (use - for none)`);
    const name = t[0];
    if (name.length > 20) fail(`Line ${i + 1}: activity name is too long`);
    const vals = t.slice(1, 1 + nums).map(Number);
    if (!vals.every((v) => Number.isFinite(v) && v >= 0 && v <= 1e6)) fail(`Line ${i + 1}: times must be numbers between 0 and 1000000`);
    if (pert && !(vals[0] <= vals[1] && vals[1] <= vals[2])) fail(`Activity ${name}: need optimistic ≤ most likely ≤ pessimistic`);
    const raw = t[1 + nums] ?? '-';
    const preds = raw === '-' ? [] : raw.split(',').filter(Boolean);
    if (acts.some((a) => a.name === name)) fail(`Activity ${name} is listed twice`);
    acts.push({ name, vals, preds });
  }
  for (const a of acts) for (const p of a.preds) {
    if (p === a.name) fail(`Activity ${a.name} cannot precede itself`);
    if (!acts.some((b) => b.name === p)) fail(`Activity ${a.name}: unknown predecessor "${p.slice(0, 20)}"`);
  }
  return acts;
}

/** Critical path method. acts: [{ name, d, preds }]. */
export function cpm(acts) {
  const by = Object.fromEntries(acts.map((a) => [a.name, { ...a, succ: [] }]));
  for (const a of acts) for (const p of a.preds) by[p].succ.push(a.name);
  const indeg = Object.fromEntries(acts.map((a) => [a.name, a.preds.length]));
  const order = [];
  const queue = acts.filter((a) => !a.preds.length).map((a) => a.name);
  while (queue.length) {
    const k = queue.shift();
    order.push(k);
    for (const s of by[k].succ) if (--indeg[s] === 0) queue.push(s);
  }
  if (order.length !== acts.length) fail('The precedence relations contain a cycle (an activity depends on itself indirectly)');
  for (const k of order) { const a = by[k]; a.es = Math.max(0, ...a.preds.map((p) => by[p].ef)); a.ef = a.es + a.d; }
  const T = Math.max(...order.map((k) => by[k].ef));
  for (const k of [...order].reverse()) { const a = by[k]; a.lf = Math.min(T, ...a.succ.map((s) => by[s].ls)); a.ls = a.lf - a.d; }
  const tol = 1e-9 * Math.max(1, T);
  for (const k of order) {
    const a = by[k];
    a.tf = Math.max(0, a.ls - a.es);
    a.ff = Math.max(0, Math.min(T, ...a.succ.map((s) => by[s].es)) - a.ef);
    a.critical = a.tf <= tol;
  }
  const paths = [];
  const walk = (k, path) => {
    if (paths.length >= 10) return;
    const a = by[k];
    const next = a.succ.filter((s) => by[s].critical && Math.abs(by[s].es - a.ef) <= tol);
    if (!next.length) { if (Math.abs(a.ef - T) <= tol) paths.push([...path, k]); return; }
    for (const s of next) walk(s, [...path, k]);
  };
  for (const k of order) if (by[k].critical && !by[k].preds.length) walk(k, []);
  return { T, rows: order.map((k) => by[k]), paths };
}

// ---------- Matrix games ----------

/** Solve a two-person zero-sum game (row player maximises). */
export function solveGame(A) {
  const rowMin = A.map((r) => Math.min(...r));
  const colMax = A[0].map((_, j) => Math.max(...A.map((r) => r[j])));
  const maximin = Math.max(...rowMin);
  const minimax = Math.min(...colMax);
  if (maximin === minimax) {
    const i = rowMin.indexOf(maximin);
    const j = colMax.indexOf(minimax);
    const p = A.map((_, k) => +(k === i));
    const q = A[0].map((_, k) => +(k === j));
    return { saddle: true, value: maximin, p, q, maximin, minimax, cell: [i, j] };
  }
  const k = 1 - Math.min(...A.flat());
  const B = A.map((r) => r.map((x) => x + k));
  const res = simplex(B[0].map(() => 1), B, B.map(() => 1));
  const V = 1 / res.z;
  return { saddle: false, value: V - k, p: res.dual.map((y) => y * V), q: res.x.map((y) => y * V), maximin, minimax };
}

// ---------- Markov chains ----------

export function checkStochastic(P) {
  const n = P.length;
  if (P[0].length !== n) fail(`Transition matrix must be square (got ${n}×${P[0].length})`);
  P.forEach((r, i) => {
    if (r.some((x) => x < 0)) fail(`Row ${i + 1}: probabilities cannot be negative`);
    const s = r.reduce((a, b) => a + b, 0);
    if (Math.abs(s - 1) > 1e-6) fail(`Row ${i + 1} sums to ${fnum(s)}; each row must sum to 1`);
  });
}

/** Stationary distribution π (πP = π, Σπ = 1), or null if not unique. */
export function steadyState(P) {
  const n = P.length;
  const A = P[0].map((_, j) => P.map((r, i) => r[j] - +(i === j)));
  A[n - 1] = new Array(n).fill(1);
  const b = new Array(n).fill(0);
  b[n - 1] = 1;
  try {
    const pi = solve(A, b);
    const resid = Math.max(...pi.map((_, j) => Math.abs(pi.reduce((s, x, i) => s + x * P[i][j], 0) - pi[j])));
    return resid < 1e-8 ? pi.map((x) => (Math.abs(x) < 1e-13 ? 0 : x)) : null;
  } catch {
    return null;
  }
}
