import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTool } from '../../site/src/registry.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import tools from '../../site/src/tools/physics-more-b.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { parsePoints, analyseVT } from '../../site/src/lib/physics-more-mechanics.js';
import { ERROR_EXPERIMENTS, parseQuantities, plusMinus, resultError } from '../../site/src/lib/physics-more-practical.js';
import { lensReadings, surface, sphere, slab, surfacePower, imageNature } from '../../site/src/lib/physics-more-b-optics.js';
import { heatGas, mixture, energyPerMolecule } from '../../site/src/lib/physics-more-b-gas.js';
import { wireForce, dipoleInField, magnetFields, reductionFactor } from '../../site/src/lib/physics-more-b-magnetism.js';

const R = 8.314462618;
const close = (a, b, tol = 1e-5) => assert.ok(b === 0 ? Math.abs(a) < 1e-12 : Math.abs(a - b) <= tol * Math.abs(b), `${a} ≉ ${b}`);
const tool = (id) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing tool ${id}`);
  return t;
};
const go = (id, raw = {}) => {
  const t = tool(id);
  const r = run(t, { ...defaults(t), ...raw });
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const bad = (id, raw, re) => {
  const t = tool(id);
  const r = run(t, { ...defaults(t), ...raw });
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(raw)}`);
  assert.match(r.error, re);
};
const row = (out, re) => {
  const r = out.rows.find((x) => re.test(x.label));
  assert.ok(r, `no row ${re} in ${out.rows.map((x) => x.label).join(' | ')}`);
  return r;
};
const val = (out, re) => row(out, re).value;

test('pack tools are valid and sit in the declared physics topics', () => {
  const groups = {
    'velocity-time-graph-analyser': 'Kinematics',
    'practical-result-error': 'Units, measurement and errors',
    'lens-focal-length-practical': 'Ray optics and instruments',
    'refraction-spherical-surface': 'Ray optics and instruments',
    'gas-specific-heats-dof': 'Heat and thermodynamics',
    'magnetic-force-torque-dipole': 'Magnetism and induction',
  };
  assert.deepEqual(tools.map((t) => t.id), Object.keys(groups));
  for (const t of tools) {
    assert.deepEqual(validateTool(t), [], t.id);
    assert.equal(t.group, groups[t.id]);
    assert.ok(CATEGORY_BY_ID.physics.topics.includes(t.group), `${t.id}: "${t.group}" is not a physics topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: description is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
  }
});

// ---- Velocity–time graph ----

test('v–t graph, default: displacement 91 m, distance 124 m, average speed 6.2 m/s, turning point at 14.5 s', () => {
  const out = go('velocity-time-graph-analyser');
  assert.equal(val(out, /Total displacement/), 91);
  assert.equal(val(out, /Total distance/), 124);
  assert.equal(val(out, /Average velocity/), 4.55);
  assert.equal(val(out, /Average speed/), 6.2);
  assert.equal(val(out, /Final position/), 91);
  assert.equal(val(out, /Maximum speed/), 10);
  assert.match(row(out, /Maximum speed/).hint, /t = 5 s/);
  assert.equal(val(out, /Turning point 1/), 't = 14.5 s, x = 107.5 m');
  assert.deepEqual(out.table.rows, [
    [0, 5, 2, 25, 25, 25],
    [5, 12, 0, 70, 70, 95],
    [12, 16, -4, 8, 17, 103],
    [16, 20, 1.5, -12, 12, 91],
  ]);
});

test('v–t graph: the start position shifts positions only; times need not start at 0', () => {
  const out = go('velocity-time-graph-analyser', { points: '2, 3\n4, 3', x0: '10' });
  assert.equal(val(out, /Total displacement/), 6);
  assert.equal(val(out, /Final position/), 16);
  assert.equal(val(out, /Average speed/), 3);
  assert.match(val(out, /Turning points/), /None/);
  assert.deepEqual(out.table.rows, [[2, 4, 0, 6, 6, 16]]);
});

test('v–t graph: reversal at a zero vertex, a touch that does not reverse, and a rest period', () => {
  const rev = analyseVT([[0, 5], [4, 0], [8, -5]], 0);
  assert.deepEqual(rev.events, [{ t: 4, x: 10, turning: true }]);
  assert.equal(rev.disp, 0);
  assert.equal(rev.dist, 20);
  assert.ok(analyseVT([[0, 5], [4, 0], [8, 5]], 0).events.every((e) => !e.turning));
  const rest = analyseVT([[0, 5], [2, 0], [4, 0], [6, -5]], 0);
  assert.deepEqual(rest.events.filter((e) => e.turning), [{ t: 2, x: 5, turning: true }]);
  assert.equal(rest.dist, 10);
});

test('v–t graph: a zero crossing inside a segment splits the distance (v 10 → −3 over 7 s)', () => {
  const r = analyseVT([[0, 0], [5, 10], [12, -3]], 0);
  const ts = 5 + (10 * 7) / 13;
  close(r.events.find((e) => e.turning).t, ts, 1e-12);
  close(r.disp, 25 + 24.5, 1e-12);
  close(r.dist, 25 + (10 * (ts - 5)) / 2 + (3 * (12 - ts)) / 2, 1e-12);
});

test('v–t graph: many turning points are capped in the listing; bad data is rejected', () => {
  const zigzag = Array.from({ length: 20 }, (_, i) => `${i}, ${i % 2 ? -4 : 4}`).join('\n');
  const out = go('velocity-time-graph-analyser', { points: zigzag });
  assert.equal(out.rows.filter((r) => /^Turning point \d/.test(r.label)).length, 8);
  assert.match(val(out, /More turning points/), /11 more/);
  bad('velocity-time-graph-analyser', { points: '0, 0' }, /at least 2 lines/);
  bad('velocity-time-graph-analyser', { points: '0, 0\n0, 5' }, /line 2: the time must be larger/);
  bad('velocity-time-graph-analyser', { points: '0, 0\n5, abc' }, /not a number/);
  bad('velocity-time-graph-analyser', { points: '0, 0, 1\n5, 2' }, /expected 2/);
  bad('velocity-time-graph-analyser', { points: '0, 1e10\n1, 5' }, /between/);
  assert.throws(() => parsePoints('1, 2\n1, 3'), /larger than on the previous line/);
});

// ---- Practical result with percentage error ----

test('plusMinus: one significant figure for the error (two when it starts with 1), value to the same place', () => {
  assert.equal(plusMinus(2.70617, 0.0489686), '2.71 ± 0.05');
  assert.equal(plusMinus(9.77164, 0.107002), '9.77 ± 0.11');
  assert.equal(plusMinus(343.04, 2.718), '343 ± 3');
  assert.equal(plusMinus(2706.17, 48.9686), '2710 ± 50');
  assert.equal(plusMinus(20, 0.277778), '20.0 ± 0.3');
  assert.equal(plusMinus(5, 0.096), '5.0 ± 0.1');
  assert.equal(plusMinus(2.04204e-6, 1.25035e-7), '(2.04 ± 0.13) × 10⁻⁶');
  assert.equal(plusMinus(9.9822e10, 7.08736e9), '(1.00 ± 0.07) × 10¹¹');
  assert.equal(plusMinus(-35, 5), '-35 ± 5');
  assert.equal(plusMinus(5, 0), '5 ± 0');
  assert.equal(plusMinus(1, 1e-20), '1 ± 0');
});

test('practical result, default density: 2.71 ± 0.05 g/cm³ (1.8%), diameter dominates', () => {
  const out = go('practical-result-error');
  assert.equal(out.rows[0].value, '2.71 ± 0.05 g/cm³');
  close(val(out, /Calculated value/), (4 * 30.2) / (Math.PI * 1.52 ** 2 * 6.15));
  close(val(out, /Relative error/), 0.1 / 30.2 + (2 * 0.01) / 1.52 + 0.01 / 6.15, 1e-3);
  close(val(out, /Percentage error/), 1.81, 1e-3);
  assert.equal(val(out, /In SI units/), '2710 ± 50 kg/m³');
  assert.deepEqual(out.table.rows.map((r) => r[0]), ['m (g)', 'd (cm)', 'l (cm)']);
  assert.deepEqual(out.table.rows.map((r) => r[3]), [1, -2, -1]);
  assert.deepEqual(out.table.rows.map((r) => r[5]), ['', '◄ largest', '']);
  close(out.table.rows.reduce((a, r) => a + r[4], 0), 100, 1e-3);
});

test('practical result: the seven formulas against hand calculations', () => {
  const g = (experiment, values, n = '20') => go('practical-result-error', { experiment, values, n });
  const rho = g('resistivity', 'R = 5.2 ± 0.1\nd = 0.50 ± 0.01\nL = 50.0 ± 0.1');
  assert.equal(rho.rows[0].value, '(2.04 ± 0.13) × 10⁻⁶ Ω·m');
  const pend = g('pendulum', 'L = 100 ± 0.1\nt = 20.1 ± 0.1', '10');
  assert.equal(pend.rows[0].value, '9.77 ± 0.11 m/s²');
  close(val(pend, /Calculated value/), (4 * Math.PI ** 2 * 1) / 2.01 ** 2);
  const young = g('young', 'M = 1.0 ± 0.01\nL = 100 ± 0.1\nd = 0.50 ± 0.01\nl = 0.50 ± 0.01');
  assert.equal(young.rows[0].value, '(1.00 ± 0.07) × 10¹¹ N/m²');
  close(val(young, /Percentage error/), 7.1, 1e-3);
  const tension = g('tension', 'r = 0.5 ± 0.01\nh = 3.0 ± 0.05\nrho = 1.0 ± 0.01');
  close(val(tension, /Calculated value/), 0.0735, 1e-9);
  assert.equal(tension.rows[0].value, '0.074 ± 0.003 N/m');
  assert.equal(go('practical-result-error', { experiment: 'tension', values: 'r = 0.5 ± 0.01\nh = 3.0 ± 0.05\nρ = 1.0 ± 0.01' }).rows[0].value, tension.rows[0].value);
  const sound = g('sound', 'f = 512 ± 1\nl1 = 16.0 ± 0.1\nl2 = 49.5 ± 0.1');
  assert.equal(sound.rows[0].value, '343 ± 3 m/s');
  const focal = g('focal', 'u = 30 ± 0.5\nv = 60 ± 0.5');
  assert.equal(focal.rows[0].value, '20.0 ± 0.3 cm');
  close(val(focal, /Maximum absolute error/), 400 * (0.5 / 900 + 0.5 / 3600), 1e-5);
});

test('practical result: effective exponents of the resonance and focal-length formulas sum the errors correctly', () => {
  const sound = resultError('sound', 'f = 512 ± 1\nl1 = 16.0 ± 0.1\nl2 = 49.5 ± 0.1', {});
  close(sound.rel, 1 / 512 + 0.2 / 33.5, 1e-12);
  close(sound.abs, sound.value * sound.rel, 1e-12);
  const focal = resultError('focal', 'u = 30 ± 0.5\nv = 60 ± 0.5', {});
  close(focal.abs, 20 ** 2 * (0.5 / 30 ** 2 + 0.5 / 60 ** 2), 1e-12);
  assert.deepEqual(Object.keys(ERROR_EXPERIMENTS), ['density', 'resistivity', 'pendulum', 'young', 'tension', 'sound', 'focal']);
});

test('practical result: zero errors, and every kind of bad line is explained', () => {
  const out = go('practical-result-error', { values: 'm = 30.2 +- 0\nd = 1.52 +/- 0\nl = 6.15 ± 0' });
  assert.equal(out.rows[0].value, '2.70617 ± 0 g/cm³');
  assert.equal(val(out, /Percentage error/), 0);
  bad('practical-result-error', { experiment: 'pendulum' }, /"m" is not used by this experiment.*L = value ± error \(cm\), t = value ± error \(s\)/);
  bad('practical-result-error', { values: 'm = 30.2 ± 0.1\nd = 1.52 ± 0.01' }, /add l/);
  bad('practical-result-error', { values: 'm = 30.2 ± 0.1\nm = 30.2 ± 0.1\nd = 1\nl = 1' }, /m appears more than once/);
  bad('practical-result-error', { values: 'm = 30.2 ± 0.1\nd = 1.52 ± -0.01\nl = 6.15 ± 0.01' }, /error of d must be zero or a positive/);
  bad('practical-result-error', { values: 'm = 30.2 g ± 0.1\nd = 1.52 ± 0.01\nl = 6.15 ± 0.01' }, /without units \(the unit is fixed: g\)/);
  bad('practical-result-error', { values: 'm = 0 ± 0.1\nd = 1.52 ± 0.01\nl = 6.15 ± 0.01' }, /must be a positive number/);
  bad('practical-result-error', { values: 'm 30.2\nd = 1.52 ± 0.01\nl = 6.15 ± 0.01' }, /write "symbol = value ± error"/);
  bad('practical-result-error', { experiment: 'sound', values: 'f = 512 ± 1\nl1 = 49.5 ± 0.1\nl2 = 16.0 ± 0.1' }, /l2 must be larger than the first/);
  assert.deepEqual(parseQuantities('R = 5 ± 0.1\nd = 0.5 ± 0.01\nL = 50 ± 0.1', ERROR_EXPERIMENTS.resistivity).d, { x: 0.5, dx: 0.01 });
  assert.deepEqual(parseQuantities('f = 512 ± 1\nl₁ = 16 ± 0.1\nl₂ = 49.5 ± 0.1', ERROR_EXPERIMENTS.sound).l2, { x: 49.5, dx: 0.1 });
});

// ---- Focal length practicals ----

test('focal length u–v: default readings give f ≈ 20 cm with a small spread', () => {
  const out = go('lens-focal-length-practical');
  close(val(out, /Mean focal length/), 20.0005, 1e-5);
  close(val(out, /Mean absolute deviation/), 0.00565, 1e-2);
  close(val(out, /Power/), 5, 1e-3);
  assert.equal(val(out, /Nature/), 'Convex (converging)');
  assert.equal(val(out, /Result with error/), '20.001 ± 0.006 cm');
  assert.equal(out.table.rows.length, 5);
  assert.deepEqual(out.table.rows[1].slice(0, 6), [2, 40, 40, 0.025, 0.025, 20]);
  close(out.table.rows[0][3], 1 / 30, 1e-4);
  close(out.table.rows[0][4], 1 / 60, 1e-4);
});

test('focal length: the displacement method, a lens in contact, a single reading and the marked value', () => {
  const disp = go('lens-focal-length-practical', { method: 'displacement', data: '100, 40\n100, 42\n90, 30' });
  assert.deepEqual(disp.table.rows.map((r) => r[3]), [21, 20.59, 20]);
  close(val(disp, /Mean focal length/), (21 + 20.59 + 20) / 3, 1e-5);
  const contact = go('lens-focal-length-practical', { method: 'contact', data: '40, 20\n30, 15', accepted: '30' });
  assert.deepEqual(contact.table.rows.map((r) => r[3]), [-40, -30]);
  assert.equal(val(contact, /Mean focal length of the concave lens/), -35);
  assert.equal(val(contact, /Nature/), 'Concave (diverging)');
  close(val(contact, /Power/), -100 / 35, 1e-5);
  close(val(contact, /marked value/), (100 * 5) / 30, 1e-2);
  const single = go('lens-focal-length-practical', { data: '30, 60' });
  assert.equal(val(single, /Mean focal length/), 20);
  assert.ok(!single.rows.some((r) => /deviation|Percentage error/.test(r.label)));
  const f = lensReadings('displacement', [[100, 40]])[0].f;
  assert.equal(f, 21);
});

test('focal length: impossible readings name the line and the rule', () => {
  bad('lens-focal-length-practical', { data: '30, 60\n40, -40' }, /line 2: u and v must be positive/);
  bad('lens-focal-length-practical', { method: 'displacement', data: '30, 60' }, /line 1: D must be positive.*smaller than D/);
  bad('lens-focal-length-practical', { method: 'contact' }, /line 1: F must be larger than f₁/);
  bad('lens-focal-length-practical', { data: '30, 60, 1' }, /expected 2/);
  bad('lens-focal-length-practical', { data: Array(16).fill('30, 60').join('\n') }, /at most 15 lines/);
});

// ---- Refraction at spherical surfaces ----

test('single surface: air to glass R = +15 cm, u = −60 cm gives v = 90 cm, m = −1', () => {
  const out = go('refraction-spherical-surface');
  assert.equal(val(out, /Image distance/), 90);
  assert.equal(val(out, /Magnification/), -1);
  assert.equal(val(out, /Nature/), 'real, inverted, same size');
  close(val(out, /Surface power/), 100 / 30, 1e-5);
});

test('single surface: NCERT example (n = 1.5, R = 20 cm, source 100 cm away) images 100 cm beyond', () => {
  const out = go('refraction-spherical-surface', { u: '-100', R: '20' });
  assert.equal(val(out, /Image distance/), 100);
  close(val(out, /Magnification/), -2 / 3);
  assert.equal(val(out, /Nature/), 'real, inverted, diminished');
});

test('single surface: plane surface is apparent depth, concave surface is virtual, focal point gives infinity', () => {
  const plane = surface(1.33, 1, -12, 0);
  close(plane.v, -12 / 1.33, 1e-12);
  assert.equal(plane.m, 1);
  assert.equal(surfacePower(1.33, 1, 0), 0);
  assert.equal(go('refraction-spherical-surface', { n1: '1.33', n2: '1', u: '-12', R: '0' }).rows[3].value, 0);
  const concave = go('refraction-spherical-surface', { R: '-20', u: '-30' });
  close(val(concave, /Image distance/), -180 / 7, 1e-5);
  assert.equal(val(concave, /Nature/), 'virtual, erect, diminished');
  const focal = go('refraction-spherical-surface', { u: '-30', R: '15' });
  assert.equal(val(focal, /Image distance/), 'at infinity');
  assert.match(val(focal, /Nature/), /at infinity/);
  assert.equal(imageNature(0, 1), 'on the surface itself');
});

test('glass sphere: n = 1.5, r = 5 cm; the focus of a ball lens is r/2 behind the back surface', () => {
  const out = go('refraction-spherical-surface', { mode: 'sphere' });
  close(val(out, /Final image distance/), 3.478261, 1e-5);
  assert.equal(val(out, /Image from the first surface/), 18);
  assert.equal(val(out, /Object for the second surface/), 8);
  close(val(out, /Overall magnification/), (18 * (80 / 23)) / (-60 * 8), 1e-5);
  assert.equal(val(out, /Nature of the final/), 'real, inverted, diminished');
  close(sphere(1, 1.5, -1e12, 5).v2, 2.5, 1e-6);
});

test('glass sphere: parallel rays inside the sphere, and an image that falls on the back surface', () => {
  const inside = sphere(1, 1.5, -10, 5);
  assert.equal(inside.v1, Infinity);
  assert.equal(inside.v2, 10);
  assert.equal(inside.m, -1);
  const out = go('refraction-spherical-surface', { mode: 'sphere', u: '-10' });
  assert.equal(val(out, /Image from the first surface/), 'at infinity');
  const onSurface = sphere(1, 2.5, -20, 5);
  assert.deepEqual([onSurface.v1, onSurface.u2, onSurface.v2], [10, 0, 0]);
  close(onSurface.m, -0.2, 1e-12);
});

test('slab: n = 1.5, i = 40°, t = 6 cm gives r = 25.37°, lateral shift 1.677 cm, normal shift 2 cm', () => {
  const out = go('refraction-spherical-surface', { mode: 'slab' });
  const r = Math.asin(Math.sin((40 * Math.PI) / 180) / 1.5);
  close(val(out, /Angle of refraction/), (r * 180) / Math.PI, 1e-5);
  close(val(out, /Lateral shift/), (6 * Math.sin((40 * Math.PI) / 180 - r)) / Math.cos(r), 1e-5);
  assert.equal(val(out, /Normal shift/), 2);
  const normal = slab(1, 1.5, 0, 6);
  assert.deepEqual([normal.r, normal.lateral, normal.normal], [0, 0, 2]);
  assert.equal(slab(1, 1, 70, 6).lateral, 0);
});

test('refraction: total internal reflection and a zero object distance are explained', () => {
  bad('refraction-spherical-surface', { mode: 'slab', n1: '1.5', n2: '1', angle: '60' }, /Total internal reflection.*critical angle of 41\.81/);
  bad('refraction-spherical-surface', { u: '0' }, /cannot be zero/);
  bad('refraction-spherical-surface', { mode: 'sphere', u: '0' }, /cannot be zero/);
  assert.ok(go('refraction-spherical-surface', { mode: 'slab', u: '0' }).rows.length);
});

// ---- Specific heats of gases ----

test('gases: Cv, Cp, γ for each type of molecule', () => {
  for (const [f, gamma] of [[3, 5 / 3], [5, 7 / 5], [7, 9 / 7], [6, 4 / 3]]) {
    const g = heatGas({ n: 1, f }, 1, 'volume');
    close(g.cv, (f / 2) * R, 1e-9);
    close(g.cp, (f / 2 + 1) * R, 1e-9);
    close(g.gamma, gamma, 1e-12);
  }
});

test('gas mixture: 2 mol diatomic + 3 mol monatomic gives γ = 1.526; the mixture is a gas with f = Σnf/Σn', () => {
  const out = go('gas-specific-heats-dof');
  close(val(out, /^γ/), 14.5 / 9.5, 1e-5);
  close(val(out, /^Cv/), 1.9 * R, 1e-5);
  close(val(out, /^Cp/), 2.9 * R, 1e-5);
  close(val(out, /Effective degrees/), 3.8, 1e-9);
  close(val(out, /Change in internal energy/), 5 * 1.9 * R * 40, 1e-5);
  assert.equal(val(out, /Heat supplied at constant volume/), val(out, /Change in internal energy/));
  assert.equal(val(out, /Work done/), 0);
  assert.deepEqual(out.table.rows.map((r) => r[0]), ['Gas 1', 'Gas 2', 'Mixture']);
  assert.deepEqual(out.table.rows[2].slice(1, 3), [5, 3.8]);
  const m = mixture({ n: 2, f: 3 }, { n: 4, f: 5 });
  close(1 + 2 / m.f, 19 / 13, 1e-12);
});

test('gases: constant pressure heat, work and the first law; cooling reverses the signs', () => {
  const out = go('gas-specific-heats-dof', { gas1: 'monatomic', n1: '1', gas2: 'none', process: 'pressure', dT: '100' });
  close(val(out, /Change in internal energy/), 1.5 * R * 100, 1e-5);
  close(val(out, /Heat supplied at constant pressure/), 2.5 * R * 100, 1e-5);
  close(val(out, /Work done/), R * 100, 1e-5);
  close(val(out, /Heat supplied/) / val(out, /Change in internal energy/), 5 / 3, 1e-5);
  assert.equal(out.table, undefined);
  const cool = go('gas-specific-heats-dof', { process: 'pressure', dT: '-10' });
  assert.ok(val(cool, /Heat supplied/) < 0 && val(cool, /Work done/) < 0);
});

test('gases: a custom f, a second gas of zero moles, and the energy per molecule', () => {
  const out = go('gas-specific-heats-dof', { gas1: 'custom', f1: '6', gas2: 'vibrating', n2: '0', temp: '300' });
  close(val(out, /^γ/), 4 / 3, 1e-5);
  assert.equal(out.table, undefined);
  close(val(out, /Mean energy per molecule/), energyPerMolecule(6, 300), 1e-5);
  close(val(out, /translational/), 1.5 * 1.380649e-23 * 300, 1e-5);
  close(val(out, /Mean energy per mole ½/), 3 * R * 300, 1e-5);
  close(go('gas-specific-heats-dof', { gas2: 'vibrating', gas1: 'monatomic', n1: '1', n2: '1' }).rows[0].value, 1 + 2 / 5, 1e-5);
});

// ---- Magnetic force, torque and dipoles ----

test('wire: F = BIL sinθ', () => {
  const out = go('magnetic-force-torque-dipole', { mode: 'wire' });
  close(val(out, /^Force on the wire/), 0.3, 1e-9);
  assert.equal(val(out, /per unit length/), 1);
  close(val(go('magnetic-force-torque-dipole', { mode: 'wire', angle: '30' }), /^Force on the wire/), 0.15, 1e-9);
  assert.equal(val(go('magnetic-force-torque-dipole', { mode: 'wire', angle: '0' }), /^Force on the wire/), 0);
  assert.equal(val(go('magnetic-force-torque-dipole', { mode: 'wire', angle: '180' }), /^Force on the wire/), 0);
  assert.equal(wireForce(0.5, 2, 0.3, 90), 0.3);
});

test('loop: default m = 0.4 A·m², τ = 0.2 N·m, U = 0; the NCERT coil gives 0.96 N·m', () => {
  const out = go('magnetic-force-torque-dipole');
  assert.equal(val(out, /Magnetic moment/), 0.4);
  assert.equal(val(out, /^Torque/), 0.2);
  assert.equal(val(out, /Potential energy/), 0);
  assert.equal(val(out, /Work to turn/), 0.2);
  const coil = go('magnetic-force-torque-dipole', { N: '20', I: '12', area: '100', B: '0.8', angle: '30' });
  close(val(coil, /^Torque/), 0.96, 1e-9);
});

test('dipole: stable and unstable equilibrium, and a short magnet in a field (NCERT numbers)', () => {
  const stable = go('magnetic-force-torque-dipole', { m: '0.32', B: '0.15', angle: '0' });
  assert.equal(val(stable, /Potential energy/), -0.048);
  assert.match(row(stable, /Potential energy/).hint, /stable/);
  assert.equal(val(stable, /^Torque/), 0);
  assert.equal(val(stable, /Work to turn/), 0);
  const unstable = go('magnetic-force-torque-dipole', { m: '0.32', B: '0.15', angle: '180' });
  assert.equal(val(unstable, /Potential energy/), 0.048);
  assert.match(row(unstable, /Potential energy/).hint, /unstable/);
  assert.equal(val(unstable, /^Torque/), 0);
  close(val(unstable, /Work to turn/), 0.096, 1e-9);
  close(val(go('magnetic-force-torque-dipole', { m: '0.36', B: '0.25', angle: '30' }), /^Torque/), 0.045, 1e-9);
  const d = dipoleInField(0.36, 0.25, 30);
  close(d.work, 0.36 * 0.25 * (1 - Math.cos(Math.PI / 6)), 1e-12);
});

test('bar magnet: short and finite magnet fields on the axis and the equator', () => {
  const out = go('magnetic-force-torque-dipole', { mode: 'magnet', m: '0.48', r: '0.1' });
  close(val(out, /^Axial field/), 9.6e-5, 1e-9);
  close(val(out, /^Equatorial field/), 4.8e-5, 1e-9);
  assert.equal(val(out, /Axial ÷ equatorial/), 2);
  const finite = magnetFields(5, 0.2, 0.05);
  close(finite.axial, (1e-7 * 2 * 5 * 0.2) / (0.2 ** 2 - 0.05 ** 2) ** 2, 1e-12);
  close(finite.equatorial, (1e-7 * 5) / (0.2 ** 2 + 0.05 ** 2) ** 1.5, 1e-12);
  assert.ok(finite.axial / finite.equatorial > 2);
  close(val(go('magnetic-force-torque-dipole', { mode: 'magnet' }), /^Axial field/), (1e-7 * 2 * 0.4) / 0.027, 1e-5);
  bad('magnetic-force-torque-dipole', { mode: 'magnet', halfLength: '0.5' }, /greater than the half-length/);
});

test('tangent galvanometer: K = 2rB_H/(μ₀N), I = K tanθ and θ = atan(I/K)', () => {
  const raw = { mode: 'galvanometer', r: '0.2', N: '50', BH: '3.6e-5', I: '0.1', deflection: '45' };
  const out = go('magnetic-force-torque-dipole', raw);
  const K = (2 * 0.2 * 3.6e-5) / (4 * Math.PI * 1e-7 * 50);
  close(val(out, /Reduction factor/), K, 1e-5);
  close(val(out, /Current for the deflection/), K, 1e-5);
  close(val(out, /Deflection for the current/), (Math.atan(0.1 / K) * 180) / Math.PI, 1e-5);
  close(val(go('magnetic-force-torque-dipole', { ...raw, deflection: '30' }), /Current for the deflection/), K * Math.tan(Math.PI / 6), 1e-5);
  close(reductionFactor(0.2, 50, 3.6e-5), K, 1e-12);
});

// ---- Independent cross-checks ----

const lcg = (seed) => {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
};

test('v–t graph: displacement, distance and turning points agree with numerical integration of random graphs', () => {
  const rnd = lcg(7);
  for (let k = 0; k < 60; k++) {
    let t = 0;
    const pts = Array.from({ length: 2 + Math.floor(rnd() * 6) }, () => [(t += 0.5 + rnd() * 3), Math.round((rnd() * 20 - 10) * 10) / 10]);
    const r = analyseVT(pts, 0);
    const vAt = (x) => {
      const i = pts.findIndex((p, j) => j && x <= p[0]);
      const [t1, v1] = pts[i - 1];
      const [t2, v2] = pts[i];
      return v1 + ((v2 - v1) * (x - t1)) / (t2 - t1);
    };
    const steps = 20000;
    const h = (t - pts[0][0]) / steps;
    let disp = 0;
    let dist = 0;
    for (let s = 0; s < steps; s++) {
      const v = vAt(pts[0][0] + (s + 0.5) * h);
      disp += v * h;
      dist += Math.abs(v) * h;
    }
    assert.ok(Math.abs(r.disp - disp) < 1e-3 && Math.abs(r.dist - dist) < 1e-3, `graph ${k}: ${r.disp}, ${r.dist} vs ${disp}, ${dist}`);
    const turning = r.events.filter((e) => e.turning);
    turning.forEach((e) => assert.ok(Math.abs(vAt(e.t)) < 1e-9, `graph ${k}: v(${e.t}) ≠ 0`));
    const signs = pts.map((p) => Math.sign(p[1])).filter(Boolean);
    assert.equal(turning.length, signs.filter((s, i) => i && s !== signs[i - 1]).length, `graph ${k}: ${JSON.stringify(pts)}`);
  }
});

test('practical result: every maximum error equals Σ |∂Z/∂x|·Δx from numerical derivatives of the formula', () => {
  const cases = {
    density: [{ m: 30.2, d: 1.52, l: 6.15 }, { m: 0.1, d: 0.01, l: 0.01 }],
    resistivity: [{ R: 5.2, d: 0.5, L: 50 }, { R: 0.1, d: 0.01, L: 0.1 }],
    pendulum: [{ L: 100, t: 20.1 }, { L: 0.1, t: 0.1 }],
    young: [{ M: 1, L: 100, d: 0.5, l: 0.5 }, { M: 0.01, L: 0.1, d: 0.01, l: 0.01 }],
    tension: [{ r: 0.5, h: 3, rho: 1 }, { r: 0.01, h: 0.05, rho: 0.01 }],
    sound: [{ f: 512, l1: 16, l2: 49.5 }, { f: 1, l1: 0.1, l2: 0.1 }],
    focal: [{ u: 30, v: 60 }, { u: 0.5, v: 0.5 }],
  };
  for (const [kind, [x, dx]] of Object.entries(cases)) {
    const z = (p) => ERROR_EXPERIMENTS[kind].calc(p, { n: 10 });
    const abs = Object.keys(x).reduce((a, s) => {
      const h = x[s] * 1e-6;
      return a + (Math.abs(z({ ...x, [s]: x[s] + h }) - z({ ...x, [s]: x[s] - h })) / (2 * h)) * dx[s];
    }, 0);
    const r = resultError(kind, Object.keys(x).map((s) => `${s} = ${x[s]} ± ${dx[s]}`).join('\n'), { n: 10 });
    close(r.value, z(x), 1e-12);
    close(r.abs, abs, 1e-6);
  }
});

test('focal length: the displacement method equals u–v at the two conjugate positions; lenses in contact add powers', () => {
  for (const [D, d] of [[100, 40], [90, 30], [120, 55]]) {
    const f = (method, pair) => lensReadings(method, [pair])[0].f;
    close(f('displacement', [D, d]), f('uv', [(D - d) / 2, (D + d) / 2]), 1e-12);
  }
  for (const [F, f1] of [[40, 20], [25, 24], [100, 10]]) {
    close(1 / F, 1 / f1 + 1 / lensReadings('contact', [[F, f1]])[0].f, 1e-12);
  }
});

test('refraction: a surface and a glass sphere agree with ray-transfer matrices (image plane has B = 0, magnification A)', () => {
  const mul = (A, B) => A.map((r) => [0, 1].map((j) => r[0] * B[0][j] + r[1] * B[1][j]));
  const refract = (P) => [[1, 0], [-P, 1]];
  const move = (d, n) => [[1, d / n], [0, 1]];
  const chain = (...ms) => ms.reduce((a, b) => mul(b, a));
  const rnd = lcg(11);
  for (let k = 0; k < 60; k++) {
    const n1 = 1 + rnd() * 0.5;
    const n2 = n1 + 0.1 + rnd();
    const u = -(5 + rnd() * 100);
    const R = (rnd() < 0.5 ? -1 : 1) * (3 + rnd() * 30);
    const s = surface(n1, n2, u, R);
    const M = chain(move(-u, n1), refract((n2 - n1) / R), move(s.v, n2));
    assert.ok(Math.abs(M[0][1]) < 1e-9, `surface ${k}: B = ${M[0][1]}`);
    close(M[0][0], s.m, 1e-9);
    const r = 1 + rnd() * 10;
    const sp = sphere(n1, n2, u, r);
    const P = (n2 - n1) / r;
    const S = chain(move(-u, n1), refract(P), move(2 * r, n2), refract(P), move(sp.v2, n1));
    assert.ok(Math.abs(S[0][1]) < 1e-8, `sphere ${k}: B = ${S[0][1]}`);
    close(S[0][0], sp.m, 1e-8);
  }
});

test('bar magnet of half-length l: the dipole formulas equal the fields of two point poles ±m/(2l)', () => {
  const [m, r, l] = [3.2, 0.35, 0.08];
  const q = m / (2 * l);
  const f = magnetFields(m, r, l);
  close(f.axial, 1e-7 * q * (1 / (r - l) ** 2 - 1 / (r + l) ** 2), 1e-12);
  close(f.equatorial, (1e-7 * q * 2 * l) / (r * r + l * l) ** 1.5, 1e-12);
});
