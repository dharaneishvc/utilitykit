import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { compile, fnOf, evaluate, taylor, polynomial } from '../../site/src/lib/math-expr.js';
import { Frac, isPrime, factorize, polyRoots, parseMatrix, rref, inverse, charPoly, parseComplex, cx, fnum } from '../../site/src/lib/math-num.js';
import { ticks, autoRange, segments, sampleFn } from '../../site/src/lib/math-plot.js';

const tools = await loadTools({ cats: ['math'], strict: true });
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
function row(res, label) {
  assert.ok(res.ok, `expected ok, got ${res.error}`);
  const r = res.out.rows.find((x) => x.label === label);
  assert.ok(r, `row ${label} not in ${res.out.rows.map((x) => x.label)}`);
  return r.value;
}
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (±${tol})`);
const err = (res) => { assert.equal(res.ok, false, 'expected a user error'); return res.error; };

// ---- libs ----

test('lib: expression parser rejects hostile length instead of overflowing the stack', () => {
  near(evaluate('-'.repeat(499) + '1'), -1);
  for (const src of ['-'.repeat(500) + '1', '-'.repeat(100000), '+-'.repeat(50000), `${'2^'.repeat(50000)}2`, '1+'.repeat(300) + '1']) {
    assert.throws(() => evaluate(src), /too long/);
  }
});

test('lib: complex-number parser stays linear on long malformed text', () => {
  const t0 = performance.now();
  for (const s of ['0'.repeat(200000) + 'x', `1.${'0'.repeat(200000)}x`, '1'.repeat(200000) + 'e']) assert.throws(() => parseComplex(s), /enter a value like/);
  assert.ok(performance.now() - t0 < 500, 'must not backtrack quadratically');
});

test('lib: expression parser precedence, functions and safety', () => {
  near(evaluate('2 + 3*4^2'), 50);
  near(evaluate('-2^2'), -4);
  near(evaluate('2^3^2'), 512);
  near(evaluate('2pi'), 2 * Math.PI);
  near(evaluate('5!'), 120);
  near(evaluate('50%'), 0.5);
  near(evaluate('(-8)^(1/3)'), -2);
  near(evaluate('sqrt(16) + abs(-3) + ln(e)'), 8);
  near(compile('sin(30)', { angle: 'deg' })({}), 0.5);
  near(compile('cos(90)', { angle: 'deg' })({}), 0);
  near(fnOf('x^2 + 1')(3), 10);
  for (const bad of ['alert(1)', 'constructor', '__proto__', '1 +', 'x', '()', 'sin(']) {
    assert.throws(() => evaluate(bad), /./, bad);
  }
});

test('lib: taylor coefficients and polynomial extraction', () => {
  const c = taylor('exp(x)', 'x', 0, 5);
  [1, 1, 1 / 2, 1 / 6, 1 / 24].forEach((v, i) => near(c[i], v, 1e-14));
  const s = taylor('sin(x)', 'x', 0, 4);
  near(s[1], 1);
  near(s[3], -1 / 6, 1e-14);
  assert.deepEqual(polynomial('(x+1)^3'), [1, 3, 3, 1]);
  assert.throws(() => polynomial('sin(x)'));
});

test('lib: exact fractions, primes and factorisation', () => {
  assert.equal(String(Frac.parse('1/2').add(Frac.parse('1/3'))), '5/6');
  assert.equal(String(Frac.parse('-1 1/2')), '-3/2');
  assert.equal(String(Frac.parse('0.125')), '1/8');
  assert.equal(isPrime(2n), true);
  assert.equal(isPrime(561n), false);
  assert.equal(isPrime(9007199254740881n), true);
  assert.deepEqual(factorize(360), [[2, 3], [3, 2], [5, 1]]);
  assert.deepEqual(factorize(9007199254740991).map(([p]) => p), [6361, 69431, 20394401]);
});

test('lib: polynomial roots including complex and repeated', () => {
  const r = polyRoots([1, -6, 11, -6]).map((z) => z.re);
  [1, 2, 3].forEach((v, i) => near(r[i], v, 1e-9));
  const q = polyRoots([1, 0, 1]);
  assert.deepEqual(q.map((z) => cx(z)), ['i', '−i']);
  const d = polyRoots([1, -2, 1]);
  near(d[0].re, 1, 1e-7);
  near(d[1].re, 1, 1e-7);
  const four = polyRoots([1, 0, 0, 0, -16]);
  assert.equal(four.filter((z) => z.im === 0).length, 2);
});

test('lib: matrices with exact arithmetic', () => {
  const A = parseMatrix('2 -3 1; 2 0 -1; 1 4 5');
  assert.equal(String(rref(A).det), '49');
  assert.equal(inverse(parseMatrix('4 7\n2 6')).map((r) => r.join(' ')).join('; '), '3/5 -7/10; -1/5 2/5');
  assert.throws(() => inverse(parseMatrix('1 2; 2 4')), /singular/);
  assert.throws(() => parseMatrix('1 2; 3'), /same number/);
  assert.deepEqual(charPoly([[2, 0], [0, 3]]), [1, -5, 6]);
  const z = parseComplex('3 - 4i');
  assert.deepEqual([z.re, z.im], [3, -4]);
  assert.equal(fnum(0.1 + 0.2), '0.3');
});

test('lib: plot helpers', () => {
  assert.deepEqual(ticks(0, 10, 5), [0, 2, 4, 6, 8, 10]);
  const [lo, hi] = autoRange([1, 2, 3, 4, 1e9, ...Array(100).fill(2)]);
  assert.ok(hi < 100 && lo < 2);
  const pts = sampleFn((x) => Math.tan(x), -3, 3, 600);
  assert.ok(segments(pts, -10, 10).length >= 3, 'tan breaks at asymptotes');
  assert.ok(sampleFn((x) => Math.sqrt(x), -1, 1, 10).some(([, y]) => Number.isNaN(y)));
});

// ---- tools ----

test('calculators: basic, scientific and fractions', () => {
  near(row(calc('basic-calculator', { expr: '12 × (3 + 4) ÷ 2' }), 'Result'), 42);
  near(row(calc('scientific-calculator', { expr: 'sin(30) + log(100)', angle: 'deg' }), 'Result'), 2.5);
  assert.equal(row(calc('fraction-calculator'), 'Result'), '29/12');
  assert.match(err(calc('scientific-calculator', { expr: 'Function("x")' })), /./);
  assert.match(err(calc('fraction-calculator', { b: '0', op: 'div' })), /zero/i);
});

test('arithmetic: primes, factors, big numbers', () => {
  assert.equal(row(calc('prime-number-checker', { n: 97 }), 'Is it prime?'), 'Yes, prime');
  assert.equal(row(calc('prime-factorization', { n: 360 }), 'Prime factorisation'), '2³ × 3² × 5');
  assert.equal(row(calc('factorial-calculator', { n: 25 }), '25!'), '15511210043330985984000000');
  assert.equal(row(calc('fibonacci-calculator', { n: 100 }), 'F(100)'), '354224848179261915075');
  assert.equal(row(calc('modular-arithmetic'), 'Result'), 3);
  assert.equal(row(calc('collatz-sequence', { n: 27 }), 'Steps to reach 1'), 111);
});

test('algebra: polynomial equations', () => {
  const q = calc('quadratic-equation-solver');
  near(row(q, 'x₁'), -1);
  near(row(q, 'x₂'), 3);
  assert.equal(row(calc('quadratic-equation-solver', { a: 1, b: 2, c: 5 }), 'x₁'), '-1 + 2i');
  const c = calc('cubic-equation-solver', { a: 1, b: 0, c: 0, d: -8 });
  near(row(c, 'x₁'), 2);
  assert.equal(row(c, 'x₂'), '-1 + 1.732050808i');
  const r4 = calc('quartic-equation-solver');
  [1, 2, 3, 4].forEach((v, i) => near(row(r4, `x${'₁₂₃₄'[i]}`), v, 1e-9));
  assert.match(err(calc('quadratic-equation-solver', { a: 0 })), /linear/);
});

test('algebra: systems, inequalities and polynomial division', () => {
  const s = calc('system-of-equations-solver');
  assert.deepEqual(['x', 'y', 'z'].map((v) => row(s, v)), [2, 3, -1]);
  assert.match(row(calc('system-of-equations-solver', { m: '1 1 2\n2 2 5' }), 'Solution'), /No solution/);
  assert.match(row(calc('system-of-equations-solver', { m: '1 1 2\n2 2 4' }), 'Solution'), /Infinitely many/);
  assert.equal(row(calc('system-of-equations-solver', { m: '1 1 3\n1 -1 0' }), 'x'), '3/2 ≈ 1.5');
  assert.equal(row(calc('inequality-solver'), 'Solution'), '(−∞, -1) ∪ (3, ∞)');
  assert.equal(row(calc('inequality-solver', { op: '<=', a: 1, b: -2, c: 1 }), 'Solution'), '{1}');
  assert.equal(row(calc('inequality-solver', { kind: 'lin', op: '>=', a: 2, b: 1, c: 7 }), 'Solution'), '[3, ∞)');
  assert.equal(row(calc('inequality-solver', { a: 1, b: 0, c: 1, op: '<' }), 'Solution'), '∅ (no solution)');
  const d = calc('polynomial-calculator');
  assert.equal(row(d, 'Quotient'), 'x² − x − 1');
  assert.equal(row(d, 'Remainder'), '3');
  assert.equal(row(calc('binomial-expansion'), '(2x + 3)⁴'), '16x⁴ + 96x³ + 216x² + 216x + 81');
  assert.equal(row(calc('completing-the-square'), 'Vertex form'), '(x + 3)² − 4');
  near(row(calc('exponential-equation-solver'), 'x'), 5);
});

test('matrices, vectors and complex numbers', () => {
  assert.equal(row(calc('matrix-determinant'), 'Determinant'), 49);
  assert.equal(row(calc('matrix-inverse'), 'A⁻¹'), '3/5 -7/10; -1/5 2/5');
  assert.equal(row(calc('matrix-calculator'), 'Result'), '19 22; 43 50');
  assert.match(err(calc('matrix-calculator', { b: '1 2 3' })), /Cannot multiply/);
  assert.equal(row(calc('matrix-rank'), 'Rank'), 2);
  const e = calc('matrix-eigenvalues');
  [1, 2, 11].forEach((v, i) => near(row(e, `λ${'₁₂₃'[i]}`), v, 1e-9));
  assert.equal(row(calc('matrix-eigenvalues', { m: '0 -1; 1 0' }), 'λ₁'), 'i');
  assert.equal(row(calc('matrix-rref'), 'RREF'), '1 0 0 -8; 0 1 0 1; 0 0 1 -2');
  const v = calc('vector-dot-cross');
  assert.equal(row(v, 'u · v'), 12);
  assert.equal(row(v, 'u × v'), '(27, 6, -13)');
  assert.equal(row(calc('complex-calculator'), 'Result'), '11 − 2i');
  assert.equal(row(calc('complex-polar-rectangular', { dir: 'p2r', r: 2, t: 90 }), 'Rectangular'), '2i');
});

test('calculus: derivative, integral, limit, series, Newton', () => {
  near(row(calc('derivative-calculator', { f: 'x^3', x0: 2 }), 'f′(2)'), 12);
  near(row(calc('derivative-calculator', { f: 'x^3', x0: 2 }), 'f″(2)'), 12);
  near(row(calc('definite-integral-calculator'), '∫ f(x) dx from 0 to 3'), 9, 1e-12);
  near(row(calc('definite-integral-calculator', { f: 'sin(x)', a: '0', b: 'pi' }), '∫ f(x) dx from 0 to pi'), 2, 1e-12);
  near(row(calc('definite-integral-calculator', { f: 'exp(-x^2)', a: '-inf', b: 'inf' }), '∫ f(x) dx from -inf to inf'), Math.sqrt(Math.PI), 1e-9);
  assert.equal(row(calc('limit-calculator'), 'Limit'), 1);
  assert.equal(row(calc('limit-calculator', { f: '(x^2-1)/(x-1)', a: '1' }), 'Limit'), 2);
  assert.match(row(calc('limit-calculator', { f: '1/x', a: '0' }), 'Limit'), /Does not exist/);
  assert.equal(row(calc('limit-calculator', { f: '1/x^2', a: '0' }), 'Limit'), '∞');
  assert.equal(row(calc('limit-calculator', { f: 'ln(x)', a: '0', side: 'right' }), 'Limit'), '−∞');
  assert.equal(row(calc('limit-calculator', { f: 'sin(1/x)', a: '0' }), 'Limit'), 'does not exist');
  near(row(calc('limit-calculator', { f: '(1+1/x)^x', a: 'inf' }), 'Limit'), Math.E, 1e-6);
  near(row(calc('taylor-series'), 'Approximation at x = 0.5'), 1.6486979166666667, 1e-12);
  near(row(calc('newton-raphson'), 'Root x'), 2.0945514815423265, 1e-12);
  near(row(calc('simpsons-rule-calculator', { f: 'x^3', n: 2 }), 'Approximation'), 4, 1e-12);
  near(row(calc('trapezoidal-rule-calculator', { f: 'x', n: 1 }), 'Approximation'), 2, 1e-12);
  near(row(calc('riemann-sum-calculator', { m: 'left' }), 'Approximation'), 1.75, 1e-12);
  assert.match(err(calc('simpsons-rule-calculator', { n: 3 })), /even/);
});

test('graphing: lines, distance, plotters registered', () => {
  assert.equal(row(calc('distance-midpoint-calculator'), 'Distance'), 5);
  assert.equal(byId['function-plotter'].type, 'custom');
  assert.equal(typeof byId['parametric-polar-plotter'].render, 'function');
});
