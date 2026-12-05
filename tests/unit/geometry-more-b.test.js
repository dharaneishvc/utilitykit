import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/geometry-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { UserError } from '../../site/src/core/kit.js';
import { Frac } from '../../site/src/lib/math-num.js';
import { QUADRANTS, RATIOS, divRad, nearFrac, negRad, parseRatioValue, radNum, radText, signOf, solveFromRatio, sqrtInt } from '../../site/src/lib/geometry-more-b-trig.js';
import { lengthText, parsePoints, signedArea, slopeText } from '../../site/src/lib/geometry-more-b-points.js';
import { TYPES, classifyQuadrilateral } from '../../site/src/lib/geometry-more-b-quad.js';
import { ANGLES, OPS, apply, buildTransform, isInvariant, ruleText } from '../../site/src/lib/geometry-more-b-transform.js';
import { ratioText } from '../../site/src/lib/geometry-more-b-proportion.js';
import { POLYGON_NAMES, POLYHEDRA, SHAPE_HEAD, polygonFacts } from '../../site/src/lib/geometry-more-b-shapes.js';

const GROUPS = {
  'trig-ratios-from-one-ratio': 'Trigonometry',
  'quadrilateral-from-coordinates': 'Coordinate geometry',
  'coordinate-transformations': 'Coordinate geometry',
  'triangle-proportionality-theorems': 'Triangles',
  'shapes-properties-table': 'Lines, angles and polygons',
};

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const rows = (id, raw) => Object.fromEntries(out(id, raw).rows.map((r) => [r.label, r.value]));
const fails = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(raw)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test('every tool sits in a declared topic of the geometry subject, with a crisp description and 8 to 12 keywords', () => {
  for (const [id, group] of Object.entries(GROUPS)) {
    const t = tool(id);
    assert.equal(t.group, group, id);
    assert.ok(CATEGORY_BY_ID.geometry.topics.includes(t.group), `${id}: "${t.group}" is not a topic of geometry`);
    assert.ok(t.desc.length <= 140, `${id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${id}: ${t.keywords.length} keywords`);
  }
  assert.deepEqual(tools.map((t) => t.id).filter((id) => !(id in GROUPS)), [], 'tool missing from GROUPS');
});

// ---- trig-ratios-from-one-ratio ----

const TR = 'trig-ratios-from-one-ratio';
const trig = (ratio, value, quad = 'I') => rows(TR, { ratio, value, quad });
const exact = (r) => Object.fromEntries(['sin', 'cos', 'tan', 'cosec', 'sec', 'cot'].map((k) => [k, r[`${k} A`].split(' ')[0]]));

test('trig lib: radicals are simplified and rationalised', () => {
  const text = (n) => radText(sqrtInt(n));
  assert.deepEqual([0, 1, 4, 12, 18, 50, 72, 1e12].map(text), ['0', '1', '2', '2√3', '3√2', '5√2', '6√2', '1000000']);
  const r = (n) => sqrtInt(n);
  assert.equal(radText(divRad(r(1), r(3))), '√3/3');
  assert.equal(radText(divRad(r(4), r(3))), '2√3/3');
  assert.equal(radText(divRad(r(3), r(4))), '√3/2');
  assert.equal(radText(divRad(r(6), r(3))), '√2');
  assert.equal(radText(divRad(r(2), r(6))), '√3/3');
  assert.equal(radText(divRad(r(0), r(5))), '0');
  assert.equal(divRad(r(5), r(0)), null);
  assert.equal(radText(negRad(divRad(r(8), r(9)))), '−2√2/3');
  near(radNum(divRad(r(2), r(3))), Math.sqrt(2 / 3));
});

test('trig lib: values are read exactly from fractions, decimals and surds', () => {
  const sq = (text) => String(parseRatioValue(text).sq);
  assert.deepEqual(['3/5', '-3/5', '−3/5', '0.6', '1 1/2', '6/10'].map(sq), ['9/25', '9/25', '9/25', '9/25', '9/4', '9/25']);
  assert.deepEqual(['sqrt(3)/2', '√3/2', '1/√2', '2√2/3', '2*sqrt(2)/3', '√(3)/2', '(1+1)/4', '1/sqrt(2)', '2^0.5'].map(sq), ['3/4', '3/4', '1/2', '8/9', '8/9', '3/4', '1/4', '1/2', '2']);
  assert.equal(parseRatioValue('-√3/2').sign, -1);
  assert.equal(parseRatioValue('0').sign, 0);
  assert.equal(String(nearFrac(0.75)), '3/4');
  assert.equal(String(nearFrac(2.0000000000000004)), '2');
  assert.equal(String(nearFrac(1 / 3)), '1/3');
  assert.equal(nearFrac(Math.PI), null);
  for (const bad of ['abc', '1/0', 'pi/3', '😀', '1,5', '1e999', 'sqrt(2)+sqrt(3)']) assert.throws(() => parseRatioValue(bad), UserError, bad);
});

test('trig: NCERT Class 10 exercise 8.1 values', () => {
  assert.deepEqual(exact(trig('sin', '3/5')), { sin: '3/5', cos: '4/5', tan: '3/4', cosec: '5/3', sec: '5/4', cot: '4/3' });
  // tan A = 4/3 gives sin A = 4/5 and cos A = 3/5
  assert.deepEqual(exact(trig('tan', '4/3')), { sin: '4/5', cos: '3/5', tan: '4/3', cosec: '5/4', sec: '5/3', cot: '3/4' });
  // 15 cot A = 8: sin A = 15/17 and sec A = 17/8
  const c = exact(trig('cot', '8/15'));
  assert.equal(c.sin, '15/17');
  assert.equal(c.sec, '17/8');
  // sec θ = 13/12: the 5, 12, 13 triangle
  assert.deepEqual(exact(trig('sec', '13/12')), { sin: '5/13', cos: '12/13', tan: '5/12', cosec: '13/5', sec: '13/12', cot: '12/5' });
  // sin A = 3/4: cos A = √7/4 and tan A = 3√7/7
  const s = exact(trig('sin', '3/4'));
  assert.equal(s.cos, '√7/4');
  assert.equal(s.tan, '3√7/7');
});

test('trig: surd inputs give rationalised exact values and the special angles', () => {
  assert.deepEqual(exact(trig('sin', 'sqrt(3)/2')), { sin: '√3/2', cos: '1/2', tan: '√3', cosec: '2√3/3', sec: '2', cot: '√3/3' });
  assert.deepEqual(exact(trig('cos', '1/√2')), { sin: '√2/2', cos: '√2/2', tan: '1', cosec: '√2', sec: '√2', cot: '1' });
  assert.deepEqual(exact(trig('cosec', '2/sqrt(3)')), exact(trig('sin', 'sqrt(3)/2')));
  assert.equal(trig('sin', 'sqrt(3)/2')['Angle A'], '60°');
  assert.equal(trig('sin', '1/2')['Angle A'], '30°');
  assert.equal(trig('tan', '1')['Angle A'], '45°');
  assert.equal(trig('tan', '1')['Opposite, adjacent, hypotenuse'], '1, 1, √2');
  assert.equal(trig('sin', '3/5')['Opposite, adjacent, hypotenuse'], '3, 4, 5');
});

test('trig: the angle, the identities and the working are shown', () => {
  const o = out(TR);
  const get = (label) => o.rows.find((r) => r.label === label);
  assert.equal(get('Angle A').value, '36.8699°');
  assert.match(get('Angle A').hint, /^36° 52′ 12″/);
  assert.equal(get('Identity sin² A + cos² A = 1').value, '(3/5)² + (4/5)² = 9/25 + 16/25 = 1');
  assert.equal(get('Identity 1 + tan² A = sec² A').value, '1 + (3/4)² = 1 + 9/16 = 25/16 = (5/4)²');
  assert.equal(get('Identity 1 + cot² A = cosec² A').value, '1 + (4/3)² = 1 + 16/9 = 25/9 = (5/3)²');
  assert.match(get('Opposite, adjacent, hypotenuse').hint, /adjacent² = 5² − 3² = 25 − 9 = 16, so adjacent = 4/);
  assert.equal(get('Complementary angle 90° − A').value, 'sin(90° − A) = cos A = 4/5 · cos(90° − A) = sin A = 3/5 · tan(90° − A) = cot A = 4/3');
  assert.equal(get('sin A').value, '3/5 = 0.6');
  assert.equal(get('cosec A').value, '5/3 ≈ 1.6666667');
  assert.equal(get('sin A').hint, 'Given');
});

test('trig: signs follow the ASTC rule in every quadrant', () => {
  assert.deepEqual(RATIOS.map((k) => QUADRANTS.map((q) => (signOf(k, q) > 0 ? '+' : '−')).join('')), ['++−−', '+−−+', '+−+−', '++−−', '+−−+', '+−+−']);
  const o = out(TR, { ratio: 'sin', value: '3/5', quad: 'II' });
  assert.deepEqual(o.table.head, ['Ratio', 'Value', 'Quadrant I', 'Quadrant II', 'Quadrant III', 'Quadrant IV']);
  assert.deepEqual(o.table.rows.map((r) => r.slice(2).join('')), ['++−−', '+−−+', '+−+−', '++−−', '+−−+', '+−+−']);
  assert.deepEqual(o.table.rows.map((r) => r[1]), ['3/5', '−4/5', '−3/4', '5/3', '−5/4', '−4/3']);
  assert.equal(trig('sin', '3/5', 'II')['Angle A'], '143.13°');
  assert.equal(trig('tan', '3/4', 'III')['Angle A'], '216.87°');
  assert.equal(trig('cos', '4/5', 'IV')['Angle A'], '323.13°');
  assert.equal(exact(trig('tan', '-1', 'IV')).sin, '−√2/2');
});

test('trig lib: every ratio in every quadrant reproduces the real trig functions of the angle it finds', () => {
  const MAGNITUDES = [['1/2', 0.5], ['3/5', 0.6], ['5/4', 1.25], ['2', 2], ['13/12', 13 / 12], ['8/15', 8 / 15], ['7/25', 0.28], ['3', 3], ['1', 1]];
  let solved = 0;
  for (const kind of RATIOS) {
    for (const quad of QUADRANTS) {
      for (const [text, magnitude] of MAGNITUDES) {
        const sign = signOf(kind, quad);
        let sol;
        try {
          sol = solveFromRatio(kind, sign < 0 ? `-${text}` : text, quad);
        } catch (e) {
          assert.match(e.message, /must lie between|must be at least/);
          continue;
        }
        solved++;
        const a = (sol.angle * Math.PI) / 180;
        const real = { sin: Math.sin(a), cos: Math.cos(a), tan: Math.tan(a), cosec: 1 / Math.sin(a), sec: 1 / Math.cos(a), cot: 1 / Math.tan(a) };
        for (const k of RATIOS) {
          if (sol.values[k]) near(radNum(sol.values[k]), real[k], 1e-8);
          else assert.ok(Math.abs(real[k]) > 1e9, `${kind}=${text} ${quad}: ${k} should be defined`);
        }
        near(radNum(sol.values[kind]), sign * magnitude, 1e-12);
      }
    }
  }
  assert.ok(solved > 120, `only ${solved} cases solved`);
});

test('trig: axis angles collapse the triangle and leave some ratios undefined', () => {
  const r = trig('sin', '1');
  assert.equal(r['tan A'], 'Not defined');
  assert.equal(r['sec A'], 'Not defined');
  assert.equal(r['cos A'], '0');
  assert.equal(r['Angle A'], '90°');
  assert.equal(trig('sin', '0', 'II')['Angle A'], '180°');
  assert.equal(trig('sin', '0', 'II')['cos A'], '−1');
  assert.equal(trig('cos', '0', 'III')['Angle A'], '270°');
  assert.equal(trig('tan', '0')['cosec A'], 'Not defined');
  assert.equal(trig('cot', '0')['tan A'], 'Not defined');
});

test('trig: impossible values and wrong quadrants are explained', () => {
  fails(TR, { ratio: 'sin', value: '1.2', quad: 'I' }, /sin A must lie between −1 and 1/);
  fails(TR, { ratio: 'cos', value: '-5/4', quad: 'II' }, /cos A must lie between/);
  fails(TR, { ratio: 'sec', value: '0.5', quad: 'I' }, /sec A must be at least 1 or at most −1/);
  fails(TR, { ratio: 'cosec', value: '0', quad: 'I' }, /cosec A must be at least 1/);
  fails(TR, { ratio: 'sin', value: '-3/5', quad: 'I' }, /sin A is positive in quadrant I, but you entered a negative value: a negative sin A needs quadrant III or IV/);
  fails(TR, { ratio: 'tan', value: '2', quad: 'II' }, /a positive tan A needs quadrant I or III/);
  fails(TR, { ratio: 'cos', value: '1/2', quad: 'III' }, /needs quadrant I or IV/);
  fails(TR, { ratio: 'sin', value: 'abc', quad: 'I' }, /enter a fraction/);
  fails(TR, { ratio: 'sin', value: '1/0', quad: 'I' }, /enter a fraction/);
  fails(TR, { ratio: 'sin', value: '0.123456789', quad: 'I' }, /too precise/);
  fails(TR, { ratio: 'sin', value: '3'.repeat(61), quad: 'I' }, /too long/);
});

test('trig: large exact fractions stay fast', () => {
  const t0 = performance.now();
  const r = trig('sin', '999983/999999');
  assert.equal(r['Opposite, adjacent, hypotenuse'], '999983, 4√1999982, 999999');
  assert.ok(performance.now() - t0 < 200);
});

// ---- quadrilateral-from-coordinates ----

const QD = 'quadrilateral-from-coordinates';
const quad = (pts, order = 'ordered') => out(QD, { pts, order });
const kind = (pts, order) => quad(pts, order).rows[0].value;
const getRow = (o, start) => o.rows.find((r) => r.label.startsWith(start));
const lines = (pts, labels = 'ABCD') => pts.map(([x, y], i) => `${labels[i]} ${x} ${y}`).join('\n');
const permutations = (xs) => (xs.length ? xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])) : [[]]);

test('points lib: lines with optional labels, brackets, commas and fractions', () => {
  const parsed = parsePoints('A 0 0\nB: 4, 0\nC(4, 3)\n(0, 3)', { min: 4, max: 4 });
  assert.deepEqual(parsed.map((p) => [p.label, p.x, p.y]), [['A', 0, 0], ['B', 4, 0], ['C', 4, 3], ['D', 0, 3]]);
  assert.deepEqual(parsePoints('1/2 3\n−1 2.5\n(5, 6)').map((p) => [p.label, p.x, p.y]), [['A', 0.5, 3], ['B', -1, 2.5], ['C', 5, 6]]);
  assert.deepEqual(parsePoints('P1 = (5, 6)').map((p) => [p.label, p.x, p.y]), [['P1', 5, 6]]);
  assert.deepEqual(parsePoints('P 1 1\nQ 2 2; R 3 4').map((p) => p.label), ['P', 'Q', 'R']);
  assert.deepEqual(parsePoints('P 1 1\nP 2 2').map((p) => p.label), ['A', 'B'], 'repeated labels fall back to A, B, …');
  assert.throws(() => parsePoints('1 2 3'), /Line 1: enter an x and a y value/);
  assert.throws(() => parsePoints('1 x'), /Line 1: "x" is not a number/);
  assert.throws(() => parsePoints('1 2', { min: 3, max: 3 }), /Enter 3 points/);
  assert.throws(() => parsePoints('1 2\n'.repeat(13)), /Enter 1 to 12 points/);
  assert.throws(() => parsePoints('1e10 2'), /coordinates must be between/);
});

test('points lib: exact lengths, slopes and shoelace area', () => {
  assert.deepEqual([25, 2, 20, 0.25, 0.09].map(lengthText), ['5', '√2 ≈ 1.4142136', '2√5 ≈ 4.472136', '0.5', '0.3']);
  assert.deepEqual([[4, 0], [0, 3], [4, 3], [-4, 3], [2, 4], [0.5, 1], [3, -6]].map(([dx, dy]) => slopeText(dx, dy)), ['0', 'not defined (vertical)', '3/4', '-3/4', '2', '2', '-2']);
  assert.equal(signedArea([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }]), 12);
  assert.equal(signedArea([{ x: 0, y: 0 }, { x: 0, y: 3 }, { x: 4, y: 3 }, { x: 4, y: 0 }]), -12);
});

test('quadrilateral: NCERT Class 10 chapter 7 examples', () => {
  // Example: (1, 7), (4, 2), (−1, −1), (−4, 4) form a square with side √34 and diagonal √68
  const sq = quad('1 7\n4 2\n-1 -1\n-4 4');
  assert.equal(sq.rows[0].value, 'Square');
  assert.match(getRow(sq, 'Sides').value, /^√34 ≈ 5\.8309519(, √34 ≈ 5\.8309519){3}$/);
  assert.equal(getRow(sq, 'Diagonals').value, '2√17 ≈ 8.2462113, 2√17 ≈ 8.2462113');
  near(getRow(sq, 'Area').value, 34);
  // Exercise 7.1 Q: (−1, −2), (1, 0), (−1, 2), (−3, 0) is a square with diagonals 4
  assert.equal(kind('-1 -2\n1 0\n-1 2\n-3 0'), 'Square');
  // (4, 5), (7, 6), (4, 3), (1, 2) is a parallelogram, not a rectangle or rhombus
  const par = quad('4 5\n7 6\n4 3\n1 2');
  assert.equal(par.rows[0].value, 'Parallelogram');
  near(getRow(par, 'Area').value, 6);
  assert.equal(getRow(par, 'Midpoints').value, 'AC: (4, 4); BD: (4, 4)');
  // (−3, 5), (3, 1), (0, 3), (−1, −4): three of the points are collinear, so there is no quadrilateral
  fails(QD, { pts: '-3 5\n3 1\n0 3\n-1 -4', order: 'ordered' }, /Points A, B and C lie on one straight line/);
  // Exercise 7.2: (−4, −7), (−1, 2), (8, 5), (5, −4) is a rhombus of area ½ d₁d₂ = 72
  const rh = quad('-4 -7\n-1 2\n8 5\n5 -4');
  assert.equal(rh.rows[0].value, 'Rhombus');
  assert.equal(getRow(rh, 'Diagonals').value, '12√2 ≈ 16.970563, 6√2 ≈ 8.4852814');
  near(getRow(rh, 'Area').value, 72);
  near(getRow(rh, 'Perimeter').value, 12 * Math.sqrt(10));
});

test('quadrilateral: each special type, with its working', () => {
  const rect = quad('A 0 0\nB 4 0\nC 4 3\nD 0 3');
  assert.equal(rect.rows[0].value, 'Rectangle');
  assert.equal(rect.rows[0].hint, 'The diagonals bisect each other (a parallelogram) and are equal (5)');
  assert.equal(getRow(rect, 'Slopes').value, 'AB: 0; BC: not defined (vertical); CD: 0; DA: not defined (vertical)');
  assert.equal(getRow(rect, 'Perimeter').value, 14);
  assert.equal(getRow(rect, 'Area').value, 12);
  assert.equal(kind('0 0\n4 2\n3 4\n-1 2'), 'Rectangle', 'a tilted rectangle');
  assert.equal(kind('0 0\n1 1\n0 2\n-1 1'), 'Square', 'a tilted square');
  assert.equal(kind('0 0\n4 0\n3 2\n1 2'), 'Isosceles trapezium');
  assert.equal(kind('0 0\n4 0\n3 2\n0 2'), 'Trapezium');
  assert.equal(kind('0 0\n2 1\n0 5\n-2 1'), 'Kite');
  assert.equal(kind('0 0\n5 1\n6 4\n1 7'), 'Irregular quadrilateral');
  assert.equal(kind('0 0\n3 0\n4 2\n1 2'), 'Parallelogram');
  assert.equal(kind('0 0\n0.3 0\n0.3 0.1\n0 0.1'), 'Rectangle', 'decimals are compared with a tolerance');
  near(getRow(quad('0 0\n4 0\n3 2\n1 2'), 'Area').value, 6);
  near(getRow(quad('0 0\n2 1\n0 5\n-2 1'), 'Area').value, 10);
  assert.match(quad('0 0\n2 1\n0 5\n-2 1').rows[0].hint, /two pairs of equal adjacent sides/);
});

test('quadrilateral: the test table covers the nine tests with their working', () => {
  const o = quad('A 0 0\nB 4 0\nC 4 3\nD 0 3');
  assert.deepEqual(o.table.head, ['Test', 'Result', 'Working']);
  assert.deepEqual(o.table.rows.map((r) => `${r[0]}: ${r[1]}`), [
    'Opposite sides equal: Yes', 'Opposite sides parallel: Yes', 'All four sides equal: No', 'Diagonals equal: Yes', 'Diagonals perpendicular: No',
    'Diagonals bisect each other: Yes', 'Adjacent sides perpendicular: Yes', 'Exactly one pair of parallel sides: No', 'Two pairs of equal adjacent sides: No',
  ]);
  assert.equal(o.table.rows[0][2], 'AB = 4, CD = 4; BC = 3, DA = 3');
  const sq = quad('0 0\n2 0\n2 2\n0 2');
  assert.deepEqual(sq.table.rows.map((r) => r[1]), ['Yes', 'Yes', 'Yes', 'Yes', 'Yes', 'Yes', 'Yes', 'No', 'Yes']);
});

test('quadrilateral: points out of order are rejected, or sorted when every ordering is tried', () => {
  fails(QD, { pts: 'A 0 0\nB 4 3\nC 4 0\nD 0 3', order: 'ordered' }, /The sides AB and CD cross.*Try every ordering/);
  fails(QD, { pts: 'A 0 0\nB 4 0\nC 0 3\nD 4 3', order: 'ordered' }, /The sides BC and DA cross/);
  const o = quad('A 0 0\nB 4 3\nC 4 0\nD 0 3', 'any');
  assert.equal(o.rows[0].value, 'Rectangle');
  assert.equal(getRow(o, 'Order').value, 'A → C → B → D');
  assert.equal(getRow(o, 'Sides').label, 'Sides AC, CB, BD, DA');
  assert.equal(getRow(quad('A 0 0\nB 4 0\nC 4 3\nD 0 3', 'any'), 'Order'), undefined, 'no re-ordering note when the order already works');
});

test('quadrilateral lib: every one of the 24 point orders gives the same shape when all orderings are tried', () => {
  const SHAPES = {
    Square: [[0, 0], [2, 0], [2, 2], [0, 2]],
    Rectangle: [[0, 0], [4, 2], [3, 4], [-1, 2]],
    Rhombus: [[-4, -7], [-1, 2], [8, 5], [5, -4]],
    Parallelogram: [[0, 0], [3, 0], [4, 2], [1, 2]],
    'Isosceles trapezium': [[0, 0], [4, 0], [3, 2], [1, 2]],
    Trapezium: [[0, 0], [4, 0], [3, 2], [0, 2]],
    Kite: [[0, 0], [2, 1], [0, 5], [-2, 1]],
    'Irregular quadrilateral': [[0, 0], [5, 1], [6, 4], [1, 7]],
  };
  for (const [name, pts] of Object.entries(SHAPES)) {
    assert.ok(TYPES.includes(name));
    const base = classifyQuadrilateral(parsePoints(lines(pts)), 'ordered');
    assert.equal(base.type, name);
    for (const perm of permutations([0, 1, 2, 3])) {
      const r = classifyQuadrilateral(parsePoints(lines(perm.map((i) => pts[i]), perm.map((i) => 'ABCD'[i]).join(''))), 'any');
      assert.equal(r.type, name, `${name}, order ${perm}`);
      assert.equal(r.concave, false);
      near(r.area, base.area);
      near(r.perimeter, base.perimeter);
    }
  }
});

test('quadrilateral: a concave dart is a kite and a concave irregular shape is reported as concave', () => {
  const dart = quad('A 0 0\nB 4 2\nC 0 4\nD 1 2');
  assert.equal(dart.rows[0].value, 'Kite (concave, a dart)');
  near(getRow(dart, 'Area').value, 6);
  const other = quad('A 0 0\nB 5 1\nC 0 5\nD 1 2');
  assert.equal(other.rows[0].value, 'Irregular quadrilateral (concave)');
  assert.equal(kind('A 0 0\nB 4 2\nC 0 4\nD 1 2', 'any'), 'Kite (concave, a dart)');
});

test('quadrilateral: duplicates, collinear points, bad lines and limits are explained', () => {
  fails(QD, { pts: 'A 1 1\nB 1 1\nC 3 4\nD 5 6', order: 'ordered' }, /Points A and B are the same point/);
  fails(QD, { pts: 'A 0 0\nB 1 1\nC 2 2\nD 5 1', order: 'any' }, /Points A, B and C lie on one straight line/);
  fails(QD, { pts: 'A 0 0\nB 1 1\nC 2 3', order: 'ordered' }, /Enter 4 points/);
  fails(QD, { pts: 'A 0 0\nB 1 1\nC 2 3\nD 1 2 3', order: 'ordered' }, /Line 4: enter an x and a y value/);
  fails(QD, { pts: 'A 0 0\nB 1 1\nC 2 3\nD q 2', order: 'ordered' }, /Line 4: "q" is not a number/);
  fails(QD, { pts: 'x'.repeat(401), order: 'ordered' }, /too long/);
});

// ---- coordinate-transformations ----

const CX = 'coordinate-transformations';
const move = (op, extra = {}, p = [3, 4]) => apply(buildTransform(op, extra), ...p);
const image = (raw) => rows(CX, raw)['Image of P'];

test('transformations lib: every reflection of (3, 4) and its rule', () => {
  const CASES = [
    ['x-axis', {}, [3, -4], '(x, y) → (x, −y)'],
    ['y-axis', {}, [-3, 4], '(x, y) → (−x, y)'],
    ['origin', {}, [-3, -4], '(x, y) → (−x, −y)'],
    ['y=x', {}, [4, 3], '(x, y) → (y, x)'],
    ['y=-x', {}, [-4, -3], '(x, y) → (−y, −x)'],
    ['x=c', { p1: 1 }, [-1, 4], '(x, y) → (2 − x, y)'],
    ['y=c', { p1: 1 }, [3, -2], '(x, y) → (x, 2 − y)'],
    ['x=c', { p1: -2 }, [-7, 4], '(x, y) → (−x − 4, y)'],
    ['translate', { p1: 2, p2: -5 }, [5, -1], '(x, y) → (x + 2, y − 5)'],
    ['translate', { p1: 0, p2: 0 }, [3, 4], '(x, y) → (x, y)'],
  ];
  for (const [op, extra, expected, rule] of CASES) {
    const tr = buildTransform(op, extra);
    assert.deepEqual(apply(tr, 3, 4), expected, op);
    assert.equal(ruleText(tr), rule, op);
  }
  assert.equal(OPS.length, 10);
});

test('transformations lib: rotations about the origin and a centre are exact', () => {
  assert.deepEqual(move('rotate', { ang: 'ccw90' }), [-4, 3]);
  assert.deepEqual(move('rotate', { ang: 'half' }), [-3, -4]);
  assert.deepEqual(move('rotate', { ang: 'ccw270' }), [4, -3]);
  assert.deepEqual(move('rotate', { ang: 'cw90' }), [4, -3], '270° anticlockwise is 90° clockwise');
  assert.deepEqual(move('rotate', { ang: 'ccw90' }, [3, 2]), [-2, 3], 'the usual textbook (3, 2) → (−2, 3)');
  // (3, 4) about (1, 2): the vector (2, 2) turns to (−2, 2)
  assert.deepEqual(move('rotate', { p1: 1, p2: 2, ang: 'ccw90' }), [-1, 4]);
  assert.equal(ruleText(buildTransform('rotate', { p1: 1, p2: 2, ang: 'ccw90' })), '(x, y) → (3 − y, x + 1)');
  assert.equal(ruleText(buildTransform('rotate', { ang: 'ccw270' })), '(x, y) → (y, −x)');
  assert.equal(ruleText(buildTransform('rotate', { p1: 1, p2: 2, ang: 'half' })), '(x, y) → (2 − x, 4 − y)');
  // four quarter turns, or a quarter turn and its inverse, give back the point
  const turn = buildTransform('rotate', { p1: 1, p2: -2, ang: 'ccw90' });
  let p = [7, 5];
  for (let i = 0; i < 4; i++) p = apply(turn, ...p);
  assert.deepEqual(p, [7, 5]);
  assert.deepEqual(apply(buildTransform('rotate', { p1: 1, p2: -2, ang: 'cw90' }), ...apply(turn, 7, 5)), [7, 5]);
  assert.deepEqual(ANGLES.map((a) => a[0]), ['ccw90', 'half', 'ccw270', 'cw90']);
});

test('transformations lib: enlargement, with positive, negative and fractional scale factors', () => {
  assert.deepEqual(move('enlarge', { k: 2 }), [6, 8]);
  assert.deepEqual(move('enlarge', { p1: 1, p2: 1, k: 3 }), [7, 10]);
  assert.deepEqual(move('enlarge', { p1: 1, p2: 1, k: -2 }), [-3, -5]);
  assert.deepEqual(move('enlarge', { p1: 3, p2: 4, k: 5 }), [3, 4], 'the centre stays where it is');
  assert.deepEqual(move('enlarge', { k: 0.5 }), [1.5, 2]);
  assert.equal(ruleText(buildTransform('enlarge', { k: 2 })), '(x, y) → (2x, 2y)');
  assert.equal(ruleText(buildTransform('enlarge', { p1: 1, p2: 1, k: 3 })), '(x, y) → (3x − 2, 3y − 2)');
  assert.equal(ruleText(buildTransform('enlarge', { p1: 1, p2: 1, k: -2 })), '(x, y) → (3 − 2x, 3 − 2y)');
  assert.equal(ruleText(buildTransform('enlarge', { k: -1 })), '(x, y) → (−x, −y)');
  assert.equal(ruleText(buildTransform('enlarge', { k: 0.5 })), '(x, y) → (0.5x, 0.5y)');
  assert.throws(() => buildTransform('enlarge', { k: 0 }), /scale factor cannot be 0/);
});

test('transformations lib: isometries keep distances and reflections are their own inverse', () => {
  const P = [[2, 3], [5, 3], [4, 6], [-1, 7]];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const setups = [
    ['translate', { p1: 3, p2: -2 }], ['x-axis', {}], ['y-axis', {}], ['origin', {}], ['y=x', {}], ['y=-x', {}], ['x=c', { p1: 2.5 }], ['y=c', { p1: -1 }],
    ['rotate', { p1: 1, p2: 2, ang: 'ccw90' }], ['rotate', { p1: 1, p2: 2, ang: 'half' }], ['rotate', { p1: 1, p2: 2, ang: 'ccw270' }], ['rotate', { ang: 'cw90' }],
  ];
  for (const [op, extra] of setups) {
    const tr = buildTransform(op, extra);
    const Q = P.map((p) => apply(tr, ...p));
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) near(dist(Q[i], Q[j]), dist(P[i], P[j]), 1e-12);
    if (op.includes('=') || op.includes('axis') || op === 'origin') assert.deepEqual(Q.map((q) => apply(tr, ...q)), P, `${op} twice`);
  }
  for (const k of [2, -3, 0.5]) {
    const tr = buildTransform('enlarge', { p1: 2, p2: -1, k });
    const Q = P.map((p) => apply(tr, ...p));
    near(dist(Q[0], Q[1]), Math.abs(k) * dist(P[0], P[1]), 1e-12);
  }
  assert.ok(isInvariant(buildTransform('y=x'), 3, 3));
  assert.ok(!isInvariant(buildTransform('y=x'), 3, 4));
  assert.ok(isInvariant(buildTransform('rotate', { p1: 1, p2: 2, ang: 'ccw90' }), 1, 2));
  assert.ok(!isInvariant(buildTransform('translate', { p1: 1e-6 }), 5, 5));
});

test('transformations: textbook images through the tool', () => {
  assert.equal(image({ pts: 'P -3, 5', op: 'y-axis' }), '(3, 5)');
  assert.equal(image({ pts: 'P 4, -2', op: 'x-axis' }), '(4, 2)');
  assert.equal(image({ pts: 'P -3, 5', op: 'origin' }), '(3, -5)');
  assert.equal(image({ pts: 'P 3, 2', op: 'rotate', ang: 'ccw90' }), '(-2, 3)');
  assert.equal(image({ pts: 'P 3, 2', op: 'y=x' }), '(2, 3)');
  assert.equal(image({ pts: 'P 3, 4', op: 'translate', p1: '2', p2: '-5' }), '(5, -1)');
  assert.equal(image({ pts: 'P 3, 4', op: 'enlarge', p1: '1', p2: '1', k: '3' }), '(7, 10)');
  assert.equal(image({ pts: 'P 0, 0', op: 'x-axis' }), '(0, 0)', 'no negative zero');
  assert.equal(image({ pts: 'P 1, 0', op: 'rotate', ang: 'half' }), '(-1, 0)');
});

test('transformations: the default triangle in the x-axis, with areas, invariants and table', () => {
  const o = out(CX);
  const r = Object.fromEntries(o.rows.map((x) => [x.label, x.value]));
  assert.equal(r.Rule, '(x, y) → (x, −y)');
  assert.equal(r['Image points'], 'A′ (2, -3), B′ (5, -3), C′ (4, -6)');
  assert.equal(r['Invariant points'], 'None');
  near(r['Area of the polygon before'], 4.5);
  near(r['Area after'], 4.5);
  near(r['Area ratio (after ÷ before)'], 1);
  assert.deepEqual(o.table.head, ['Point', '(x, y)', 'Image (x′, y′)']);
  assert.deepEqual(o.table.rows, [['A → A′', '(2, 3)', '(2, -3)'], ['B → B′', '(5, 3)', '(5, -3)'], ['C → C′', '(4, 6)', '(4, -6)']]);
  assert.equal(o.table.caption, 'Reflection in the x-axis');
});

test('transformations: area ratio is k² for an enlargement and 1 for the rest', () => {
  for (const k of ['2', '-3', '0.5', '1']) near(rows(CX, { op: 'enlarge', p1: '1', p2: '2', k })['Area ratio (after ÷ before)'], Number(k) ** 2);
  for (const [op] of OPS.filter(([id]) => id !== 'enlarge')) near(rows(CX, { op, p1: '2', p2: '1' })['Area ratio (after ÷ before)'], 1, 1e-12);
  assert.equal(rows(CX, { op: 'enlarge', k: '1' })['Invariant points'], 'All of them');
  assert.equal(rows(CX, { pts: '2, 0\n5, 0\n4, 6', op: 'x-axis' })['Invariant points'], 'A, B');
  assert.equal(rows(CX, { op: 'rotate', p1: '5', p2: '3', ang: 'half' })['Invariant points'], 'B');
  assert.equal(rows(CX, { pts: 'P 1, 1', op: 'rotate', p1: '1', p2: '1' })['Invariant points'], 'All of them');
  assert.equal(rows(CX, { pts: '1, 1\n2, 2', op: 'x-axis' })['Area of the polygon before'], undefined, 'no area for fewer than three points');
  assert.equal(rows(CX, { pts: '0, 0\n1, 1\n2, 2', op: 'x-axis' })['Area ratio (after ÷ before)'], undefined, 'no ratio for a flat polygon');
});

test('transformations: a single point shows its image first; bad input is explained', () => {
  const o = out(CX, { pts: 'P 3, 4', op: 'x-axis' });
  assert.deepEqual(o.rows.map((r) => r.label), ['Image of P', 'Rule', 'Invariant points']);
  fails(CX, { op: 'enlarge', k: '0' }, /scale factor cannot be 0/);
  fails(CX, { pts: '1, 2\n'.repeat(13) }, /Enter 1 to 12 points/);
  fails(CX, { pts: '1, a' }, /Line 1: "a" is not a number/);
  fails(CX, { pts: '1, 2, 3' }, /Line 1: enter an x and a y value/);
  fails(CX, { pts: '' }, /required/);
  fails(CX, { p1: '1e10' }, /at most/);
});

// ---- triangle-proportionality-theorems ----

const TP = 'triangle-proportionality-theorems';
const theorem = (mode, over = {}) => rows(TP, { mode, ...over });
const BLANK = { ad: '', db: '', ae: '', ec: '', de: '', bc: '' };

test('proportion lib: ratios are shown in lowest terms with a decimal', () => {
  assert.deepEqual([[4, 6], [3, 3], [0.3, 0.9], [1.5, 3], [7, 1], [13, 10]].map(([a, b]) => ratioText(a, b)), ['2/3 (0.666667)', '1', '1/3 (0.333333)', '1/2 (0.5)', '7', '13/10 (1.3)']);
  assert.equal(ratioText(1234567.5, 3), '823045/2 (411522.5)');
  assert.match(ratioText(1234567, 7654321), /^0\.16129\d+$/, 'big fractions fall back to a decimal');
});

test('BPT: the default finds EC = 7.5 and DE = 4.8', () => {
  const o = out(TP);
  const r = Object.fromEntries(o.rows.map((x) => [x.label, x.value]));
  near(r.EC, 7.5);
  assert.equal(o.rows[0].hint, 'AD ÷ DB = AE ÷ EC, so EC = DB × AE ÷ AD = 6 × 5 ÷ 4 = 7.5');
  assert.equal(r['AD ÷ DB = AE ÷ EC'], '2/3 (0.666667)');
  near(r['AB = AD + DB'], 10);
  near(r['AC = AE + EC'], 12.5);
  assert.equal(r['DE ÷ BC = AD ÷ AB = AE ÷ AC'], '2/5 (0.4)');
  near(r.DE, 4.8);
});

test('BPT: NCERT Class 10 exercise 6.2 lengths', () => {
  // (i) AD = 1.5, DB = 3, AE = 1: EC = 2;  (ii) DB = 7.2, AE = 1.8, EC = 5.4: AD = 2.4
  near(theorem('find', { ad: '1.5', db: '3', ae: '1', ec: '', bc: '' }).EC, 2);
  near(theorem('find', { ad: '', db: '7.2', ae: '1.8', ec: '5.4', bc: '' }).AD, 2.4);
  near(theorem('find', { ad: '4', db: '', ae: '5', ec: '7.5', bc: '' }).DB, 6);
  near(theorem('find', { ad: '4', db: '6', ae: '', ec: '7.5', bc: '' }).AE, 5);
});

test('BPT: whichever length is blank, the four satisfy AD × EC = DB × AE', () => {
  const full = { ad: 3.7, db: 5.2, ae: 2.9, ec: 2.9 * 5.2 / 3.7 };
  for (const key of ['ad', 'db', 'ae', 'ec']) {
    const raw = { ...BLANK, ad: String(full.ad), db: String(full.db), ae: String(full.ae), ec: String(full.ec), [key]: '' };
    const r = theorem('find', raw);
    near(r[key.toUpperCase()], full[key], 1e-12);
  }
  const tiny = theorem('find', { ...BLANK, ad: '1000000000', db: '0.000000001', ae: '3' }).EC;
  assert.ok(Math.abs(tiny / 3e-18 - 1) < 1e-9, `EC = ${tiny}`);
});

test('BPT: DE and BC give each other through DE ÷ BC = AD ÷ AB', () => {
  assert.equal(theorem('find', { de: '4.8' })['Is DE ÷ BC equal to AD ÷ AB?'], 'Yes');
  assert.equal(theorem('find', { de: '5' })['Is DE ÷ BC equal to AD ÷ AB?'], 'No');
  near(theorem('find', { de: '6', bc: '' }).BC, 15);
});

test('BPT converse: NCERT exercise 6.2 question 2', () => {
  const t = (ad, db, ae, ec) => theorem('converse', { ad, db, ae, ec, bc: '' });
  assert.equal(t('3.9', '3', '3.6', '2.4')['DE ∥ BC?'], 'No');
  assert.equal(t('4', '4.5', '8', '9')['DE ∥ BC?'], 'Yes');
  assert.equal(t('0.18', '1.1', '0.36', '2.2')['DE ∥ BC?'], 'Yes', 'decimals such as 0.18 × 2.2 and 1.1 × 0.36 compare equal');
  assert.equal(t('0.3', '0.9', '1', '3')['DE ∥ BC?'], 'Yes');
  assert.equal(t('0.3', '0.9', '1', '3.0000001')['DE ∥ BC?'], 'No');
  const o = out(TP, { mode: 'converse', ec: '7.5' });
  assert.match(o.rows[0].hint, /AD ÷ DB = 4 ÷ 6 = 2\/3 \(0\.666667\) and AE ÷ EC = 5 ÷ 7\.5 = 2\/3 \(0\.666667\): equal, so DE ∥ BC/);
  near(Object.fromEntries(o.rows.map((x) => [x.label, x.value])).DE, 4.8);
  assert.equal(out(TP, { mode: 'converse', ad: '3.9', db: '3', ae: '3.6', ec: '2.4' }).rows.some((r) => r.label === 'DE'), false, 'no DE when the lines are not parallel');
});

test('angle bisector theorem: the fourth length, BD and DC from BC, and the converse', () => {
  // AB = 5, AC = 4.2, BD = 2.5: DC = 2.1 (the fields hold AB, AC, BD, DC)
  const r = theorem('bisector', { ad: '5', db: '4.2', ae: '2.5', ec: '', bc: '' });
  near(r.DC, 2.1);
  near(r['BC = BD + DC'], 4.6);
  // AB = 5.6, AC = 4, BC = 6: BD = 3.5 and DC = 2.5
  const s = theorem('bisector', { ad: '5.6', db: '4', ae: '', ec: '', bc: '6' });
  near(s.BD, 3.5);
  near(s.DC, 2.5);
  assert.equal(theorem('bisector', { ad: '4', db: '6', ae: '2', ec: '3', bc: '' })['Does AD bisect angle A?'], 'Yes');
  assert.equal(theorem('bisector', { ad: '4', db: '6', ae: '2', ec: '4', bc: '' })['Does AD bisect angle A?'], 'No');
  const d = out(TP, { mode: 'bisector' });
  near(d.rows[0].value, 7.5);
  assert.equal(d.rows[0].label, 'DC');
  assert.match(d.rows[2].hint, /differs from the BC you entered \(12\)/);
  fails(TP, { mode: 'bisector', ad: '4', db: '6', ae: '', ec: '', bc: '' }, /enter AB, AC and BC and leave BD and DC blank/);
});

test('mid-point theorem: DE = BC ÷ 2 both ways', () => {
  near(theorem('midpoint').DE, 6);
  near(theorem('midpoint', { bc: '', de: '5' }).BC, 10);
  assert.equal(theorem('midpoint', { bc: '12', de: '6' })['Is DE = BC ÷ 2?'], 'Yes');
  assert.equal(theorem('midpoint', { bc: '12', de: '5' })['Is DE = BC ÷ 2?'], 'No');
  assert.equal(theorem('midpoint')['Mid-point theorem'], 'DE ∥ BC and DE = ½ BC');
});

test('proportionality: wrong numbers of blank boxes and non-positive lengths are explained', () => {
  fails(TP, { mode: 'find', ec: '7.5' }, /All four lengths are filled in: clear the one to find/);
  fails(TP, { mode: 'find', ad: '', ec: '' }, /Fill in three of AD, DB, AE and EC/);
  fails(TP, { mode: 'bisector', ad: '', ec: '' }, /Fill in three of AB, AC, BD and DC/);
  fails(TP, { mode: 'converse' }, /Enter all four lengths/);
  fails(TP, { mode: 'midpoint', bc: '', de: '' }, /Enter BC to find DE, or DE to find BC/);
  fails(TP, { mode: 'find', ad: '0' }, /AD \(angle bisector: AB\) must be greater than 0/);
  fails(TP, { mode: 'find', ad: '-2' }, /greater than 0/);
  fails(TP, { mode: 'find', ad: '2e9' }, /at most/);
});

// ---- shapes-properties-table ----

const ST = 'shapes-properties-table';
const table = () => {
  const t = tool(ST);
  return typeof t.rows === 'function' ? t.rows() : t.rows;
};
const byName = (name) => table().find((r) => r[0] === name) ?? assert.fail(`no row for ${name}`);
const choose = (n, k) => (k === 0 ? 1 : (choose(n, k - 1) * (n - k + 1)) / k);

test('shapes table: a static reference with eight columns, about forty distinct rows and the kinds in reading order', () => {
  const t = tool(ST);
  assert.equal(t.type, 'table');
  assert.deepEqual(t.head, SHAPE_HEAD);
  assert.equal(SHAPE_HEAD.length, 8);
  const rows = table();
  assert.ok(rows.length >= 40 && rows.length <= 60, `${rows.length} rows`);
  for (const r of rows) {
    assert.equal(r.length, 8, r[0]);
    assert.ok(r.every((c) => (typeof c === 'number' && Number.isFinite(c)) || (typeof c === 'string' && c.trim())), `${r[0]}: empty or invalid cell`);
  }
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length, 'shape names are unique');
  const kinds = [...new Set(rows.map((r) => r[1]))];
  assert.deepEqual(kinds, ['Triangle', 'Quadrilateral', 'Regular polygon', 'Polygon', 'Circle', 'Solid']);
  const order = rows.map((r) => kinds.indexOf(r[1]));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'rows are grouped by kind');
});

test('shapes table: every polyhedron satisfies Euler’s formula, checked against prism, pyramid and Platonic-solid formulas', () => {
  const solids = POLYHEDRA.filter((p) => typeof p[1] === 'number');
  assert.equal(solids.length, 12);
  for (const [name, f, v, e] of solids) {
    assert.equal(f + v - e, 2, `${name}: F + V − E`);
    assert.equal(byName(name)[7], `${f} + ${v} − ${e} = 2`);
  }
  const counts = (name) => POLYHEDRA.find((p) => p[0] === name).slice(1, 4);
  for (const [name, n] of [['Triangular prism', 3], ['Pentagonal prism', 5], ['Hexagonal prism', 6], ['Cube', 4], ['Cuboid', 4]]) assert.deepEqual(counts(name), [n + 2, 2 * n, 3 * n], `${name} is a prism`);
  for (const [name, n] of [['Tetrahedron (triangular pyramid)', 3], ['Square pyramid', 4], ['Pentagonal pyramid', 5], ['Hexagonal pyramid', 6]]) assert.deepEqual(counts(name), [n + 1, n + 1, 2 * n], `${name} is a pyramid`);
  // Platonic solid with p-gon faces and q faces at each vertex: E = 2pq / (2p + 2q − pq), F = 2E/p, V = 2E/q
  for (const [name, p, q] of [['Tetrahedron (triangular pyramid)', 3, 3], ['Cube', 4, 3], ['Octahedron', 3, 4], ['Dodecahedron', 5, 3], ['Icosahedron', 3, 5]]) {
    const e = (2 * p * q) / (2 * p + 2 * q - p * q);
    assert.deepEqual(counts(name), [(2 * e) / p, (2 * e) / q, e], `${name} {${p}, ${q}}`);
  }
  // duals swap faces and vertices and keep the edges
  const dual = (a, b) => assert.deepEqual([counts(a)[0], counts(a)[1], counts(a)[2]], [counts(b)[1], counts(b)[0], counts(b)[2]], `${a} and ${b}`);
  dual('Cube', 'Octahedron');
  dual('Dodecahedron', 'Icosahedron');
  dual('Tetrahedron (triangular pyramid)', 'Tetrahedron (triangular pyramid)');
  assert.equal(byName('Prism with an n-sided base')[7], '(n + 2) + 2n − 3n = 2');
  assert.equal(byName('Pyramid with an n-sided base')[7], '(n + 1) + (n + 1) − 2n = 2');
  for (const name of ['Cylinder', 'Cone', 'Sphere', 'Hemisphere']) assert.equal(byName(name)[7], 'Not a polyhedron');
});

test('shapes table: regular polygons from 5 to 12 sides match the angle-sum and diagonal formulas', () => {
  const rows = table().filter((r) => r[1] === 'Regular polygon');
  assert.deepEqual(rows.map((r) => r[2]), [5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(Object.values(POLYGON_NAMES), ['pentagon', 'hexagon', 'heptagon', 'octagon', 'nonagon', 'decagon', 'hendecagon', 'dodecagon']);
  for (const r of rows) {
    const n = r[2];
    const f = polygonFacts(n);
    assert.deepEqual([r[3], r[4]], [n, n], `${r[0]}: vertices and edges`);
    assert.equal(f.diagonals, choose(n, 2) - n, `${r[0]}: diagonals by counting pairs`);
    assert.equal(f.interior.add(f.exterior).cmp(new Frac(180)), 0, `${r[0]}: interior + exterior = 180°`);
    assert.equal(f.exterior.mul(new Frac(n)).cmp(new Frac(360)), 0, `${r[0]}: exterior angles add up to 360°`);
    assert.equal(f.interior.mul(new Frac(n)).cmp(new Frac(f.angleSum)), 0, `${r[0]}: n interior angles add up to the angle sum`);
    assert.match(r[5], new RegExp(`angle sum ${f.angleSum}°; ${f.diagonals} diagonals`));
    assert.equal(r[6], `${n} lines, order ${n}`);
    assert.equal(r[7], '—');
  }
  assert.deepEqual(rows.map((r) => /(\d+) diagonals/.exec(r[5])[1]), ['5', '9', '14', '20', '27', '35', '44', '54']);
  assert.deepEqual(rows.map((r) => /angle sum (\d+)°/.exec(r[5])[1]), ['540', '720', '900', '1080', '1260', '1440', '1620', '1800']);
  assert.match(byName('Regular pentagon')[5], /interior angle 108°, exterior angle 72°/);
  assert.match(byName('Regular hexagon')[5], /interior angle 120°, exterior angle 60°/);
  assert.match(byName('Regular octagon')[5], /interior angle 135°, exterior angle 45°/);
  assert.match(byName('Regular decagon')[5], /interior angle 144°, exterior angle 36°/);
  assert.match(byName('Regular dodecagon')[5], /interior angle 150°, exterior angle 30°/);
  assert.match(byName('Regular heptagon')[5], /interior angle 128\.57° \(900\/7\), exterior angle 51\.429° \(360\/7\)/);
  assert.match(byName('Regular hendecagon')[5], /interior angle 147\.27° \(1620\/11\), exterior angle 32\.727° \(360\/11\)/);
});

test('shapes table: triangles and quadrilaterals have the right counts and symmetry', () => {
  for (const r of table().filter((x) => x[1] === 'Triangle')) assert.deepEqual([r[2], r[3], r[4]], [3, 3, 3], r[0]);
  for (const r of table().filter((x) => x[1] === 'Quadrilateral')) assert.deepEqual([r[2], r[3], r[4]], [4, 4, 4], r[0]);
  assert.equal(table().filter((x) => x[1] === 'Triangle').length, 8);
  assert.equal(table().filter((x) => x[1] === 'Quadrilateral').length, 8);
  assert.deepEqual(['Square', 'Rectangle', 'Rhombus', 'Parallelogram', 'Kite', 'Trapezium', 'Isosceles trapezium'].map((n) => byName(n)[6]), [
    '4 lines, order 4', '2 lines, order 2', '2 lines, order 2', '0 lines, order 2', '1 line, order 1', '0 lines, order 1', '1 line, order 1',
  ]);
  assert.deepEqual(['Equilateral triangle', 'Isosceles triangle', 'Scalene triangle'].map((n) => byName(n)[6]), ['3 lines, order 3', '1 line, order 1', '0 lines, order 1']);
  assert.match(byName('Rhombus')[5], /diagonals bisect each other at right angles/);
  assert.match(byName('Rectangle')[5], /diagonals are equal/);
  assert.match(byName('Parallelogram')[5], /adjacent angles add up to 180°/);
  assert.match(byName('Right-angled triangle')[5], /a² \+ b² = c²/);
  assert.match(byName('30°-60°-90° triangle')[5], /1 : √3 : 2/);
});

test('shapes table: spot values for the circle and the solids', () => {
  assert.deepEqual(byName('Cube').slice(2, 5), [6, 8, 12]);
  assert.equal(byName('Cube')[7], '6 + 8 − 12 = 2');
  assert.deepEqual(byName('Icosahedron').slice(2, 5), [20, 12, 30]);
  assert.deepEqual(byName('Dodecahedron').slice(2, 5), [12, 20, 30]);
  assert.deepEqual(byName('Triangular prism').slice(2, 5), [5, 6, 9]);
  assert.deepEqual(byName('Square pyramid').slice(2, 5), [5, 5, 8]);
  assert.deepEqual(byName('Tetrahedron (triangular pyramid)').slice(2, 5), [4, 4, 6]);
  assert.deepEqual(byName('Cylinder').slice(2, 5), ['3 (2 flat + 1 curved)', 0, '2 (curved)']);
  assert.deepEqual(byName('Cone').slice(2, 5), ['2 (1 flat + 1 curved)', 1, '1 (curved)']);
  assert.deepEqual(byName('Sphere').slice(2, 5), ['1 (curved)', 0, 0]);
  assert.deepEqual(byName('Circle').slice(2, 5), ['1 (curved)', 0, '1 (curved)']);
  assert.deepEqual(['Cube', 'Cuboid', 'Tetrahedron (triangular pyramid)', 'Octahedron', 'Dodecahedron', 'Icosahedron'].map((n) => byName(n)[6]), ['9 planes', '3 planes (all edges different)', '6 planes (regular)', '9 planes', '15 planes', '15 planes']);
  assert.equal(table().filter((r) => /Platonic solid/.test(r[5])).length, 5, 'the five Platonic solids');
  assert.match(byName('Cone')[5], /slant height l = √\(r² \+ h²\)/);
});
