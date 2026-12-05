// Numerical methods for engineering mathematics: root finding, linear systems,
// interpolation, curve fitting, quadrature and ODE solvers. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { fnum, parseMatrix } from './math-num.js';

/** Throw a user error unless x is finite. */
export function fin(x, what) {
  if (!Number.isFinite(x)) fail(`${what} is undefined or too large`);
  return x;
}

/** 10 significant digits, as a number (for tables). */
export const sig = (x, d = 10) => {
  const r = Number(x.toPrecision(d));
  return Object.is(r, -0) || Math.abs(r) < 1e-300 ? 0 : r;
};

/** Parse "1 2; 3 4" (or newline rows) into a numeric matrix. */
export function parseNumMatrix(text, label = 'Matrix', max = 8) {
  const M = parseMatrix(text, label, max).map((r) => r.map((x) => x.toNumber()));
  if (!M.flat().every(Number.isFinite)) fail(`${label}: entries are too large`);
  return M;
}

export const vecStr = (v) => `(${v.map((x) => fnum(x, 8)).join(', ')})`;
export const matMulN = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
export const matVec = (A, x) => A.map((r) => r.reduce((s, a, j) => s + a * x[j], 0));
export const identityN = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)));
const norm = (v) => Math.hypot(...v);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

// ---------- Root finding ----------

function evalF(f, x) {
  const y = f(x);
  if (!Number.isFinite(y)) fail(`f(x) is undefined at x = ${fnum(x)}`);
  return y;
}

/** Bracketing methods (bisection / regula falsi). Rows: [n, a, b, c, f(c)]. */
export function bracket(f, a, b, tol, maxIter, method = 'bisection') {
  if (!(a < b)) fail('Left end a must be less than right end b');
  let fa = evalF(f, a);
  let fb = evalF(f, b);
  if (fa === 0 || fb === 0) return { root: fa === 0 ? a : b, rows: [], converged: true };
  if (Math.sign(fa) === Math.sign(fb)) fail(`f(a) = ${fnum(fa)} and f(b) = ${fnum(fb)} have the same sign, so [a, b] may not bracket a root`);
  const rows = [];
  let c = a;
  for (let i = 1; i <= maxIter; i++) {
    const prev = c;
    c = method === 'bisection' ? a + (b - a) / 2 : a - (fa * (b - a)) / (fb - fa);
    const fc = evalF(f, c);
    rows.push([i, a, b, c, fc]);
    const done = method === 'bisection' ? (b - a) / 2 < tol : Math.abs(fc) < tol || (i > 1 && Math.abs(c - prev) < tol);
    if (fc === 0 || done) return { root: c, rows, converged: true };
    if (Math.sign(fa) !== Math.sign(fc)) { b = c; fb = fc; } else { a = c; fa = fc; }
  }
  return { root: c, rows, converged: false };
}

/** Secant method. Rows: [n, xₙ₋₁, xₙ, xₙ₊₁, f(xₙ₊₁)]. */
export function secant(f, x0, x1, tol, maxIter) {
  let f0 = evalF(f, x0);
  let f1 = evalF(f, x1);
  const rows = [];
  for (let i = 1; i <= maxIter; i++) {
    if (f1 === f0) fail(`f(xₙ₋₁) = f(xₙ) at iteration ${i}: the secant line is horizontal; try other starting values`);
    const x2 = x1 - (f1 * (x1 - x0)) / (f1 - f0);
    if (!Number.isFinite(x2) || Math.abs(x2) > 1e15) fail('The secant iterates diverged; try starting values closer to the root');
    const f2 = evalF(f, x2);
    rows.push([i, x0, x1, x2, f2]);
    if (Math.abs(x2 - x1) < tol || f2 === 0) return { root: x2, rows };
    [x0, f0, x1, f1] = [x1, f1, x2, f2];
  }
  fail(`Secant method did not converge in ${maxIter} iterations; try other starting values`);
}

/** Fixed-point iteration x = g(x). Rows: [n, xₙ, g(xₙ), |Δ|]. */
export function fixedPoint(g, x0, tol, maxIter) {
  const rows = [];
  let x = x0;
  for (let i = 1; i <= maxIter; i++) {
    const y = g(x);
    if (!Number.isFinite(y) || Math.abs(y) > 1e15) fail(`Iteration diverged at step ${i}: |g′(x)| is probably ≥ 1 near the root; rearrange x = g(x)`);
    rows.push([i, x, y, Math.abs(y - x)]);
    if (Math.abs(y - x) < tol) return { root: y, rows };
    x = y;
  }
  fail(`Fixed-point iteration did not converge in ${maxIter} iterations: need |g′(x)| < 1 near the root; rearrange x = g(x) or change x₀`);
}

// ---------- Linear systems ----------

const EPS = 1e-12;
const scaleOf = (M) => Math.max(1, ...M.flat().map(Math.abs));

/**
 * Gauss elimination (jordan = false) or Gauss–Jordan (jordan = true) on an augmented matrix.
 * Returns { x, stages: [{ label, M }] }.
 */
export function gaussSolve(aug, { jordan = false, pivot = false } = {}) {
  const n = aug.length;
  if (aug[0].length !== n + 1) fail(`Augmented matrix must be n × (n+1): got ${n} × ${aug[0].length}`);
  const M = aug.map((r) => [...r]);
  const tiny = EPS * scaleOf(M);
  const stages = [{ label: 'Start', M: M.map((r) => [...r]) }];
  for (let k = 0; k < n; k++) {
    let p = k;
    if (pivot) { for (let i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i; }
    else while (p < n && Math.abs(M[p][k]) <= tiny) p++;
    if (p === n || Math.abs(M[p][k]) <= tiny) fail('The coefficient matrix is singular: the system has no unique solution');
    const ops = [];
    if (p !== k) { [M[p], M[k]] = [M[k], M[p]]; ops.push(`R${k + 1} ↔ R${p + 1}`); }
    if (jordan) {
      const d = M[k][k];
      M[k] = M[k].map((x) => x / d);
      ops.push(`R${k + 1} ÷ ${fnum(d, 6)}`);
    }
    for (let i = jordan ? 0 : k + 1; i < n; i++) {
      if (i === k || M[i][k] === 0) continue;
      const m = M[i][k] / M[k][k];
      M[i] = M[i].map((x, j) => x - m * M[k][j]);
      M[i][k] = 0;
      ops.push(`R${i + 1} − ${fnum(m, 6)}·R${k + 1}`);
    }
    stages.push({ label: `Step ${k + 1}: ${ops.join(', ') || 'no change'}`, M: M.map((r) => [...r]) });
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  if (!x.every(Number.isFinite)) fail('The solution is too large to compute');
  return { x, stages };
}

/** Solve A x = b with partial pivoting (no steps). */
export const solve = (A, b) => gaussSolve(A.map((r, i) => [...r, b[i]]), { pivot: true }).x;

/** Jacobi (seidel = false) or Gauss–Seidel iteration. Rows: [k, x…, max |Δ|]. */
export function iterate(A, b, { seidel = false, tol = 1e-6, maxIter = 100, x0 } = {}) {
  const n = A.length;
  if (A.some((r, i) => r[i] === 0)) fail('A diagonal coefficient is 0: reorder the equations so every diagonal entry is non-zero');
  let x = x0 ? [...x0] : new Array(n).fill(0);
  const rows = [];
  for (let k = 1; k <= maxIter; k++) {
    const nx = seidel ? x : [...x];
    let diff = 0;
    for (let i = 0; i < n; i++) {
      let s = b[i];
      for (let j = 0; j < n; j++) if (j !== i) s -= A[i][j] * (seidel ? nx[j] : x[j]);
      const v = s / A[i][i];
      diff = Math.max(diff, Math.abs(v - x[i]) || 0);
      nx[i] = v;
    }
    if (!nx.every((v) => Number.isFinite(v) && Math.abs(v) < 1e15)) fail(`The iteration diverged at step ${k}: rearrange the equations to make the matrix diagonally dominant`);
    rows.push([k, ...nx, diff]);
    x = nx;
    if (diff < tol) return { x, rows };
  }
  fail(`Did not converge in ${maxIter} iterations: rearrange the equations to make the matrix diagonally dominant or raise the limit`);
}

export const diagDominant = (A) => A.every((r, i) => Math.abs(r[i]) >= r.reduce((s, x, j) => (j === i ? s : s + Math.abs(x)), 0));

/** Doolittle LU (unit lower L). */
export function doolittle(A) {
  const n = A.length;
  const tiny = EPS * scaleOf(A);
  const L = identityN(n);
  const U = A.map((r) => r.map(() => 0));
  for (let i = 0; i < n; i++) {
    for (let k = i; k < n; k++) U[i][k] = A[i][k] - L[i].slice(0, i).reduce((s, l, j) => s + l * U[j][k], 0);
    if (Math.abs(U[i][i]) <= tiny) fail(`Pivot u${i + 1}${i + 1} is 0: Doolittle LU without row exchanges does not exist for this matrix`);
    for (let k = i + 1; k < n; k++) L[k][i] = (A[k][i] - L[k].slice(0, i).reduce((s, l, j) => s + l * U[j][i], 0)) / U[i][i];
  }
  return { L, U };
}

export function forwardSub(L, b) {
  const y = [];
  for (let i = 0; i < b.length; i++) y[i] = (b[i] - L[i].slice(0, i).reduce((s, l, j) => s + l * y[j], 0)) / L[i][i];
  return y;
}
export function backSub(U, y) {
  const n = y.length;
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (y[i] - U[i].slice(i + 1).reduce((s, u, j) => s + u * x[i + 1 + j], 0)) / U[i][i];
  return x;
}

/** Cholesky A = L·Lᵀ for a symmetric positive-definite matrix. */
export function cholesky(A) {
  const n = A.length;
  const tol = 1e-10 * scaleOf(A);
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (Math.abs(A[i][j] - A[j][i]) > tol) fail('Matrix must be symmetric (aᵢⱼ = aⱼᵢ) for Cholesky decomposition');
  const L = A.map((r) => r.map(() => 0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      const s = L[i].slice(0, j).reduce((acc, l, k) => acc + l * L[j][k], 0);
      if (i === j) {
        const d = A[i][i] - s;
        if (!(d > tol)) fail('Matrix is not positive definite, so it has no Cholesky decomposition');
        L[i][i] = Math.sqrt(d);
      } else L[i][j] = (A[i][j] - s) / L[j][j];
    }
  }
  return L;
}

/** Classical Gram–Schmidt on rows. Returns { Q (orthogonal), E (orthonormal) }. */
export function gramSchmidt(V) {
  const Q = [];
  const E = [];
  const scale = scaleOf(V);
  V.forEach((v, i) => {
    let u = [...v];
    for (const e of E) { const c = dot(v, e); u = u.map((x, j) => x - c * e[j]); }
    const len = norm(u);
    if (len <= 1e-10 * scale) fail(`Vector ${i + 1} is a linear combination of the earlier vectors (vectors are linearly dependent)`);
    Q.push(u);
    E.push(u.map((x) => x / len));
  });
  return { Q, E };
}

/** Power method with max-component scaling. Rows: [k, λ, x]. */
export function powerMethod(A, x0, tol, maxIter) {
  let x = [...x0];
  let lam = 0;
  const rows = [];
  for (let k = 1; k <= maxIter; k++) {
    const y = matVec(A, x);
    const big = y.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
    if (big === 0 || !Number.isFinite(big)) fail('A·x became zero or overflowed: choose a different starting vector');
    const nx = y.map((v) => v / big);
    const dx = Math.max(...nx.map((v, i) => Math.abs(v - x[i])));
    rows.push([k, big, vecStr(nx)]);
    const done = k > 1 && Math.abs(big - lam) <= tol * Math.max(1, Math.abs(big)) && dx <= Math.sqrt(tol);
    lam = big;
    x = nx;
    if (done) return { lambda: lam, x, rows };
  }
  fail(`Power method did not converge in ${maxIter} iterations: the dominant eigenvalue may not be unique (e.g. ±λ or a complex pair)`);
}

/** Matrix exponential by scaling and squaring with a Taylor series. */
export function expm(A) {
  const n = A.length;
  const nrm = Math.max(...A.map((r) => r.reduce((s, x) => s + Math.abs(x), 0)));
  if (nrm > 700) fail('Matrix norm is too large: e^A would overflow');
  const s = nrm > 0.5 ? Math.ceil(Math.log2(nrm / 0.5)) : 0;
  const B = A.map((r) => r.map((x) => x / 2 ** s));
  let term = identityN(n);
  let E = identityN(n);
  for (let k = 1; k <= 20; k++) {
    term = matMulN(term, B).map((r) => r.map((x) => x / k));
    E = E.map((r, i) => r.map((x, j) => x + term[i][j]));
  }
  for (let i = 0; i < s; i++) E = matMulN(E, E);
  if (!E.flat().every(Number.isFinite)) fail('e^A overflowed');
  return E;
}

// ---------- Interpolation and fitting ----------

export function checkDistinct(xs) {
  const s = [...xs].sort((a, b) => a - b);
  for (let i = 1; i < s.length; i++) if (s[i] === s[i - 1]) fail(`x values must be distinct (${fnum(s[i])} repeats)`);
}

/** Divided-difference table: dd[k][i] = f[xᵢ … xᵢ₊ₖ]. */
export function dividedDiff(xs, ys) {
  const dd = [[...ys]];
  for (let k = 1; k < xs.length; k++) dd.push(dd[k - 1].slice(1).map((v, i) => (v - dd[k - 1][i]) / (xs[i + k] - xs[i])));
  return dd;
}

/** Newton-form coefficients → power-basis coefficients (low → high). */
export function newtonToPower(xs, coef) {
  let p = [0];
  for (let k = coef.length - 1; k >= 0; k--) {
    // p = p·(x − xₖ) + coef[k]
    const q = new Array(p.length + 1).fill(0);
    p.forEach((c, i) => { q[i + 1] += c; q[i] -= c * xs[k]; });
    q[0] += coef[k];
    p = q;
  }
  while (p.length > 1 && Math.abs(p[p.length - 1]) < 1e-12) p.pop();
  return p;
}

/** Forward differences: diffs[k][i] = Δᵏyᵢ. */
export function forwardDiffs(ys) {
  const d = [[...ys]];
  for (let k = 1; k < ys.length; k++) d.push(d[k - 1].slice(1).map((v, i) => v - d[k - 1][i]));
  return d;
}

/** Least-squares polynomial of given degree (coefficients low → high). */
export function polyFit(xs, ys, deg) {
  const m = deg + 1;
  const S = (p) => xs.reduce((s, x) => s + x ** p, 0);
  const A = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => S(i + j)));
  const b = Array.from({ length: m }, (_, i) => xs.reduce((s, x, k) => s + ys[k] * x ** i, 0));
  return solve(A, b);
}

export function rSquared(ys, yhat) {
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const tot = ys.reduce((s, y) => s + (y - my) ** 2, 0);
  const res = ys.reduce((s, y, i) => s + (y - yhat[i]) ** 2, 0);
  return tot === 0 ? (res === 0 ? 1 : 0) : 1 - res / tot;
}

// ---------- Quadrature ----------

// Gauss–Legendre nodes and weights on [−1, 1] (positive half; symmetric).
const GL = {
  2: [[0.5773502691896257, 1]],
  3: [[0, 0.8888888888888888], [0.7745966692414834, 0.5555555555555556]],
  4: [[0.3399810435848563, 0.6521451548625461], [0.8611363115940526, 0.3478548451374538]],
  5: [[0, 0.5688888888888889], [0.5384693101056831, 0.4786286704993665], [0.906179845938664, 0.2369268850561891]],
};
export function gaussNodes(n) {
  const out = [];
  for (const [x, w] of GL[n]) { out.push([-x, w]); if (x) out.push([x, w]); }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Romberg table R[i][j]. */
export function romberg(f, a, b, levels) {
  const h0 = b - a;
  const R = [[(h0 / 2) * (f(a) + f(b))]];
  for (let i = 1; i < levels; i++) {
    const h = h0 / 2 ** i;
    let s = 0;
    for (let k = 1; k <= 2 ** (i - 1); k++) s += f(a + (2 * k - 1) * h);
    const row = [R[i - 1][0] / 2 + h * s];
    for (let j = 1; j <= i; j++) row.push(row[j - 1] + (row[j - 1] - R[i - 1][j - 1]) / (4 ** j - 1));
    R.push(row);
  }
  return R;
}

/** Composite Simpson weights for n (even) intervals. */
export const simpsonW = (n) => Array.from({ length: n + 1 }, (_, i) => (i === 0 || i === n ? 1 : i % 2 ? 4 : 2));

// ---------- ODE steppers ----------

/**
 * Integrate y' = F(x, y) (y is an array) from x0 to xn with step h.
 * method: 'euler' | 'heun' | 'rk4'. Returns [{ x, y, k }] (k = stage slopes of the step that produced it).
 */
export function odeSolve(F, x0, y0, h, xn, method) {
  if (!(xn > x0)) fail('Final x must be greater than the initial x₀');
  const n = Math.ceil((xn - x0) / h - 1e-9);
  if (n > 1000) fail(`That needs ${n} steps; use a larger step h (at most 1000 steps)`);
  const add = (y, k, s) => y.map((v, i) => v + s * k[i]);
  const call = (x, y) => {
    const d = F(x, y);
    if (!d.every(Number.isFinite)) fail(`The slope is undefined at x = ${fnum(x)}, y = ${vecStr(y)}`);
    return d;
  };
  const out = [{ x: x0, y: [...y0], k: [] }];
  let x = x0;
  let y = [...y0];
  for (let i = 1; i <= n; i++) {
    const hh = i === n ? xn - x : h;
    let ks;
    if (method === 'euler') {
      ks = [call(x, y)];
      y = add(y, ks[0], hh);
    } else if (method === 'heun') {
      const k1 = call(x, y);
      const k2 = call(x + hh, add(y, k1, hh));
      ks = [k1, k2];
      y = y.map((v, j) => v + (hh / 2) * (k1[j] + k2[j]));
    } else {
      const k1 = call(x, y);
      const k2 = call(x + hh / 2, add(y, k1, hh / 2));
      const k3 = call(x + hh / 2, add(y, k2, hh / 2));
      const k4 = call(x + hh, add(y, k3, hh));
      ks = [k1, k2, k3, k4];
      y = y.map((v, j) => v + (hh / 6) * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
    }
    x = i === n ? xn : x0 + i * h;
    if (!y.every((v) => Number.isFinite(v) && Math.abs(v) < 1e150)) fail(`The solution blew up near x = ${fnum(x)}; try a smaller step`);
    out.push({ x, y: [...y], k: ks.map((k) => k.map((v) => v * hh)) });
  }
  return out;
}

/** Keep at most `max` rows (always keeping the first and last). */
export function thin(rows, max = 200) {
  if (rows.length <= max) return rows;
  const step = Math.ceil((rows.length - 1) / (max - 1));
  return rows.filter((_, i) => i % step === 0 || i === rows.length - 1);
}

// ---------- Real roots grouped by multiplicity ----------

/** Group complex roots [{re, im}] into distinct roots with multiplicities; tiny imaginary parts become real. */
export function groupRoots(roots, tol = 1e-6) {
  const groups = [];
  for (const z of roots) {
    const s = Math.max(1, Math.hypot(z.re, z.im));
    const g = groups.find((q) => Math.hypot(q.re - z.re, q.im - z.im) < tol * s * 10 ** Math.min(q.m, 3));
    if (g) { g.re = (g.re * g.m + z.re) / (g.m + 1); g.im = (g.im * g.m + z.im) / (g.m + 1); g.m++; }
    else groups.push({ re: z.re, im: z.im, m: 1 });
  }
  // A repeated real root can come back as a close complex pair: merge conjugates with tiny imaginary parts.
  // A root of multiplicity m is only reliable to about eps^(1/m), so the dust allowed grows with m.
  const dust = (g) => Math.max(1e-7, 10 * Number.EPSILON ** (1 / g.m)) * Math.max(1, Math.abs(g.re));
  const out = [];
  for (const g of groups) {
    if (Math.abs(g.im) < dust(g)) {
      const same = out.find((q) => q.im === 0 && Math.abs(q.re - g.re) < 1e-5 * Math.max(1, Math.abs(g.re)));
      if (same) { same.re = (same.re * same.m + g.re * g.m) / (same.m + g.m); same.m += g.m; }
      else out.push({ re: g.re, im: 0, m: g.m });
    } else out.push(g);
  }
  return out;
}
