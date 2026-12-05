// Algorithms and data-structure traces (sorting, searching, expressions, graphs, DP, hashing, trees). Pure.

import { fail } from '../core/kit.js';
import { adjacency, natural } from './cs-parse.js';

/* ---------- Complexity ---------- */

/** log10 of n! (exact sum for small n, Stirling series beyond). */
export function log10Factorial(n) {
  if (n <= 1000) {
    let s = 0;
    for (let k = 2; k <= n; k++) s += Math.log10(k);
    return s;
  }
  return (n * Math.log(n) - n + 0.5 * Math.log(2 * Math.PI * n) + 1 / (12 * n)) / Math.LN10;
}

export const GROWTH = [
  ['O(1)', 'Constant', () => 0],
  ['O(log n)', 'Logarithmic', (n) => Math.log10(Math.log2(n))],
  ['O(√n)', 'Square root', (n) => 0.5 * Math.log10(n)],
  ['O(n)', 'Linear', (n) => Math.log10(n)],
  ['O(n log n)', 'Linearithmic', (n) => Math.log10(n) + Math.log10(Math.log2(n))],
  ['O(n²)', 'Quadratic', (n) => 2 * Math.log10(n)],
  ['O(n³)', 'Cubic', (n) => 3 * Math.log10(n)],
  ['O(2ⁿ)', 'Exponential', (n) => n * Math.log10(2)],
  ['O(n!)', 'Factorial', (n) => log10Factorial(n)],
];

/** Format a quantity given as log10 (exact digits when small, otherwise m × 10^e). */
export function fmtLog(lg) {
  if (lg === -Infinity) return '0';
  if (lg < 15) return Math.round(10 ** lg).toLocaleString('en-US');
  const e = Math.floor(lg);
  return `≈ ${(10 ** (lg - e)).toFixed(2)} × 10^${e}`;
}

const YEAR = 31557600; // Julian year in seconds
/** Human-readable duration from log10(seconds). */
export function fmtSeconds(lg) {
  if (lg === -Infinity) return '0 s';
  const s = 10 ** lg;
  if (lg < 7.5) {
    const units = [[1e-9, 'ns', 1e-6], [1e-6, 'µs', 1e-3], [1e-3, 'ms', 1], [1, 's', 60], [60, 'min', 3600], [3600, 'h', 86400], [86400, 'days', Infinity]];
    const [f, u] = units.find(([, , lim]) => s < lim);
    return `${+(s / f).toPrecision(3)} ${u}`;
  }
  const ly = lg - Math.log10(YEAR);
  return ly < 15 ? `${Math.round(10 ** ly).toLocaleString('en-US')} years` : `≈ 10^${Math.floor(ly)} years`;
}

/** Term n^k log^p n as text. */
export function term(k, p) {
  const kk = Math.abs(k - Math.round(k)) < 1e-9 ? Math.round(k) : +k.toFixed(3);
  const nPart = kk === 0 ? '' : kk === 1 ? 'n' : `n^${kk}`;
  const pp = +p.toFixed(3);
  const lPart = pp === 0 ? '' : pp === 1 ? 'log n' : `log^${pp} n`;
  return [nPart, lPart].filter(Boolean).join(' ') || '1';
}

/** Extended master theorem for T(n) = a·T(n/b) + Θ(n^k log^p n). */
export function masterTheorem(a, b, k, p) {
  const c = Math.log(a) / Math.log(b);
  const eq = Math.abs(k - c) < 1e-9;
  if (!eq && k < c) return { c, kase: 1, result: term(c, 0), why: `k = ${+k.toFixed(4)} < log_b a = ${+c.toFixed(4)}: the leaves dominate` };
  if (eq) {
    if (p > -1) return { c, kase: 2, result: term(c, p + 1), why: `k = log_b a and p = ${p} > −1: every level costs the same, multiply by log n` };
    if (p === -1) return { c, kase: 2, result: `${term(c, 0) === '1' ? '' : `${term(c, 0)} `}log log n`.trim(), why: 'k = log_b a and p = −1' };
    return { c, kase: 2, result: term(c, 0), why: 'k = log_b a and p < −1' };
  }
  if (p >= 0) return { c, kase: 3, result: term(k, p), why: `k = ${+k.toFixed(4)} > log_b a = ${+c.toFixed(4)}: the root dominates (regularity holds)` };
  return { c, kase: 3, result: term(k, 0), why: 'k > log_b a and p < 0' };
}

/* ---------- Sorting and searching ---------- */

/** Pass-by-pass trace. algo: bubble | selection | insertion | merge | quick. */
export function sortTrace(input, algo, desc = false) {
  const a = input.slice();
  const after = (x, y) => (desc ? x < y : x > y);
  let comps = 0;
  let moves = 0;
  const rows = [['Start', a.join(', '), '']];
  const snap = (step, note) => rows.push([step, a.join(', '), note]);
  const swap = (i, j) => { [a[i], a[j]] = [a[j], a[i]]; moves++; };
  const n = a.length;
  if (algo === 'bubble') {
    for (let i = 0; i < n - 1; i++) {
      let sw = 0;
      for (let j = 0; j < n - 1 - i; j++) {
        comps++;
        if (after(a[j], a[j + 1])) { swap(j, j + 1); sw++; }
      }
      snap(`Pass ${i + 1}`, sw ? `${sw} swap(s); ${a[n - 1 - i]} is in place` : 'No swaps – already sorted, stop');
      if (!sw) break;
    }
  } else if (algo === 'selection') {
    for (let i = 0; i < n - 1; i++) {
      let m = i;
      for (let j = i + 1; j < n; j++) { comps++; if (after(a[m], a[j])) m = j; }
      if (m !== i) swap(i, m);
      snap(`Pass ${i + 1}`, m !== i ? `select ${a[i]}, swap positions ${i} and ${m}` : `${a[i]} already at position ${i}`);
    }
  } else if (algo === 'insertion') {
    for (let i = 1; i < n; i++) {
      const key = a[i];
      let j = i - 1;
      while (j >= 0) {
        comps++;
        if (!after(a[j], key)) break;
        a[j + 1] = a[j];
        moves++;
        j--;
      }
      a[j + 1] = key;
      snap(`Pass ${i}`, `insert ${key} at position ${j + 1}`);
    }
  } else if (algo === 'merge') {
    const ms = (l, r) => {
      if (l >= r) return;
      const m = Math.floor((l + r) / 2);
      ms(l, m);
      ms(m + 1, r);
      const L = a.slice(l, m + 1);
      const R = a.slice(m + 1, r + 1);
      let i = 0;
      let j = 0;
      for (let k = l; k <= r; k++) {
        if (i < L.length && j < R.length) comps++;
        a[k] = j >= R.length || (i < L.length && !after(L[i], R[j])) ? L[i++] : R[j++];
        moves++;
      }
      snap(`Merge [${l}..${m}] + [${m + 1}..${r}]`, `[${L.join(', ')}] + [${R.join(', ')}] → [${a.slice(l, r + 1).join(', ')}]`);
    };
    ms(0, n - 1);
  } else {
    const qs = (l, r) => {
      if (l >= r) return;
      const pivot = a[r];
      let i = l - 1;
      for (let j = l; j < r; j++) {
        comps++;
        if (!after(a[j], pivot)) { i++; if (i !== j) swap(i, j); }
      }
      if (i + 1 !== r) swap(i + 1, r);
      snap(`Partition [${l}..${r}]`, `pivot ${pivot} → position ${i + 1}`);
      qs(l, i);
      qs(i + 2, r);
    };
    qs(0, n - 1);
  }
  return { sorted: a, rows, comps, moves };
}

/** Binary search on an ascending array; returns { index, steps }. */
export function binarySearch(a, x) {
  let lo = 0;
  let hi = a.length - 1;
  const steps = [];
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const v = a[mid];
    const res = v === x ? 'found' : v < x ? 'go right' : 'go left';
    steps.push([steps.length + 1, lo, hi, mid, v, v === x ? `${v} = ${x}` : v < x ? `${v} < ${x}` : `${v} > ${x}`, res]);
    if (v === x) return { index: mid, steps };
    if (v < x) lo = mid + 1;
    else hi = mid - 1;
  }
  return { index: -1, steps };
}

/* ---------- Expressions ---------- */

export const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2, '^': 3 };
const isOp = (t) => Object.hasOwn(PREC, t);

/** Infix tokens: identifiers, numbers, operators and parentheses. */
export function tokenizeInfix(s) {
  const re = /\s*(?:([A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?)|([-+*/%^()]))/y;
  const out = [];
  let m;
  let pos = 0;
  const src = String(s ?? '').replace(/[×]/g, '*').replace(/[÷]/g, '/').replace(/[−–]/g, '-');
  while (pos < src.length) {
    re.lastIndex = pos;
    m = re.exec(src);
    if (!m) {
      if (/^\s+$/.test(src.slice(pos))) break;
      fail(`Unexpected character "${[...src.slice(pos).trim()][0]}"`);
    }
    out.push(m[1] ?? m[2]);
    pos = re.lastIndex;
  }
  return out;
}

/** Postfix/prefix tokens: whitespace-separated, or one character per token when there is no whitespace. */
export function tokenizeFix(s) {
  const src = String(s ?? '').trim().replace(/[×]/g, '*').replace(/[÷]/g, '/').replace(/[−–]/g, '-');
  const toks = /\s/.test(src) ? src.split(/\s+/) : [...src];
  for (const t of toks) if (!isOp(t) && !/^(?:[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?)$/.test(t)) fail(`"${t.slice(0, 20)}" is not an operand or operator (+ - * / % ^)`);
  return toks;
}

/** Shunting-yard infix → postfix with stack steps. */
export function infixToPostfix(tokens) {
  const out = [];
  const st = [];
  const steps = [];
  let expectOperand = true;
  const log = (t, action) => steps.push([t, action, st.join(' ') || '—', out.join(' ') || '—']);
  for (const t of tokens) {
    if (t === '(') {
      if (!expectOperand) fail('Missing operator before "("');
      st.push(t);
      log(t, 'push');
    } else if (t === ')') {
      if (expectOperand) fail('Empty or incomplete expression before ")"');
      while (st.length && st[st.length - 1] !== '(') out.push(st.pop());
      if (!st.length) fail('Unbalanced parentheses: extra ")"');
      st.pop();
      log(t, 'pop to "("');
    } else if (isOp(t)) {
      if (expectOperand) fail(`Operator "${t}" needs an operand before it (unary minus is not supported)`);
      const popped = [];
      while (st.length && isOp(st[st.length - 1])) {
        const top = st[st.length - 1];
        if (!(PREC[top] > PREC[t] || (PREC[top] === PREC[t] && t !== '^'))) break;
        out.push(st.pop());
        popped.push(top);
      }
      st.push(t);
      log(t, popped.length ? `pop ${popped.join(' ')}, push ${t}` : `push ${t}`);
      expectOperand = true;
    } else {
      if (!expectOperand) fail(`Missing operator before "${t}"`);
      out.push(t);
      log(t, 'output');
      expectOperand = false;
    }
  }
  if (expectOperand) fail(tokens.length ? 'Expression ends with an operator' : 'Enter an expression');
  while (st.length) {
    const t = st.pop();
    if (t === '(') fail('Unbalanced parentheses: missing ")"');
    out.push(t);
  }
  steps.push(['end', 'pop all', '—', out.join(' ')]);
  return { postfix: out, steps };
}

const node = (op, l, r) => ({ op, l, r });

/** Build an expression tree from postfix (or prefix when `prefix`), with stack steps. */
export function buildTree(tokens, prefix = false) {
  const st = [];
  const steps = [];
  const seq = prefix ? tokens.slice().reverse() : tokens;
  for (const t of seq) {
    if (isOp(t)) {
      if (st.length < 2) fail(`Operator "${t}" does not have two operands`);
      let l;
      let r;
      if (prefix) { l = st.pop(); r = st.pop(); } else { r = st.pop(); l = st.pop(); }
      st.push(node(t, l, r));
    } else st.push(t);
    steps.push([t, isOp(t) ? 'pop 2, combine' : 'push', st.map((x) => toInfix(x)).join('  |  ')]);
  }
  if (st.length !== 1) fail(st.length ? `${st.length} operands are left over – missing operator(s)` : 'Enter an expression');
  return { tree: st[0], steps };
}

const wrap = (child, parent, side, sep) => {
  if (typeof child === 'string') return child;
  const cp = PREC[child.op];
  const pp = PREC[parent.op];
  const need = cp < pp || (cp === pp && (parent.op === '^' ? side === 'l' : side === 'r'));
  const s = toInfix(child, sep);
  return need ? `(${s})` : s;
};

export function toInfix(t, sep = '') {
  if (typeof t === 'string') return t;
  return `${wrap(t.l, t, 'l', sep)}${sep}${t.op}${sep}${wrap(t.r, t, 'r', sep)}`;
}
export function toPostfix(t) {
  return typeof t === 'string' ? [t] : [...toPostfix(t.l), ...toPostfix(t.r), t.op];
}
export function toPrefix(t) {
  return typeof t === 'string' ? [t] : [t.op, ...toPrefix(t.l), ...toPrefix(t.r)];
}

const APPLY = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b,
  '/': (a, b) => { if (b === 0) fail('Division by zero'); return a / b; },
  '%': (a, b) => { if (b === 0) fail('Modulo by zero'); return a % b; },
  '^': (a, b) => a ** b,
};

/** Evaluate numeric postfix/prefix tokens with stack steps. */
export function evaluateFix(tokens, prefix = false) {
  const st = [];
  const steps = [];
  for (const t of prefix ? tokens.slice().reverse() : tokens) {
    let action;
    if (isOp(t)) {
      if (st.length < 2) fail(`Operator "${t}" does not have two operands`);
      let a;
      let b;
      if (prefix) { a = st.pop(); b = st.pop(); } else { b = st.pop(); a = st.pop(); }
      const v = APPLY[t](a, b);
      if (!Number.isFinite(v)) fail('Result is too large');
      st.push(v);
      action = `${a} ${t} ${b} = ${+v.toPrecision(12)}`;
    } else {
      if (!/^\d+(?:\.\d+)?$/.test(t)) fail(`"${t}" is not a number (the evaluator needs numeric operands)`);
      st.push(Number(t));
      action = `push ${t}`;
    }
    steps.push([t, action, st.map((x) => +x.toPrecision(12)).join(', ')]);
  }
  if (st.length !== 1) fail(st.length ? 'Too many operands – missing operator(s)' : 'Enter an expression');
  return { value: st[0], steps };
}

/** Tower of Hanoi moves (n ≤ 12). */
export function hanoiMoves(n, from = 'A', via = 'B', to = 'C') {
  const moves = [];
  const go = (k, a, b, c) => {
    if (!k) return;
    go(k - 1, a, c, b);
    moves.push([k, a, c]);
    go(k - 1, b, a, c);
  };
  go(n, from, via, to);
  return moves;
}

/* ---------- Graphs ---------- */

const pathTo = (prev, v, names) => {
  const p = [];
  for (let x = v; x != null; x = prev[x]) {
    p.unshift(names[x]);
    if (p.length > names.length) break;
  }
  return p;
};

export function dijkstra(g, src, directed) {
  const n = g.nodes.length;
  const adj = adjacency(g, directed);
  const dist = Array(n).fill(Infinity);
  const prev = Array(n).fill(null);
  const seen = Array(n).fill(false);
  const order = [];
  dist[src] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!seen[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0) break;
    seen[u] = true;
    order.push(u);
    for (const { v, w } of adj[u]) {
      if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
    }
  }
  return { dist, prev, order, path: (v) => pathTo(prev, v, g.nodes) };
}

export function bellmanFord(g, src, directed) {
  const n = g.nodes.length;
  const edges = directed ? g.edges : g.edges.flatMap((e) => [e, { u: e.v, v: e.u, w: e.w }]);
  const dist = Array(n).fill(Infinity);
  const prev = Array(n).fill(null);
  dist[src] = 0;
  let passes = 0;
  for (let k = 1; k < n; k++) {
    let changed = false;
    for (const { u, v, w } of edges) {
      if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; changed = true; }
    }
    if (!changed) break;
    passes = k;
  }
  let cycle = null;
  for (const { u, v, w } of edges) {
    if (dist[u] + w < dist[v]) {
      prev[v] = u;
      let x = v;
      for (let i = 0; i < n && x != null; i++) x = prev[x];
      const c = [x];
      for (let y = x == null ? null : prev[x]; y != null && y !== x && c.length <= n; y = prev[y]) c.unshift(y);
      c.unshift(x);
      cycle = x == null || c.includes(null) ? [] : c.map((i) => g.nodes[i]);
      break;
    }
  }
  return { dist, prev, passes, cycle, path: (v) => pathTo(prev, v, g.nodes) };
}

export function floydWarshall(g, directed) {
  const n = g.nodes.length;
  const d = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)));
  const next = Array.from({ length: n }, () => Array(n).fill(null));
  for (let i = 0; i < n; i++) next[i][i] = i;
  const relax = (u, v, w) => { if (w < d[u][v]) { d[u][v] = w; next[u][v] = v; } };
  for (const { u, v, w } of g.edges) {
    relax(u, v, w);
    if (!directed) relax(v, u, w);
  }
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      if (d[i][k] === Infinity) continue;
      for (let j = 0; j < n; j++) {
        if (d[i][k] + d[k][j] < d[i][j]) { d[i][j] = d[i][k] + d[k][j]; next[i][j] = next[i][k]; }
      }
    }
  }
  const negCycle = d.some((r, i) => r[i] < 0);
  const path = (u, v) => {
    if (d[u][v] === Infinity) return null;
    const p = [g.nodes[u]];
    for (let x = u; x !== v && p.length <= n; ) { x = next[x][v]; p.push(g.nodes[x]); }
    return p;
  };
  return { d, negCycle, path };
}

/** Kruskal: every edge in sorted order with accepted / rejected. */
export function kruskal(g) {
  const parent = g.nodes.map((_, i) => i);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const sorted = g.edges.map((e, i) => ({ ...e, i })).sort((a, b) => a.w - b.w || a.i - b.i);
  const steps = [];
  let total = 0;
  let count = 0;
  for (const e of sorted) {
    const a = find(e.u);
    const b = find(e.v);
    const ok = a !== b;
    if (ok) { parent[a] = b; total += e.w; count++; }
    steps.push({ e, ok, total });
  }
  return { steps, total, count };
}

/** Prim from `start`; continues into other components (spanning forest). */
export function prim(g, start) {
  const n = g.nodes.length;
  const adj = adjacency(g, false);
  const inTree = Array(n).fill(false);
  const key = Array(n).fill(Infinity);
  const par = Array(n).fill(null);
  const steps = [];
  let total = 0;
  const roots = [];
  for (let added = 0; added < n; added++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!inTree[i] && key[i] < Infinity && (u < 0 || key[i] < key[u])) u = i;
    if (u < 0) {
      u = inTree[start] ? inTree.indexOf(false) : start;
      key[u] = 0;
      roots.push(u);
    }
    inTree[u] = true;
    if (par[u] != null) { total += key[u]; steps.push({ u: par[u], v: u, w: key[u], total }); }
    for (const { v, w } of adj[u]) if (!inTree[v] && w < key[v]) { key[v] = w; par[v] = u; }
  }
  return { steps, total, roots };
}

export function bfs(g, s, directed) {
  const adj = adjacency(g, directed);
  const level = Array(g.nodes.length).fill(null);
  const par = Array(g.nodes.length).fill(null);
  level[s] = 0;
  const q = [s];
  const steps = [];
  while (q.length) {
    const u = q.shift();
    for (const { v } of adj[u]) if (level[v] == null) { level[v] = level[u] + 1; par[v] = u; q.push(v); }
    steps.push({ u, level: level[u], par: par[u], queue: q.slice() });
  }
  return steps;
}

export function dfs(g, s, directed) {
  const adj = adjacency(g, directed);
  const n = g.nodes.length;
  const disc = Array(n).fill(null);
  const fin = Array(n).fill(null);
  const par = Array(n).fill(null);
  const order = [];
  let time = 0;
  const visit = (u) => {
    disc[u] = ++time;
    order.push(u);
    for (const { v } of adj[u]) if (disc[v] == null) { par[v] = u; visit(v); }
    fin[u] = ++time;
  };
  visit(s);
  return order.map((u) => ({ u, disc: disc[u], fin: fin[u], par: par[u] }));
}

/** Kahn's algorithm, always removing the smallest-named ready node. */
export function kahn(g) {
  const n = g.nodes.length;
  const indeg = Array(n).fill(0);
  const out = g.nodes.map(() => []);
  for (const { u, v } of g.edges) { out[u].push(v); indeg[v]++; }
  const byName = (a, b) => natural(g.nodes[a], g.nodes[b]);
  const ready = g.nodes.map((_, i) => i).filter((i) => !indeg[i]).sort(byName);
  const order = [];
  const steps = [];
  while (ready.length) {
    const u = ready.shift();
    order.push(u);
    for (const v of out[u]) if (--indeg[v] === 0) ready.push(v);
    ready.sort(byName);
    steps.push({ u, ready: ready.slice() });
  }
  const left = g.nodes.map((_, i) => i).filter((i) => !order.includes(i));
  return { order, steps, left };
}

/* ---------- Dynamic programming ---------- */

export function knapsack(items, W) {
  const n = items.length;
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(W + 1));
  for (let i = 1; i <= n; i++) {
    const { w, v } = items[i - 1];
    for (let c = 0; c <= W; c++) dp[i][c] = c >= w ? Math.max(dp[i - 1][c], dp[i - 1][c - w] + v) : dp[i - 1][c];
  }
  const chosen = Array(n).fill(false);
  for (let i = n, c = W; i > 0; i--) if (dp[i][c] !== dp[i - 1][c]) { chosen[i - 1] = true; c -= items[i - 1].w; }
  return { best: dp[n][W], chosen, dp };
}

export function lcs(x, y) {
  const X = [...x];
  const Y = [...y];
  const c = Array.from({ length: X.length + 1 }, () => new Uint16Array(Y.length + 1));
  for (let i = 1; i <= X.length; i++) {
    for (let j = 1; j <= Y.length; j++) c[i][j] = X[i - 1] === Y[j - 1] ? c[i - 1][j - 1] + 1 : Math.max(c[i - 1][j], c[i][j - 1]);
  }
  let s = '';
  for (let i = X.length, j = Y.length; i && j; ) {
    if (X[i - 1] === Y[j - 1]) { s = X[i - 1] + s; i--; j--; } else if (c[i - 1][j] >= c[i][j - 1]) i--;
    else j--;
  }
  return { length: c[X.length][Y.length], seq: s, c, X, Y };
}

/** Levenshtein distance with one optimal edit script. */
export function editDistance(a, b) {
  const A = [...a];
  const B = [...b];
  const d = Array.from({ length: A.length + 1 }, (_, i) => Uint16Array.from({ length: B.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= A.length; i++) {
    for (let j = 1; j <= B.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    }
  }
  const ops = [];
  for (let i = A.length, j = B.length; i || j; ) {
    if (i && j && A[i - 1] === B[j - 1] && d[i][j] === d[i - 1][j - 1]) { ops.push(['Keep', A[i - 1], '']); i--; j--; } else if (i && j && d[i][j] === d[i - 1][j - 1] + 1) { ops.push(['Substitute', A[i - 1], B[j - 1]]); i--; j--; } else if (i && d[i][j] === d[i - 1][j] + 1) { ops.push(['Delete', A[i - 1], '']); i--; } else { ops.push(['Insert', '', B[j - 1]]); j--; }
  }
  return { distance: d[A.length][B.length], ops: ops.reverse() };
}

/* ---------- Hashing and trees ---------- */

/** Hash table insertion with h(k) = k mod m. method: linear | quadratic | double | chaining. */
export function hashInsert(keys, m, method, R = 7) {
  const slots = Array(m).fill(null);
  const chains = Array.from({ length: m }, () => []);
  const mod = (x, y) => ((x % y) + y) % y;
  const rows = keys.map((k) => {
    const h = mod(k, m);
    if (method === 'chaining') {
      chains[h].push(k);
      return { k, h, probes: [h], slot: h, extra: '' };
    }
    const h2 = R - mod(k, R);
    const probes = [];
    for (let i = 0; i < m; i++) {
      const pos = method === 'linear' ? mod(h + i, m) : method === 'quadratic' ? mod(h + i * i, m) : mod(h + i * h2, m);
      probes.push(pos);
      if (slots[pos] == null) {
        slots[pos] = k;
        return { k, h, probes, slot: pos, extra: method === 'double' ? `h₂ = ${h2}` : '' };
      }
    }
    return { k, h, probes, slot: null, extra: method === 'double' ? `h₂ = ${h2}` : '' };
  });
  return { rows, slots, chains };
}

const NULLS = new Set(['null', 'nil', 'none', '-', '#', '_']);

/** Build a binary tree from level order. format: 'array' (children at 2i+1, 2i+2) or 'level' (LeetCode style). */
export function buildBinaryTree(tokens, format) {
  const vals = tokens.map((t) => (NULLS.has(t.toLowerCase()) ? null : t));
  if (vals[0] == null) fail('The root (first value) cannot be empty');
  const mk = (v) => ({ v, l: null, r: null });
  const root = mk(vals[0]);
  if (format === 'array') {
    const nodes = vals.map((v) => (v == null ? null : mk(v)));
    nodes[0] = root;
    nodes.forEach((nd, i) => {
      if (!nd) return;
      nd.l = nodes[2 * i + 1] ?? null;
      nd.r = nodes[2 * i + 2] ?? null;
    });
    vals.forEach((v, i) => {
      if (v != null && i > 0 && !nodes[Math.floor((i - 1) / 2)]) fail(`Value ${v} at index ${i} has no parent (its parent slot is empty)`);
    });
  } else {
    const q = [root];
    let i = 1;
    while (q.length && i < vals.length) {
      const nd = q.shift();
      for (const side of ['l', 'r']) {
        if (i >= vals.length) break;
        const v = vals[i++];
        if (v != null) { nd[side] = mk(v); q.push(nd[side]); }
      }
    }
    if (i < vals.length) fail('Too many values: some have no parent');
  }
  return root;
}

export function traversals(root) {
  const pre = [];
  const ino = [];
  const post = [];
  const walk = (n) => {
    if (!n) return;
    pre.push(n.v);
    walk(n.l);
    ino.push(n.v);
    walk(n.r);
    post.push(n.v);
  };
  walk(root);
  const level = [];
  let height = 0;
  let leaves = 0;
  let q = [root];
  while (q.length) {
    height++;
    const nq = [];
    for (const n of q) {
      level.push(n.v);
      if (!n.l && !n.r) leaves++;
      if (n.l) nq.push(n.l);
      if (n.r) nq.push(n.r);
    }
    q = nq;
  }
  return { pre, ino, post, level, height, leaves, count: pre.length };
}

/** Catalan number C(n) as a BigInt. */
export function catalan(n) {
  let c = 1n;
  for (let k = 0; k < n; k++) c = (c * 2n * BigInt(2 * k + 1)) / BigInt(k + 2);
  return c;
}
