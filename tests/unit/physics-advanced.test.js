import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTool } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import tools from '../../site/src/tools/physics-advanced.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { E_CHARGE } from '../../site/src/lib/physics-core.js';
import { M_E, M_P, EPS0, K_E, WIEN_B, SIGMA_SB } from '../../site/src/lib/physics-codata.js';
import {
  boxUnit, boxEnergy, boxProbability, lowestLevels, degeneracy, polyene, planckX, planckRadiance, powerFractionBelow, spectralRegion,
} from '../../site/src/lib/physics-quantum.js';
import { dSpacing, isAllowed, braggSin, firstReflections, gratingSpacing, maxOrder, gratingAngle, dispersion } from '../../site/src/lib/physics-diffraction.js';
import { SHAPES, fieldModel, NANO } from '../../site/src/lib/physics-fields.js';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${a} ≉ ${b}`);
const deg = (r) => (r * 180) / Math.PI;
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
const val = (out, label) => {
  const r = out.rows.find((x) => (typeof label === 'string' ? x.label === label : label.test(x.label)));
  assert.ok(r, `no row ${label} in ${out.rows.map((x) => x.label).join(' | ')}`);
  return r.value;
};

test('pack tools are valid and sit in the declared physics topics', () => {
  const topics = CATEGORIES.find((c) => c.id === 'physics').topics;
  const groups = {
    'particle-in-a-box': 'Modern physics', 'planck-blackbody-radiation': 'Modern physics', 'bragg-miller-xrd': 'Modern physics',
    'diffraction-grating': 'Wave optics', 'gauss-law-fields': 'Electrostatics',
  };
  assert.deepEqual(tools.map((t) => t.id), Object.keys(groups));
  for (const t of tools) {
    assert.deepEqual(validateTool(t), [], t.id);
    assert.equal(t.group, groups[t.id]);
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a physics topic`);
    assert.ok(t.desc.length <= 140 && t.keywords.length >= 8 && t.keywords.length <= 12, t.id);
  }
});

// ---- Particle in a box ----

test('box energies: electron in 1 nm and 0.1 nm boxes, E ∝ n², 2D and 3D sums', () => {
  close(boxUnit(M_E, 1e-9) / E_CHARGE, 0.37603016, 1e-7);
  close(boxUnit(M_E, 1e-10) / E_CHARGE, 37.603016, 1e-7);
  const a = [boxUnit(M_E, 1e-9), boxUnit(M_E, 2e-9), boxUnit(M_E, 4e-9)];
  close(boxEnergy([a[0]], [3]), 9 * a[0], 1e-12);
  close(boxEnergy(a, [2, 3, 1]), 4 * a[0] + 9 * a[1] + a[2], 1e-12);
  close(boxUnit(M_P, 1e-9) / boxUnit(M_E, 1e-9), M_E / M_P, 1e-12);
});

test('box probability: symmetry, normalisation and known values', () => {
  close(boxProbability(1, 0, 0.5), 0.5, 1e-12);
  close(boxProbability(1, 0.25, 0.75), 0.5 + 1 / Math.PI, 1e-12);
  close(boxProbability(2, 0, 0.25), 0.25, 1e-12);
  for (const n of [1, 2, 7, 50]) {
    close(boxProbability(n, 0, 1), 1, 1e-12);
    close(boxProbability(n, 0, 0.3) + boxProbability(n, 0.3, 1), 1, 1e-12);
  }
});

test('lowest levels: cube and square boxes, accidental degeneracy in a 2:1 rectangle', () => {
  const cube = lowestLevels([1, 1, 1], 10);
  assert.deepEqual(cube.map((l) => Math.round(l.E)), [3, 6, 9, 11, 12, 14, 17, 18, 19, 21]);
  assert.deepEqual(cube.map((l) => l.states.length), [1, 3, 3, 3, 1, 6, 3, 3, 3, 6]);
  assert.deepEqual(cube[1].states, [[1, 1, 2], [1, 2, 1], [2, 1, 1]]);
  const square = lowestLevels([1, 1], 10);
  assert.deepEqual(square.map((l) => Math.round(l.E)), [2, 5, 8, 10, 13, 17, 18, 20, 25, 26]);
  assert.deepEqual(square.map((l) => l.states.length), [1, 2, 1, 2, 2, 2, 1, 2, 2, 2]);
  const rect = lowestLevels([1, 0.25], 10);
  assert.deepEqual(rect[4].states, [[1, 4], [2, 2]]);
  assert.deepEqual(lowestLevels([1], 10).map((l) => l.E), [1, 4, 9, 16, 25, 36, 49, 64, 81, 100]);
});

test('lowest levels stay correct for very different box sides', () => {
  const long = lowestLevels([1, 1e-4], 10);
  assert.deepEqual(long[0].states[0], [1, 1]);
  assert.deepEqual(long.map((l) => l.states[0][1]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('degeneracy counts every state of equal energy', () => {
  assert.equal(degeneracy([1], [7]), 1);
  assert.equal(degeneracy([1, 1, 1], [1, 1, 1]), 1);
  assert.equal(degeneracy([1, 1, 1], [2, 1, 1]), 3);
  assert.equal(degeneracy([1, 1, 1], [5, 1, 1]), 4); // (5,1,1) ×3 and (3,3,3)
  assert.equal(degeneracy([1, 1], [5, 5]), 3); // (1,7), (7,1), (5,5)
  assert.equal(degeneracy([1, 0.25], [1, 4]), 2);
  assert.equal(degeneracy([1, 1e-12], [1, 50]), 1);
});

test('free-electron model of conjugated dyes', () => {
  const caro = polyene(22, 140e-12);
  close(caro.L, 2.94e-9, 1e-12);
  assert.equal(caro.homo, 11);
  close(caro.dE / E_CHARGE, (23 * boxUnit(M_E, 2.94e-9)) / E_CHARGE, 1e-12);
  close(caro.lambda * 1e9, 1239.1, 1e-4);
  const butadiene = polyene(4, 140e-12);
  close(butadiene.lambda, (8 * M_E * 299792458 * butadiene.L ** 2) / (6.62607015e-34 * 5), 1e-12);
});

// ---- Planck's law ----

test('Planck radiance peaks at Wien’s wavelength and integrates to σT⁴', () => {
  const T = 5772;
  let lo = 1e-7;
  let hi = 3e-6;
  for (let i = 0; i < 200; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (planckRadiance(m1, T) < planckRadiance(m2, T)) lo = m1; else hi = m2;
  }
  close(((lo + hi) / 2) * T, WIEN_B, 1e-6);
  close(planckX(WIEN_B / T, T), 4.965114231744276, 1e-8);
  let total = 0;
  const [a, b, n] = [10e-9, 1e-3, 300000];
  for (let i = 0; i < n; i++) {
    const l0 = a * (b / a) ** (i / n);
    const l1 = a * (b / a) ** ((i + 1) / n);
    total += Math.PI * planckRadiance((l0 + l1) / 2, T) * (l1 - l0);
  }
  close(total, SIGMA_SB * T ** 4, 1e-6);
});

test('Planck: 500 nm radiance of a 5772 K body and the classical limit', () => {
  close(planckRadiance(500e-9, 5772), 2.6238540568e13, 1e-8);
  const x = planckX(1e-2, 300);
  close(planckRadiance(1e-2, 300) / ((2 * 299792458 * 1.380649e-23 * 300) / 1e-2 ** 4), 1, 1e-2);
  assert.ok(x < 1e-2);
  assert.equal(planckRadiance(1e-70, 5772), 0);
});

test('power fraction below λ: radiation tables, numerical integration, limits', () => {
  const c2 = 14387.7688; // hc/k in µm·K
  const f = (lambdaT) => powerFractionBelow(c2 / lambdaT);
  for (const [lt, want] of [[2000, 0.0667], [3000, 0.2732], [4000, 0.4809], [5000, 0.6337], [6000, 0.7378], [8000, 0.8562], [10000, 0.9142]]) close(f(lt), want, 1e-3);
  close(powerFractionBelow(4.965114231744276), 0.25011, 1e-3);
  close(powerFractionBelow(1 - 1e-12), powerFractionBelow(1 + 1e-12), 1e-10);
  const T = 5772;
  let part = 0;
  const [a, upper, n] = [5e-9, 1e-6, 200000];
  for (let i = 0; i < n; i++) {
    const l0 = a * (upper / a) ** (i / n);
    const l1 = a * (upper / a) ** ((i + 1) / n);
    part += Math.PI * planckRadiance((l0 + l1) / 2, T) * (l1 - l0);
  }
  close(powerFractionBelow(planckX(upper, T)), part / (SIGMA_SB * T ** 4), 1e-6);
  assert.equal(powerFractionBelow(1e61), 0);
  close(powerFractionBelow(1e-9), 1, 1e-12);
});

test('spectral regions', () => {
  assert.deepEqual([0.001, 1, 200, 500, 1000, 1e5, 1e7, 1e10].map(spectralRegion), ['Gamma ray', 'X-ray', 'Ultraviolet', 'Visible', 'Infrared', 'Infrared', 'Microwave', 'Radio']);
});

test('tool: Planck defaults describe the Sun (peak 502 nm, luminosity 3.83 × 10²⁶ W)', () => {
  const out = go('planck-blackbody-radiation');
  close(val(out, 'Spectral radiance B_λ'), 2.6238540568e13, 1e-8);
  close(val(out, 'Spectral radiance per nanometre'), 2.6238540568e4, 1e-8);
  close(val(out, 'Spectral exitance πB_λ'), Math.PI * 2.6238540568e13, 1e-8);
  close(val(out, /Peak wavelength/), 502.0394932, 1e-8);
  close(val(out, 'Total exitance εσT⁴'), SIGMA_SB * 5772 ** 4, 1e-12);
  close(val(out, 'Total radiated power'), 3.828e26, 1e-3);
  close(val(out, /Fraction of the power below/), 24.74, 1e-3);
  close(val(out, 'Radiance relative to the peak'), 99.996, 1e-4);
  assert.equal(out.table.rows.length, 15);
  const peakRow = out.table.rows.find((r) => r[1] === 1);
  assert.equal(peakRow[3], 100);
  assert.ok(out.table.rows.every((r) => r[3] <= 100));
});

test('tool: Planck emissivity, optional area, Wien law and the classical comparison', () => {
  const half = go('planck-blackbody-radiation', { emiss: '0.5' });
  close(val(half, 'Spectral radiance B_λ'), 1.3119270284e13, 1e-8);
  assert.equal(val(half, /Fraction of the power below/), val(go('planck-blackbody-radiation'), /Fraction of the power below/));
  const noArea = go('planck-blackbody-radiation', { area: '' });
  assert.equal(noArea.rows.some((r) => r.label === 'Total radiated power'), false);
  for (const T of [300, 3000, 100000]) close(val(go('planck-blackbody-radiation', { t: String(T) }), /Peak wavelength/), (WIEN_B / T) * 1e9, 1e-12);
  const longWave = go('planck-blackbody-radiation', { t: '300', wl: '1e7' });
  assert.ok(val(longWave, /Rayleigh/) > 0.99);
  assert.ok(val(go('planck-blackbody-radiation', { wl: '100' }), /Rayleigh/) < 0.05);
  bad('planck-blackbody-radiation', { emiss: '1.5' }, /at most 1/);
  bad('planck-blackbody-radiation', { t: '0' }, /greater than 0/);
});

test('tool: particle in a 1 nm box (defaults)', () => {
  const out = go('particle-in-a-box');
  close(val(out, /Energy of the state/), 0.37603016, 1e-7);
  close(val(out, 'Energy in joules'), 6.0246672e-20, 1e-6);
  close(val(out, /Zero-point/), 0.37603016, 1e-7);
  close(val(out, /Transition energy/), 3 * 0.37603016, 1e-7);
  close(val(out, /Photon wavelength/), 1099.0625, 1e-6);
  assert.equal(val(out, /Degeneracy/), 1);
  assert.equal(val(out, /Nodes/), 0);
  close(val(out, /Probability/), 50, 1e-9);
  assert.equal(out.table.rows.length, 10);
  assert.deepEqual(out.table.rows[9].slice(0, 3), [10, '10', 1]);
});

test('tool: excited states, nodes, absorption and emission', () => {
  const up = go('particle-in-a-box', { nx: '1', fx: '3' });
  close(val(up, /Transition energy/), 8 * 0.37603016, 1e-7);
  assert.equal(up.rows.find((r) => /Transition energy/.test(r.label)).hint, 'Photon absorbed');
  const down = go('particle-in-a-box', { nx: '4', fx: '2' });
  assert.equal(down.rows.find((r) => /Transition energy/.test(r.label)).hint, 'Photon emitted');
  close(val(down, /Energy of the state/), 16 * 0.37603016, 1e-7);
  assert.equal(val(down, /Nodes/), 3);
  close(val(go('particle-in-a-box', { nx: '2', x1: '0.25', x2: '0.75' }), /Probability/), 50, 1e-9);
  close(val(go('particle-in-a-box', { nx: '1', x1: '0.25', x2: '0.75' }), /Probability/), 100 * (0.5 + 1 / Math.PI), 1e-9);
});

test('tool: 2D and 3D boxes report degeneracy and lowest levels', () => {
  const cube = go('particle-in-a-box', { dim: '3', nx: '2', ny: '1', nz: '1', fx: '1', fy: '2', fz: '1' });
  assert.equal(val(cube, /Degeneracy/), 3);
  close(val(cube, /Energy of the state/), 6 * 0.37603016, 1e-7);
  assert.match(val(cube, /^Transition/), /same energy/);
  assert.equal(cube.rows.some((r) => /Photon wavelength/.test(r.label)), false);
  assert.deepEqual(cube.table.rows.map((r) => r[2]), [1, 3, 3, 3, 1, 6, 3, 3, 3, 6]);
  const sq = go('particle-in-a-box', { dim: '2', nx: '1', ny: '2', fx: '2', fy: '2' });
  close(val(sq, /Energy of the state/), 5 * 0.37603016, 1e-7);
  assert.equal(val(sq, /Degeneracy/), 2);
  assert.equal(val(sq, /^Nodal lines/), 1);
  close(val(sq, /Probability/), 100 * 0.5 * 0.5, 1e-9);
  const rect = go('particle-in-a-box', { dim: '2', ly: '2', nx: '1', ny: '1', fx: '1', fy: '2' });
  close(val(rect, /Energy of the state/), 1.25 * 0.37603016, 1e-7);
  close(val(rect, /Transition energy/), 0.75 * 0.37603016, 1e-7);
});

test('tool: other particles and the custom mass option', () => {
  close(val(go('particle-in-a-box', { mass: 'proton' }), /Energy of the state/), 0.37603016 * (M_E / M_P), 1e-7);
  close(val(go('particle-in-a-box', { mass: 'custom', m: '9.1093837015e-31' }), /Energy of the state/), 0.37603016, 1e-7);
  bad('particle-in-a-box', { mass: 'custom' }, /particle mass/);
  bad('particle-in-a-box', { x1: '0.8', x2: '0.2' }, /x₁ must not be greater/);
  bad('particle-in-a-box', { nx: '0' }, /at least 1/);
});

test('tool: conjugated dye (β-carotene) via the free-electron model', () => {
  const out = go('particle-in-a-box', { dim: 'dye' });
  close(val(out, /Absorption wavelength/), 1239.1, 1e-4);
  close(val(out, /Energy gap/), 1.0005893, 1e-6);
  close(val(out, /Box length/), 2.94, 1e-9);
  assert.equal(out.table.rows.length, 13);
  assert.deepEqual(out.table.rows[10], [11, out.table.rows[10][1], 2]);
  assert.deepEqual(out.table.rows[11].filter((_, i) => i !== 1), [12, 0]);
  bad('particle-in-a-box', { dim: 'dye', np: '21' }, /even number/);
});

// ---- Bragg / XRD ----

test('d-spacings for the four crystal systems', () => {
  close(dSpacing('cubic', 1, 1, 1, { a: 4.05 }), 4.05 / Math.sqrt(3), 1e-14);
  close(dSpacing('cubic', 2, -1, 0, { a: 4.05 }), 4.05 / Math.sqrt(5), 1e-14);
  close(dSpacing('tetragonal', 1, 0, 1, { a: 3, c: 4 }), 1 / Math.sqrt(1 / 9 + 1 / 16), 1e-14);
  close(dSpacing('orthorhombic', 1, 2, 3, { a: 3, b: 4, c: 5 }), 1 / Math.sqrt(1 / 9 + 4 / 16 + 9 / 25), 1e-14);
  close(dSpacing('hexagonal', 1, 0, 0, { a: 2.665, c: 4.947 }), (2.665 * Math.sqrt(3)) / 2, 1e-14);
  close(dSpacing('hexagonal', 0, 0, 2, { a: 2.665, c: 4.947 }), 4.947 / 2, 1e-14);
});

test('XRD peak positions: Al, Si, Zn and Fe with their usual X-ray lines', () => {
  const tt = (d, l) => 2 * deg(Math.asin(braggSin(1, l, d)));
  const Al = { a: 4.0495 };
  const al = firstReflections('cubic', Al, 'F', 1.54056, 9).map((g) => [g.hkls[0].join(''), +tt(g.d, 1.54056).toFixed(2)]);
  assert.deepEqual(al, [['111', 38.47], ['200', 44.72], ['220', 65.1], ['311', 78.23], ['222', 82.44], ['400', 99.08], ['331', 112.02], ['420', 116.57], ['422', 137.45]]);
  close(tt(dSpacing('cubic', 1, 1, 1, { a: 5.4309 }), 1.54056), 28.44, 1e-3);
  close(tt(dSpacing('hexagonal', 0, 0, 2, { a: 2.665, c: 4.947 }), 1.54056), 36.29, 1e-3);
  close(tt(dSpacing('hexagonal', 1, 0, 0, { a: 2.665, c: 4.947 }), 1.54056), 38.99, 1e-3);
  const fe = firstReflections('cubic', { a: 2.8665 }, 'I', 1.78897, 3).map((g) => [g.hkls[0].join(''), +tt(g.d, 1.78897).toFixed(1)]);
  assert.deepEqual(fe, [['110', 52.4], ['200', 77.2], ['211', 99.7]]);
});

test('lattice extinction rules and Bragg’s law', () => {
  const f = [[1, 1, 1], [2, 0, 0], [2, 2, 0], [-1, 1, 1], [3, 1, 1]];
  assert.ok(f.every((r) => isAllowed('cubic', 'F', ...r)));
  assert.ok([[1, 0, 0], [2, 1, 0], [2, 1, 1], [3, 2, 0]].every((r) => !isAllowed('cubic', 'F', ...r)));
  assert.ok([[1, 1, 0], [2, 0, 0], [2, 1, 1], [-1, 1, 0], [3, 1, 0]].every((r) => isAllowed('cubic', 'I', ...r)));
  assert.ok([[1, 0, 0], [1, 1, 1], [-1, 0, 0], [2, 1, 0]].every((r) => !isAllowed('cubic', 'I', ...r)));
  assert.ok(isAllowed('cubic', 'P', 1, 0, 0));
  assert.ok(isAllowed('hexagonal', 'F', 1, 0, 0));
  close(braggSin(2, 1.54056, 2.0248), (2 * 1.54056) / (2 * 2.0248), 1e-14);
});

test('first reflections group equal d-spacings and respect the wavelength limit', () => {
  const simple = firstReflections('cubic', { a: 4 }, 'P', 1, 10);
  assert.deepEqual(simple.map((g) => g.hkls.map((h) => h.join('')).join('/')), ['100', '110', '111', '200', '210', '211', '220', '221/300', '310', '311']);
  assert.equal(firstReflections('cubic', { a: 4 }, 'P', 9, 10).length, 0);
  const tight = firstReflections('cubic', { a: 4 }, 'P', 4, 10); // only 2θ ≤ 180°: d ≥ 2
  assert.deepEqual(tight.map((g) => g.hkls[0].join('')), ['100', '110', '111', '200']);
  assert.ok(firstReflections('orthorhombic', { a: 1000, b: 1, c: 5 }, 'F', 1.5, 10).length === 10);
});

test('tool: Bragg angle for Al (111) with Cu Kα1 and the allowed-reflection table', () => {
  const out = go('bragg-miller-xrd');
  close(val(out, /^d-spacing/), 4.05 / Math.sqrt(3), 1e-12);
  close(val(out, 'Bragg angle θ'), 19.2338, 1e-5);
  close(val(out, /2θ/), 38.4675, 1e-5);
  close(val(out, /sin θ/), 1.54056 / (2 * (4.05 / Math.sqrt(3))), 1e-12);
  assert.equal(val(out, /Allowed/), 'Yes');
  assert.equal(val(out, /^Reflection/), '(111)');
  close(val(out, 'Reciprocal spacing 1/d'), Math.sqrt(3) / 4.05, 1e-12);
  assert.equal(out.table.rows.length, 10);
  assert.equal(out.table.rows[0][0], '(111)');
  assert.equal(out.table.rows[1][0], '(200)');
  close(out.table.rows[1][2], 44.72, 2e-3);
});

test('tool: higher orders, forbidden reflections and other sources', () => {
  const second = go('bragg-miller-xrd', { order: '2', a: '4.0495' });
  assert.equal(val(second, /^Reflection/), '(222)');
  close(val(second, /2θ/), 82.44, 1e-3);
  const forbidden = go('bragg-miller-xrd', { h: '1', k: '0', l: '0' });
  assert.match(val(forbidden, /Allowed/), /^No/);
  assert.match(val(go('bragg-miller-xrd', { h: '1', k: '0', l: '0', lattice: 'P' }), /Allowed/), /^Yes/);
  assert.match(val(go('bragg-miller-xrd', { h: '1', k: '0', l: '0', order: '2' }), /Allowed/), /^Yes/); // (200) is allowed in FCC
  close(val(go('bragg-miller-xrd', { source: '0.70930', a: '5.4309' }), 'Wavelength used'), 0.7093, 1e-12);
  close(val(go('bragg-miller-xrd', { source: 'custom', lambda: '1.5' }), 'Wavelength used'), 1.5, 1e-12);
  const neg = go('bragg-miller-xrd', { h: '-1', k: '1', l: '0', lattice: 'P' });
  assert.equal(val(neg, /^Reflection/), '(−1 1 0)');
  close(val(neg, /^d-spacing/), 4.05 / Math.sqrt(2), 1e-12);
});

test('tool: tetragonal, orthorhombic and hexagonal cells', () => {
  close(val(go('bragg-miller-xrd', { system: 'tetragonal', a: '3.785', c: '9.514', h: '1', k: '0', l: '1' }), /^d-spacing/), 1 / Math.sqrt(1 / 3.785 ** 2 + 1 / 9.514 ** 2), 1e-12);
  close(val(go('bragg-miller-xrd', { system: 'orthorhombic', a: '3', b: '4', c: '5', h: '1', k: '2', l: '3' }), /^d-spacing/), 1.1776030080, 1e-9);
  const zn = go('bragg-miller-xrd', { system: 'hexagonal', a: '2.665', c: '4.947', h: '1', k: '0', l: '1', lattice: 'F' });
  close(val(zn, /2θ/), 43.22, 1e-3);
  assert.match(val(zn, /Allowed/), /primitive hexagonal/);
  const dList = zn.table.rows.map((r) => r[1]);
  assert.deepEqual(dList, [...dList].sort((p, q) => q - p));
  close(dList[0], 4.947, 1e-12);
  assert.ok(zn.table.rows.some((r) => r[0] === '(002)') && zn.table.rows.some((r) => r[0] === '(100)') && zn.table.rows.some((r) => r[0] === '(101)'));
});

test('tool: Bragg errors and impossible reflections', () => {
  bad('bragg-miller-xrd', { h: '0', k: '0', l: '0' }, /cannot all be zero/);
  bad('bragg-miller-xrd', { source: 'custom' }, /Enter the wavelength/);
  const far = go('bragg-miller-xrd', { a: '1', source: '2.2897' });
  assert.match(val(far, 'Bragg angle θ'), /Not possible/);
  assert.equal(far.rows.find((r) => r.label === 'Bragg angle θ').unit, undefined);
  assert.equal(far.table, undefined);
});

// ---- Diffraction grating ----

test('grating equation, maximum order and dispersion', () => {
  const d = gratingSpacing(500);
  assert.equal(d, 2000);
  close(deg(gratingAngle(d, 500, 1)), 14.4775121859, 1e-9);
  assert.equal(maxOrder(d, 500), 3); // order 4 would be at exactly 90°
  assert.equal(maxOrder(1e6 / 600, 589), 2);
  assert.equal(maxOrder(2000, 3000), 0);
  const th = gratingAngle(d, 500, 2);
  const h = 1e-4;
  close(dispersion(d, 2, th), (gratingAngle(d, 500 + h, 2) - gratingAngle(d, 500 - h, 2)) / (2 * h), 1e-8);
});

test('tool: sodium doublet on a 600 lines/mm grating', () => {
  const out = go('diffraction-grating');
  close(val(out, /^Angle of order 1 for λ =/), 20.6954159, 1e-8);
  close(val(out, 'Grating spacing d'), 1.6666666667, 1e-9);
  assert.equal(val(out, 'Highest observable order'), 2);
  close(val(out, /Angular dispersion/), 0.0367487818, 1e-8);
  assert.equal(val(out, /Resolving power R/), 5000);
  close(val(out, /Smallest resolvable/), 589 / 5000, 1e-12);
  close(val(out, /Angle of order 1 for λ₂/), 20.7174667738, 1e-8);
  close(val(out, 'Angular separation Δθ'), 0.0220508726, 1e-5);
  close(val(out, /Resolving power needed/), 589.3 / 0.6, 1e-9);
  assert.equal(val(out, /Lines needed/), 983);
  assert.equal(val(out, 'Resolved by this grating?'), 'Yes');
  assert.equal(out.table.rows.length, 2);
  assert.equal(out.table.head.length, 4);
});

test('tool: grating without a second wavelength or line count, and low resolving power', () => {
  const single = go('diffraction-grating', { wl2: '', ntotal: '' });
  assert.equal(single.rows.length, 4);
  assert.equal(single.table.head.length, 3);
  assert.equal(val(go('diffraction-grating', { ntotal: '500' }), 'Resolved by this grating?'), 'No');
  close(val(go('diffraction-grating', { lines: '500', wl: '500', wl2: '' }), /^Angle of order 1/), 14.4775121859, 1e-9);
  const m2 = go('diffraction-grating', { m: '2', ntotal: '1000' });
  assert.equal(val(m2, /Resolving power R/), 2000);
  const beyond = go('diffraction-grating', { m: '2', wl: '500', wl2: '1000', lines: '800' });
  assert.match(val(beyond, /λ₂/), /does not exist/);
  assert.equal(beyond.rows.some((r) => r.label === 'Angular separation Δθ'), false);
});

test('tool: grating errors', () => {
  bad('diffraction-grating', { lines: '500', wl: '500', m: '4', wl2: '' }, /highest order is 3/);
  bad('diffraction-grating', { m: '3' }, /highest order is 2/);
  bad('diffraction-grating', { lines: '2000', wl: '600' }, /No diffraction order/);
  bad('diffraction-grating', { wl2: '589' }, /must differ/);
  bad('diffraction-grating', { lines: '0' }, /greater than 0/);
});

// ---- Gauss's law ----

const R = 0.1;
const Q = 10;

test('field models satisfy Gauss’s law E × area = Q_enc / ε and E = −dV/dr', () => {
  for (const [shape, s] of Object.entries(SHAPES)) {
    for (const epsr of [1, 4.5]) {
      const f = fieldModel(shape, Q, R, epsr);
      const eps = EPS0 * epsr;
      for (const r of [0.013, 0.05, 0.0999, 0.1001, 0.2, 0.7]) {
        close(f.E(r) * f.area(r), f.Q(r) / eps, 1e-12);
        const h = 1e-7 * r;
        close(-(f.V(r + h) - f.V(r - h)) / (2 * h), f.E(r), 1e-6);
      }
      assert.ok(s.name.length > 10);
    }
  }
});

test('textbook fields: sphere, shell, line, cylinder, sheet and plate', () => {
  const q = 10e-9;
  const sphere = fieldModel('sphere', Q, R, 1);
  close(sphere.E(0.05), (K_E * q * 0.05) / R ** 3, 1e-9);
  close(sphere.E(0.2), (K_E * q) / 0.04, 1e-9);
  close(sphere.V(0.2), (K_E * q) / 0.2, 1e-9);
  close(sphere.V(0), (1.5 * K_E * q) / R, 1e-9);
  close(sphere.Q(0.05), q / 8, 1e-12);
  const shell = fieldModel('shell', Q, R, 1);
  assert.equal(shell.E(0.05), 0);
  assert.equal(shell.inside, 0);
  close(shell.V(0.05), (K_E * q) / R, 1e-9);
  close(shell.outside, (K_E * q) / R ** 2, 1e-9);
  close(shell.outside, q / (4 * Math.PI * R * R) / EPS0, 1e-9); // σ/ε₀ at the surface
  close(fieldModel('line', Q, R, 1).E(0.5), (2 * K_E * q) / 0.5, 1e-9);
  const cyl = fieldModel('cylinder', Q, R, 1);
  close(cyl.E(0.05), (q * 0.05) / (2 * EPS0), 1e-9);
  close(cyl.E(0.2), (q * R * R) / (2 * EPS0 * 0.2), 1e-9);
  assert.equal(cyl.inside, cyl.outside);
  close(fieldModel('sheet', Q, R, 1).E(1), q / (2 * EPS0), 1e-9);
  const plate = fieldModel('plate', Q, R, 1);
  close(plate.E(1), q / EPS0, 1e-9);
  assert.equal(plate.inside, 0);
  assert.equal(NANO, 1e9);
});

test('tool: charged solid sphere (defaults)', () => {
  const out = go('gauss-law-fields');
  close(val(out, 'Electric field E at r'), 4493.77589613, 1e-9);
  close(val(out, /^Potential V\(r\)/), 1235.78837144, 1e-9);
  close(val(out, 'Field just inside the surface'), 8987.55179226, 1e-9);
  close(val(out, 'Field just outside the surface'), 8987.55179226, 1e-9);
  close(val(out, /^Charge inside/), 1.25, 1e-12);
  close(val(out, /^Volume charge density/), 2387.32414638, 1e-9);
  assert.equal(out.table.rows.length, 8);
  close(out.table.rows[3][1], 8987.55179226, 1e-9);
});

test('tool: shell, line, cylinder, sheet and plate at their textbook values', () => {
  const shellIn = go('gauss-law-fields', { shape: 'shell' });
  assert.equal(val(shellIn, 'Electric field E at r'), 0);
  assert.equal(val(shellIn, /^Charge inside/), 0);
  close(val(shellIn, 'Field just outside the surface'), 8987.55179226, 1e-9);
  close(val(shellIn, /^Surface charge density/), (10 / (4 * Math.PI * 0.01)), 1e-9);
  const shellOut = go('gauss-law-fields', { shape: 'shell', r: '0.2' });
  close(val(shellOut, 'Electric field E at r'), 2246.88794807, 1e-9);
  close(val(shellOut, /^Potential V\(r\)/), 449.377589613, 1e-9);
  const line = go('gauss-law-fields', { shape: 'line', q: '10', r: '0.5' });
  close(val(line, 'Electric field E at r'), (2 * K_E * 10e-9) / 0.5, 1e-9);
  assert.equal(line.rows.some((r) => /just inside/.test(r.label)), false);
  assert.equal(val(line, /^Charge inside/), 10);
  assert.match(line.rows[1].label, /^Potential difference/);
  const cyl = go('gauss-law-fields', { shape: 'cylinder', r: '0.2' });
  close(val(cyl, 'Electric field E at r'), (10e-9 * 0.01) / (2 * EPS0 * 0.2), 1e-9);
  close(val(cyl, /^Charge per unit length/), Math.PI * 0.01 * 10, 1e-9);
  close(val(go('gauss-law-fields', { shape: 'sheet' }), 'Electric field E at r'), 10e-9 / (2 * EPS0), 1e-9);
  const plate = go('gauss-law-fields', { shape: 'plate' });
  close(val(plate, 'Electric field E at r'), 10e-9 / EPS0, 1e-9);
  assert.equal(val(plate, 'Field just inside the surface'), 0);
  assert.equal(val(plate, /^Total charge per unit area/), 20);
});

test('tool: dielectric medium and negative charge', () => {
  const air = go('gauss-law-fields', { shape: 'shell', r: '0.2' });
  const oil = go('gauss-law-fields', { shape: 'shell', r: '0.2', epsr: '2.5' });
  close(val(oil, 'Electric field E at r'), val(air, 'Electric field E at r') / 2.5, 1e-12);
  const neg = go('gauss-law-fields', { shape: 'shell', r: '0.2', q: '-10' });
  close(val(neg, 'Electric field E at r'), -val(air, 'Electric field E at r'), 1e-12);
  bad('gauss-law-fields', { epsr: '0.5' }, /at least 1/);
  bad('gauss-law-fields', { r: '0' }, /greater than 0/);
});
