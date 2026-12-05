// Transforms and signals: DFT, convolution and partial fractions. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { polyRoots } from './math-num.js';
import { solve, groupRoots } from './engmath-num.js';

/** DFT X[k] = Σ x[n]·e^(−j2πkn/N) → [{ re, im }]. */
export function dft(x) {
  const N = x.length;
  return x.map((_, k) => {
    let re = 0;
    let im = 0;
    for (let n = 0; n < N; n++) {
      const t = (-2 * Math.PI * ((k * n) % N)) / N;
      re += x[n] * Math.cos(t);
      im += x[n] * Math.sin(t);
    }
    return { re, im };
  });
}

export function convolve(x, h) {
  const y = new Array(x.length + h.length - 1).fill(0);
  x.forEach((a, i) => h.forEach((b, j) => { y[i + j] += a * b; }));
  return y;
}

export function circConvolve(x, h, N) {
  const xp = Array.from({ length: N }, (_, i) => x[i] ?? 0);
  const hp = Array.from({ length: N }, (_, i) => h[i] ?? 0);
  return xp.map((_, n) => xp.reduce((s, a, k) => s + a * hp[(((n - k) % N) + N) % N], 0));
}

// ---- Polynomials (coefficients low → high) ----

const pmul = (a, b) => {
  const c = new Array(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => { c[i + j] += x * y; }));
  return c;
};
const ppow = (a, k) => Array.from({ length: k }).reduce((r) => pmul(r, a), [1]);

/** Long division: num / den → { q, r } (low → high). */
export function polyDiv(num, den) {
  const r = [...num];
  const dd = den.length - 1;
  if (r.length - 1 < dd) return { q: [0], r };
  const q = new Array(r.length - dd).fill(0);
  for (let k = r.length - 1; k >= dd; k--) {
    const c = r[k] / den[dd];
    q[k - dd] = c;
    for (let j = 0; j <= dd; j++) r[k - dd + j] -= c * den[j];
  }
  return { q, r: r.slice(0, dd) };
}

/**
 * Partial fractions of num/den (low → high coefficients, deg den ≤ 4).
 * Returns { lead, q, terms: [{ kind: 'real', r, k, A } | { kind: 'quad', p, s, k, B, C }] }
 * where quad factors are x² + p·x + s.
 */
export function partialFractions(num, den) {
  while (den.length > 1 && den[den.length - 1] === 0) den = den.slice(0, -1);
  while (num.length > 1 && num[num.length - 1] === 0) num = num.slice(0, -1);
  const D = den.length - 1;
  if (D < 1) fail('The denominator must contain x (degree at least 1)');
  if (D > 4) fail('Denominator degree is limited to 4');
  if (num.every((c) => c === 0)) fail('The numerator is 0');
  const lead = den[D];
  const { q, r } = polyDiv(num, den);
  const groups = groupRoots(polyRoots([...den].reverse()));
  const factors = [];
  for (const g of groups) {
    if (g.im === 0) factors.push({ kind: 'real', r: g.re, m: g.m, poly: [-g.re, 1] });
    else if (g.im > 0) factors.push({ kind: 'quad', p: -2 * g.re, s: g.re * g.re + g.im * g.im, m: g.m, poly: [g.re * g.re + g.im * g.im, -2 * g.re, 1] });
  }
  // Basis: each unknown multiplies (monic den)/(factor^k), times x for the B of a quadratic term.
  const cols = [];
  const meta = [];
  factors.forEach((f, fi) => {
    for (let k = 1; k <= f.m; k++) {
      const others = factors.reduce((acc, g, gi) => pmul(acc, ppow(g.poly, gi === fi ? g.m - k : g.m)), [1]);
      if (f.kind === 'real') { cols.push(others); meta.push({ fi, k, part: 'A' }); }
      else { cols.push(pmul(others, [0, 1])); meta.push({ fi, k, part: 'B' }); cols.push(others); meta.push({ fi, k, part: 'C' }); }
    }
  });
  if (cols.length !== D) fail('Could not factor the denominator reliably; try exact coefficients');
  const A = Array.from({ length: D }, (_, i) => cols.map((c) => c[i] ?? 0));
  const rhs = Array.from({ length: D }, (_, i) => (r[i] ?? 0) / lead);
  const sol = solve(A, rhs);
  const terms = [];
  meta.forEach((mt, i) => {
    const f = factors[mt.fi];
    if (f.kind === 'real') terms.push({ kind: 'real', r: f.r, k: mt.k, A: sol[i] });
    else if (mt.part === 'B') terms.push({ kind: 'quad', p: f.p, s: f.s, k: mt.k, B: sol[i], C: sol[i + 1] });
  });
  return { q, terms };
}
