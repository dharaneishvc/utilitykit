import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { niceCoeffs, linStr, exprStr, ratioStr, symStr, parseLinear, parseConic, classifyConic, triangleCentres, footImage, sectionPoint, skewLines, planesLine, cross, triple } from '../../site/src/lib/geometry-analytic.js';
import { solidVolume, twoAngleHeight } from '../../site/src/lib/geometry-school.js';

const tools = await loadTools({ cats: ['geometry'], strict: true });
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
const bad = (id, over, re) => {
  const r = calc(id, over);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(over)}`);
  if (re) assert.match(r.error, re);
};
const S3 = Math.sqrt(3);

// ---- lib ----
test('lib: coefficient and equation formatting', () => {
  assert.deepEqual(niceCoeffs([0.5, 1.5, -2]), [1, 3, -4]);
  assert.deepEqual(niceCoeffs([-2, 4, 0]), [1, -2, 0]);
  assert.deepEqual(niceCoeffs([1 / 3, 0.5]), [2, 3]);
  assert.equal(linStr([3, -4], ['x', 'y'], -26), '3x − 4y − 26 = 0');
  assert.equal(linStr([2, 3, -3], ['x', 'y', 'z'], -5, true), '2x + 3y − 3z = 5');
  assert.equal(exprStr([1, -1], ['x', 'y'], 0), 'x − y');
  assert.equal(exprStr([0], ['x'], 0), '0');
  assert.equal(ratioStr(8, 11), '8 : 11');
  assert.equal(ratioStr(2 / 9, 7 / 9), '2 : 7');
  assert.equal(symStr([1, -2, 0], [2, 1, -3]), '(x − 1)/2 = y + 2 = z/(-3)');
  assert.equal(symStr([1, 2, 3], [0, 1, 1]), 'y − 2 = z − 3, x = 1');
});

test('lib: equation parsing', () => {
  assert.deepEqual(parseLinear('y = 2x + 3'), { n: [-2, 1], c: -3 });
  assert.deepEqual(parseLinear('2x - y + 3z = 5', ['x', 'y', 'z'], 'plane'), { n: [2, -1, 3], c: -5 });
  assert.throws(() => parseLinear('x^2 + y = 1'), /not a straight-line/);
  assert.throws(() => parseLinear('5 = 5'), /no x or y/);
  assert.throws(() => parseLinear('x = 1 = 2'), /one = sign/);
  assert.deepEqual(parseConic('2xy = 1'), { A: 0, B: 2, C: 0, D: 0, E: 0, F: -1 });
  assert.deepEqual(parseConic('xy+xy=2'), { A: 0, B: 2, C: 0, D: 0, E: 0, F: -2 });
  assert.deepEqual(parseConic('(xy) + 3xy - y = 0'), { A: 0, B: 4, C: 0, D: 0, E: -1, F: 0 });
  assert.deepEqual(parseConic('x² + y² − 4x + 6y − 12 = 0'), { A: 1, B: 0, C: 1, D: -4, E: 6, F: -12 });
  assert.throws(() => parseConic('x^3 = y'), /degree 2/);
});

test('lib: conic classification', () => {
  const t = (s) => classifyConic(parseConic(s)).type;
  assert.equal(t('x^2 + y^2 - 4x + 6y - 12 = 0'), 'Circle');
  assert.equal(t('4x^2 + 9y^2 = 36'), 'Ellipse');
  assert.equal(t('y^2 = 8x'), 'Parabola');
  assert.equal(t('9x^2 - 16y^2 = 144'), 'Hyperbola');
  assert.equal(t('xy = 4'), 'Rectangular hyperbola');
  assert.equal(t('x^2 - y^2 = 0'), 'Degenerate: two intersecting lines');
  assert.equal(t('x^2 - 4 = 0'), 'Degenerate: two parallel lines');
  assert.equal(t('(x + y)^2 = 0'), 'Degenerate: one (repeated) straight line');
  assert.equal(t('x^2 + 1 = 0'), 'Degenerate: no real points (imaginary parallel lines)');
  assert.equal(t('x^2 + 2y^2 = 0'), 'Degenerate: a single point');
  assert.equal(t('x^2 + y^2 + 1 = 0'), 'Imaginary ellipse (no real points)');
  assert.throws(() => classifyConic(parseConic('3x + 2y = 1')), /not a second-degree/);
  near(classifyConic(parseConic('xy = 4')).rotation, 45);
});

test('lib: triangles, sections and 3D helpers', () => {
  const c = triangleCentres([0, 0], [4, 0], [0, 3]);
  assert.deepEqual([c.I, c.O, c.H], [[1, 1], [2, 1.5], [0, 0]]);
  near(c.r, 1); near(c.R, 2.5); near(c.area, 6);
  assert.throws(() => triangleCentres([0, 0], [1, 1], [2, 2]), /collinear/);
  assert.deepEqual(sectionPoint([4, -3], [8, 5], 3, 1), [7, 3]);
  assert.deepEqual(sectionPoint([1, -2, 3], [3, 4, -5], 2, 3, true), [-3, -14, 19]);
  const f = footImage([1, 2], [1, -3], 4);
  near(f.foot[0], 1.1); near(f.foot[1], 1.7); near(f.image[0], 1.2); near(f.image[1], 1.4);
  const s = skewLines([1, 2, 1], [1, -1, 1], [2, -1, -1], [2, 1, 2]);
  near(s.d, 3 / Math.SQRT2);
  near(Math.hypot(s.P1[0] - s.P2[0], s.P1[1] - s.P2[1], s.P1[2] - s.P2[2]), s.d);
  const L = planesLine([1, 1, 1], -1, [2, 3, 4], -5);
  assert.deepEqual(L.dir, [1, -2, 1]);
  near(L.point[0] + L.point[1] + L.point[2], 1);
  near(2 * L.point[0] + 3 * L.point[1] + 4 * L.point[2], 5);
  assert.equal(planesLine([1, 1, 1], -1, [2, 2, 2], -5), null);
  near(triple([1, 0, 0], [0, 1, 0], [0, 0, 1]), 1);
  near(solidVolume('cone', 3, 4, 0), 12 * Math.PI);
  near(solidVolume('cuboid', 2, 3, 4), 24);
  const h = twoAngleHeight('two', 60, 30, 20);
  near(h.h, 10 * S3); near(h.d1, 10); near(h.d2, 30);
});

// ---- School geometry ----
test('polygon angle sum and diagonals', () => {
  const r = calc('polygon-angle-sum-diagonals');
  assert.equal(row(r, 'Sum of interior angles'), 1080);
  assert.equal(row(r, 'Each interior angle (regular)'), 135);
  assert.equal(row(r, 'Number of diagonals'), 20);
  assert.equal(row(calc('polygon-angle-sum-diagonals', { k: 'int', x: 140 }), 'Number of sides'), 9);
  assert.equal(row(calc('polygon-angle-sum-diagonals', { k: 'ext', x: 45 }), 'Name'), 'Octagon');
  assert.equal(row(calc('polygon-angle-sum-diagonals', { k: 'sum', x: 1260 }), 'Number of sides'), 9);
  assert.equal(row(calc('polygon-angle-sum-diagonals', { k: 'diag', x: 35 }), 'Number of sides'), 10);
  assert.equal(row(calc('polygon-angle-sum-diagonals', { k: 'diag', x: 0 }), 'Name'), 'Triangle');
  bad('polygon-angle-sum-diagonals', { k: 'int', x: 130 }, /not a whole number/);
  bad('polygon-angle-sum-diagonals', { k: 'int', x: 180 }, /less than 180/);
  bad('polygon-angle-sum-diagonals', { k: 'n', x: 2 }, /at least 3/);
  bad('polygon-angle-sum-diagonals', { k: 'ext', x: 0 });
});

test('triangle classifier', () => {
  assert.equal(row(calc('triangle-classifier'), 'Triangle type'), 'Isosceles obtuse-angled triangle');
  assert.equal(row(calc('triangle-classifier', { p: 3, q: 4, r: 5 }), 'Triangle type'), 'Scalene right-angled triangle');
  assert.equal(row(calc('triangle-classifier', { p: 5, q: 5, r: 5 }), 'By sides'), 'Equilateral');
  assert.match(row(calc('triangle-classifier', { p: 2, q: 3, r: 6 }), 'Valid triangle?'), /^No: 3 \+ 2 = 5 is not greater than 6/);
  assert.match(row(calc('triangle-classifier', { p: 1, q: 2, r: 3 }), 'Valid triangle?'), /^No/);
  assert.equal(row(calc('triangle-classifier', { by: 'angles', p: 30, q: 60, r: 90 }), 'Triangle type'), 'Scalene right-angled triangle');
  assert.equal(row(calc('triangle-classifier', { by: 'angles', p: 45, q: 45, r: 90 }), 'Triangle type'), 'Isosceles right-angled triangle');
  assert.equal(row(calc('triangle-classifier', { by: 'angles', p: 50, q: 60, r: 70 }), 'By angles'), 'Acute-angled');
  assert.match(row(calc('triangle-classifier', { by: 'angles', p: 50, q: 60, r: 80 }), 'Valid triangle?'), /190°/);
});

test('angle pair finder', () => {
  const r = calc('angle-pair-finder');
  assert.equal(row(r, 'Complement (90° − θ)'), 55);
  assert.equal(row(r, 'Supplement (180° − θ)'), 145);
  assert.equal(r.out.table.rows.length, 5);
  const o = calc('angle-pair-finder', { a: 120 });
  assert.match(row(o, 'Complement (90° − θ)'), /None/);
  assert.equal(row(o, 'Angle type'), 'Obtuse');
  const x = calc('angle-pair-finder', { a: 200 });
  assert.equal(row(x, 'Conjugate (360° − θ)'), 160);
  assert.equal(row(x, 'Angle type'), 'Reflex');
  assert.equal(x.out.table, undefined);
});

test('similar triangles (NCERT: areas 64 and 121)', () => {
  const r = calc('similar-triangles-calculator');
  assert.equal(row(r, 'Ratio of corresponding sides'), '8 : 11');
  near(row(r, 'Scale factor k (triangle 2 ÷ triangle 1)'), 11 / 8);
  const s = calc('similar-triangles-calculator', { k: 'side', x1: 4, x2: 6, y: 20, yk: 'area' });
  assert.equal(row(s, 'Ratio of areas'), '4 : 9');
  near(row(s, 'Matching area in triangle 2'), 45);
  near(row(calc('similar-triangles-calculator', { k: 'per', x1: 12, x2: 18, y: 5, yk: 'len' }), 'Matching length in triangle 2'), 7.5);
});

test('tangent length (NCERT: d = 25, L = 24 ⇒ r = 7)', () => {
  assert.equal(row(calc('tangent-length-calculator'), 'Tangent length'), 24);
  near(row(calc('tangent-length-calculator', { find: 'r' }), 'Radius'), 7);
  near(row(calc('tangent-length-calculator', { find: 'd', r: 5, L: 12 }), 'Distance from centre'), 13);
  near(row(calc('tangent-length-calculator', { r: 5, d: 10 }), 'Angle between the two tangents ∠APB'), 60);
  bad('tangent-length-calculator', { r: 10, d: 5 }, /outside/);
  bad('tangent-length-calculator', { find: 'r', d: 5, L: 5 });
});

test('heights and distances (NCERT ch. 9)', () => {
  near(row(calc('heights-and-distances'), 'Height'), 15 * S3);
  near(row(calc('heights-and-distances', { mode: 'd', a1: 45, h: 50 }), 'Horizontal distance'), 50);
  near(row(calc('heights-and-distances', { mode: 'ang', h: 30, d: 28.5, eye: 1.5 }), 'Angle of elevation'), 45);
  near(row(calc('heights-and-distances', { mode: 'ang', h: 10, d: 10 * S3 }), 'Angle of elevation'), 30);
  const two = calc('heights-and-distances', { mode: 'two', a1: 30, a2: 60, d: 20 });
  near(row(two, 'Height'), 10 * S3);
  near(row(two, 'Distance of the nearer point from the foot'), 10);
  near(row(calc('heights-and-distances', { mode: 'two', a1: 60, a2: 30, d: 20 }), 'Height'), 10 * S3);
  near(row(calc('heights-and-distances', { mode: 'opp', a1: 30, a2: 45, d: 75 * (1 + S3) }), 'Height'), 75, 1e-9);
  near(row(calc('heights-and-distances', { d: 10, a1: 45, eye: 1.5 }), 'Height'), 11.5);
  bad('heights-and-distances', { mode: 'two', a1: 30, a2: 30 }, /different/);
  bad('heights-and-distances', { mode: 'd', h: 1, eye: 2 }, /eye height/);
});

test('combination of solids (NCERT ch. 12, π = 22/7)', () => {
  const toy = calc('combined-solids-calculator', { shape: 'cone-hemi', r: 3.5, h2: 12, pi: '22/7' });
  near(row(toy, 'Total surface area'), 214.5);
  near(row(toy, 'Volume'), 154 + 89.8333333333333, 1e-9);
  near(row(toy, 'Total height'), 15.5);
  const hollow = calc('combined-solids-calculator', { shape: 'cyl-out', r: 3.5, h1: 10, pi: '22/7' });
  near(row(hollow, 'Total surface area'), 374);
  const tent = calc('combined-solids-calculator', { shape: 'cone-cyl', r: 2, h1: 2.1, h2: Math.sqrt(2.8 ** 2 - 4), pi: '22/7' });
  near(row(tent, 'Surface area without the base'), 44, 1e-9);
  near(row(calc('combined-solids-calculator'), 'Total surface area'), 106.75 * Math.PI);
  bad('combined-solids-calculator', { shape: 'cyl-out', r: 6, h1: 10 }, /2r/);
});

test('melting and recasting', () => {
  assert.equal(row(calc('melt-recast-solids', { pi: '22/7' }), 'Number of new solids'), 1500);
  assert.equal(row(calc('melt-recast-solids'), 'Number of new solids'), 1500);
  near(row(calc('melt-recast-solids', { find: 'h', s1: 'sphere', a1: 4.2, s2: 'cylinder', a2: 6 }), 'Height of each new solid'), 2.744);
  assert.equal(row(calc('melt-recast-solids', { s1: 'hemisphere', a1: 9, s2: 'cylinder', a2: 1.5, b2: 4 }), 'Number of new solids'), 54);
  near(row(calc('melt-recast-solids', { find: 'r', s1: 'sphere', a1: 3, s2: 'cylinder', b2: 36 }), 'Radius of each new solid'), 1);
  near(row(calc('melt-recast-solids', { find: 'r', s1: 'sphere', a1: 6, s2: 'sphere', cnt: 8 }), 'Radius of each new solid'), 3);
  near(row(calc('melt-recast-solids', { find: 'r', s1: 'cube', a1: 4, s2: 'cube', cnt: 8 }), 'Side of each new solid'), 2);
  bad('melt-recast-solids', { find: 'r', s2: 'cuboid' }, /height/);
  bad('melt-recast-solids', { find: 'h', s2: 'sphere' }, /Only/);
});

// ---- Coordinate geometry ----
test('section formula (NCERT)', () => {
  assert.equal(row(calc('section-formula-calculator'), 'Point dividing AB internally in 3 : 1'), '(7, 3)');
  const ex = calc('section-formula-calculator', { find: 'ex', A: '1, -2, 3', B: '3, 4, -5', m: 2, n: 3 });
  assert.equal(row(ex, 'Point dividing AB externally in 2 : 3'), '(-3, -14, 19)');
  assert.equal(ex.out.table.rows.length, 3);
  const yz = calc('section-formula-calculator', { find: 'x0', A: '-2, 4, 7', B: '3, -5, 8' });
  assert.equal(row(yz, 'Ratio AP : PB'), '2 : 3');
  assert.equal(row(yz, 'Point of division P'), '(0, 0.4, 7.4)');
  const ya = calc('section-formula-calculator', { find: 'x0', A: '5, -6', B: '-1, -4' });
  assert.equal(row(ya, 'Ratio AP : PB'), '5 : 1');
  assert.equal(row(ya, 'Point of division P'), '(0, -4.333333333)');
  const rp = calc('section-formula-calculator', { find: 'ratio', A: '-3, 10', B: '6, -8', P: '-1, 6' });
  assert.equal(row(rp, 'Ratio AP : PB'), '2 : 7');
  assert.equal(row(rp, 'Division'), 'Internal');
  assert.equal(row(calc('section-formula-calculator', { find: 'y0', A: '1, 2', B: '3, 4' }), 'Division'), 'External');
  bad('section-formula-calculator', { find: 'ratio', A: '-3, 10', B: '6, -8', P: '0, 0' }, /does not lie/);
  bad('section-formula-calculator', { find: 'ex', m: 2, n: 2 }, /different/);
  bad('section-formula-calculator', { A: '1, 2, 3' }, /same number/);
  bad('section-formula-calculator', { find: 'z0' }, /3D/);
  bad('section-formula-calculator', { find: 'y0', A: '1, 2', B: '5, 2' }, /parallel/);
});

test('triangle centres', () => {
  const r = calc('triangle-centres-calculator');
  assert.equal(row(r, 'Incentre I'), '(1, 1)');
  assert.equal(row(r, 'Circumcentre O'), '(2, 1.5)');
  assert.equal(row(r, 'Orthocentre H'), '(0, 0)');
  assert.equal(row(r, 'Centroid G'), '(1.333333333, 1)');
  const eq = calc('triangle-centres-calculator', { x2: 2, y2: 0, x3: 1, y3: S3 });
  for (const l of ['Centroid G', 'Incentre I', 'Circumcentre O', 'Orthocentre H']) assert.equal(row(eq, l), '(1, 0.5773502692)');
  bad('triangle-centres-calculator', { x3: 8, y3: 0 }, /collinear/);
});

test('collinearity', () => {
  assert.match(row(calc('collinearity-checker'), 'Collinear?'), /^Yes/);
  const r = calc('collinearity-checker', { x1: 1, y1: 5, x2: 2, y2: 3, x3: -2, y3: -11 });
  assert.equal(row(r, 'Collinear?'), 'No');
  assert.equal(row(r, 'Area of triangle ABC'), 11);
  assert.equal(row(calc('collinearity-checker', { x2: 1, y2: 4 }), 'Slope AB'), 'Undefined (vertical)');
});

test('angle between two lines', () => {
  const r = calc('angle-between-two-lines');
  near(row(r, 'Acute angle θ'), Math.atan(7) * 180 / Math.PI);
  near(row(r, 'tan θ'), 7);
  assert.equal(row(r, 'Slopes m₁, m₂'), '0.5, -3');
  near(row(calc('angle-between-two-lines', { l1: 'sqrt(3)x + y = 1', l2: 'x + sqrt(3)y = 1' }), 'Acute angle θ'), 30);
  const p = calc('angle-between-two-lines', { l1: 'x + y = 1', l2: 'x - y = 2' });
  assert.equal(row(p, 'Relation'), 'Perpendicular');
  assert.equal(row(p, 'Acute angle θ'), 90);
  assert.equal(row(p, 'Point of intersection'), '(1.5, -0.5)');
  assert.equal(row(calc('angle-between-two-lines', { l1: 'y = 2x + 1', l2: '4x - 2y + 7 = 0' }), 'Relation'), 'Parallel');
  assert.equal(row(calc('angle-between-two-lines', { l1: 'x + y = 1', l2: '2x + 2y - 2 = 0' }), 'Relation'), 'Coincident (the same line)');
  assert.equal(row(calc('angle-between-two-lines', { l1: 'x = 2', l2: 'y = 1' }), 'Slopes m₁, m₂'), 'not defined, 0');
  bad('angle-between-two-lines', { l1: 'x^2 + y = 1' }, /straight-line/);
});

test('point–line distance, parallel lines, foot and image (NCERT)', () => {
  near(row(calc('point-line-distance'), 'Distance'), 0.6);
  assert.equal(row(calc('point-line-distance', { x0: 2, y0: -5 }), 'Position'), 'On the line');
  near(row(calc('parallel-lines-distance'), 'Distance between the lines'), 0.9);
  bad('parallel-lines-distance', { l2: 'x + y = 1' }, /not parallel/);
  const f = calc('foot-of-perpendicular-image');
  assert.equal(row(f, 'Foot of the perpendicular'), '(1.1, 1.7)');
  assert.equal(row(f, 'Image (reflection) of the point'), '(1.2, 1.4)');
  assert.equal(row(f, 'Perpendicular through the point'), '3x + y − 5 = 0');
});

test('line equation in all forms', () => {
  const r = calc('line-equation-forms');
  assert.equal(row(r, 'General form'), '2x − y + 1 = 0');
  assert.equal(row(r, 'Slope-intercept form'), 'y = 2x + 1');
  assert.equal(row(calc('line-equation-forms', { mode: 'gen', v: 'sqrt(3)x + y - 8 = 0' }), 'Normal form'), 'x cos 30° + y sin 30° = 4');
  const i = calc('line-equation-forms', { mode: 'int', v: '4, 6' });
  assert.equal(row(i, 'General form'), '3x + 2y − 12 = 0');
  assert.equal(row(i, 'Intercept form'), 'x/4 + y/6 = 1');
  assert.equal(row(calc('line-equation-forms', { mode: 'ps', v: '-2, 3, -4' }), 'General form'), '4x + y + 5 = 0');
  const h = calc('line-equation-forms', { mode: 'normal', v: '3, 90' });
  assert.equal(row(h, 'General form'), 'y − 3 = 0');
  assert.equal(row(h, 'x-intercept'), 'None (horizontal line)');
  const v = calc('line-equation-forms', { v: '2, 1, 2, 5' });
  assert.equal(row(v, 'Slope-intercept form'), 'x = 2 (vertical line)');
  assert.equal(row(v, 'Inclination (angle with +x-axis)'), 90);
  assert.equal(row(calc('line-equation-forms', { mode: 'si', v: '-1, 0' }), 'Normal form'), 'x cos 45° + y sin 45° = 0');
  bad('line-equation-forms', { v: '1, 2, 3' }, /exactly 4/);
  bad('line-equation-forms', { v: '1, 2, 1, 2' }, /different/);
  bad('line-equation-forms', { mode: 'int', v: '0, 3' }, /non-zero/);
});

test('circle equation (NCERT)', () => {
  const r = calc('circle-equation-calculator');
  assert.equal(row(r, 'General form'), 'x² + y² + 6x − 4y − 3 = 0');
  assert.equal(row(r, 'Standard form'), '(x + 3)² + (y − 2)² = 16');
  const g = calc('circle-equation-calculator', { mode: 'gen' });
  assert.equal(row(g, 'Centre'), '(-4, -5)');
  assert.equal(row(g, 'Radius'), 7);
  const g2 = calc('circle-equation-calculator', { mode: 'gen', eq: '2x^2 + 2y^2 - 4x + 8y + 2 = 0' });
  assert.equal(row(g2, 'Centre'), '(1, -2)');
  assert.equal(row(g2, 'Radius'), 2);
  const d = calc('circle-equation-calculator', { mode: 'dia', c: '-2, 3', e2: '3, -5' });
  assert.equal(row(d, 'General form'), 'x² + y² − x + 2y − 21 = 0');
  near(row(d, 'Radius'), Math.sqrt(89) / 2);
  bad('circle-equation-calculator', { mode: 'gen', eq: 'x^2 + y^2 + 1 = 0' }, /No real circle/);
  bad('circle-equation-calculator', { mode: 'gen', eq: 'x^2 + 2y^2 = 4' }, /equal/);
  assert.equal(row(calc('circle-equation-calculator', { mode: 'gen', eq: 'x^2 + y^2 = 0' }), 'Note'), 'Radius 0: this is a point circle');
});

// ---- Conic sections ----
test('parabola (NCERT ch. 11)', () => {
  const r = calc('parabola-calculator');
  assert.equal(row(r, 'Focus'), '(3, 0)');
  assert.equal(row(r, 'Directrix'), 'x = -3');
  assert.equal(row(r, 'Length of latus rectum |4a|'), 12);
  assert.equal(row(r, 'Standard form'), 'y² = 12x');
  const d = calc('parabola-calculator', { form: 'x2', a: -4 });
  assert.equal(row(d, 'Focus'), '(0, -4)');
  assert.equal(row(d, 'Directrix'), 'y = 4');
  assert.equal(row(d, 'Opens'), 'Downward');
  assert.equal(row(d, 'Standard form'), 'x² = -16y');
  const q = calc('parabola-calculator', { form: 'quad', a: 1, h: -4, k: 3 });
  assert.equal(row(q, 'Vertex'), '(2, -1)');
  assert.equal(row(q, 'Focus'), '(2, -0.75)');
  assert.equal(row(q, 'Directrix'), 'y = -1.25');
  assert.equal(row(q, 'Expanded form'), 'x² − 4x − y + 3 = 0');
  bad('parabola-calculator', { a: 0 }, /not be 0/);
});

test('ellipse properties (NCERT ch. 11)', () => {
  const r = calc('ellipse-properties');
  near(row(r, 'Eccentricity e'), Math.sqrt(5) / 3);
  assert.equal(row(r, 'Foci'), '(4.472135955, 0) and (-4.472135955, 0)');
  near(row(r, 'Length of latus rectum 2b²/a'), 16 / 3);
  const y = calc('ellipse-properties', { A: 4, B: 25 });
  assert.equal(row(y, 'Major axis along'), 'y-direction');
  near(row(y, 'Eccentricity e'), Math.sqrt(21) / 5);
  near(row(y, 'Length of latus rectum 2b²/a'), 1.6);
  const l = calc('ellipse-properties', { given: 'len', A: 3, B: 5, h: 1, k: 2 });
  assert.equal(row(l, 'Foci'), '(1, 6) and (1, -2)');
  assert.equal(row(l, 'Equation'), '(x − 1)²/9 + (y − 2)²/25 = 1');
  assert.equal(row(calc('ellipse-properties', { A: 9, B: 9 }), 'Directrices'), 'None (this is a circle)');
});

test('hyperbola (NCERT ch. 11)', () => {
  const r = calc('hyperbola-calculator');
  assert.equal(row(r, 'Eccentricity e'), 1.25);
  assert.equal(row(r, 'Foci'), '(5, 0) and (-5, 0)');
  assert.equal(row(r, 'Length of latus rectum 2b²/a'), 4.5);
  assert.equal(row(r, 'Asymptotes'), 'y = ±0.75x');
  const y = calc('hyperbola-calculator', { axis: 'y', A: 9, B: 27 });
  assert.equal(row(y, 'Foci'), '(0, 6) and (0, -6)');
  near(row(y, 'Eccentricity e'), 2);
  near(row(y, 'Length of latus rectum 2b²/a'), 18);
  const rect = calc('hyperbola-calculator', { given: 'len', A: 2, B: 2 });
  assert.match(row(rect, 'Type'), /Rectangular/);
  assert.equal(row(rect, 'Asymptotes'), 'y = ±x');
});

test('conic identifier', () => {
  const r = calc('conic-section-identifier');
  assert.equal(row(r, 'Conic'), 'Ellipse');
  assert.equal(row(r, 'Centre'), '(2, -1)');
  assert.equal(row(r, 'Reduced form (X, Y measured from the centre)'), 'X²/9 + Y²/4 = 1');
  near(row(r, 'Eccentricity'), Math.sqrt(5) / 3);
  const h = calc('conic-section-identifier', { eq: '9x^2 - 16y^2 = 144' });
  assert.equal(row(h, 'Reduced form (X, Y measured from the centre)'), 'X²/16 − Y²/9 = 1');
  near(row(h, 'Eccentricity'), 1.25);
  const rot = calc('conic-section-identifier', { eq: '5x^2 + 4xy + 8y^2 = 36' });
  assert.equal(row(rot, 'Conic'), 'Ellipse');
  near(row(rot, 'Eccentricity'), Math.sqrt(5) / 3);
  assert.equal(row(calc('conic-section-identifier', { eq: 'y^2 = 8x' }), 'Eccentricity'), 1);
  near(row(calc('conic-section-identifier', { eq: 'xy = 4' }), 'Eccentricity'), Math.SQRT2);
  bad('conic-section-identifier', { eq: '3x + 2y = 1' }, /second-degree/);
});

// ---- 3D geometry ----
test('direction cosines and ratios (NCERT ch. 11, class 12)', () => {
  assert.equal(row(calc('direction-cosines-ratios'), 'Exact'), '(2/3, −1/3, −2/3)');
  const p = calc('direction-cosines-ratios', { mode: 'pts', p: '-2, 4, -5', q: '1, 2, 3' });
  assert.equal(row(p, 'Direction ratios'), '(3, -2, 8)');
  assert.equal(row(p, 'Exact'), '(3/√77, -2/√77, 8/√77)');
  near(row(p, 'Check l² + m² + n²'), 1, 1e-12);
  assert.equal(row(calc('direction-cosines-ratios', { mode: 'ang', p: '90, 60' }), 'Angle γ with the z-axis'), '30° or 150°');
  assert.equal(row(calc('direction-cosines-ratios', { mode: 'ang', p: '45, 45' }), 'Angle γ with the z-axis'), '90°');
  bad('direction-cosines-ratios', { mode: 'ang', p: '30, 30' }, /must not exceed 1/);
  bad('direction-cosines-ratios', { p: '0, 0, 0' }, /cannot all be 0/);
});

test('angle between lines in 3D', () => {
  near(row(calc('angle-between-lines-3d'), 'Angle θ (acute)'), Math.acos(1 / 65) * 180 / Math.PI);
  near(row(calc('angle-between-lines-3d', { b1: '3, 5, 4', b2: '1, 1, 2' }), 'cos θ'), 8 * S3 / 15);
  assert.equal(row(calc('angle-between-lines-3d', { b1: '1, 2, 3', b2: '-2, -4, -6' }), 'Relation'), 'Parallel');
  assert.equal(row(calc('angle-between-lines-3d', { b1: '1, 2, 0', b2: '-2, 1, 5' }), 'Angle θ (acute)'), 90);
});

test('planes: through three points, point distance, angles, intersection', () => {
  const r = calc('plane-through-three-points');
  assert.equal(row(r, 'Equation of the plane'), '2x + 3y − 3z = 5');
  near(row(r, 'Distance from the origin'), 5 / Math.sqrt(22));
  bad('plane-through-three-points', { A: '1, 1, -1', B: '6, 4, -5', C: '-4, -2, 3' }, /collinear/);
  const d = calc('point-plane-distance');
  near(row(d, 'Distance'), 13 / 7);
  assert.equal(row(calc('point-plane-distance', { P: '1, 0, 0', plane: 'x + y + z = 1' }), 'Position'), 'On the plane');
  near(row(calc('angle-between-planes'), 'Angle between the planes'), Math.acos(4 / 21) * 180 / Math.PI);
  near(row(calc('angle-between-planes', { mode: 'lp', pl1: '10x + 2y - 11z = 3' }), 'Angle between the line and the plane'), Math.asin(8 / 21) * 180 / Math.PI);
  assert.equal(row(calc('angle-between-planes', { pl2: '4x + 2y - 4z = 1' }), 'Relation'), 'Parallel planes');
  assert.equal(row(calc('angle-between-planes', { mode: 'lp', b: '2, 1, -2' }), 'Relation'), 'Line is perpendicular to the plane');
  const L = calc('planes-intersection-line');
  assert.equal(row(L, 'Direction (n₁ × n₂)'), '(1, -2, 1)');
  assert.equal(row(L, 'Symmetric (Cartesian) form'), 'x + 0.5 = y/(-2) = z − 1.5');
  bad('planes-intersection-line', { pl2: '2x + 2y + 2z = 7' }, /parallel/);
});

test('shortest distance between lines (NCERT)', () => {
  near(row(calc('skew-lines-shortest-distance'), 'Shortest distance'), 3 / Math.SQRT2);
  const p = calc('skew-lines-shortest-distance', { a1: '1, 2, -4', b1: '2, 3, 6', a2: '3, 3, -5', b2: '2, 3, 6' });
  near(row(p, 'Shortest distance'), Math.sqrt(293) / 7);
  assert.equal(row(p, 'Relation'), 'Parallel lines');
  const i = calc('skew-lines-shortest-distance', { a1: '0, 0, 0', b1: '1, 0, 0', a2: '1, 1, 0', b2: '0, 1, 0' });
  assert.equal(row(i, 'Relation'), 'Intersecting lines');
  assert.equal(row(i, 'Point of intersection'), '(1, 0, 0)');
  bad('skew-lines-shortest-distance', { b2: '0, 0, 0' }, /zero/);
});

// ---- Vectors ----
test('scalar and vector triple products, vector areas (NCERT)', () => {
  const s = calc('scalar-triple-product');
  assert.equal(row(s, '[a b c] = a · (b × c)'), -10);
  assert.equal(row(s, 'Volume of parallelepiped |[a b c]|'), 10);
  const cp = calc('scalar-triple-product', { mode: 'pts', a: '0, -1, -1', b: '4, 5, 1', c: '3, 9, 4', d: '-4, 4, 4' });
  assert.match(row(cp, 'Coplanar?'), /^Yes/);
  const [a, b, c] = [[1, 2, 3], [2, -1, 1], [0, 1, -2]];
  const v = calc('vector-triple-product');
  assert.equal(row(v, 'a × (b × c)'), `(${cross(a, cross(b, c)).join(', ')})`);
  assert.equal(row(v, '(a × b) × c'), `(${cross(cross(a, b), c).join(', ')})`);
  near(row(calc('vector-area-calculator'), 'Area of parallelogram'), Math.sqrt(42));
  near(row(calc('vector-area-calculator', { mode: 'diag', a: '2, -1, 1', b: '3, 4, -1' }), 'Area of parallelogram'), Math.sqrt(155) / 2);
  near(row(calc('vector-area-calculator', { mode: 'pts', a: '1, 1, 1', b: '1, 2, 3', c: '2, 3, 1' }), 'Area of triangle ABC'), Math.sqrt(21) / 2);
  assert.equal(row(calc('vector-area-calculator', { a: '3, 0', b: '0, 4' }), 'Area of parallelogram'), 12);
  assert.equal(row(calc('vector-area-calculator', { a: '1, 2, 3', b: '2, 4, 6' }), 'Note'), 'The vectors are parallel, so the area is 0');
});
