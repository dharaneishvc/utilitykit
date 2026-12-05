import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTool } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import tools from '../../site/src/tools/math-advanced.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { fnOf } from '../../site/src/lib/math-expr.js';
import { Frac, F0, rref, matMul, parseMatrix } from '../../site/src/lib/math-num.js';
import { integrate, derivativeOf, solidOfRevolution } from '../../site/src/lib/math-revolution.js';
import { parseVector, vectorText, subspaces } from '../../site/src/lib/math-subspace.js';

const P = Math.PI;
const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${a} ≉ ${b}`);
const go = (id, raw = {}) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing tool ${id}`);
  const r = run(t, { ...defaults(t), ...raw });
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const bad = (id, raw, re) => {
  const t = tools.find((x) => x.id === id);
  const r = run(t, { ...defaults(t), ...raw });
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(raw)}`);
  assert.match(r.error, re);
};
const rowsOf = (out) => (Array.isArray(out) ? out : out.rows);
const val = (out, label) => {
  const r = rowsOf(out).find((x) => (typeof label === 'string' ? x.label === label : label.test(x.label)));
  assert.ok(r, `no row ${label}`);
  return r.value;
};
const solid = (f, a, b, o = {}) => solidOfRevolution({ f: fnOf(f), df: derivativeOf(f), g: o.g ? fnOf(o.g) : undefined, a, b, horizontal: o.horizontal ?? true, k: o.k ?? 0 });

test('pack tools are valid and sit in the declared mathematics topics', () => {
  const topics = CATEGORIES.find((c) => c.id === 'math').topics;
  const groups = { 'solid-of-revolution': 'Calculus', 'null-column-space': 'Linear algebra' };
  assert.deepEqual(tools.map((t) => t.id), Object.keys(groups));
  for (const t of tools) {
    assert.deepEqual(validateTool(t), [], t.id);
    assert.equal(t.group, groups[t.id]);
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a mathematics topic`);
    assert.ok(t.desc.length <= 140 && t.keywords.length >= 8 && t.keywords.length <= 12, t.id);
  }
});

// ---- Numerical integration ----

test('integrate: smooth, kinked and end-singular integrands', () => {
  close(integrate(Math.sin, 0, P).value, 2, 1e-12);
  close(integrate((x) => x * x, 0, 1).value, 1 / 3, 1e-12);
  close(integrate(Math.abs, -1, 2).value, 2.5, 1e-10);
  close(integrate((x) => 1 / Math.sqrt(x), 0, 1).value, 2, 1e-10);
  close(integrate((x) => 1 / Math.sqrt(1 - x * x), -1, 1).value, P, 1e-12);
  close(integrate(Math.log, 0, 1).value, -1, 1e-10);
  close(integrate(Math.exp, 0, 1).value, Math.E - 1, 1e-12);
  assert.ok(integrate(Math.sin, 0, P).err < 1e-10);
});

test('integrate reports poles and divergent integrals instead of returning a number', () => {
  assert.throws(() => integrate((x) => 1 / x, -1, 1), /does not converge/);
  assert.throws(() => integrate((x) => 1 / (x - 0.3) ** 2, 0, 1), /undefined or infinite|does not converge/);
  assert.throws(() => integrate((x) => 1 / x, 0, 1), /does not converge|undefined or infinite/);
  assert.throws(() => integrate((x) => Math.tan(x) ** 2, 0, 2), /does not converge/);
  assert.throws(() => integrate((x) => Math.sin(1e6 * x) ** 2, 0, 1), /oscillates too fast/);
});

test('integrate handles integrable end singularities of different strengths', () => {
  close(integrate((x) => x ** (-1 / 3), 0, 1).value, 1.5, 1e-10);
  close(integrate((x) => x ** (-2 / 3), 0, 1).value, 3, 1e-10);
  close(integrate((x) => x ** -0.9, 0, 1).value, 10, 1e-9);
  close(integrate((x) => Math.abs(x - 0.5) ** -0.5, 0, 1).value, 2 * Math.SQRT2, 1e-7);
});

test('derivativeOf: exact derivatives and the numeric fallback', () => {
  close(derivativeOf('sin(x)')(1), Math.cos(1), 1e-14);
  close(derivativeOf('x^3 - 2*x')(2), 10, 1e-14);
  close(derivativeOf('sqrt(x)')(4), 0.25, 1e-14);
  close(derivativeOf('gamma(x)')(2), 0.4227843350984671, 1e-6); // Γ′(2) = Γ(2)ψ(2) = 1 − γ
  assert.throws(() => derivativeOf('x +'), /Incomplete/);
});

// ---- Solids of revolution ----

test('textbook solids: cone, paraboloid, sphere and frustum', () => {
  const cone = solid('x', 0, 1); // y = x about the x-axis
  close(cone.volume, P / 3, 1e-12);
  close(cone.surface, P * Math.SQRT2, 1e-12);
  close(cone.length, Math.SQRT2, 1e-12);
  const parab = solid('sqrt(x)', 0, 4);
  close(parab.volume, 8 * P, 1e-12);
  close(parab.surface, (P / 6) * (17 * Math.sqrt(17) - 1), 1e-10);
  close(parab.length, Math.sqrt(17) + Math.asinh(4) / 4, 1e-10);
  const sphere = solid('sqrt(1 - x^2)', -1, 1);
  close(sphere.volume, (4 * P) / 3, 1e-12);
  close(sphere.surface, 4 * P, 1e-12);
  close(sphere.length, P, 1e-10);
  const frustum = solid('2*x', 0, 3);
  close(frustum.volume, 36 * P, 1e-12);
  close(frustum.surface, 18 * P * Math.sqrt(5), 1e-12);
  close(frustum.length, 3 * Math.sqrt(5), 1e-12);
  close(solid('exp(x)', 0, 1).volume, (P * (Math.E ** 2 - 1)) / 2, 1e-12);
  close(solid('x^2', 0, 2).volume, (32 * P) / 5, 1e-12);
});

test('washers, shells and other axes', () => {
  close(solid('x', 0, 1, { g: 'x^2' }).volume, (2 * P) / 15, 1e-12);
  close(solid('x', 0, 1, { horizontal: false }).volume, (2 * P) / 3, 1e-12); // about the y-axis
  close(solid('x', 0, 1, { k: -1 }).volume, (4 * P) / 3, 1e-12); // about y = −1
  close(solid('x', 0, 1, { horizontal: false, k: 2 }).volume, (4 * P) / 3, 1e-12); // about x = 2
  close(solid('x', 0, 1, { horizontal: false, k: -1 }).volume, 2 * P * (1 / 3 + 1 / 2), 1e-12); // about x = −1
  close(solid('x', 0, 1, { g: 'x^2', horizontal: false }).volume, P / 6, 1e-12);
  close(solid('x^2', 0, 1, { g: 'x' }).volume, (2 * P) / 15, 1e-12); // g above f gives the same positive volume
  close(solid('sqrt(1 - x^2)', -1, 1, { g: '-sqrt(1 - x^2)', k: -3 }).volume, 2 * P * P * 3, 1e-10); // torus 2π²Rr²
});

test('regions that straddle the axis sweep a full disc', () => {
  close(solid('sin(x)', 0, 2 * P).volume, P * P, 1e-12);
  close(solid('1', 0, 1, { g: '-1' }).volume, P, 1e-12);
  close(solid('x + 1', 0, 1, { g: 'x - 1' }).volume, (7 * P) / 3, 1e-12);
});

test('a vertical axis may not cut the region', () => {
  assert.throws(() => solid('x', -1, 1, { horizontal: false }), /cuts through the region/);
  assert.ok(solid('x', 0, 1, { horizontal: false, k: 1 }).volume > 0);
  assert.ok(solid('x', 2, 3, { horizontal: false, k: 0 }).volume > 0);
});

test('tool: defaults give the paraboloid y = √x about the x-axis', () => {
  const out = go('solid-of-revolution');
  close(val(out, 'Volume of the solid of revolution'), 8 * P, 1e-9);
  close(val(out, /^Lateral surface area/), (P / 6) * (17 * Math.sqrt(17) - 1), 1e-9);
  close(val(out, /^Arc length/), Math.sqrt(17) + Math.asinh(4) / 4, 1e-9);
  assert.equal(val(out, 'Axis of revolution'), 'y = 0');
  assert.equal(rowsOf(out).some((r) => r.label === 'Warning'), false);
  assert.match(rowsOf(out)[0].hint, /Disc\/washer/);
});

test('tool: the cone y = x on [0, 1] has volume π/3', () => {
  const out = go('solid-of-revolution', { f: 'x', a: '0', b: '1' });
  close(val(out, /^Volume/), P / 3, 1e-10);
  close(val(out, /^Lateral/), P * Math.SQRT2, 1e-10);
  close(val(out, /^Arc length/), Math.SQRT2, 1e-10);
});

test('tool: washer, shells and offset axes', () => {
  close(val(go('solid-of-revolution', { f: 'x', g: 'x^2', a: '0', b: '1' }), /^Volume/), (2 * P) / 15, 1e-10);
  const y = go('solid-of-revolution', { f: 'x', a: '0', b: '1', axis: 'y' });
  close(val(y, /^Volume/), (2 * P) / 3, 1e-10);
  assert.match(rowsOf(y)[0].hint, /shells/);
  assert.equal(val(y, 'Axis of revolution'), 'x = 0');
  close(val(go('solid-of-revolution', { f: 'x', a: '0', b: '1', axis: 'hline', k: '-1' }), /^Volume/), (4 * P) / 3, 1e-10);
  const vline = go('solid-of-revolution', { f: 'x', a: '0', b: '1', axis: 'vline', k: '2' });
  close(val(vline, /^Volume/), (4 * P) / 3, 1e-10);
  assert.equal(val(vline, 'Axis of revolution'), 'x = 2');
  close(val(go('solid-of-revolution', { f: 'x', a: '0', b: '1', axis: 'x', k: '5' }), /^Volume/), P / 3, 1e-10); // k is ignored for the x-axis
});

test('tool: errors for bad limits, expressions and axes', () => {
  bad('solid-of-revolution', { a: '4', b: '0' }, /must be less than/);
  bad('solid-of-revolution', { a: '1', b: '1' }, /must be less than/);
  bad('solid-of-revolution', { f: 'x +' }, /Incomplete/);
  bad('solid-of-revolution', { f: 'y^2' }, /Unknown name/);
  bad('solid-of-revolution', { f: 'sqrt(x)', a: '-1', b: '1' }, /undefined or infinite/);
  bad('solid-of-revolution', { f: '1/x', a: '-1', b: '1' }, /does not converge/);
  bad('solid-of-revolution', { f: 'tan(x)', a: '0', b: '2' }, /vertical asymptote/);
  bad('solid-of-revolution', { f: 'ln(x)', a: '0', b: '1' }, /undefined or infinite|does not converge/);
  bad('solid-of-revolution', { f: 'x', a: '-1', b: '1', axis: 'y' }, /cuts through the region/);
  bad('solid-of-revolution', { g: '2 +' }, /Incomplete/);
  bad('solid-of-revolution', { a: '1e9' }, /at most/);
});

test('tool: singular but finite curves work, and over-fast oscillation is reported', () => {
  const root = go('solid-of-revolution', { f: 'x^(2/3)', a: '0', b: '1' });
  close(val(root, /^Arc length/), (13 * Math.sqrt(13) - 8) / 27, 1e-10);
  close(val(root, /^Volume/), (3 * P) / 7, 1e-10);
  close(val(go('solid-of-revolution', { f: 'x^(1/3)', a: '0', b: '1' }), /^Arc length/), 1.5478656546794638, 1e-10);
  const circle = go('solid-of-revolution', { f: 'sqrt(1 - x^2)', a: '-1', b: '1' });
  close(val(circle, /^Arc length/), P, 1e-12);
  close(val(circle, /^Lateral/), 4 * P, 1e-12);
  bad('solid-of-revolution', { f: 'sin(1e6*x)', a: '0', b: '1' }, /oscillates too fast/);
  const narrow = go('solid-of-revolution', { f: 'exp(-1e6*x^2)', a: '-1', b: '1' });
  assert.equal(val(narrow, 'Warning').startsWith('Accuracy is limited'), true);
});

// ---- Null space, column space ----

const matrix = (text) => parseMatrix(text, 'Matrix', 8);
const times = (A, v) => matMul(A, v.map((x) => [x])).map((r) => r[0]);
const isZero = (v) => v.every((x) => x.isZero());
const rankOf = (cols) => (cols.length ? rref(cols[0].map((_, i) => cols.map((c) => c[i]))).rank : 0);

test('subspaces of a rank-2 matrix', () => {
  const A = matrix('1 2 1 0\n2 4 3 1\n3 6 4 1');
  const s = subspaces(A);
  assert.equal(s.rank, 2);
  assert.deepEqual(s.pivots, [0, 2]);
  assert.deepEqual(s.free, [1, 3]);
  assert.deepEqual(s.column.map(vectorText), ['(1, 2, 3)', '(1, 3, 4)']);
  assert.deepEqual(s.row.map(vectorText), ['(1, 2, 0, -1)', '(0, 0, 1, 1)']);
  assert.deepEqual(s.null.map(vectorText), ['(-2, 1, 0, 0)', '(1, 0, -1, 1)']);
  assert.equal(s.consistent, undefined);
});

test('subspaces: Ax = b, particular solutions and inconsistency', () => {
  const A = matrix('1 2 1 0\n2 4 3 1\n3 6 4 1');
  const ok = subspaces(A, parseVector('1 3 4', 3));
  assert.equal(ok.consistent, true);
  assert.equal(vectorText(ok.particular), '(0, 0, 1, 0)');
  assert.deepEqual(times(A, ok.particular).map(String), ['1', '3', '4']);
  const no = subspaces(A, parseVector('1 3 5', 3));
  assert.equal(no.consistent, false);
  assert.equal(no.particular, undefined);
  const square = matrix('2 1\n1 3');
  const unique = subspaces(square, parseVector('3 5', 2));
  assert.equal(vectorText(unique.particular), '(4/5, 7/5)');
  assert.equal(unique.null.length, 0);
});

test('subspace invariants on pseudo-random integer matrices', () => {
  let seed = 12345;
  const rnd = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed >> 8) % k; };
  for (let trial = 0; trial < 40; trial++) {
    const m = 1 + rnd(5);
    const n = 1 + rnd(5);
    const A = Array.from({ length: m }, () => Array.from({ length: n }, () => new Frac(BigInt(rnd(5) - 2))));
    if (trial % 3 === 0 && m > 1) A[m - 1] = A[0].map((x, j) => x.add(A[1 % m][j])); // force dependent rows
    const s = subspaces(A);
    assert.equal(s.rank + s.null.length, n, 'rank + nullity = n');
    assert.equal(s.column.length, s.rank);
    assert.equal(s.row.length, s.rank);
    for (const v of s.null) assert.ok(isZero(times(A, v)), 'A·x = 0 for every null-space vector');
    assert.equal(rankOf(s.column), s.rank, 'column-space basis is independent');
    assert.equal(rankOf(s.row), s.rank, 'row-space basis is independent');
    assert.equal(rankOf([...s.null]), s.null.length, 'null-space basis is independent');
    const x = A[0].map((_, j) => new Frac(BigInt(j + 1)));
    const b = times(A, x);
    const solved = subspaces(A, b);
    assert.equal(solved.consistent, true);
    assert.deepEqual(times(A, solved.particular).map(String), b.map(String));
  }
});

test('subspaces: zero, identity, row and column matrices', () => {
  const zero = subspaces(matrix('0 0\n0 0'));
  assert.equal(zero.rank, 0);
  assert.deepEqual(zero.null.map(vectorText), ['(1, 0)', '(0, 1)']);
  assert.deepEqual(zero.column, []);
  const id = subspaces(matrix('1 0 0\n0 1 0\n0 0 1'));
  assert.equal(id.null.length, 0);
  assert.equal(id.column.length, 3);
  const wide = subspaces(matrix('1 2 3'));
  assert.deepEqual(wide.null.map(vectorText), ['(-2, 1, 0)', '(-3, 0, 1)']);
  const tall = subspaces(matrix('1\n2\n3'));
  assert.equal(tall.null.length, 0);
  assert.deepEqual(tall.column.map(vectorText), ['(1, 2, 3)']);
  const frac = subspaces(matrix('1/2 1/3 1/6\n3 2 1'));
  assert.deepEqual(frac.null.map(vectorText), ['(-2/3, 1, 0)', '(-1/3, 0, 1)']);
  assert.ok(F0.isZero());
});

test('parseVector checks the entry count', () => {
  assert.deepEqual(parseVector('1, 2/3; -4', 3).map(String), ['1', '2/3', '-4']);
  assert.throws(() => parseVector('1 2', 3), /enter 3 numbers/);
  assert.throws(() => parseVector('1', 2, 'b'), /^.*b: enter 2 numbers/);
  assert.throws(() => parseVector('1 x', 2), /not a number/);
});

test('tool: null space of the default matrix with Ax = b', () => {
  const out = go('null-column-space');
  assert.equal(val(out, 'Rank'), 2);
  assert.equal(val(out, /^Nullity/), 2);
  assert.equal(val(out, /^Rank \+ nullity/), '2 + 2 = 4 ✓');
  assert.equal(val(out, 'Pivot columns'), '1, 3');
  assert.equal(val(out, 'Free columns'), '2, 4');
  assert.equal(val(out, /^Column space basis/), '(1, 2, 3), (1, 3, 4)');
  assert.equal(val(out, /^Row space basis/), '(1, 2, 0, -1), (0, 0, 1, 1)');
  assert.equal(val(out, /^Null space basis/), '(-2, 1, 0, 0), (1, 0, -1, 1)');
  assert.equal(val(out, /^Left null space/), 1);
  assert.match(val(out, 'Ax = b'), /infinitely many/);
  assert.equal(val(out, 'General solution'), 'x = (0, 0, 1, 0) + t₁·(-2, 1, 0, 0) + t₂·(1, 0, -1, 1)');
  assert.deepEqual(out.table.head, ['C1', 'C2', 'C3', 'C4', 'b']);
  assert.equal(out.table.rows.length, 3);
});

test('tool: inconsistent, unique and homogeneous cases', () => {
  const no = go('null-column-space', { b: '1 3 5' });
  assert.match(val(no, 'Ax = b'), /Inconsistent/);
  assert.equal(rowsOf(no).some((r) => r.label === 'General solution'), false);
  const unique = go('null-column-space', { matrix: '2 1\n1 3', b: '3 5' });
  assert.match(val(unique, 'Ax = b'), /unique/);
  assert.equal(val(unique, 'General solution'), 'x = (4/5, 7/5)');
  const homogeneous = go('null-column-space', { matrix: '1 -1\n-2 2', b: '' });
  assert.equal(rowsOf(homogeneous).some((r) => r.label === 'Ax = b'), false);
  assert.equal(val(homogeneous, /^Null space basis/), '(1, 1)');
  assert.equal(homogeneous.table.head.length, 2);
  assert.equal(val(go('null-column-space', { matrix: '0 0\n0 0', b: '' }), /^Column space basis/), '{0}: only the zero vector');
  assert.equal(val(go('null-column-space', { matrix: '0.5 1/4\n1 0.5', b: '' }), 'Rank'), 1);
});

test('tool: matrix and vector errors', () => {
  bad('null-column-space', { b: '1 2' }, /enter 3 numbers/);
  bad('null-column-space', { matrix: '1 2\n3' }, /same number of entries/);
  bad('null-column-space', { matrix: '1 2 3 4 5 6 7 8 9' }, /at most 8 columns/);
  bad('null-column-space', { matrix: Array(9).fill('1 2').join('\n') }, /at most 8 rows/);
  bad('null-column-space', { matrix: '1 x\n2 3' }, /not a number/);
  bad('null-column-space', { matrix: '' }, /required/);
  bad('null-column-space', { b: '1 2 y' }, /not a number/);
});
