import { fail, parseList } from '../core/kit.js';
import { compile, fnOf, parseExpr, taylor, polynomial } from '../lib/math-expr.js';
import { fnum, polyRoots, polyString, charPoly, sup } from '../lib/math-num.js';
import { normCdf } from '../lib/stats-dist.js';
import {
  fin, sig, parseNumMatrix, vecStr, matMulN, bracket, secant, fixedPoint, gaussSolve, solve, iterate,
  diagDominant, doolittle, forwardSub, backSub, cholesky, gramSchmidt, powerMethod, expm, checkDistinct, dividedDiff,
  newtonToPower, forwardDiffs, polyFit, rSquared, gaussNodes, romberg, simpsonW, odeSolve, thin, groupRoots,
} from '../lib/engmath-num.js';
import { linear2, parseConstraint, lpGraphical, simplex, balance, transport, totalCost, hungarian, parseActivities, cpm, solveGame, checkStochastic, steadyState } from '../lib/engmath-or.js';
import { dft, convolve, circConvolve, partialFractions } from '../lib/engmath-signal.js';
import { countingTable, inclusionExclusion, havelHakimi, parseEdges, graphInfo } from '../lib/engmath-discrete.js';

const N = (id, label, value, o = {}) => ({ id, label, type: 'number', value, ...o });
const I = (id, label, value, o = {}) => ({ id, label, type: 'int', value, ...o });
const T = (id, label, value, o = {}) => ({ id, label, type: 'text', value, required: true, ...o });
const TA = (id, label, value, o = {}) => ({ id, label, type: 'textarea', value, required: true, ...o });
const S = (id, label, options, value) => ({ id, label, type: 'select', options, value: value ?? [options[0]].flat()[0] });
const FX = (value, id = 'f', label = 'f(x)', vars = 'x') => T(id, label, value, { help: `Use ${vars}, + − × ÷ ^, sin, cos, exp, ln, log, sqrt, abs, pi, e` });
const TOL = (v = 1e-6) => N('tol', 'Tolerance', v, { gt: 0, lt: 1 });
const ITER = (v = 50, max = 200) => I('maxIter', 'Maximum iterations', v, { min: 1, max });
const SUB = (i) => String(i).replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]);
const xs = (n) => Array.from({ length: n }, (_, i) => `x${SUB(i + 1)}`);
const yesNo = (b) => (b ? 'Yes' : 'No');
const big = (b) => (b <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(b) : String(b));
const clean = (x, scale = 1) => (Math.abs(x) < 1e-11 * scale ? 0 : x);
const numVec = (v) => v.map((x) => sig(x));

/** Matrix as table rows with a leading label column. */
const matRows = (M, name) => M.map((r, i) => [i === 0 ? name : '', ...numVec(r)]);
const matHead = (n, first = 'Matrix') => [first, ...Array.from({ length: n }, (_, j) => `C${j + 1}`)];

function square(text, label = 'Matrix', max = 6) {
  const A = parseNumMatrix(text, label, max);
  if (A.length !== A[0].length) fail(`${label} must be square (got ${A.length}×${A[0].length})`);
  return A;
}
function augmented(text, max = 6) {
  const M = parseNumMatrix(text, 'Augmented matrix', max + 1);
  const n = M.length;
  if (n < 2 || M[0].length !== n + 1) fail(`Enter n equations with n coefficients and a constant each (n × (n+1), n ≥ 2); got ${n}×${M[0].length}`);
  if (n > max) fail(`At most ${max} equations`);
  return { A: M.map((r) => r.slice(0, n)), b: M.map((r) => r[n]), M };
}
function vector(text, label, n) {
  const v = parseList(text, { label, min: 1 });
  if (n != null && v.length !== n) fail(`${label}: enter exactly ${n} numbers`);
  return v;
}
const f1 = (src, v = 'x') => fnOf(src, v);
function fN(src, vars) {
  const g = compile(src, { vars });
  return (...a) => g(Object.fromEntries(vars.map((v, i) => [v, a[i]])));
}
function xyLists(xt, yt, min = 2, max = 30) {
  const X = parseList(xt, { label: 'x values', min });
  const Y = parseList(yt, { label: 'y values', min });
  if (X.length !== Y.length) fail(`Enter the same number of x and y values (${X.length} vs ${Y.length})`);
  if (X.length > max) fail(`At most ${max} points`);
  return [X, Y];
}

/** First and second partial derivatives of an expression at a point (AD + Richardson for mixed terms). */
function partials(src, vars, pt) {
  const ast = parseExpr(src, vars);
  const scope = (p, skip) => Object.fromEntries(vars.filter((v) => v !== skip).map((v) => [v, p[vars.indexOf(v)]]));
  const tay = (p, i) => taylor(ast, vars[i], p[i], 3, scope(p, vars[i]));
  const f = fin(tay(pt, 0)[0], `f at ${vecStr(pt)}`);
  const g = vars.map((_, i) => fin(tay(pt, i)[1], `∂f/∂${vars[i]}`));
  const H = vars.map(() => vars.map(() => 0));
  vars.forEach((_, i) => { H[i][i] = fin(2 * tay(pt, i)[2], `∂²f/∂${vars[i]}²`); });
  for (let i = 0; i < vars.length; i++) for (let j = i + 1; j < vars.length; j++) {
    const D = (h) => {
      const p1 = [...pt]; p1[j] += h;
      const p2 = [...pt]; p2[j] -= h;
      return (tay(p1, i)[1] - tay(p2, i)[1]) / (2 * h);
    };
    const h = 1e-3 * Math.max(1, Math.abs(pt[j]));
    H[i][j] = H[j][i] = fin((4 * D(h / 2) - D(h)) / 3, `∂²f/∂${vars[i]}∂${vars[j]}`);
  }
  return { f, g, H };
}
const point = (text, n) => vector(text, 'Point', n);

// ---------- Tool factories ----------

function bracketTool(id, name, method, desc, keywords, formula) {
  return {
    id, name, type: 'calc', group: 'Root finding', desc, keywords, formula,
    inputs: [FX('x^3 - x - 1'), N('a', 'Left end a', 1), N('b', 'Right end b', 2), TOL(1e-6), ITER(50)],
    compute({ f, a, b, tol, maxIter }) {
      const F = f1(f);
      const r = bracket(F, a, b, tol, maxIter, method);
      if (!r.converged) fail(`${name} did not converge in ${maxIter} iterations; raise the iteration limit or choose a tighter root bracket`);
      return {
        rows: [
          { label: 'Root', value: sig(r.root, 12) },
          { label: 'f(root)', value: sig(F(r.root)) },
          { label: 'Iterations', value: r.rows.length, fmt: 'int' },
        ],
        table: r.rows.length ? { head: ['n', 'a', 'b', method === 'bisection' ? 'c = (a+b)/2' : 'c', 'f(c)'], rows: r.rows.map((x) => x.map((v, i) => (i ? sig(v) : v))) } : undefined,
      };
    },
  };
}

function odeTool(id, name, method, desc, keywords, formula) {
  const kh = method === 'euler' ? [] : method === 'heun' ? ['k₁ = h·f(xₙ, yₙ)', 'k₂ = h·f(xₙ₊₁, yₙ + k₁)'] : ['k₁', 'k₂', 'k₃', 'k₄'];
  return {
    id, name, type: 'calc', group: 'Differential equations', desc, keywords, formula,
    inputs: [FX('x + y', 'f', 'dy/dx = f(x, y)', 'x, y'), N('x0', 'x₀', 0), N('y0', 'y₀ = y(x₀)', 1), N('h', 'Step size h', 0.1, { gt: 0 }), N('xn', 'Find y at x =', 0.5)],
    compute({ f, x0, y0, h, xn }) {
      const F = fN(f, ['x', 'y']);
      const out = odeSolve((x, y) => [F(x, y[0])], x0, [y0], h, xn, method);
      const last = out[out.length - 1];
      return {
        rows: [{ label: `y(${fnum(xn)})`, value: sig(last.y[0], 12) }, { label: 'Steps', value: out.length - 1, fmt: 'int' }],
        table: { head: ['n', 'xₙ', ...kh, 'yₙ'], rows: thin(out.map((r, i) => [i, sig(r.x), ...kh.map((_, j) => (r.k[j] ? sig(r.k[j][0]) : '')), sig(r.y[0])])) },
      };
    },
  };
}

function iterTool(id, name, seidel, desc, keywords, formula) {
  return {
    id, name, type: 'calc', group: 'Linear systems', desc, keywords, formula,
    inputs: [TA('m', 'Augmented matrix [A | b] (one equation per row)', '20 1 -2 17\n3 20 -1 -18\n2 -3 20 25', { help: 'Row "20 1 -2 17" means 20x + y − 2z = 17' }), TOL(1e-6), ITER(50)],
    compute({ m, tol, maxIter }) {
      const { A, b } = augmented(m, 8);
      const r = iterate(A, b, { seidel, tol, maxIter });
      return {
        rows: [
          ...r.x.map((v, i) => ({ label: xs(A.length)[i], value: sig(v, 10) })),
          { label: 'Iterations', value: r.rows.length, fmt: 'int' },
          { label: 'Diagonally dominant', value: yesNo(diagDominant(A)) },
        ],
        table: { head: ['k', ...xs(A.length), 'max |Δx|'], rows: r.rows.map((x) => x.map((v, i) => (i ? sig(v) : v))) },
      };
    },
  };
}

// ---------- Laplace reference ----------

const LAPLACE = [
  ['1', '1/s', 's > 0'], ['t', '1/s²', 's > 0'], ['tⁿ (n = 0, 1, 2, …)', 'n!/sⁿ⁺¹', 's > 0'], ['tᵃ (a > −1)', 'Γ(a+1)/sᵃ⁺¹', 's > 0'],
  ['√t', '√π / (2 s^(3/2))', 's > 0'], ['1/√t', '√(π/s)', 's > 0'],
  ['eᵃᵗ', '1/(s − a)', 's > a'], ['tⁿ eᵃᵗ', 'n!/(s − a)ⁿ⁺¹', 's > a'],
  ['sin at', 'a/(s² + a²)', 's > 0'], ['cos at', 's/(s² + a²)', 's > 0'],
  ['sinh at', 'a/(s² − a²)', 's > |a|'], ['cosh at', 's/(s² − a²)', 's > |a|'],
  ['eᵃᵗ sin bt', 'b/((s − a)² + b²)', 's > a'], ['eᵃᵗ cos bt', '(s − a)/((s − a)² + b²)', 's > a'],
  ['t sin at', '2as/(s² + a²)²', 's > 0'], ['t cos at', '(s² − a²)/(s² + a²)²', 's > 0'],
  ['sin at − at cos at', '2a³/(s² + a²)²', 's > 0'], ['1 − cos at', 'a²/(s(s² + a²))', 's > 0'],
  ['u(t − a) (unit step)', 'e^(−as)/s', 'a ≥ 0'], ['δ(t) (unit impulse)', '1', 'all s'], ['δ(t − a)', 'e^(−as)', 'a ≥ 0'],
  ['Property: a·f(t) + b·g(t)', 'a·F(s) + b·G(s)', 'Linearity'],
  ['Property: eᵃᵗ f(t)', 'F(s − a)', 'First shifting theorem'],
  ['Property: f(t − a)·u(t − a)', 'e^(−as) F(s)', 'Second shifting theorem'],
  ['Property: f(at)', '(1/a) F(s/a)', 'Change of scale, a > 0'],
  ['Property: f′(t)', 's F(s) − f(0)', 'Transform of a derivative'],
  ['Property: f″(t)', 's² F(s) − s f(0) − f′(0)', 'Second derivative'],
  ['Property: ∫₀ᵗ f(τ) dτ', 'F(s)/s', 'Transform of an integral'],
  ['Property: tⁿ f(t)', '(−1)ⁿ dⁿF/dsⁿ', 'Multiplication by tⁿ'],
  ['Property: f(t)/t', '∫ₛ^∞ F(u) du', 'Division by t'],
  ['Property: (f ∗ g)(t)', 'F(s)·G(s)', 'Convolution theorem'],
  ['Property: f periodic with period T', '∫₀ᵀ e^(−st) f(t) dt / (1 − e^(−sT))', 'Periodic function'],
  ['Property: f(0⁺)', 'lim s→∞ s F(s)', 'Initial value theorem'],
  ['Property: f(∞)', 'lim s→0 s F(s)', 'Final value theorem (if the limit exists)'],
];

// ---------- Tools ----------

export default [
  // Root finding
  bracketTool('bisection-method', 'Bisection method', 'bisection',
    'Find a root of f(x) = 0 in [a, b] by repeated halving, with the full iteration table.',
    ['bisection method', 'interval halving', 'bolzano method', 'root finding', 'numerical methods', 'btech m3', 'gate', 'transcendental equation'],
    'cₙ = (aₙ + bₙ)/2; keep the half where f changes sign. Stops when (b − a)/2 < tolerance. Error after n steps ≤ (b − a)/2ⁿ.'),
  bracketTool('regula-falsi-method', 'Regula falsi (false position) method', 'falsi',
    'Root of f(x) = 0 in [a, b] by the false-position chord method, with the iteration table.',
    ['regula falsi', 'false position method', 'method of false position', 'chord method', 'root finding', 'numerical methods', 'btech'],
    'c = (a·f(b) − b·f(a)) / (f(b) − f(a)); keep the sub-interval where f changes sign. Stops when |f(c)| or the change in c < tolerance.'),
  { id: 'secant-method', name: 'Secant method', type: 'calc', group: 'Root finding',
    desc: 'Root of f(x) = 0 from two starting values using the secant method, with the iteration table.',
    keywords: ['secant method', 'root finding', 'numerical methods', 'derivative free newton', 'btech', 'gate'],
    inputs: [FX('x^3 - 2x - 5'), N('x0', 'x₀', 2), N('x1', 'x₁', 3), TOL(1e-8), ITER(50)],
    compute({ f, x0, x1, tol, maxIter }) {
      if (x0 === x1) fail('x₀ and x₁ must be different');
      const F = f1(f);
      const r = secant(F, x0, x1, tol, maxIter);
      return {
        rows: [{ label: 'Root', value: sig(r.root, 12) }, { label: 'f(root)', value: sig(F(r.root)) }, { label: 'Iterations', value: r.rows.length, fmt: 'int' }],
        table: { head: ['n', 'xₙ₋₁', 'xₙ', 'xₙ₊₁', 'f(xₙ₊₁)'], rows: r.rows.map((x) => x.map((v, i) => (i ? sig(v) : v))) },
      };
    },
    formula: 'xₙ₊₁ = xₙ − f(xₙ)·(xₙ − xₙ₋₁) / (f(xₙ) − f(xₙ₋₁)). Converges with order ≈ 1.618 near a simple root.',
    note: 'Unlike bisection, the secant method can diverge if the starting values are far from the root.' },
  { id: 'fixed-point-iteration', name: 'Fixed-point iteration', type: 'calc', group: 'Root finding',
    desc: 'Solve x = g(x) by successive substitution xₙ₊₁ = g(xₙ), with a convergence check |g′(x)| < 1.',
    keywords: ['fixed point iteration', 'iteration method', 'successive approximation', 'x = g(x)', 'simple iteration', 'numerical methods', 'btech'],
    inputs: [FX('cos(x)', 'g', 'g(x) in x = g(x)'), N('x0', 'Starting value x₀', 1), TOL(1e-8), ITER(100, 500)],
    compute({ g, x0, tol, maxIter }) {
      const G = f1(g);
      const r = fixedPoint(G, x0, tol, maxIter);
      const h = 1e-5 * Math.max(1, Math.abs(r.root));
      const d = (G(r.root + h) - G(r.root - h)) / (2 * h);
      return {
        rows: [{ label: 'Fixed point x*', value: sig(r.root, 12) }, { label: 'Iterations', value: r.rows.length, fmt: 'int' },
          ...(Number.isFinite(d) ? [{ label: '|g′(x*)|', value: sig(Math.abs(d), 6), hint: Math.abs(d) < 1 ? 'less than 1: convergent' : 'not less than 1' }] : [])],
        table: { head: ['n', 'xₙ', 'g(xₙ)', '|xₙ₊₁ − xₙ|'], rows: thin(r.rows).map((x) => x.map((v, i) => (i ? sig(v) : v))) },
      };
    },
    formula: 'xₙ₊₁ = g(xₙ). Converges near x* when |g′(x*)| < 1; the error shrinks by about |g′(x*)| each step.' },

  // Linear systems
  ...[[false, 'gauss-elimination-steps', 'Gauss elimination with steps', 'Solve linear equations by Gaussian elimination, showing each augmented-matrix stage and back substitution.',
    ['gauss elimination', 'gaussian elimination steps', 'augmented matrix', 'upper triangular', 'back substitution', 'linear equations', 'btech m1', 'gate']],
  [true, 'gauss-jordan-method', 'Gauss–Jordan method', 'Solve linear equations by Gauss–Jordan elimination to reduced (identity) form, showing every stage.',
    ['gauss jordan', 'gauss-jordan elimination', 'reduced row echelon', 'rref', 'linear equations', 'btech', 'diagonal form']]].map(([jordan, id, name, desc, keywords]) => ({
    id, name, type: 'calc', group: 'Linear systems', desc, keywords,
    inputs: [TA('m', 'Augmented matrix [A | b] (one equation per row)', '2 1 1 10\n3 2 3 18\n1 4 9 16', { help: 'Row "2 1 1 10" means 2x + y + z = 10' }),
      { id: 'pivot', label: 'Use partial pivoting', type: 'checkbox', value: false }],
    compute({ m, pivot }) {
      const { M } = augmented(m, 6);
      const n = M.length;
      const r = gaussSolve(M, { jordan, pivot });
      return {
        rows: r.x.map((v, i) => ({ label: xs(n)[i], value: sig(clean(v, 1e-3), 12) })),
        table: { head: ['Stage', ...xs(n), 'b'], rows: r.stages.flatMap((s) => s.M.map((row, i) => [i === 0 ? s.label : '', ...numVec(row)])) },
      };
    },
    formula: jordan
      ? 'For each column k: divide row k by the pivot, then subtract multiples of row k from every other row, leaving [I | x].'
      : 'Forward elimination: Rᵢ ← Rᵢ − (aᵢₖ/aₖₖ)·Rₖ for i > k gives an upper-triangular system; then back substitution xᵢ = (bᵢ − Σ aᵢⱼxⱼ)/aᵢᵢ.',
    note: 'Rows are swapped automatically only when a pivot is zero, unless partial pivoting is ticked.',
  })),
  iterTool('gauss-jacobi-iteration', 'Gauss–Jacobi iteration', false,
    'Solve a diagonally dominant linear system by Jacobi iteration, with the table of iterates.',
    ['gauss jacobi', 'jacobi method', 'jacobi iteration', 'iterative method', 'diagonally dominant', 'linear equations', 'btech', 'gate'],
    'xᵢ⁽ᵏ⁺¹⁾ = (bᵢ − Σⱼ≠ᵢ aᵢⱼ xⱼ⁽ᵏ⁾)/aᵢᵢ, starting from 0. Converges when A is strictly diagonally dominant.'),
  iterTool('gauss-seidel-iteration', 'Gauss–Seidel iteration', true,
    'Solve a diagonally dominant linear system by Gauss–Seidel iteration (uses new values at once), with the table.',
    ['gauss seidel', 'seidel method', 'liebmann', 'iterative method', 'diagonally dominant', 'linear equations', 'btech', 'gate'],
    'xᵢ⁽ᵏ⁺¹⁾ = (bᵢ − Σⱼ<ᵢ aᵢⱼ xⱼ⁽ᵏ⁺¹⁾ − Σⱼ>ᵢ aᵢⱼ xⱼ⁽ᵏ⁾)/aᵢᵢ, starting from 0. Usually about twice as fast as Jacobi.'),
  { id: 'lu-decomposition', name: 'LU decomposition (Doolittle)', type: 'calc', group: 'Linear systems',
    desc: 'Factor a square matrix as A = LU (unit lower L) and optionally solve Ax = b by forward and back substitution.',
    keywords: ['lu decomposition', 'lu factorization', 'doolittle', 'triangular factorisation', 'crout', 'linear equations', 'btech'],
    inputs: [TA('a', 'Matrix A', '1 1 1\n4 3 -1\n3 5 3'), T('b', 'Right-hand side b (optional)', '1 6 4', { required: false })],
    compute({ a, b }) {
      const A = square(a, 'Matrix A');
      const n = A.length;
      const { L, U } = doolittle(A);
      const rows = [{ label: 'det A = Π uᵢᵢ', value: sig(fin(U.reduce((s, r, i) => s * r[i], 1), 'det A'), 12) }];
      if (b.trim()) {
        const y = forwardSub(L, vector(b, 'b', n));
        const x = backSub(U, y);
        if (!x.every(Number.isFinite)) fail('The solution is too large to compute');
        rows.unshift(...x.map((v, i) => ({ label: xs(n)[i], value: sig(clean(v), 12) })));
        rows.push({ label: 'y (from Ly = b)', value: vecStr(y) });
      }
      return { rows, table: { head: matHead(n), rows: [...matRows(L, 'L'), ...matRows(U, 'U')] } };
    },
    formula: 'uᵢₖ = aᵢₖ − Σⱼ<ᵢ lᵢⱼuⱼₖ;  lₖᵢ = (aₖᵢ − Σⱼ<ᵢ lₖⱼuⱼᵢ)/uᵢᵢ;  then Ly = b and Ux = y.',
    note: 'Doolittle LU without row exchanges fails when a leading pivot is zero.' },
  { id: 'cholesky-decomposition', name: 'Cholesky decomposition', type: 'calc', group: 'Linear systems',
    desc: 'Factor a symmetric positive-definite matrix as A = L·Lᵀ (Cholesky / square-root method).',
    keywords: ['cholesky', 'cholesky decomposition', 'square root method', 'llt', 'positive definite', 'symmetric matrix', 'btech'],
    inputs: [TA('a', 'Symmetric matrix A', '4 12 -16\n12 37 -43\n-16 -43 98')],
    compute({ a }) {
      const A = square(a, 'Matrix A');
      const L = cholesky(A);
      return {
        rows: [{ label: 'det A = (Π lᵢᵢ)²', value: sig(fin(L.reduce((s, r, i) => s * r[i], 1) ** 2, 'det A'), 12) }, { label: 'Positive definite', value: 'Yes' }],
        table: { head: matHead(A.length), rows: matRows(L, 'L') },
      };
    },
    formula: 'lᵢᵢ = √(aᵢᵢ − Σₖ<ᵢ lᵢₖ²);  lᵢⱼ = (aᵢⱼ − Σₖ<ⱼ lᵢₖlⱼₖ)/lⱼⱼ for i > j.' },
  { id: 'cayley-hamilton-theorem', name: 'Characteristic polynomial and Cayley–Hamilton', type: 'calc', group: 'Matrices and eigenvalues',
    desc: 'Characteristic equation of a square matrix, a check that p(A) = 0, and A⁻¹ found by the Cayley–Hamilton theorem.',
    keywords: ['cayley hamilton theorem', 'characteristic equation', 'characteristic polynomial', 'inverse by cayley hamilton', 'matrix', 'btech m1', 'eigen'],
    inputs: [TA('a', 'Square matrix (2×2 to 5×5)', '1 2\n3 4')],
    compute({ a }) {
      const A = square(a, 'Matrix', 5);
      const n = A.length;
      if (n < 2) fail('Enter at least a 2×2 matrix');
      const sc = Math.max(1, ...A.flat().map(Math.abs)) ** n;
      if (!Number.isFinite(sc) || sc > 1e150) fail('Entries are too large');
      const c = charPoly(A).map((x) => clean(x, sc));
      // p(A) = Σ cₖ A^(n−k) by Horner's rule.
      let P = A.map((r) => r.map(() => 0));
      for (const k of c) P = matMulN(P, A).map((r, i) => r.map((x, j) => x + (i === j ? k : 0)));
      const resid = Math.max(...P.flat().map(Math.abs));
      const rows = [
        { label: 'Characteristic equation', value: `${polyString([...c].reverse(), 'λ')} = 0` },
        { label: 'max |p(A)| entry', value: sig(clean(resid, 1e-3 * sc)), hint: 'should be 0 (Cayley–Hamilton)' },
        { label: 'Trace', value: sig(A.reduce((s, r, i) => s + r[i], 0)) },
        { label: 'Determinant', value: sig((n % 2 ? -1 : 1) * c[n]) },
      ];
      if (c[n] === 0) return { rows, note: 'det A = 0, so A has no inverse.' };
      // A⁻¹ = −(A^(n−1) + c₁A^(n−2) + … + cₙ₋₁I)/cₙ
      let Q = A.map((r) => r.map(() => 0));
      for (const k of c.slice(0, n)) Q = matMulN(Q, A).map((r, i) => r.map((x, j) => x + (i === j ? k : 0)));
      const inv = Q.map((r) => r.map((x) => -x / c[n]));
      if (!inv.flat().every(Number.isFinite)) fail('The inverse is too large to compute');
      return { rows, table: { head: matHead(n), rows: matRows(inv, 'A⁻¹') } };
    },
    formula: 'p(λ) = det(λI − A) = λⁿ + c₁λⁿ⁻¹ + … + cₙ (Faddeev–LeVerrier). Cayley–Hamilton: p(A) = 0, so A⁻¹ = −(Aⁿ⁻¹ + c₁Aⁿ⁻² + … + cₙ₋₁I)/cₙ.' },
  { id: 'gram-schmidt-process', name: 'Gram–Schmidt orthonormalisation', type: 'calc', group: 'Matrices and eigenvalues',
    desc: 'Turn linearly independent vectors into an orthogonal and an orthonormal set by the Gram–Schmidt process.',
    keywords: ['gram schmidt', 'orthonormal basis', 'orthogonalization', 'orthonormalisation', 'qr', 'linear algebra', 'btech'],
    inputs: [TA('v', 'Vectors (one per row)', '3 1\n2 2')],
    compute({ v }) {
      const V = parseNumMatrix(v, 'Vectors', 8);
      if (V.length > V[0].length) fail(`${V.length} vectors in ${V[0].length}-D space are always linearly dependent`);
      const { Q, E } = gramSchmidt(V);
      return {
        rows: E.map((e, i) => ({ label: `e${SUB(i + 1)}`, value: vecStr(e) })),
        table: { head: matHead(V[0].length, 'Set'), rows: [...matRows(Q, 'Orthogonal u'), ...matRows(E, 'Orthonormal e')] },
      };
    },
    formula: 'uₖ = vₖ − Σⱼ<ₖ (vₖ·eⱼ) eⱼ;  eₖ = uₖ/‖uₖ‖.' },
  { id: 'power-method-eigenvalue', name: 'Power method (dominant eigenvalue)', type: 'calc', group: 'Matrices and eigenvalues',
    desc: 'Largest-magnitude eigenvalue and its eigenvector by the power method, with the iteration table.',
    keywords: ['power method', 'dominant eigenvalue', 'largest eigenvalue', 'rayleigh', 'eigenvector', 'iterative eigen', 'btech', 'numerical methods'],
    inputs: [TA('a', 'Square matrix A', '2 -1 0\n-1 2 -1\n0 -1 2'), T('x0', 'Starting vector x₀', '1 0 0'), TOL(1e-8), ITER(100, 200)],
    compute({ a, x0, tol, maxIter }) {
      const A = square(a, 'Matrix A', 8);
      const r = powerMethod(A, vector(x0, 'Starting vector', A.length), tol, maxIter);
      return {
        rows: [{ label: 'Dominant eigenvalue λ', value: sig(r.lambda, 10) }, { label: 'Eigenvector (largest entry 1)', value: vecStr(r.x) }, { label: 'Iterations', value: r.rows.length, fmt: 'int' }],
        table: { head: ['k', 'λ (scale factor)', 'x⁽ᵏ⁾'], rows: thin(r.rows).map(([k, l, x]) => [k, sig(l), x]) },
      };
    },
    formula: 'yₖ = A·xₖ₋₁; λₖ = entry of yₖ with the largest magnitude; xₖ = yₖ/λₖ. Converges at the rate |λ₂/λ₁|.' },
  { id: 'matrix-exponential', name: 'Matrix exponential e^(At)', type: 'calc', group: 'Matrices and eigenvalues',
    desc: 'Matrix exponential e^(At) of a small square matrix (state-transition matrix for x′ = Ax).',
    keywords: ['matrix exponential', 'e^at', 'expm', 'state transition matrix', 'linear ode system', 'control systems', 'btech'],
    inputs: [TA('a', 'Square matrix A', '0 1\n-1 0'), N('t', 't', 1)],
    compute({ a, t }) {
      const A = square(a, 'Matrix A', 6);
      const At = A.map((r) => r.map((x) => x * t));
      if (!At.flat().every(Number.isFinite)) fail('A·t is too large');
      const E = expm(At);
      const tr = At.reduce((s, r, i) => s + r[i], 0);
      return {
        rows: [{ label: 'trace(At)', value: sig(tr) }, { label: 'det e^(At) = e^(trace At)', value: sig(fin(Math.exp(tr), 'e^(trace)')) }],
        table: { head: matHead(A.length), rows: matRows(E.map((r) => r.map((x) => clean(x, 1e-2))), 'e^(At)') },
      };
    },
    formula: 'e^(At) = I + At + (At)²/2! + …, evaluated by scaling and squaring: e^M = (e^(M/2ˢ))^(2ˢ).',
    note: 'For integer powers Aⁿ use the matrix calculator.' },

  // Interpolation and curve fitting
  { id: 'lagrange-interpolation', name: 'Lagrange interpolation', type: 'calc', group: 'Interpolation and curve fitting',
    desc: 'Interpolate y at any x from unequally spaced points using Lagrange’s formula, with the interpolating polynomial.',
    keywords: ['lagrange interpolation', 'lagrange formula', 'unequal intervals', 'interpolating polynomial', 'numerical methods', 'btech', 'gate'],
    inputs: [T('x', 'x values', '5 6 9 11'), T('y', 'y values', '12 13 14 16'), N('xp', 'Interpolate at x =', 10)],
    compute({ x, y, xp }) {
      const [X, Y] = xyLists(x, y, 2, 15);
      checkDistinct(X);
      const L = X.map((xi, i) => X.reduce((p, xj, j) => (j === i ? p : (p * (xp - xj)) / (xi - xj)), 1));
      if (!L.every(Number.isFinite)) fail('Values are too large');
      const val = fin(L.reduce((s, l, i) => s + l * Y[i], 0), 'Result');
      const poly = newtonToPower(X, dividedDiff(X, Y).map((d) => d[0]));
      return {
        rows: [{ label: `y(${fnum(xp)})`, value: sig(val, 12) }, ...(poly.every(Number.isFinite) ? [{ label: 'Interpolating polynomial', value: polyString(poly.map((c) => sig(c, 8))) }] : [])],
        table: { head: ['i', 'xᵢ', 'yᵢ', 'Lᵢ(x)', 'yᵢ·Lᵢ(x)'], rows: X.map((xi, i) => [i, xi, Y[i], sig(L[i]), sig(fin(L[i] * Y[i], 'Term'))]) },
      };
    },
    formula: 'P(x) = Σ yᵢ Lᵢ(x), Lᵢ(x) = Πⱼ≠ᵢ (x − xⱼ)/(xᵢ − xⱼ).' },
  { id: 'newton-forward-backward-interpolation', name: 'Newton forward and backward interpolation', type: 'calc', group: 'Interpolation and curve fitting',
    desc: 'Difference table and Newton’s forward or backward interpolation for equally spaced data.',
    keywords: ['newton forward interpolation', 'newton backward interpolation', 'difference table', 'finite differences', 'gregory newton', 'equal intervals', 'btech', 'delta'],
    inputs: [T('x', 'x values (equally spaced)', '1891 1901 1911 1921 1931'), T('y', 'y values', '46 66 81 93 101'), N('xp', 'Interpolate at x =', 1895),
      S('method', 'Formula', [['auto', 'Automatic (nearest end)'], ['forward', 'Forward (Δ)'], ['backward', 'Backward (∇)']])],
    compute({ x, y, xp, method }) {
      const [X, Y] = xyLists(x, y, 2, 15);
      const h = X[1] - X[0];
      if (h === 0 || X.some((v, i) => Math.abs(v - (X[0] + i * h)) > 1e-9 * Math.max(1, Math.abs(v)))) fail('x values must be equally spaced and in order');
      const n = X.length;
      const D = forwardDiffs(Y);
      const fwd = method === 'forward' || (method === 'auto' && Math.abs(xp - X[0]) <= Math.abs(xp - X[n - 1]));
      const p = (xp - (fwd ? X[0] : X[n - 1])) / h;
      let term = 1;
      let val = 0;
      for (let k = 0; k < n; k++) {
        val += term * (fwd ? D[k][0] : D[k][n - 1 - k]);
        term *= (fwd ? p - k : p + k) / (k + 1);
      }
      fin(val, 'Result');
      if (!D.flat().every(Number.isFinite)) fail('Differences are too large');
      const head = ['x', 'y', ...Array.from({ length: n - 1 }, (_, k) => `Δ${k ? sup(k + 1) : ''}y`)];
      return {
        rows: [{ label: `y(${fnum(xp)})`, value: sig(val, 12) }, { label: 'Formula used', value: fwd ? 'Newton forward' : 'Newton backward' }, { label: fwd ? 'p = (x − x₀)/h' : 'p = (x − xₙ)/h', value: sig(p) }],
        table: { head, rows: X.map((xi, i) => [xi, ...D.map((d) => (d[i] === undefined ? '' : sig(d[i])))]) },
      };
    },
    formula: 'Forward: y = y₀ + pΔy₀ + p(p−1)/2!·Δ²y₀ + …, p = (x − x₀)/h.\nBackward: y = yₙ + p∇yₙ + p(p+1)/2!·∇²yₙ + …, p = (x − xₙ)/h.',
    note: 'The table shows forward differences; the backward differences ∇ᵏyₙ are the last entries of each column.' },
  { id: 'newton-divided-difference', name: 'Newton divided difference interpolation', type: 'calc', group: 'Interpolation and curve fitting',
    desc: 'Divided-difference table and Newton’s interpolating polynomial for unequally spaced points.',
    keywords: ['divided difference', 'newton divided difference', 'unequal intervals', 'interpolation', 'interpolating polynomial', 'btech'],
    inputs: [T('x', 'x values', '5 7 11 13 17'), T('y', 'y values', '150 392 1452 2366 5202'), N('xp', 'Interpolate at x =', 9)],
    compute({ x, y, xp }) {
      const [X, Y] = xyLists(x, y, 2, 15);
      checkDistinct(X);
      const dd = dividedDiff(X, Y);
      if (!dd.flat().every(Number.isFinite)) fail('Differences are too large');
      let val = 0;
      let w = 1;
      dd.forEach((d, k) => { val += d[0] * w; w *= xp - X[k]; });
      fin(val, 'Result');
      const n = X.length;
      const poly = newtonToPower(X, dd.map((d) => d[0]));
      return {
        rows: [{ label: `y(${fnum(xp)})`, value: sig(val, 12) }, ...(poly.every(Number.isFinite) ? [{ label: 'Interpolating polynomial', value: polyString(poly.map((c) => sig(c, 8))) }] : [])],
        table: { head: ['x', 'y', ...Array.from({ length: n - 1 }, (_, k) => `Order ${k + 1}`)], rows: X.map((xi, i) => [xi, ...dd.map((d) => (d[i] === undefined ? '' : sig(d[i])))]) },
      };
    },
    formula: 'f[xᵢ, …, xᵢ₊ₖ] = (f[xᵢ₊₁, …, xᵢ₊ₖ] − f[xᵢ, …, xᵢ₊ₖ₋₁])/(xᵢ₊ₖ − xᵢ);  P(x) = f[x₀] + (x − x₀)f[x₀, x₁] + …' },
  { id: 'least-squares-curve-fit', name: 'Least-squares curve fitting', type: 'calc', group: 'Interpolation and curve fitting',
    desc: 'Fit a straight line, parabola, exponential y = ae^(bx) or power curve y = axᵇ by least squares, with r².',
    keywords: ['curve fitting', 'least squares', 'method of least squares', 'fit parabola', 'exponential fit', 'power fit', 'normal equations', 'btech', 'bsc'],
    inputs: [T('x', 'x values', '0 1 2 3 4'), T('y', 'y values', '1 1.8 3.3 4.5 6.3'),
      S('model', 'Curve', [['line', 'Straight line y = a + bx'], ['parabola', 'Parabola y = a + bx + cx²'], ['exp', 'Exponential y = a·e^(bx)'], ['power', 'Power y = a·xᵇ']])],
    compute({ x, y, model }) {
      const [X, Y] = xyLists(x, y, 2, 200);
      if (model === 'parabola' && new Set(X).size < 3) fail('A parabola needs at least 3 distinct x values');
      if (new Set(X).size < 2) fail('Need at least 2 distinct x values');
      if ((model === 'exp' || model === 'power') && Y.some((v) => v <= 0)) fail('Exponential and power fits need every y > 0');
      if (model === 'power' && X.some((v) => v <= 0)) fail('A power fit needs every x > 0');
      if (X.some((v) => Math.abs(v) > 1e12) || Y.some((v) => Math.abs(v) > 1e100)) fail('Values are too large');
      let pred;
      let rows;
      if (model === 'line' || model === 'parabola') {
        const c = polyFit(X, Y, model === 'line' ? 1 : 2);
        pred = (t) => c.reduce((s, k, i) => s + k * t ** i, 0);
        rows = [{ label: 'Equation', value: `y = ${polyString(c.map((k) => sig(k, 8)))}` }, ...c.map((k, i) => ({ label: 'abc'[i], value: sig(k, 10) }))];
      } else {
        const U = model === 'exp' ? X : X.map(Math.log);
        const [A, b] = polyFit(U, Y.map(Math.log), 1);
        const a = Math.exp(A);
        pred = model === 'exp' ? (t) => a * Math.exp(b * t) : (t) => a * t ** b;
        rows = [{ label: 'Equation', value: model === 'exp' ? `y = ${fnum(a, 8)}·e^(${fnum(b, 8)}x)` : `y = ${fnum(a, 8)}·x^${fnum(b, 8)}` }, { label: 'a', value: sig(fin(a, 'a'), 10) }, { label: 'b', value: sig(b, 10) }];
      }
      const yh = X.map(pred);
      if (!yh.every(Number.isFinite)) fail('The fitted curve overflows for these data');
      return {
        rows: [...rows, { label: 'r² (coefficient of determination)', value: sig(rSquared(Y, yh), 8) }],
        table: { head: ['x', 'y', 'Fitted ŷ', 'Residual y − ŷ'], rows: X.map((t, i) => [t, Y[i], sig(yh[i]), sig(Y[i] - yh[i])]) },
      };
    },
    formula: 'Minimise Σ(y − ŷ)² via the normal equations. Exponential: fit ln y = ln a + bx. Power: fit ln y = ln a + b ln x.',
    note: 'r² is computed on the original y values; for exponential/power fits the least squares is done on ln y.' },
  { id: 'numerical-differentiation', name: 'Numerical differentiation', type: 'calc', group: 'Numerical calculus',
    desc: 'Forward, backward and central difference approximations of f′(x) and f″(x) at a point, compared with the exact value.',
    keywords: ['numerical differentiation', 'finite difference', 'central difference', 'forward difference', 'backward difference', 'derivative approximation', 'btech'],
    inputs: [FX('sin(x)'), N('x', 'At x =', 1), N('h', 'Step h', 0.1, { gt: 0, max: 1e6 })],
    compute({ f, x, h }) {
      const F = f1(f);
      const v = [x - h, x, x + h].map((t) => fin(F(t), `f(${fnum(t)})`));
      const rows = [
        ['Central difference f′(x)', (v[2] - v[0]) / (2 * h)], ['Forward difference f′(x)', (v[2] - v[1]) / h],
        ['Backward difference f′(x)', (v[1] - v[0]) / h], ['Central second difference f″(x)', (v[2] - 2 * v[1] + v[0]) / (h * h)],
      ].map(([label, d]) => ({ label, value: sig(fin(d, label), 10) }));
      let c;
      try { c = taylor(f, 'x', x, 3); } catch { c = null; }
      if (c && c.every(Number.isFinite)) rows.push({ label: 'Exact f′(x)', value: sig(c[1], 12) }, { label: 'Exact f″(x)', value: sig(2 * c[2], 12) });
      return rows;
    },
    formula: 'Forward: (f(x+h) − f(x))/h, error O(h). Backward: (f(x) − f(x−h))/h. Central: (f(x+h) − f(x−h))/(2h), error O(h²). f″ ≈ (f(x+h) − 2f(x) + f(x−h))/h².' },

  // Numerical integration
  { id: 'simpsons-three-eighths-rule', name: 'Simpson’s 3/8 rule', type: 'calc', group: 'Numerical calculus',
    desc: 'Definite integral by Simpson’s three-eighths rule with n sub-intervals (a multiple of 3), with the ordinate table.',
    keywords: ['simpsons 3/8 rule', 'simpson three eighth', 'numerical integration', 'quadrature', 'btech', 'definite integral'],
    inputs: [FX('1/(1+x^2)'), N('a', 'Lower limit a', 0), N('b', 'Upper limit b', 6), I('n', 'Sub-intervals n (multiple of 3)', 6, { min: 3, max: 3000 })],
    compute({ f, a, b, n }) {
      if (n % 3) fail('n must be a multiple of 3');
      if (a === b) fail('Limits must be different');
      const F = f1(f);
      const h = (b - a) / n;
      const ys = Array.from({ length: n + 1 }, (_, i) => fin(F(a + i * h), `f(${fnum(a + i * h)})`));
      const w = ys.map((_, i) => (i === 0 || i === n ? 1 : i % 3 ? 3 : 2));
      const val = fin(((3 * h) / 8) * ys.reduce((s, y, i) => s + w[i] * y, 0), 'Integral');
      return {
        rows: [{ label: 'Integral ≈', value: sig(val, 12) }, { label: 'h', value: sig(h) }],
        table: n <= 60 ? { head: ['i', 'xᵢ', 'yᵢ', 'Weight'], rows: ys.map((y, i) => [i, sig(a + i * h), sig(y), w[i]]) } : undefined,
      };
    },
    formula: '∫ ≈ (3h/8)[y₀ + 3(y₁ + y₂ + y₄ + y₅ + …) + 2(y₃ + y₆ + …) + yₙ], h = (b − a)/n.' },
  { id: 'gaussian-quadrature', name: 'Gaussian quadrature (Gauss–Legendre)', type: 'calc', group: 'Numerical calculus',
    desc: 'Definite integral by 2- to 5-point Gauss–Legendre quadrature, with nodes and weights.',
    keywords: ['gaussian quadrature', 'gauss legendre', 'two point gauss', 'three point gauss', 'numerical integration', 'btech', 'gate'],
    inputs: [FX('exp(x)'), N('a', 'Lower limit a', -1), N('b', 'Upper limit b', 1), S('n', 'Points', ['2', '3', '4', '5'])],
    compute({ f, a, b, n }) {
      if (a === b) fail('Limits must be different');
      const F = f1(f);
      const half = (b - a) / 2;
      const mid = (a + b) / 2;
      const nodes = gaussNodes(+n).map(([t, w]) => { const x = mid + half * t; return [t, w, x, fin(F(x), `f(${fnum(x)})`)]; });
      const val = fin(half * nodes.reduce((s, r) => s + r[1] * r[3], 0), 'Integral');
      return {
        rows: [{ label: 'Integral ≈', value: sig(val, 12) }],
        table: { head: ['Node t (on [−1, 1])', 'Weight w', 'x', 'f(x)'], rows: nodes.map((r) => r.map((v) => sig(v))) },
      };
    },
    formula: '∫ₐᵇ f(x)dx ≈ (b−a)/2 · Σ wᵢ f((a+b)/2 + (b−a)/2 · tᵢ). An n-point rule is exact for polynomials up to degree 2n − 1.' },
  { id: 'romberg-integration', name: 'Romberg integration', type: 'calc', group: 'Numerical calculus',
    desc: 'Definite integral by Romberg’s method (Richardson extrapolation of the trapezoidal rule), with the Romberg table.',
    keywords: ['romberg integration', 'romberg method', 'richardson extrapolation', 'numerical integration', 'btech'],
    inputs: [FX('1/(1+x)'), N('a', 'Lower limit a', 0), N('b', 'Upper limit b', 1), I('levels', 'Levels', 5, { min: 2, max: 12 })],
    compute({ f, a, b, levels }) {
      if (a === b) fail('Limits must be different');
      const F = f1(f);
      const R = romberg((x) => fin(F(x), `f(${fnum(x)})`), a, b, levels);
      if (!R.flat().every(Number.isFinite)) fail('The integral is too large');
      const best = R[levels - 1][levels - 1];
      return {
        rows: [{ label: 'Integral ≈', value: sig(best, 12) }, { label: 'Last improvement', value: sig(Math.abs(best - R[levels - 2][levels - 2]), 4) }],
        table: { head: ['n (intervals)', ...Array.from({ length: levels }, (_, j) => `R(·, ${j})`)], rows: R.map((r, i) => [2 ** i, ...Array.from({ length: levels }, (_, j) => (j < r.length ? sig(r[j]) : ''))]) },
      };
    },
    formula: 'R(i, 0) = trapezoidal rule with 2ⁱ intervals; R(i, j) = R(i, j−1) + (R(i, j−1) − R(i−1, j−1))/(4ʲ − 1).' },
  { id: 'double-integral-simpson', name: 'Double integral (2D Simpson rule)', type: 'calc', group: 'Numerical calculus',
    desc: 'Numerical double integral of f(x, y) over a rectangle using Simpson’s 1/3 rule in both directions.',
    keywords: ['double integral', 'simpson 2d', 'multiple integral', 'numerical double integration', 'btech m2', 'area integral'],
    inputs: [FX('exp(x + y)', 'f', 'f(x, y)', 'x, y'), N('ax', 'x from', 0), N('bx', 'x to', 1), N('ay', 'y from', 0), N('by', 'y to', 1),
      I('nx', 'x intervals (even)', 10, { min: 2, max: 100 }), I('ny', 'y intervals (even)', 10, { min: 2, max: 100 })],
    compute({ f, ax, bx, ay, by, nx, ny }) {
      if (nx % 2 || ny % 2) fail('Interval counts must be even for Simpson’s rule');
      if (ax === bx || ay === by) fail('Limits must be different');
      const F = fN(f, ['x', 'y']);
      const hx = (bx - ax) / nx;
      const hy = (by - ay) / ny;
      const wx = simpsonW(nx);
      const wy = simpsonW(ny);
      let s = 0;
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) s += wx[i] * wy[j] * fin(F(ax + i * hx, ay + j * hy), 'f(x, y)');
      return [{ label: 'Double integral ≈', value: sig(fin((hx * hy * s) / 9, 'Integral'), 12) }, { label: 'Function evaluations', value: (nx + 1) * (ny + 1), fmt: 'int' }];
    },
    formula: '∬ f dA ≈ (hₓhᵧ/9) ΣΣ wᵢwⱼ f(xᵢ, yⱼ), with Simpson weights 1, 4, 2, 4, …, 4, 1 in each direction.' },

  // Differential equations
  odeTool('euler-method', 'Euler method (ODE)', 'euler', 'Solve dy/dx = f(x, y), y(x₀) = y₀ step by step with Euler’s method, with the table.',
    ['euler method', 'euler formula', 'ode numerical', 'initial value problem', 'differential equation', 'btech', 'numerical methods'],
    'yₙ₊₁ = yₙ + h·f(xₙ, yₙ). First-order accurate: global error O(h).'),
  odeTool('modified-euler-method', 'Modified Euler (Heun) method', 'heun', 'Solve dy/dx = f(x, y) with the modified Euler (Heun predictor–corrector) method, with the table.',
    ['modified euler', 'heun method', 'improved euler', 'predictor corrector', 'ode numerical', 'btech', 'rk2'],
    'k₁ = h·f(xₙ, yₙ); k₂ = h·f(xₙ + h, yₙ + k₁); yₙ₊₁ = yₙ + (k₁ + k₂)/2. Global error O(h²).'),
  odeTool('runge-kutta-4', 'Runge–Kutta 4th order (RK4)', 'rk4', 'Solve dy/dx = f(x, y), y(x₀) = y₀ by the classical fourth-order Runge–Kutta method, with k₁…k₄ table.',
    ['runge kutta', 'rk4', 'runge kutta fourth order', 'rk method', 'ode numerical', 'initial value problem', 'btech', 'gate'],
    'k₁ = h f(xₙ, yₙ); k₂ = h f(xₙ + h/2, yₙ + k₁/2); k₃ = h f(xₙ + h/2, yₙ + k₂/2); k₄ = h f(xₙ + h, yₙ + k₃);\nyₙ₊₁ = yₙ + (k₁ + 2k₂ + 2k₃ + k₄)/6. Global error O(h⁴).'),
  { id: 'rk4-system-ode', name: 'RK4 for systems and second-order ODEs', type: 'calc', group: 'Differential equations',
    desc: 'Solve two coupled first-order ODEs (or a second-order ODE written as y′ = z, z′ = F) by the RK4 method.',
    keywords: ['rk4 system', 'simultaneous ode', 'second order ode numerical', 'runge kutta system', 'coupled differential equations', 'btech'],
    inputs: [FX('z', 'f', 'dy/dx = f(x, y, z)', 'x, y, z'), FX('-y', 'g', 'dz/dx = g(x, y, z)', 'x, y, z'), N('x0', 'x₀', 0), N('y0', 'y(x₀)', 0), N('z0', 'z(x₀) (= y′(x₀) for 2nd order)', 1),
      N('h', 'Step size h', 0.1, { gt: 0 }), N('xn', 'Find at x =', 1)],
    compute({ f, g, x0, y0, z0, h, xn }) {
      const F = fN(f, ['x', 'y', 'z']);
      const G = fN(g, ['x', 'y', 'z']);
      const out = odeSolve((x, [y, z]) => [F(x, y, z), G(x, y, z)], x0, [y0, z0], h, xn, 'rk4');
      const last = out[out.length - 1];
      return {
        rows: [{ label: `y(${fnum(xn)})`, value: sig(last.y[0], 12) }, { label: `z(${fnum(xn)})`, value: sig(last.y[1], 12) }, { label: 'Steps', value: out.length - 1, fmt: 'int' }],
        table: { head: ['n', 'x', 'y', 'z'], rows: thin(out.map((r, i) => [i, sig(r.x), sig(r.y[0]), sig(r.y[1])])) },
      };
    },
    formula: 'Apply RK4 to the vector (y, z): kᵢ = h·(f, g) at the RK4 stage points; for y″ = F(x, y, y′) set z = y′, so f = z and g = F.' },
  { id: 'second-order-linear-ode', name: 'Second-order linear ODE (constant coefficients)', type: 'calc', group: 'Differential equations',
    desc: 'Solve a·y″ + b·y′ + c·y = 0: characteristic roots, general solution, and the particular solution for y(x₀), y′(x₀).',
    keywords: ['second order differential equation', 'constant coefficients', 'auxiliary equation', 'characteristic equation', 'complementary function', 'damped oscillation', 'btech m2', 'homogeneous ode'],
    inputs: [N('a', 'a (coefficient of y″)', 1), N('b', 'b (coefficient of y′)', 5), N('c', 'c (coefficient of y)', 6), N('x0', 'x₀', 0), N('y0', 'y(x₀)', 1), N('y1', 'y′(x₀)', 0),
      N('x', 'Evaluate y at x =', 1)],
    compute({ a, b, c, x0, y0, y1, x }) {
      if (a === 0) fail('a must be non-zero for a second-order equation');
      const disc = b * b - 4 * a * c;
      if (!Number.isFinite(disc)) fail('Coefficients are too large');
      const tiny = 1e-12 * Math.max(b * b, Math.abs(4 * a * c));
      let kind;
      let gen;
      let basis; // [φ, φ′] for each basis function
      if (Math.abs(disc) <= tiny) {
        const r = -b / (2 * a);
        kind = `Repeated real root m = ${fnum(r)}`;
        gen = `y = (C₁ + C₂x)·e^(${fnum(r)}x)`;
        basis = [[(t) => Math.exp(r * t), (t) => r * Math.exp(r * t)], [(t) => t * Math.exp(r * t), (t) => (1 + r * t) * Math.exp(r * t)]];
      } else if (disc > 0) {
        const s = Math.sqrt(disc);
        const r1 = (-b + s) / (2 * a);
        const r2 = (-b - s) / (2 * a);
        kind = `Distinct real roots m₁ = ${fnum(r1)}, m₂ = ${fnum(r2)}`;
        gen = `y = C₁e^(${fnum(r1)}x) + C₂e^(${fnum(r2)}x)`;
        basis = [r1, r2].map((r) => [(t) => Math.exp(r * t), (t) => r * Math.exp(r * t)]);
      } else {
        const al = -b / (2 * a);
        const be = Math.sqrt(-disc) / (2 * Math.abs(a));
        kind = `Complex roots m = ${fnum(al)} ± ${fnum(be)}i`;
        gen = `y = e^(${fnum(al)}x)·(C₁ cos ${fnum(be)}x + C₂ sin ${fnum(be)}x)`;
        basis = [[(t) => Math.exp(al * t) * Math.cos(be * t), (t) => Math.exp(al * t) * (al * Math.cos(be * t) - be * Math.sin(be * t))],
          [(t) => Math.exp(al * t) * Math.sin(be * t), (t) => Math.exp(al * t) * (al * Math.sin(be * t) + be * Math.cos(be * t))]];
      }
      const W = [[basis[0][0](x0), basis[1][0](x0)], [basis[0][1](x0), basis[1][1](x0)]];
      if (!W.flat().every(Number.isFinite)) fail('e^(m·x₀) overflows; use a smaller x₀');
      const [C1, C2] = solve(W, [y0, y1]).map((v) => clean(v));
      const yx = fin(C1 * basis[0][0](x) + C2 * basis[1][0](x), `y(${fnum(x)})`);
      return [
        { label: `y(${fnum(x)})`, value: sig(clean(yx, 1e-3 * (Math.abs(y0) + Math.abs(y1))), 12) },
        { label: 'Auxiliary equation', value: `${fnum(a)}m² ${b < 0 ? '−' : '+'} ${fnum(Math.abs(b))}m ${c < 0 ? '−' : '+'} ${fnum(Math.abs(c))} = 0` },
        { label: 'Roots', value: kind },
        { label: 'General solution', value: gen },
        { label: 'C₁', value: sig(C1, 10) }, { label: 'C₂', value: sig(C2, 10) },
        { label: 'Behaviour', value: disc > tiny ? 'Overdamped (no oscillation)' : disc < -tiny ? (b === 0 ? 'Undamped oscillation' : 'Underdamped (decaying/growing oscillation)') : 'Critically damped' },
      ];
    },
    formula: 'Try y = e^(mx): am² + bm + c = 0. Real m₁ ≠ m₂: C₁e^(m₁x) + C₂e^(m₂x); repeated m: (C₁ + C₂x)e^(mx); m = α ± iβ: e^(αx)(C₁ cos βx + C₂ sin βx). C₁, C₂ come from the initial conditions.' },
  { id: 'first-order-linear-ode', name: 'First-order linear ODE dy/dx + Py = Q', type: 'calc', group: 'Differential equations',
    desc: 'Closed-form solution of dy/dx + P·y = Q with constant P and Q and y(x₀) = y₀, using the integrating factor.',
    keywords: ['linear differential equation', 'integrating factor', 'dy/dx + py = q', 'first order ode', 'leibnitz linear equation', 'class 12', 'btech'],
    inputs: [N('P', 'P', 2), N('Q', 'Q', 4), N('x0', 'x₀', 0), N('y0', 'y(x₀)', 0), N('x', 'Evaluate y at x =', 1)],
    compute({ P, Q, x0, y0, x }) {
      if (P === 0) {
        return [{ label: `y(${fnum(x)})`, value: sig(fin(y0 + Q * (x - x0), 'y')) }, { label: 'Solution', value: `y = ${fnum(y0)} + ${fnum(Q)}(x − ${fnum(x0)})` }];
      }
      const ss = Q / P;
      const C = y0 - ss;
      const yx = fin(ss + C * Math.exp(-P * (x - x0)), `y(${fnum(x)})`);
      return [
        { label: `y(${fnum(x)})`, value: sig(yx, 12) },
        { label: 'Integrating factor', value: `e^(${fnum(P)}x)` },
        { label: 'Solution', value: `y = ${fnum(ss)} + ${fnum(C)}·e^(${fnum(-P)}(x − ${fnum(x0)}))` },
        { label: P > 0 ? 'Steady state (x → ∞)' : 'Equilibrium (unstable)', value: sig(ss, 12) },
        ...(P > 0 ? [{ label: 'Time constant 1/P', value: sig(1 / P) }] : []),
      ];
    },
    formula: 'Integrating factor e^(∫P dx) = e^(Px): y·e^(Px) = ∫Q e^(Px) dx + C ⇒ y = Q/P + (y₀ − Q/P)·e^(−P(x − x₀)).' },
  { id: 'linear-recurrence-solver', name: 'Linear recurrence relation solver', type: 'calc', group: 'Discrete mathematics',
    desc: 'Solve aₙ = c₁aₙ₋₁ + c₂aₙ₋₂ + c₃aₙ₋₃ from initial terms: characteristic roots, closed form and a table of terms.',
    keywords: ['recurrence relation', 'linear recurrence', 'characteristic equation', 'homogeneous recurrence', 'fibonacci closed form', 'difference equation', 'discrete math', 'btech', 'gate'],
    inputs: [S('k', 'Order', [['1', '1'], ['2', '2'], ['3', '3']], '2'), N('c1', 'c₁', 1), N('c2', 'c₂', 1), N('c3', 'c₃', 0), T('init', 'Initial terms a₀, a₁, …', '0 1'),
      I('n', 'Terms to list', 15, { min: 1, max: 100 })],
    compute({ k, c1, c2, c3, init, n }) {
      const d = +k;
      const c = [c1, c2, c3].slice(0, d);
      if (c[d - 1] === 0) fail(`c${SUB(d)} must be non-zero for an order-${d} recurrence (otherwise choose a lower order)`);
      if (c.some((v) => Math.abs(v) > 1e12)) fail('Coefficients are too large');
      const a0 = vector(init, 'Initial terms', d);
      const terms = [...a0];
      for (let i = d; i < Math.max(n, d); i++) terms.push(c.reduce((s, ci, j) => s + ci * terms[i - 1 - j], 0));
      const show = terms.slice(0, n);
      if (!show.every(Number.isFinite)) fail('The terms grow too large; list fewer terms');
      const roots = groupRoots(polyRoots([1, ...c.map((v) => -v)]));
      const basis = [];
      const parts = [];
      for (const r of roots) {
        if (r.im < 0) continue;
        for (let p = 0; p < r.m; p++) {
          const np = p ? (p === 1 ? 'n·' : `n${sup(p)}·`) : '';
          if (r.im === 0) { basis.push((t) => t ** p * r.re ** t); parts.push(`${np}(${fnum(r.re, 8)})ⁿ`); }
          else {
            const rho = Math.hypot(r.re, r.im);
            const th = Math.atan2(r.im, r.re);
            basis.push((t) => t ** p * rho ** t * Math.cos(t * th), (t) => t ** p * rho ** t * Math.sin(t * th));
            parts.push(`${np}${fnum(rho, 8)}ⁿ·cos(${fnum(th, 8)}n)`, `${np}${fnum(rho, 8)}ⁿ·sin(${fnum(th, 8)}n)`);
          }
        }
      }
      if (basis.length !== d) fail('Could not separate the characteristic roots reliably');
      const C = solve(Array.from({ length: d }, (_, i) => basis.map((b) => b(i))), a0).map((v) => clean(v));
      const closed = (t) => basis.reduce((s, b, i) => s + C[i] * b(t), 0);
      const form = parts.map((p, i) => [C[i], p]).filter(([v]) => v !== 0).map(([v, p], i) => `${i ? (v < 0 ? ' − ' : ' + ') : v < 0 ? '−' : ''}${fnum(Math.abs(v), 8)}·${p}`).join('') || '0';
      return {
        rows: [
          { label: `a${SUB(n - 1)}`, value: show[n - 1] },
          { label: 'Characteristic equation', value: `${polyString([1, ...c.map((v) => -v)].reverse(), 'r')} = 0` },
          { label: 'Roots', value: roots.filter((r) => r.im >= 0).map((r) => (r.im === 0 ? fnum(r.re, 8) : `${fnum(r.re, 8)} ± ${fnum(r.im, 8)}i`) + (r.m > 1 ? ` (×${r.m})` : '')).join(', ') },
          { label: 'Closed form aₙ =', value: form },
        ],
        table: { head: ['n', 'aₙ (recurrence)', 'aₙ (closed form)'], rows: show.map((v, i) => { const cf = closed(i); return [i, sig(v, 15), Number.isFinite(cf) ? sig(clean(cf, Math.abs(v) + 1), 10) : '']; }) },
      };
    },
    formula: 'Try aₙ = rⁿ: rᵏ − c₁rᵏ⁻¹ − … − cₖ = 0. Distinct roots give Σ Aᵢrᵢⁿ; a root of multiplicity m adds n·rⁿ, …, nᵐ⁻¹rⁿ; complex pairs ρe^(±iθ) give ρⁿ(A cos nθ + B sin nθ). Constants come from the initial terms.' },

  // Transforms and signals
  { id: 'laplace-transform-table', name: 'Laplace transform table', type: 'table', group: 'Transforms and signals',
    desc: 'Common Laplace transform pairs and properties (shifting, derivatives, convolution, initial/final value theorems).',
    keywords: ['laplace transform', 'laplace table', 'inverse laplace', 'transform pairs', 'shifting theorem', 'btech m2', 'gate', 'control systems'],
    head: ['f(t)', 'F(s) = L{f(t)}', 'Condition / name'], rows: LAPLACE },
  { id: 'partial-fraction-decomposition', name: 'Partial fraction decomposition', type: 'calc', group: 'Transforms and signals',
    desc: 'Split N(x)/D(x) into partial fractions (distinct, repeated and complex-pair factors), as used for inverse Laplace transforms.',
    keywords: ['partial fractions', 'partial fraction decomposition', 'resolve into partial fractions', 'inverse laplace', 'class 12 integration', 'rational function', 'btech'],
    inputs: [T('num', 'Numerator N(x)', 'x + 5'), T('den', 'Denominator D(x) (degree ≤ 4)', 'x^2 + x - 2', { help: 'Polynomials in x, e.g. (x-1)^2*(x+2) or x^3 + x' })],
    compute({ num, den }) {
      const nc = polynomial(num, 'x');
      const dc = polynomial(den, 'x');
      if (![...nc, ...dc].every(Number.isFinite)) fail('Coefficients are too large');
      const pf = partialFractions(nc, dc);
      if (!pf.terms.every((t) => [t.A, t.B, t.C, t.r, t.p, t.s].every((v) => v === undefined || Number.isFinite(v)))) fail('Could not compute the decomposition');
      const sc = (v) => fnum(sig(clean(v, 100), 9));
      const pow = (k) => (k > 1 ? sup(k) : '');
      const lin = (r) => (r === 0 ? 'x' : `(x ${r > 0 ? '−' : '+'} ${sc(Math.abs(r))})`);
      const quad = (t) => `(${polyString([sig(t.s, 9), sig(t.p, 9), 1].map((v) => clean(v, 100)))})`;
      const numer = (t) => polyString([sig(clean(t.C, 100), 9), sig(clean(t.B, 100), 9)]);
      const strs = pf.terms.map((t) => (t.kind === 'real' ? `${sc(t.A)}/${lin(t.r)}${pow(t.k)}` : `(${numer(t)})/${quad(t)}${pow(t.k)}`));
      const q = pf.q.some((v) => Math.abs(v) > 1e-12) ? polyString(pf.q.map((v) => sig(clean(v, 100), 9))) : null;
      return {
        rows: [{ label: 'Partial fractions', value: [q, ...strs].filter(Boolean).join(' + ').replace(/\+ −/g, '− ') }, ...(q ? [{ label: 'Polynomial part (improper fraction)', value: q }] : [])],
        table: { head: ['Factor', 'Power', 'Numerator'], rows: pf.terms.map((t) => (t.kind === 'real' ? [lin(t.r), t.k, sig(clean(t.A, 100))] : [quad(t), t.k, numer(t)])) },
      };
    },
    formula: 'Factor D(x) into (x − r)ᵐ and irreducible (x² + px + q)ᵐ; write N/D = Σ Aₖ/(x − r)ᵏ + Σ (Bₖx + Cₖ)/(x² + px + q)ᵏ and match coefficients. If deg N ≥ deg D, divide first.',
    note: 'Roots are found numerically, so coefficients are shown to about 9 significant digits.' },
  { id: 'fourier-series-coefficients', name: 'Fourier series coefficients', type: 'calc', group: 'Transforms and signals',
    desc: 'Numerically compute Fourier coefficients a₀, aₙ, bₙ of f(x) on [−L, L] and the partial sum at a point.',
    keywords: ['fourier series', 'fourier coefficients', 'a0 an bn', 'half range', 'periodic function', 'harmonic analysis', 'btech m2', 'gate'],
    inputs: [FX('x'), N('L', 'Half-period L (interval −L to L)', 3.141592653589793, { gt: 0, max: 1e6 }), I('n', 'Number of harmonics', 5, { min: 1, max: 50 }), N('x', 'Partial sum at x =', 1)],
    compute({ f, L, n, x }) {
      const F = f1(f);
      const M = 2000;
      const h = (2 * L) / M;
      const xsamp = Array.from({ length: M + 1 }, (_, i) => -L + i * h);
      const ys = xsamp.map((t) => fin(F(t), `f(${fnum(t)})`));
      const w = simpsonW(M);
      const integ = (g) => (h / 3 / L) * ys.reduce((s, y, i) => s + w[i] * y * g(xsamp[i]), 0);
      const scale = Math.max(1e-300, ...ys.map(Math.abs));
      const a0 = fin(clean(integ(() => 1), 100 * scale), 'a₀');
      const co = Array.from({ length: n }, (_, k) => {
        const m = ((k + 1) * Math.PI) / L;
        return [k + 1, clean(integ((t) => Math.cos(m * t)), 100 * scale), clean(integ((t) => Math.sin(m * t)), 100 * scale)];
      });
      if (!co.flat().every(Number.isFinite)) fail('Coefficients are too large');
      const ps = a0 / 2 + co.reduce((s, [k, an, bn]) => s + an * Math.cos((k * Math.PI * x) / L) + bn * Math.sin((k * Math.PI * x) / L), 0);
      const fx = F(x);
      return {
        rows: [{ label: 'a₀', value: sig(a0, 8) }, { label: `Partial sum S${SUB(n)}(${fnum(x)})`, value: sig(fin(ps, 'Partial sum'), 8) }, ...(Number.isFinite(fx) ? [{ label: `f(${fnum(x)})`, value: sig(fx, 8) }] : [])],
        table: { head: ['n', 'aₙ', 'bₙ'], rows: co.map(([k, an, bn]) => [k, sig(an, 8), sig(bn, 8)]) },
      };
    },
    formula: 'f(x) ≈ a₀/2 + Σ [aₙ cos(nπx/L) + bₙ sin(nπx/L)];  a₀ = (1/L)∫f dx, aₙ = (1/L)∫f cos(nπx/L) dx, bₙ = (1/L)∫f sin(nπx/L) dx over [−L, L].',
    note: 'Integrals use Simpson’s rule with 2000 sub-intervals; even functions give bₙ = 0 and odd functions give aₙ = 0.' },
  { id: 'dft-calculator', name: 'Discrete Fourier transform (DFT)', type: 'calc', group: 'Transforms and signals',
    desc: 'N-point DFT of a sequence: X[k] real and imaginary parts, magnitude and phase.',
    keywords: ['dft', 'discrete fourier transform', 'fft', 'magnitude spectrum', 'phase spectrum', 'dsp', 'signals and systems', 'btech ece', 'gate'],
    inputs: [T('x', 'Sequence x[n]', '1 2 3 4'), I('N', 'DFT length N (0 = sequence length)', 0, { min: 0, max: 256 })],
    compute({ x, N: L }) {
      const seq = parseList(x, { label: 'Sequence' });
      if (seq.length > 256) fail('At most 256 samples');
      const Nn = L || seq.length;
      if (seq.length > Nn) fail(`N must be at least the sequence length (${seq.length})`);
      const xp = Array.from({ length: Nn }, (_, i) => seq[i] ?? 0);
      if (xp.some((v) => Math.abs(v) > 1e150)) fail('Values are too large');
      const X = dft(xp);
      const sc = Math.max(1, ...xp.map(Math.abs)) * Nn;
      const cl = (v) => sig(clean(v, 1e-3 * sc));
      return {
        rows: [{ label: 'X[0] (sum of samples)', value: cl(X[0].re) }, { label: 'N', value: Nn, fmt: 'int' }, { label: 'Energy Σ|x[n]|²', value: sig(xp.reduce((s, v) => s + v * v, 0)) }],
        table: { head: ['k', 'Re X[k]', 'Im X[k]', '|X[k]|', 'Phase (°)'], rows: X.map((z, k) => {
          const re = cl(z.re);
          const im = cl(z.im);
          return [k, re, im, sig(Math.hypot(re, im)), re === 0 && im === 0 ? 0 : sig((Math.atan2(im, re) * 180) / Math.PI, 8)];
        }) },
      };
    },
    formula: 'X[k] = Σₙ x[n]·e^(−j2πkn/N), k = 0 … N − 1. Parseval: Σ|x[n]|² = (1/N)Σ|X[k]|². Zero-padding to N > length samples the spectrum more finely.' },
  { id: 'convolution-calculator', name: 'Linear and circular convolution', type: 'calc', group: 'Transforms and signals',
    desc: 'Linear convolution y = x ∗ h or N-point circular convolution of two finite sequences.',
    keywords: ['convolution', 'linear convolution', 'circular convolution', 'discrete convolution', 'dsp', 'signals and systems', 'btech ece', 'gate'],
    inputs: [T('x', 'x[n]', '1 2 3'), T('h', 'h[n]', '1 1'), S('mode', 'Type', [['linear', 'Linear'], ['circular', 'Circular']]), I('N', 'Circular length N (0 = longer length)', 0, { min: 0, max: 500 })],
    compute({ x, h, mode, N: L }) {
      const a = parseList(x, { label: 'x[n]' });
      const b = parseList(h, { label: 'h[n]' });
      if (a.length > 500 || b.length > 500) fail('At most 500 samples per sequence');
      let y;
      if (mode === 'linear') y = convolve(a, b);
      else {
        const Nn = L || Math.max(a.length, b.length);
        if (Nn < Math.max(a.length, b.length)) fail(`N must be at least ${Math.max(a.length, b.length)}`);
        y = circConvolve(a, b, Nn);
      }
      if (!y.every(Number.isFinite)) fail('Result is too large');
      return {
        rows: [{ label: 'y[n]', value: y.map((v) => fnum(v)).join(', ') }, { label: 'Length', value: y.length, fmt: 'int' }, { label: 'Σy (= Σx · Σh)', value: sig(fin(y.reduce((s, v) => s + v, 0), 'Sum')) }],
        table: { head: ['n', 'y[n]'], rows: y.map((v, i) => [i, sig(v)]) },
        note: mode === 'circular' && y.length < a.length + b.length - 1 ? `Circular convolution equals linear convolution only when N ≥ ${a.length + b.length - 1}.` : undefined,
      };
    },
    formula: 'Linear: y[n] = Σₖ x[k]·h[n − k], length L + M − 1. Circular: y[n] = Σₖ x[k]·h[(n − k) mod N].' },
  { id: 'z-transform-sequence', name: 'Z-transform of a finite sequence', type: 'calc', group: 'Transforms and signals',
    desc: 'Z-transform X(z) = Σ x[n]z⁻ⁿ of a finite sequence, its region of convergence, and X(z) at a chosen z.',
    keywords: ['z transform', 'z-transform', 'roc', 'region of convergence', 'finite sequence', 'dsp', 'signals and systems', 'btech ece'],
    inputs: [T('x', 'Sequence x[n]', '1 2 3'), I('n0', 'Index of the first sample', 0, { min: -50, max: 50 }), N('z', 'Evaluate at real z =', 2)],
    compute({ x, n0, z }) {
      const seq = parseList(x, { label: 'Sequence' });
      if (seq.length > 100) fail('At most 100 samples');
      const terms = seq.map((v, i) => [v, n0 + i]).filter(([v]) => v !== 0);
      const zpow = (n) => (n === 0 ? '' : n === -1 ? 'z' : `z${sup(-n)}`);
      const str = terms.map(([v, n], i) => {
        const mag = Math.abs(v) === 1 && n !== 0 ? '' : fnum(Math.abs(v));
        return `${i ? (v < 0 ? ' − ' : ' + ') : v < 0 ? '−' : ''}${mag}${zpow(n)}`;
      }).join('') || '0';
      const hasPos = terms.some(([, n]) => n > 0);
      const hasNeg = terms.some(([, n]) => n < 0);
      const roc = hasPos && hasNeg ? 'All z except z = 0 and z = ∞' : hasPos ? 'All z except z = 0' : hasNeg ? 'All z except z = ∞' : 'Entire z-plane';
      const rows = [{ label: 'X(z)', value: str }, { label: 'ROC', value: roc }];
      const v = terms.reduce((s, [cf, n]) => s + cf * z ** -n, 0);
      rows.push({ label: `X(${fnum(z)})`, value: z === 0 && hasPos ? 'Undefined (z = 0 is outside the ROC)' : Number.isFinite(v) ? sig(v, 12) : 'Too large' });
      return { rows, table: { head: ['n', 'x[n]', 'Term'], rows: seq.map((cf, i) => [n0 + i, cf, `${fnum(cf)}·z${sup(-(n0 + i))}`]) } };
    },
    formula: 'X(z) = Σₙ x[n] z⁻ⁿ. A finite causal sequence converges everywhere except z = 0; samples at n < 0 exclude z = ∞.' },

  // Multivariable and vector calculus
  { id: 'partial-derivatives-calculator', name: 'Partial derivatives at a point', type: 'calc', group: 'Multivariable calculus',
    desc: 'First and second partial derivatives (fₓ, f_y, f_z, fₓₓ, fₓᵧ, …) of f(x, y, z) at a point.',
    keywords: ['partial derivative', 'partial differentiation', 'fx fy', 'mixed partial', 'second order partial', 'multivariable calculus', 'btech m1'],
    inputs: [FX('x^2*y + y*z^3', 'f', 'f(x, y, z)', 'x, y, z'), T('p', 'Point (x, y, z)', '2, -1, 1')],
    compute({ f, p }) {
      const V = ['x', 'y', 'z'];
      const { f: fv, g, H } = partials(f, V, point(p, 3));
      return [
        { label: 'f', value: sig(fv, 12) }, ...V.map((v, i) => ({ label: `∂f/∂${v}`, value: sig(g[i], 10) })),
        ...V.map((v, i) => ({ label: `∂²f/∂${v}²`, value: sig(H[i][i], 10) })),
        { label: '∂²f/∂x∂y', value: sig(H[0][1], 8) }, { label: '∂²f/∂y∂z', value: sig(H[1][2], 8) }, { label: '∂²f/∂x∂z', value: sig(H[0][2], 8) },
      ];
    },
    formula: 'First and pure second derivatives use automatic differentiation; mixed partials use a Richardson-extrapolated central difference of the exact first derivatives.',
    note: 'For a function of two variables just leave out z (any z value works).' },
  { id: 'gradient-directional-derivative', name: 'Gradient and directional derivative', type: 'calc', group: 'Multivariable calculus',
    desc: 'Gradient ∇f of f(x, y, z) at a point, its magnitude (maximum rate of increase) and the directional derivative along a vector.',
    keywords: ['gradient', 'grad', 'del operator', 'directional derivative', 'normal vector', 'vector calculus', 'btech m1', 'gate'],
    inputs: [FX('x*y^2 + y*z^3', 'f', 'f(x, y, z)', 'x, y, z'), T('p', 'Point (x, y, z)', '2, -1, 1'), T('d', 'Direction vector', '1, 2, 2')],
    compute({ f, p, d }) {
      const dir = vector(d, 'Direction', 3);
      const len = Math.hypot(...dir);
      if (len === 0 || !Number.isFinite(len)) fail('Direction vector must be non-zero');
      const { g } = partials(f, ['x', 'y', 'z'], point(p, 3));
      const u = dir.map((v) => v / len);
      return [
        { label: 'Directional derivative', value: sig(fin(g.reduce((s, v, i) => s + v * u[i], 0), 'Result'), 10) },
        { label: '∇f', value: vecStr(g) }, { label: '|∇f| (max rate of increase)', value: sig(fin(Math.hypot(...g), '|∇f|'), 10) }, { label: 'Unit direction', value: vecStr(u) },
      ];
    },
    formula: '∇f = (fₓ, f_y, f_z); D_û f = ∇f · û with û = d/|d|. The maximum directional derivative is |∇f|, along ∇f.' },
  { id: 'divergence-curl-calculator', name: 'Divergence and curl of a vector field', type: 'calc', group: 'Multivariable calculus',
    desc: 'Divergence and curl of F = P i + Q j + R k at a point, with solenoidal and irrotational checks.',
    keywords: ['divergence', 'curl', 'div', 'vector field', 'solenoidal', 'irrotational', 'del cross', 'vector calculus', 'btech m1', 'gate'],
    inputs: [FX('x^2*y', 'P', 'P(x, y, z) (i component)', 'x, y, z'), FX('x*z', 'Q', 'Q(x, y, z) (j component)', 'x, y, z'), FX('2*y*z', 'R', 'R(x, y, z) (k component)', 'x, y, z'), T('p', 'Point (x, y, z)', '1, 2, 3')],
    compute({ P, Q, R, p }) {
      const pt = point(p, 3);
      const [gp, gq, gr] = [P, Q, R].map((s) => partials(s, ['x', 'y', 'z'], pt).g);
      const div = gp[0] + gq[1] + gr[2];
      const curl = [gr[1] - gq[2], gp[2] - gr[0], gq[0] - gp[1]];
      if (![div, ...curl].every(Number.isFinite)) fail('Derivatives are too large');
      const sc = 1e-9 * Math.max(1, ...gp.map(Math.abs), ...gq.map(Math.abs), ...gr.map(Math.abs));
      const cz = (v) => (Math.abs(v) <= sc ? 0 : v);
      return [
        { label: 'div F', value: sig(cz(div), 10) }, { label: 'curl F', value: vecStr(curl.map(cz)) },
        { label: '|curl F|', value: sig(cz(Math.hypot(...curl)), 10) },
        { label: 'Solenoidal here (div = 0)', value: yesNo(cz(div) === 0) }, { label: 'Irrotational here (curl = 0)', value: yesNo(curl.every((v) => cz(v) === 0)) },
      ];
    },
    formula: 'div F = ∂P/∂x + ∂Q/∂y + ∂R/∂z;  curl F = (∂R/∂y − ∂Q/∂z, ∂P/∂z − ∂R/∂x, ∂Q/∂x − ∂P/∂y).' },
  { id: 'jacobian-determinant', name: 'Jacobian determinant', type: 'calc', group: 'Multivariable calculus',
    desc: 'Jacobian matrix and determinant ∂(u, v)/∂(x, y) or ∂(u, v, w)/∂(x, y, z) at a point (e.g. polar r, spherical r²sinθ).',
    keywords: ['jacobian', 'jacobian determinant', 'change of variables', 'polar coordinates jacobian', 'spherical jacobian', 'btech m1', 'gate'],
    inputs: [T('vars', 'Variables (2 or 3, comma-separated)', 'r, theta'), FX('r*cos(theta)', 'u', 'u', 'the variables'), FX('r*sin(theta)', 'v', 'v', 'the variables'),
      T('w', 'w (only for 3 variables)', '', { required: false }), T('p', 'Point (values of the variables)', '2, 0.5')],
    compute({ vars, u, v, w, p }) {
      const V = vars.split(/[\s,]+/).filter(Boolean).map((s) => s.toLowerCase());
      if (V.length < 2 || V.length > 3) fail('Enter 2 or 3 variable names, e.g. "x, y" or "r, theta, phi"');
      if (V.some((s) => !/^[a-z]\w{0,9}$/.test(s)) || new Set(V).size !== V.length) fail('Variable names must be distinct words like x, y, r, theta');
      if (V.length === 3 && !w.trim()) fail('Enter w for three variables');
      const fs = [u, v, w].slice(0, V.length);
      const pt = point(p, V.length);
      const J = fs.map((s) => partials(s, V, pt).g);
      const det = J.length === 2 ? J[0][0] * J[1][1] - J[0][1] * J[1][0]
        : J[0][0] * (J[1][1] * J[2][2] - J[1][2] * J[2][1]) - J[0][1] * (J[1][0] * J[2][2] - J[1][2] * J[2][0]) + J[0][2] * (J[1][0] * J[2][1] - J[1][1] * J[2][0]);
      const names = ['u', 'v', 'w'].slice(0, V.length);
      return {
        rows: [{ label: `∂(${names.join(', ')})/∂(${V.join(', ')})`, value: sig(clean(fin(det, 'Jacobian'), 1e-3 * Math.max(1, ...J.flat().map(Math.abs)) ** V.length), 10) }],
        table: { head: ['', ...V.map((s) => `∂/∂${s}`)], rows: J.map((r, i) => [names[i], ...numVec(r)]) },
      };
    },
    formula: 'J = det[∂fᵢ/∂xⱼ]. Polar: ∂(x, y)/∂(r, θ) = r. Spherical: ∂(x, y, z)/∂(r, θ, φ) = r² sin θ.' },
  { id: 'hessian-critical-point', name: 'Maxima, minima and saddle points (Hessian test)', type: 'calc', group: 'Multivariable calculus',
    desc: 'Find a critical point of f(x, y) near a starting point and classify it as maximum, minimum or saddle using the Hessian.',
    keywords: ['maxima minima', 'saddle point', 'hessian', 'second derivative test', 'critical point', 'stationary point', 'rt − s²', 'btech m1', 'lagrange multipliers'],
    inputs: [FX('x^3 + y^3 - 3*x*y', 'f', 'f(x, y)', 'x, y'), T('p', 'Starting point (x, y)', '0.8, 0.9'), { id: 'newton', label: 'Search for the nearest critical point', type: 'checkbox', value: true }],
    compute({ f, p, newton }) {
      let pt = point(p, 2);
      let r = partials(f, ['x', 'y'], pt);
      let it = 0;
      if (newton) {
        for (; it < 50; it++) {
          if (Math.hypot(...r.g) <= 1e-10 * Math.max(1, Math.abs(r.f))) break;
          const [[a, b], [, c]] = r.H;
          const det = a * c - b * b;
          if (Math.abs(det) < 1e-14) fail('The Hessian is singular on the way; try another starting point');
          pt = [pt[0] - (c * r.g[0] - b * r.g[1]) / det, pt[1] - (a * r.g[1] - b * r.g[0]) / det];
          if (!pt.every((v) => Number.isFinite(v) && Math.abs(v) < 1e12)) fail('The search diverged; try another starting point');
          r = partials(f, ['x', 'y'], pt);
        }
        if (it === 50) fail('No critical point found within 50 Newton steps; try another starting point');
      }
      const [[rr, s], [, t]] = r.H;
      const D = rr * t - s * s;
      if (!Number.isFinite(D)) fail('Second derivatives are too large');
      const sc = 1e-7 * Math.max(1, Math.abs(rr), Math.abs(t), Math.abs(s));
      const crit = Math.hypot(...r.g) <= 1e-6 * Math.max(1, Math.abs(r.f));
      const kind = !crit ? 'Not a critical point (∇f ≠ 0)' : Math.abs(D) <= sc * sc ? 'Test inconclusive (D = 0)' : D < 0 ? 'Saddle point' : rr > 0 ? 'Local minimum' : 'Local maximum';
      return [
        { label: 'Classification', value: kind }, { label: 'Point (x, y)', value: vecStr(pt.map((v) => clean(v, 1e3))) }, { label: 'f at the point', value: sig(r.f, 10) },
        { label: '∇f', value: vecStr(r.g.map((v) => clean(v, 1e3))) }, { label: 'r = fₓₓ', value: sig(rr, 8) }, { label: 's = fₓᵧ', value: sig(s, 8) }, { label: 't = fᵧᵧ', value: sig(t, 8) },
        { label: 'D = rt − s²', value: sig(D, 8) }, ...(newton ? [{ label: 'Newton steps', value: it, fmt: 'int' }] : []),
      ];
    },
    formula: 'At a critical point (fₓ = f_y = 0): D = rt − s². D > 0 and r > 0 → minimum; D > 0 and r < 0 → maximum; D < 0 → saddle; D = 0 → inconclusive. The search uses Newton’s method on ∇f = 0.',
    note: 'For constrained extrema use Lagrange multipliers: solve ∇f = λ∇g with g(x, y) = 0.' },
  { id: 'cauchy-riemann-check', name: 'Cauchy–Riemann equations check', type: 'calc', group: 'Multivariable calculus',
    desc: 'Check the Cauchy–Riemann equations uₓ = v_y, u_y = −vₓ for f = u + iv at a point and give f′(z).',
    keywords: ['cauchy riemann', 'analytic function', 'complex analysis', 'harmonic function', 'c-r equations', 'btech m3', 'gate'],
    inputs: [FX('x^2 - y^2', 'u', 'u(x, y)', 'x, y'), FX('2*x*y', 'v', 'v(x, y)', 'x, y'), T('p', 'Point (x, y)', '1, 2')],
    compute({ u, v, p }) {
      const pt = point(p, 2);
      const U = partials(u, ['x', 'y'], pt);
      const [vx, vy] = partials(v, ['x', 'y'], pt).g;
      const [ux, uy] = U.g;
      const tol = 1e-7 * Math.max(1, Math.abs(ux), Math.abs(uy), Math.abs(vx), Math.abs(vy));
      const ok = Math.abs(ux - vy) <= tol && Math.abs(uy + vx) <= tol;
      const lap = U.H[0][0] + U.H[1][1];
      return [
        { label: 'C–R equations satisfied', value: yesNo(ok) },
        { label: 'uₓ', value: sig(ux, 10) }, { label: 'v_y', value: sig(vy, 10) }, { label: 'u_y', value: sig(uy, 10) }, { label: 'vₓ', value: sig(vx, 10) },
        ...(ok ? [{ label: 'f′(z) = uₓ + i vₓ', value: `${fnum(ux, 8)} ${vx < 0 ? '−' : '+'} ${fnum(Math.abs(vx), 8)}i` }] : []),
        { label: 'Laplacian of u (uₓₓ + u_yy)', value: sig(fin(clean(lap, 1e4), 'Laplacian'), 8), hint: 'harmonic if 0' },
      ];
    },
    formula: 'f = u + iv is complex-differentiable at z if uₓ = v_y and u_y = −vₓ (with continuous partials); then f′(z) = uₓ + i vₓ.',
    note: 'Analyticity needs the equations to hold in a neighbourhood, not only at one point.' },

  // Operations research
  { id: 'lp-graphical-method', name: 'Linear programming: graphical method', type: 'calc', group: 'Operations research',
    desc: 'Solve a 2-variable LP by the corner-point method: feasible corner points, objective values and the optimum.',
    keywords: ['linear programming', 'lpp graphical method', 'corner point method', 'feasible region', 'maximize', 'minimize', 'class 12 lpp', 'mba', 'operations research'],
    inputs: [T('obj', 'Objective Z =', '3x + 5y'), S('goal', 'Goal', [['max', 'Maximise'], ['min', 'Minimise']]),
      TA('cons', 'Constraints (one per line)', 'x <= 4\n2y <= 12\n3x + 2y <= 18', { help: 'Use <=, >= or =; e.g. "2x + 3y >= 6"' }),
      { id: 'nonneg', label: 'x ≥ 0, y ≥ 0', type: 'checkbox', value: true }],
    compute({ obj, goal, cons, nonneg }) {
      const o = linear2(obj, 'Objective');
      const lines = cons.split(/\n|;/).map((s) => s.trim()).filter(Boolean);
      if (lines.length > 15) fail('At most 15 constraints');
      const C = lines.map((l, i) => parseConstraint(l, i + 1));
      if (C.some((k) => ![k.a, k.b, k.c].every((v) => Math.abs(v) < 1e100))) fail('Coefficients are too large');
      if (nonneg) C.push({ a: 1, b: 0, op: '>=', c: 0 }, { a: 0, b: 1, op: '>=', c: 0 });
      const r = lpGraphical(o, C, goal);
      const best = r.best;
      return {
        rows: [
          { label: `${goal === 'max' ? 'Maximum' : 'Minimum'} Z`, value: sig(fin(best.z, 'Z'), 12) }, { label: 'At (x, y)', value: vecStr([best.x, best.y]) },
          ...(r.ties.length > 1 ? [{ label: 'Alternative optima', value: `Every point on the segment ${r.ties.map((q) => vecStr([q.x, q.y])).join(' – ')}` }] : []),
        ],
        table: { head: ['Corner point', 'x', 'y', 'Z'], rows: r.corners.map((q, i) => [String.fromCharCode(65 + (i % 26)), sig(q.x), sig(q.y), sig(q.z)]) },
        note: r.unboundedRegion ? 'The feasible region is unbounded, but the optimum is still attained at a corner.' : undefined,
      };
    },
    formula: 'The optimum of a linear objective over a convex polygon lies at a corner point. Corners = feasible intersections of pairs of constraint lines.' },
  { id: 'simplex-method', name: 'Simplex method (maximisation)', type: 'calc', group: 'Operations research',
    desc: 'Solve a maximisation LP with ≤ constraints by the simplex method, showing every tableau.',
    keywords: ['simplex method', 'simplex tableau', 'linear programming', 'lpp', 'slack variables', 'operations research', 'mba', 'btech', 'pivot'],
    inputs: [T('c', 'Objective coefficients (maximise)', '3 5'), TA('a', 'Constraints: coefficients then RHS (≤)', '1 0 4\n0 2 12\n3 2 18', { help: 'Row "3 2 18" means 3x₁ + 2x₂ ≤ 18' })],
    compute({ c, a }) {
      const cv = parseList(c, { label: 'Objective' });
      if (cv.length > 8) fail('At most 8 decision variables');
      const M = parseNumMatrix(a, 'Constraints', 9);
      const n = cv.length;
      if (M[0].length !== n + 1) fail(`Each constraint needs ${n} coefficients and a RHS (${n + 1} numbers)`);
      if ([...cv, ...M.flat()].some((v) => Math.abs(v) > 1e100)) fail('Coefficients are too large');
      const r = simplex(cv, M.map((row) => row.slice(0, n)), M.map((row) => row[n]));
      const m = M.length;
      const names = [...xs(n), ...Array.from({ length: m }, (_, i) => `s${SUB(i + 1)}`)];
      const rows = r.snaps.flatMap((s) => [
        ...s.T.map((row, i) => [i === 0 ? `Tableau ${s.it}` : '', names[s.basis[i]], ...numVec(row.map((v) => clean(v)))]),
        ['', 'Z', ...numVec(s.z.map((v) => clean(v)))],
        ...(s.enter >= 0 && s.leave >= 0 ? [['', `Enter ${names[s.enter]}, leave ${names[s.basis[s.leave]]}`, ...new Array(n + m + 1).fill('')]] : []),
      ]);
      return {
        rows: [{ label: 'Maximum Z', value: sig(r.z, 12) }, ...r.x.map((v, i) => ({ label: xs(n)[i], value: sig(clean(v), 12) })),
          { label: 'Shadow prices (duals)', value: vecStr(r.dual.map((v) => clean(v))) }],
        table: { head: ['Step', 'Basis', ...names, 'RHS'], rows },
      };
    },
    formula: 'Add slacks; entering variable = most negative entry in the Z row; leaving variable by the minimum ratio RHS / pivot column (> 0); pivot and repeat until no negative Z entries.' },
  { id: 'transportation-problem', name: 'Transportation problem (NWC, LCM, VAM)', type: 'calc', group: 'Operations research',
    desc: 'Initial basic feasible solution by North-West corner, least-cost or Vogel’s approximation method, with total cost.',
    keywords: ['transportation problem', 'vogel approximation method', 'vam', 'north west corner', 'least cost method', 'matrix minima', 'operations research', 'mba', 'bcom'],
    inputs: [TA('cost', 'Cost matrix (rows = sources)', '19 30 50 10\n70 30 40 60\n40 8 70 20'), T('supply', 'Supply', '7 9 18'), T('demand', 'Demand', '5 8 7 14'),
      S('method', 'Method', [['vam', 'Vogel’s approximation (VAM)'], ['lcm', 'Least cost (matrix minima)'], ['nwc', 'North-West corner']])],
    compute({ cost, supply, demand, method }) {
      const C0 = parseNumMatrix(cost, 'Cost matrix', 10);
      const sup0 = parseList(supply, { label: 'Supply' });
      const dem0 = parseList(demand, { label: 'Demand' });
      if (sup0.length !== C0.length) fail(`Enter ${C0.length} supply values (one per row)`);
      if (dem0.length !== C0[0].length) fail(`Enter ${C0[0].length} demand values (one per column)`);
      if ([...sup0, ...dem0].some((v) => v < 0)) fail('Supply and demand cannot be negative');
      if ([...sup0, ...dem0, ...C0.flat()].some((v) => Math.abs(v) > 1e12)) fail('Values are too large');
      const bal = balance(C0, sup0, dem0);
      if (bal.S === 0 || bal.D === 0) fail('Total supply and demand must be positive');
      const sol = Object.fromEntries(['nwc', 'lcm', 'vam'].map((k) => { const X = transport(bal.C, bal.s, bal.d, k); return [k, { X, z: totalCost(bal.C, X) }]; }));
      const { X, z } = sol[method];
      const m = bal.C.length;
      const n = bal.C[0].length;
      const occupied = X.flat().filter((v) => v > 0).length;
      const rowName = (i) => (bal.dummy === 'row' && i === m - 1 ? 'Dummy' : `S${i + 1}`);
      return {
        rows: [
          { label: 'Total transportation cost', value: sig(z, 12) },
          { label: 'Balanced', value: bal.dummy ? `No: added a dummy ${bal.dummy} of ${fnum(Math.abs(bal.S - bal.D))} (supply ${fnum(bal.S)}, demand ${fnum(bal.D)})` : `Yes (total ${fnum(bal.S)})` },
          { label: 'Occupied cells', value: `${occupied} (m + n − 1 = ${m + n - 1}${occupied < m + n - 1 ? ', degenerate' : ''})` },
          { label: 'NWC cost', value: sig(sol.nwc.z) }, { label: 'LCM cost', value: sig(sol.lcm.z) }, { label: 'VAM cost', value: sig(sol.vam.z) },
        ],
        table: { head: ['From \\ To', ...Array.from({ length: n }, (_, j) => (bal.dummy === 'column' && j === n - 1 ? 'Dummy' : `D${j + 1}`)), 'Supply'],
          rows: [...X.map((r, i) => [rowName(i), ...r.map((v, j) => (v > 0 ? `${fnum(v)} @ ${fnum(bal.C[i][j])}` : '')), bal.s[i]]), ['Demand', ...bal.d, Math.max(bal.S, bal.D)]] },
      };
    },
    formula: 'NWC: fill from the top-left corner. LCM: fill the cheapest open cell first. VAM: penalty = difference of the two lowest costs in each row/column; fill the cheapest cell of the line with the largest penalty. Cost = Σ cᵢⱼxᵢⱼ.',
    note: 'These are initial feasible solutions; VAM is usually closest to optimal. Use MODI / stepping-stone to test optimality.' },
  { id: 'hungarian-assignment', name: 'Assignment problem (Hungarian method)', type: 'calc', group: 'Operations research',
    desc: 'Optimal one-to-one assignment of workers to jobs (minimise cost or maximise profit) by the Hungarian method.',
    keywords: ['assignment problem', 'hungarian method', 'kuhn munkres', 'job assignment', 'operations research', 'mba', 'btech', 'minimise cost'],
    inputs: [TA('m', 'Cost matrix (rows = workers, columns = jobs)', '9 2 7 8\n6 4 3 7\n5 8 1 8\n7 6 9 4'), S('goal', 'Goal', [['min', 'Minimise cost'], ['max', 'Maximise profit']])],
    compute({ m, goal }) {
      const C = parseNumMatrix(m, 'Matrix', 12);
      if (C.flat().some((v) => Math.abs(v) > 1e12)) fail('Values are too large');
      const r = C.length;
      const c = C[0].length;
      const n = Math.max(r, c);
      const mx = Math.max(...C.flat());
      const sq = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i < r && j < c ? (goal === 'max' ? mx - C[i][j] : C[i][j]) : 0)));
      const pairs = hungarian(sq).map((j, i) => [i, j]).filter(([i, j]) => i < r && j < c);
      const total = pairs.reduce((s, [i, j]) => s + C[i][j], 0);
      return {
        rows: [{ label: goal === 'max' ? 'Maximum total profit' : 'Minimum total cost', value: sig(total, 12) },
          { label: 'Assignment', value: pairs.map(([i, j]) => `W${i + 1}→J${j + 1}`).join(', ') },
          ...(r !== c ? [{ label: 'Unbalanced', value: `Added ${Math.abs(r - c)} dummy ${r < c ? 'worker(s)' : 'job(s)'} with zero ${goal === 'max' ? 'profit' : 'cost'}` }] : [])],
        table: { head: ['Worker', 'Job', goal === 'max' ? 'Profit' : 'Cost'], rows: pairs.map(([i, j]) => [`W${i + 1}`, `J${j + 1}`, C[i][j]]) },
      };
    },
    formula: 'Subtract row minima, then column minima; cover zeros with the fewest lines; if fewer than n lines, subtract the smallest uncovered value from uncovered cells and add it at intersections; repeat, then pick independent zeros. Maximisation uses (max − cᵢⱼ).' },
  { id: 'cpm-critical-path', name: 'CPM critical path', type: 'calc', group: 'Operations research',
    desc: 'Critical path, project duration, earliest/latest start and finish, total and free float from activities and predecessors.',
    keywords: ['cpm', 'critical path method', 'network analysis', 'float', 'slack', 'project scheduling', 'es ef ls lf', 'operations research', 'mba', 'civil engineering'],
    inputs: [TA('acts', 'Activities: name duration predecessors', 'A 3 -\nB 4 -\nC 2 A\nD 5 B\nE 1 C\nF 2 C\nG 3 D,E\nH 2 F,G', { help: 'Use "-" for no predecessors; separate several with commas' })],
    compute({ acts }) {
      const r = cpm(parseActivities(acts).map((a) => ({ name: a.name, d: a.vals[0], preds: a.preds })));
      return {
        rows: [{ label: 'Project duration', value: sig(r.T, 12) }, { label: 'Critical path', value: r.paths.map((p) => p.join(' → ')).join('; ') || 'None found' },
          { label: 'Critical activities', value: r.rows.filter((a) => a.critical).map((a) => a.name).join(', ') }],
        table: { head: ['Activity', 'Duration', 'ES', 'EF', 'LS', 'LF', 'Total float', 'Free float', 'Critical'],
          rows: r.rows.map((a) => [a.name, a.d, sig(a.es), sig(a.ef), sig(a.ls), sig(a.lf), sig(a.tf), sig(a.ff), yesNo(a.critical)]) },
      };
    },
    formula: 'Forward pass: ES = max EF of predecessors, EF = ES + d. Backward pass: LF = min LS of successors, LS = LF − d. Total float = LS − ES; free float = min ES(successors) − EF. Critical activities have zero total float.' },
  { id: 'pert-calculator', name: 'PERT project analysis', type: 'calc', group: 'Operations research',
    desc: 'PERT expected times and variances from optimistic, most likely and pessimistic estimates, and the probability of finishing by a target.',
    keywords: ['pert', 'program evaluation review technique', 'three time estimate', 'expected time', 'project completion probability', 'beta distribution', 'operations research', 'mba'],
    inputs: [TA('acts', 'Activities: name a m b predecessors', 'A 2 4 6 -\nB 1 3 11 A\nC 3 4 5 -\nD 2 3 4 C', { help: 'a = optimistic, m = most likely, b = pessimistic' }), N('target', 'Target completion time', 10, { min: 0 })],
    compute({ acts, target }) {
      const list = parseActivities(acts, true).map((a) => {
        const [o, m, p] = a.vals;
        return { name: a.name, d: (o + 4 * m + p) / 6, v: ((p - o) / 6) ** 2, preds: a.preds, vals: a.vals };
      });
      const r = cpm(list);
      const varOf = Object.fromEntries(list.map((a) => [a.name, a.v]));
      const pv = r.paths.map((p) => p.reduce((s, k) => s + varOf[k], 0));
      const variance = pv.length ? Math.max(...pv) : 0;
      const sd = Math.sqrt(variance);
      const z = sd > 0 ? (target - r.T) / sd : null;
      const prob = z === null ? (target >= r.T ? 1 : 0) : normCdf(z);
      return {
        rows: [{ label: `P(finish by ${fnum(target)})`, value: sig(prob * 100, 6), fmt: 'pct' }, { label: 'Expected project time Tₑ', value: sig(r.T, 10) },
          { label: 'Critical path', value: r.paths.map((p) => p.join(' → ')).join('; ') || 'None found' }, { label: 'Variance σ²', value: sig(variance, 8) }, { label: 'Standard deviation σ', value: sig(sd, 8) },
          ...(z === null ? [] : [{ label: 'z = (T − Tₑ)/σ', value: sig(z, 6) }])],
        table: { head: ['Activity', 'a', 'm', 'b', 'tₑ', 'σ²', 'ES', 'LF', 'Float', 'Critical'],
          rows: r.rows.map((a) => [a.name, ...a.vals, sig(a.d, 6), sig(varOf[a.name], 6), sig(a.es), sig(a.lf), sig(a.tf), yesNo(a.critical)]) },
      };
    },
    formula: 'tₑ = (a + 4m + b)/6, σ² = ((b − a)/6)². Tₑ = longest path of tₑ; σ² = sum of variances on the critical path; P(T ≤ target) = Φ((target − Tₑ)/σ).',
    note: 'With several critical paths the one with the largest variance is used.' },
  { id: 'game-theory-solver', name: 'Game theory: saddle point and mixed strategy', type: 'calc', group: 'Operations research',
    desc: 'Solve a two-person zero-sum game: saddle point (pure strategy) or optimal mixed strategies and the value of the game.',
    keywords: ['game theory', 'saddle point', 'mixed strategy', 'zero sum game', 'maximin minimax', 'value of the game', 'payoff matrix', 'operations research', 'mba'],
    inputs: [TA('m', 'Payoff matrix (to row player A)', '3 -1\n-2 4')],
    compute({ m }) {
      const A = parseNumMatrix(m, 'Payoff matrix', 8);
      if (A.flat().some((v) => Math.abs(v) > 1e12)) fail('Payoffs are too large');
      const r = solveGame(A);
      const vec = (v) => vecStr(v.map((x) => clean(x, 100)));
      return {
        rows: [{ label: 'Value of the game', value: sig(clean(r.value, 100), 10) }, { label: 'Saddle point', value: r.saddle ? `Yes, at (A${r.cell[0] + 1}, B${r.cell[1] + 1})` : 'No (mixed strategies)' },
          { label: 'Player A strategy p', value: vec(r.p) }, { label: 'Player B strategy q', value: vec(r.q) }, { label: 'Maximin (lower value)', value: r.maximin }, { label: 'Minimax (upper value)', value: r.minimax }],
        table: { head: ['', ...A[0].map((_, j) => `B${j + 1}`), 'Row min'], rows: [...A.map((row, i) => [`A${i + 1}`, ...row, Math.min(...row)]), ['Column max', ...A[0].map((_, j) => Math.max(...A.map((row) => row[j]))), '']] },
      };
    },
    formula: 'Saddle point when max(row minima) = min(column maxima). Otherwise solve the equivalent LP; for 2×2: p = (d − c)/(a + d − b − c), v = (ad − bc)/(a + d − b − c).' },
  { id: 'markov-chain-calculator', name: 'Markov chain steady state and n-step', type: 'calc', group: 'Operations research',
    desc: 'Steady-state (stationary) distribution and the n-step state distribution of a Markov chain from its transition matrix.',
    keywords: ['markov chain', 'transition matrix', 'steady state', 'stationary distribution', 'n step transition', 'brand switching', 'operations research', 'probability'],
    inputs: [TA('P', 'Transition matrix P (rows sum to 1)', '0.9 0.1\n0.5 0.5'), T('x0', 'Initial distribution', '1 0'), I('n', 'Steps n', 2, { min: 0, max: 1000 })],
    compute({ P, x0, n }) {
      const M = parseNumMatrix(P, 'Transition matrix', 10);
      checkStochastic(M);
      const k = M.length;
      let x = vector(x0, 'Initial distribution', k);
      if (x.some((v) => v < 0) || Math.abs(x.reduce((a, b) => a + b, 0) - 1) > 1e-6) fail('Initial distribution must be non-negative and sum to 1');
      for (let i = 0; i < n; i++) x = M[0].map((_, j) => x.reduce((s, v, r) => s + v * M[r][j], 0));
      const pi = steadyState(M);
      return {
        rows: [{ label: `Distribution after ${n} step${n === 1 ? '' : 's'}`, value: vecStr(x) },
          { label: 'Steady state π', value: pi ? vecStr(pi) : 'Not unique (chain is reducible)' }],
        table: { head: ['State', `After ${n} steps`, 'Steady state'], rows: x.map((v, i) => [i + 1, sig(v), pi ? sig(pi[i]) : '']) },
      };
    },
    formula: 'xₙ = x₀·Pⁿ. Steady state π solves π·P = π with Σπᵢ = 1.' },

  // Discrete math
  { id: 'catalan-stirling-bell-derangement', name: 'Catalan, Stirling, Bell and derangement numbers', type: 'calc', group: 'Discrete mathematics',
    desc: 'Catalan number Cₙ, Stirling number of the second kind S(n, k), Bell number Bₙ and derangements !n, with a table from 0 to n.',
    keywords: ['catalan number', 'stirling number second kind', 'bell number', 'derangement', 'subfactorial', 'set partitions', 'combinatorics', 'discrete math', 'gate' , 'Catalan number and binary-tree count', 'cs catalan number', 'binary search trees count', 'unique bst', 'parentheses combinations', 'computer science', 'cse', 'btech', 'gate cs'],
    inputs: [I('n', 'n', 10, { min: 0, max: 200 }), I('k', 'k (for S(n, k))', 3, { min: 0, max: 200 })],
    compute({ n, k }) {
      const t = countingTable(n, k);
      const [, c, s, b, d] = t[n];
      return {
        rows: [{ label: `Catalan C${SUB(n)}`, value: big(c) }, { label: `Stirling S(${n}, ${k})`, value: big(s) }, { label: `Bell B${SUB(n)}`, value: big(b) }, { label: `Derangements !${n}`, value: big(d) }],
        table: { head: ['n', 'Catalan Cₙ', `S(n, ${k})`, 'Bell Bₙ', 'Derangements !n'], rows: t.map((r) => r.map((v) => (typeof v === 'bigint' ? String(v) : v))) },
      };
    },
    formula: 'Cₙ = C(2n, n)/(n + 1); S(n, k) = k·S(n−1, k) + S(n−1, k−1); Bₙ = Σₖ S(n, k) (Bell triangle); !n = (n − 1)(!(n−1) + !(n−2)) ≈ n!/e.',
    note: 'Catalan Cₙ also counts unique binary search tree shapes with n keys and balanced-parentheses strings with n pairs. The table uses exact integer arithmetic; n is capped at 200 to keep the O(n²) table practical.' },
  { id: 'inclusion-exclusion-counting', name: 'Inclusion–exclusion counting (divisibility)', type: 'calc', group: 'Discrete mathematics',
    desc: 'How many integers from 1 to N are divisible by at least one (or none) of the given numbers, by inclusion–exclusion.',
    keywords: ['inclusion exclusion', 'principle of inclusion exclusion', 'divisible by 2 3 or 5', 'counting', 'sieve', 'discrete math', 'combinatorics', 'class 11'],
    inputs: [I('N', 'N', 1000, { min: 1, max: 1e15 }), T('d', 'Divisors', '2 3 5')],
    compute({ N: n, d }) {
      const ds = parseList(d, { label: 'Divisors' });
      if (ds.length > 12) fail('At most 12 divisors');
      if (ds.some((v) => !Number.isInteger(v) || v < 1 || v > 1e15)) fail('Divisors must be whole numbers from 1 to 10¹⁵');
      if (new Set(ds).size !== ds.length) fail('Divisors must be distinct');
      const r = inclusionExclusion(BigInt(n), ds.map(BigInt));
      return {
        rows: [{ label: 'Divisible by at least one', value: big(r.any) }, { label: 'Divisible by none', value: big(BigInt(n) - r.any) }],
        table: { head: ['Subset size k', 'Σ ⌊N / lcm⌋', 'Sign'], rows: r.level.slice(1).map((v, i) => [i + 1, String(v), i % 2 ? '−' : '+']) },
      };
    },
    formula: '|A₁ ∪ … ∪ Aₖ| = Σ|Aᵢ| − Σ|Aᵢ ∩ Aⱼ| + …, with |Aᵢ ∩ Aⱼ ∩ …| = ⌊N / lcm(dᵢ, dⱼ, …)⌋.' },
  { id: 'havel-hakimi-degree-sequence', name: 'Havel–Hakimi degree sequence test', type: 'calc', group: 'Discrete mathematics',
    desc: 'Check whether a degree sequence is graphical (a simple graph exists) using the Havel–Hakimi algorithm, with steps.',
    keywords: ['havel hakimi', 'degree sequence', 'graphical sequence', 'simple graph', 'graph theory', 'discrete math', 'gate'],
    inputs: [T('d', 'Degree sequence', '4 3 3 2 2')],
    compute({ d }) {
      const deg = parseList(d, { label: 'Degrees' });
      if (deg.length > 200) fail('At most 200 degrees');
      if (deg.some((v) => !Number.isInteger(v) || v < 0 || v > 1e6)) fail('Degrees must be whole numbers ≥ 0');
      const r = havelHakimi(deg);
      return {
        rows: [{ label: 'Graphical', value: r.graphical ? 'Yes: a simple graph with these degrees exists' : `No: ${r.reason}` },
          { label: 'Vertices', value: deg.length, fmt: 'int' }, { label: 'Edges (sum/2)', value: deg.reduce((a, b) => a + b, 0) / 2 }],
        table: r.steps.length ? { head: ['Sequence', 'Action'], rows: r.steps } : undefined,
      };
    },
    formula: 'Sort descending, remove the largest degree d and subtract 1 from the next d degrees; repeat. The sequence is graphical iff this ends with all zeros.' },
  { id: 'graph-degree-euler', name: 'Graph degrees and Euler path checker', type: 'calc', group: 'Discrete mathematics',
    desc: 'From an edge list: vertex degrees, handshake check, connectivity, and whether an Euler path or circuit exists.',
    keywords: ['graph theory', 'degree of vertex', 'handshake lemma', 'euler path', 'euler circuit', 'eulerian graph', 'konigsberg bridges', 'discrete math', 'gate'],
    inputs: [TA('e', 'Edges (u-v, separated by commas or lines)', 'A-B, A-B, A-C, A-C, A-D, B-D, C-D')],
    compute({ e }) {
      const edges = parseEdges(e);
      const g = graphInfo(edges);
      const euler = !g.connected ? 'No (graph is not connected)' : g.odd.length === 0 ? 'Euler circuit exists (all degrees even)'
        : g.odd.length === 2 ? `Euler path exists from ${g.odd[0]} to ${g.odd[1]} (no circuit)` : `No (${g.odd.length} odd-degree vertices)`;
      return {
        rows: [{ label: 'Euler path / circuit', value: euler }, { label: 'Vertices', value: g.vs.length, fmt: 'int' }, { label: 'Edges', value: edges.length, fmt: 'int' },
          { label: 'Sum of degrees = 2 × edges', value: `${g.sum} = 2 × ${edges.length} ✓` }, { label: 'Odd-degree vertices', value: g.odd.length ? g.odd.join(', ') : 'None' },
          { label: 'Connected', value: yesNo(g.connected) }, ...(g.loops ? [{ label: 'Self-loops', value: g.loops, fmt: 'int' }] : [])],
        table: { head: ['Vertex', 'Degree', 'Parity'], rows: g.vs.slice(0, 500).map((v) => [v, g.deg.get(v), g.deg.get(v) % 2 ? 'Odd' : 'Even']) },
      };
    },
    formula: 'Handshake lemma: Σ deg(v) = 2|E|. A connected graph has an Euler circuit iff every degree is even, and an Euler path iff exactly 0 or 2 vertices have odd degree.',
    note: 'Edges are undirected; repeated edges are allowed (multigraph) and a self-loop adds 2 to the degree.' },
];
