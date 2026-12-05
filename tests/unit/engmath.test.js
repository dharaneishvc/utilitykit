import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { countingTable, graphInfo, havelHakimi, inclusionExclusion } from '../../site/src/lib/engmath-discrete.js';
import { bracket, gaussNodes, odeSolve } from '../../site/src/lib/engmath-num.js';
import { partialFractions } from '../../site/src/lib/engmath-signal.js';

const tools = await loadTools({ cats: ['engmath'], strict: true });
const tool = (id) => {
  const found = tools.find((t) => t.id === id);
  assert.ok(found, `missing tool ${id}`);
  return found;
};
const go = (id, raw = {}) => {
  const result = run(tool(id), raw);
  assert.ok(result.ok, `${id}: ${result.error}`);
  return result.out;
};
const value = (out, label) => {
  const row = out.rows.find((item) => item.label === label);
  assert.ok(row, `missing result row "${label}"`);
  return row.value;
};
const near = (actual, expected, tolerance = 1e-6) => {
  assert.ok(Number.isFinite(actual), `expected a finite number, received ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${actual} ≉ ${expected}`);
};
const reject = (id, raw) => assert.equal(run(tool(id), raw).ok, false, `${id} should reject invalid input`);

test('applied mathematics tool ids are unique', () => {
  assert.equal(new Set(tools.map((item) => item.id)).size, tools.length);
});

test('bracketing and open root-finding methods match standard roots and fail clearly', () => {
  for (const id of ['bisection-method', 'regula-falsi-method']) {
    near(value(go(id, { f: 'x^2 - 2', a: '1', b: '2', tol: '1e-8', maxIter: '100' }), 'Root'), Math.sqrt(2), 1e-7);
  }
  near(value(go('secant-method'), 'Root'), 2.0945514815, 1e-7);
  near(value(go('fixed-point-iteration', { g: 'cos(x)', x0: '1', tol: '1e-8' }), 'Fixed point x*'), 0.7390851332, 1e-7);
  reject('bisection-method', { f: 'x^2 + 1', a: '-1', b: '1' });
  reject('bisection-method', { f: 'x^2 - 2', a: '1', b: '2', tol: '1e-14', maxIter: '1' });
  reject('secant-method', { f: 'x^2 + 1', x0: '1', x1: '2' });
});

test('linear system solvers, decompositions, and eigen methods', () => {
  const matrix = '4 1 1 9\n1 5 1 14\n1 1 6 21';
  for (const id of ['gauss-elimination-steps', 'gauss-jordan-method', 'gauss-jacobi-iteration', 'gauss-seidel-iteration']) {
    const out = go(id, { m: matrix, tol: '1e-8', maxIter: '100' });
    ['x₁', 'x₂', 'x₃'].forEach((label, i) => near(value(out, label), i + 1, 1e-6));
    assert.ok(out.table.rows.length);
  }
  const lu = go('lu-decomposition', { a: '4 1 1\n1 5 1\n1 1 6', b: '9 14 21' });
  ['x₁', 'x₂', 'x₃'].forEach((label, i) => near(value(lu, label), i + 1));
  const cholesky = go('cholesky-decomposition', { a: '4 2\n2 3' });
  near(cholesky.table.rows[1][2], Math.sqrt(2));
  near(value(go('cayley-hamilton-theorem', { a: '1 2\n3 4' }), 'Determinant'), -2);
  reject('cholesky-decomposition', { a: '1 2\n2 1' });
  const gs = go('gram-schmidt-process', { v: '1 1\n1 -1' });
  near(gs.table.rows[0][1] * gs.table.rows[1][1] + gs.table.rows[0][2] * gs.table.rows[1][2], 0);
  near(value(go('power-method-eigenvalue', { a: '2 0\n0 1', x0: '1 1', tol: '1e-8' }), 'Dominant eigenvalue λ'), 2, 1e-6);
  const exp = go('matrix-exponential', { a: '0 -1\n1 0', t: String(Math.PI / 2) });
  near(exp.table.rows[0][1], 0, 1e-8);
  near(exp.table.rows[0][2], -1, 1e-8);
  near(exp.table.rows[1][1], 1, 1e-8);
});

test('interpolation, fitting variants, and numerical differentiation', () => {
  const points = { x: '0 1 2', y: '0 1 4', xp: '1.5' };
  near(value(go('lagrange-interpolation', points), 'y(1.5)'), 2.25);
  near(value(go('newton-forward-backward-interpolation', { ...points, method: 'forward' }), 'y(1.5)'), 2.25);
  near(value(go('newton-divided-difference', points), 'y(1.5)'), 2.25);
  const line = go('least-squares-curve-fit', { x: '0 1 2', y: '1 3 5', model: 'line' });
  near(value(line, 'a'), 1);
  near(value(line, 'b'), 2);
  near(value(go('least-squares-curve-fit', { x: '0 1 2 3', y: '1 6 17 34', model: 'parabola' }), 'c'), 3);
  const exp = go('least-squares-curve-fit', { x: '0 1 2', y: '1 7.3890560989 54.5981500331', model: 'exp' });
  near(value(exp, 'b'), 2, 1e-7);
  const power = go('least-squares-curve-fit', { x: '1 2 4', y: '2 8 32', model: 'power' });
  near(value(power, 'a'), 2);
  near(value(power, 'b'), 2);
  near(value(go('numerical-differentiation', { f: 'sin(x)', x: '0', h: '0.01' }), 'Exact f′(x)'), 1, 1e-10);
  reject('newton-forward-backward-interpolation', { x: '0 1 3', y: '0 1 9', xp: '2', method: 'forward' });
});

test('quadrature rules agree with exact polynomial integrals', () => {
  near(value(go('simpsons-three-eighths-rule', { f: 'x^3', a: '0', b: '3', n: '3' }), 'Integral ≈'), 20.25);
  near(value(go('gaussian-quadrature', { f: 'x^4', a: '-1', b: '1', n: '3' }), 'Integral ≈'), 0.4);
  near(value(go('romberg-integration', { f: 'x^2', a: '0', b: '1', levels: '6' }), 'Integral ≈'), 1 / 3, 1e-9);
  near(value(go('double-integral-simpson', { f: 'x + y', ax: '0', bx: '1', ay: '0', by: '1', nx: '10', ny: '10' }), 'Double integral ≈'), 1);
  reject('simpsons-three-eighths-rule', { f: 'x', a: '0', b: '1', n: '4' });
});

test('ODE methods, closed-form equations, and recurrences match reference values', () => {
  near(value(go('euler-method', { f: 'y', x0: '0', y0: '1', h: '0.1', xn: '0.2' }), 'y(0.2)'), 1.21);
  near(value(go('modified-euler-method', { f: 'y', x0: '0', y0: '1', h: '0.1', xn: '0.1' }), 'y(0.1)'), 1.105);
  near(value(go('runge-kutta-4', { f: 'y', x0: '0', y0: '1', h: '0.1', xn: '0.1' }), 'y(0.1)'), 1.1051708333, 1e-8);
  const system = go('rk4-system-ode', { f: 'z', g: '-y', x0: '0', y0: '1', z0: '0', h: '0.1', xn: '0.1' });
  near(value(system, 'y(0.1)'), Math.cos(0.1), 1e-7);
  near(value(system, 'z(0.1)'), -Math.sin(0.1), 1e-7);
  near(value(go('second-order-linear-ode', { a: '1', b: '3', c: '2', x0: '0', y0: '1', y1: '0', x: '1' }), 'y(1)'), 0.6004235991, 1e-8);
  near(value(go('first-order-linear-ode', { P: '2', Q: '4', x0: '0', y0: '0', x: '1' }), 'y(1)'), 2 * (1 - Math.exp(-2)));
  const fib = go('linear-recurrence-solver', { k: '2', c1: '1', c2: '1', init: '0 1', n: '16' });
  assert.equal(value(fib, 'a₁₅'), 610);
  reject('rk4-system-ode', { x0: '1', xn: '0' });
});

test('Laplace reference and transform/signal operations', () => {
  assert.ok(tool('laplace-transform-table').rows.some((row) => row[0] === '1' && row[1] === '1/s'));
  const pf = go('partial-fraction-decomposition', { num: 'x + 5', den: 'x^2 + x - 2' });
  assert.match(String(value(pf, 'Partial fractions')), /2\/\(x − 1\)/);
  const repeated = partialFractions([1], [1, 2, 1]);
  assert.equal(repeated.terms.length, 2);
  const complex = partialFractions([1], [1, 0, 1]);
  assert.equal(complex.terms[0].kind, 'quad');
  near(value(go('fourier-series-coefficients', { f: 'x', L: String(Math.PI), n: '3', x: '0' }), 'a₀'), 0, 1e-8);
  near(go('fourier-series-coefficients', { f: 'x', L: String(Math.PI), n: '1', x: '0' }).table.rows[0][2], 2, 1e-6);
  const dft = go('dft-calculator', { x: '1 0 0 0' });
  dft.table.rows.forEach((row) => near(row[3], 1));
  assert.deepEqual(go('convolution-calculator', { x: '1 2 3', h: '1 1', mode: 'linear' }).table.rows.map((row) => row[1]), [1, 3, 5, 3]);
  near(value(go('z-transform-sequence', { x: '1 2 3', n0: '0', z: '2' }), 'X(2)'), 2.75);
});

test('multivariable derivatives, vector calculus, Jacobian, Hessian, and Cauchy–Riemann', () => {
  const partial = go('partial-derivatives-calculator', { f: 'x^2*y + y*z^3', p: '2, -1, 1' });
  near(value(partial, 'f'), -5);
  near(value(partial, '∂f/∂x'), -4);
  near(value(partial, '∂f/∂y'), 5);
  const grad = go('gradient-directional-derivative', { f: 'x^2 + y^2 + z^2', p: '1 2 2', d: '1 2 2' });
  near(value(grad, 'Directional derivative'), 6);
  const field = go('divergence-curl-calculator', { P: 'x', Q: 'y', R: 'z', p: '1 2 3' });
  near(value(field, 'div F'), 3);
  assert.equal(value(field, 'curl F'), '(0, 0, 0)');
  near(value(go('jacobian-determinant', { vars: 'r, theta', u: 'r*cos(theta)', v: 'r*sin(theta)', p: '2, 0.5' }), '∂(u, v)/∂(r, theta)'), 2);
  assert.match(String(value(go('hessian-critical-point', { f: 'x^2 + y^2', p: '0.5, 0.5' }), 'Classification')), /Local minimum/);
  assert.equal(value(go('cauchy-riemann-check', { u: 'x^2 - y^2', v: '2*x*y', p: '1, 2' }), 'C–R equations satisfied'), 'Yes');
});

test('operations-research methods match textbook reference cases', () => {
  const lp = go('lp-graphical-method', { obj: '3x + 5y', goal: 'max', cons: 'x <= 4\ny <= 6\n3x + 2y <= 18' });
  near(value(lp, 'Maximum Z'), 36);
  const simplex = go('simplex-method', { c: '3 5', a: '1 0 4\n0 1 6\n3 2 18' });
  near(value(simplex, 'Maximum Z'), 36);
  const transport = go('transportation-problem', { cost: '2 3\n4 1', supply: '20 30', demand: '25 25', method: 'nwc' });
  near(value(transport, 'Total transportation cost'), 85);
  const assignment = go('hungarian-assignment', { m: '9 2 7 8\n6 4 3 7\n5 8 1 8\n7 6 9 4', goal: 'min' });
  near(value(assignment, 'Minimum total cost'), 13);
  const cpm = go('cpm-critical-path', { acts: 'A 2 -\nB 3 A\nC 4 A\nD 1 B,C' });
  near(value(cpm, 'Project duration'), 7);
  assert.equal(value(cpm, 'Critical path'), 'A → C → D');
  const pert = go('pert-calculator', { acts: 'A 1 2 3 -\nB 2 3 4 A', target: '5' });
  near(value(pert, 'Expected project time Tₑ'), 5);
  near(value(pert, 'Variance σ²'), 2 / 9);
  near(value(pert, 'P(finish by 5)'), 50);
  near(value(go('game-theory-solver', { m: '3 -1\n-2 4' }), 'Value of the game'), 1);
  const markov = go('markov-chain-calculator', { P: '0.9 0.1\n0.5 0.5', x0: '1 0', n: '1' });
  assert.equal(value(markov, 'Distribution after 1 step'), '(0.9, 0.1)');
  assert.equal(value(markov, 'Steady state π'), '(0.83333333, 0.16666667)');
  reject('simplex-method', { c: '1 1', a: '1 1 -1' });
});

test('discrete mathematics counts and graph checks agree with exact values', () => {
  const counts = go('catalan-stirling-bell-derangement', { n: '10', k: '3' });
  assert.equal(value(counts, 'Catalan C₁₀'), 16796);
  assert.equal(value(counts, 'Stirling S(10, 3)'), 9330);
  assert.equal(value(counts, 'Bell B₁₀'), 115975);
  assert.equal(value(counts, 'Derangements !10'), 1334961);
  assert.match(tool('catalan-stirling-bell-derangement').note, /binary search tree shapes.*balanced-parentheses/i);
  assert.equal(value(go('inclusion-exclusion-counting', { N: '100', d: '2 3' }), 'Divisible by at least one'), 67);
  assert.equal(value(go('havel-hakimi-degree-sequence', { d: '3 3 2 2 2' }), 'Graphical'), 'Yes: a simple graph with these degrees exists');
  const graph = go('graph-degree-euler', { e: 'A-B, B-C, C-A' });
  assert.match(String(value(graph, 'Euler path / circuit')), /Euler circuit exists/);
});

test('pure numerical helper edge cases reject invalid systems and produce stable references', () => {
  assert.throws(() => bracket((x) => x * x + 1, -1, 1, 1e-6, 20), /same sign/);
  assert.equal(gaussNodes(3).length, 3);
  assert.equal(odeSolve((x, [y]) => [y], 0, [1], 0.1, 0.2, 'euler').length, 3);
  assert.throws(() => odeSolve(() => [1], 0, [0], 0.001, 2, 'euler'), /1000 steps/);
  const table = countingTable(5, 2);
  assert.equal(table[5][2], 15n);
  assert.equal(inclusionExclusion(100n, [2n, 3n]).any, 67n);
  assert.equal(havelHakimi([3, 3, 2, 2, 2]).graphical, true);
  assert.deepEqual([...graphInfo([['a', 'b'], ['b', 'c'], ['c', 'a']]).odd], []);
});
