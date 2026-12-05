import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { segmentArea, solveTriangle, tankVolume, parseAngle, toDMS, specialTrig, circleFrom3, convertCoords } from '../../site/src/lib/geometry-calc.js';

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
const N = { a: null, b: null, c: null, A: null, B: null, C: null };

test('lib: triangle solver cases', () => {
  const sss = solveTriangle({ ...N, a: 3, b: 4, c: 5 });
  assert.equal(sss.case, 'SSS');
  near(sss.solutions[0].C, 90);
  const sas = solveTriangle({ ...N, b: 5, c: 6, A: 60 });
  assert.equal(sas.case, 'SAS');
  near(sas.solutions[0].a, Math.sqrt(31));
  const asa = solveTriangle({ ...N, c: 10, A: 45, B: 45 });
  near(asa.solutions[0].a, 10 / Math.SQRT2);
  const ssa = solveTriangle({ ...N, a: 7, b: 10, A: 40 });
  assert.equal(ssa.case, 'SSA');
  assert.equal(ssa.solutions.length, 2);
  near(ssa.solutions[0].B + ssa.solutions[1].B, 180);
  assert.equal(solveTriangle({ ...N, a: 10, b: 7, A: 40 }).solutions.length, 1);
  assert.throws(() => solveTriangle({ ...N, a: 3, b: 10, A: 40 }), /./);
  assert.throws(() => solveTriangle({ ...N, a: 1, b: 2, c: 5 }), /./);
  assert.throws(() => solveTriangle({ ...N, A: 60, B: 60, C: 60 }), /./);
});

test('lib: tank volumes', () => {
  const h = tankVolume('hcyl', { d: 2, len: 1 }, 1);
  near(h.filled, Math.PI / 2);
  near(h.total, Math.PI);
  near(tankVolume('vcyl', { d: 2, h: 4 }, 1).filled, Math.PI);
  near(tankVolume('sphere', { d: 2 }, 1).filled, (2 * Math.PI) / 3);
  near(tankVolume('rect', { len: 2, w: 3, h: 4 }, null).filled, 24);
  near(segmentArea(1, Math.PI), Math.PI / 2);
});

test('lib: angles, exact trig, circles and coordinates', () => {
  near(parseAngle('12° 30\' 36"'), 12.51);
  near(parseAngle('-12 30 0'), -12.5);
  assert.throws(() => parseAngle('abc'));
  assert.equal(toDMS(12.51), '12° 30′ 36″');
  const t = specialTrig(30);
  assert.equal(t.sin, '1/2');
  assert.equal(t.cos, '√3/2');
  assert.equal(specialTrig(90).tan, 'Not defined');
  assert.equal(specialTrig(31), null);
  const c = circleFrom3([0, 0], [4, 0], [0, 3]);
  assert.deepEqual([c.cx, c.cy, c.r], [2, 1.5, 2.5]);
  assert.throws(() => circleFrom3([0, 0], [1, 1], [2, 2]), /collinear/i);
  near(convertCoords('cart2', [3, 4]).polar[0], 5);
  assert.deepEqual(convertCoords('sph', [1, Math.PI / 2, Math.PI / 2]).cart3, [0, 1, 0]);
  near(convertCoords('cart3', [0, 0, -2]).sph[1], Math.PI);
});

test('tools: 2D and 3D shapes', () => {
  near(row(calc('circle-calculator'), 'Area'), 49 * Math.PI);
  near(row(calc('circle-calculator'), 'Semicircle perimeter (arc + diameter)'), 7 * (Math.PI + 2));
  near(row(calc('circle-calculator'), 'Quarter-circle perimeter (arc + two radii)'), 7 * (Math.PI / 2 + 2));
  near(row(calc('regular-polygon-calculator'), 'Area'), 24 * Math.sqrt(3));
  near(row(calc('cone-calculator'), 'Slant height'), 5);
  near(row(calc('sphere-calculator'), 'Volume'), (500 / 3) * Math.PI);
  near(row(calc('torus-calculator'), 'Volume'), 2 * Math.PI ** 2 * 10 * 9, 1e-6);
});

test('tools: triangles and trig', () => {
  const s = calc('triangle-solver');
  assert.equal(row(s, 'Case'), 'SSA');
  assert.equal(row(s, 'Number of triangles'), 2);
  assert.equal(s.out.table.rows[0].length, 3);
  const right = calc('triangle-solver', { a: 3, b: 4, c: 5, A: '', B: '', C: '' });
  near(row(right, 'Height to side a'), 4);
  near(row(right, 'Height to side b'), 3);
  near(row(right, 'Height to side c'), 2.4);
  near(row(right, 'Median to side a'), Math.sqrt(73) / 2);
  assert.equal(calc('triangle-solver', { a: '', b: '', c: '', A: '', B: '', C: '' }).ok, false);
  assert.equal(row(calc('right-triangle-calculator'), 'Pythagorean triple'), 'Yes');
  assert.equal(row(calc('right-triangle-calculator', { a: 2, b: 2 }), 'Pythagorean triple'), 'No');
  assert.equal(row(calc('trig-functions-calculator', { x: 90 }), 'tan'), 'Not defined');
  assert.equal(row(calc('trig-functions-calculator', { x: 30 }), 'sin'), '1/2 ≈ 0.5');
  assert.equal(row(calc('unit-circle-calculator'), 'Point (cos θ, sin θ)'), '(−√2/2, √2/2)');
});

test('tools: circles, coordinates and tank', () => {
  assert.equal(row(calc('circle-from-three-points'), 'Centre'), '(2, 1.5)');
  near(row(calc('circular-segment-calculator'), 'Distance from centre to chord'), 6);
  near(row(calc('arc-length-calculator'), 'Sector perimeter'), 20 + 5 * Math.PI);
  near(row(calc('arc-length-calculator', { t: 360 }), 'Sector perimeter'), 20 * Math.PI);
  near(row(calc('polygon-area-coordinates'), 'Area'), 12);
  near(row(calc('slope-angle-converter', { x: 45 }), 'Percent grade'), 100);
  const t = calc('tank-volume-calculator', { shape: 'hcyl', d: 2, len: 1, fill: 1, u: 'm' });
  near(row(t, 'Filled volume'), 500 * Math.PI, 1e-6);
  near(row(t, 'Fill level'), 50);
});
