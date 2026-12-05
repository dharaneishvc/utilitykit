import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { K_E, EPS0, MU0, M_E, M_P, U_MEV, R_INF, A0, HC_EV_NM, PARTICLES } from '../../site/src/lib/physics-codata.js';
import { formatDims, parseDims, checkFormula } from '../../site/src/lib/physics-dimensions.js';
import { errorAnalysis, propagate, collide, iceWater, nodeBranches, resultant } from '../../site/src/lib/physics-measure.js';

const tools = await loadTools({ cats: ['physics'], strict: true });
const labelKey = (value) => String(value).normalize('NFKD').replace(/[^a-z0-9]/gi, '').toLowerCase();
const tool = (id) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing tool ${id}`);
  return t;
};
const res = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const rows = (id, v) => { const o = res(id, v); return (o.rows ?? o).filter(Boolean); };
const get = (id, v, re) => {
  const row = rows(id, v).find((r) => {
    const label = labelKey(r.label);
    if (typeof re === 'string') return label.includes(labelKey(re));
    return re.source.split('|').some((part) => {
      const key = labelKey(part);
      return key && label.includes(key);
    });
  });
  assert.ok(row, `${id}: no row matching ${re}`);
  return row.value;
};
const bad = (id, v) => assert.equal(run(tool(id), v).ok, false, `${id} should reject ${JSON.stringify(v)}`);
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1e-300, Math.abs(b)), `${a} â‰‰ ${b}`);

test('CODATA 2018 constants', () => {
  close(K_E, 8.9875517923e9, 1e-9);
  close(1 / (4 * Math.PI * EPS0), K_E, 1e-9);
  close(MU0 * EPS0 * 299792458 ** 2, 1, 1e-9);
  close(M_E, 9.1093837015e-31, 1e-10);
  close(M_P / M_E, 1836.15267343, 1e-9);
  close(A0, 5.29177210903e-11, 1e-9);
  close(HC_EV_NM, 1239.84198, 1e-8);
  close(U_MEV, 931.49410242, 1e-12);
  assert.equal(PARTICLES[0][0], 'electron');
});

test('lib: dimensions', () => {
  assert.equal(labelKey(formatDims([1, 2, -2, 0, 0, 0])), labelKey('[M L^2 T^-2]'));
  assert.deepEqual(parseDims('M L^2 T^-2'), [1, 2, -2, 0, 0, 0]);
  assert.ok(checkFormula('v^2 = u^2 + 2*a*s').consistent);
  assert.ok(checkFormula('T = 2*pi*sqrt(l/g)', 'T = time\nl = length\ng = acceleration').consistent);
  assert.equal(checkFormula('s = u*t + a*t').consistent, false);
  assert.equal(checkFormula('E = m*c^2', 'E = energy\nm = mass\nc = velocity').consistent, true);
});

test('lib: measurement helpers', () => {
  const e = errorAnalysis([2.63, 2.56, 2.42, 2.71, 2.8]);
  close(e.mean, 2.624);
  close(e.mae, 0.1072);
  const s = propagate('sum', [{ x: 100, dx: 3, p: 1 }, { x: 200, dx: 4, p: 1 }]);
  close(s.z, 300);
  close(s.dz, 7);
  const c = collide(2, 3, 1, 0, 0);
  close(c.v1, 2);
  close(c.v2, 2);
  close(iceWater({ mi: 0.15, Ti: 0, mw: 0.3, Tw: 50, cIce: 2100, cWater: 4186, L: 334000 }).T, 6.7367, 1e-4);
  const r = resultant([{ F: 3, angle: 0 }, { F: 4, angle: 90 }]);
  close(r.R, 5);
  // Manual check of Millman node voltage: E1=12,R1=2; E2=6,R2=3; E3=0,R3=4
  const { V, I } = nodeBranches([{ E: 12, R: 2 }, { E: 0, R: 4 }, { E: 6, R: 3 }]);
  close(V, (12 / 2 + 6 / 3) / (1 / 2 + 1 / 4 + 1 / 3));
  close(I[0] + I[1] + I[2] + 1, 1);
});

test('lab: vernier, screw gauge, least count', () => {
  close(get('vernier-caliper-reading', {}, 'Corrected reading'), 23.6);
  close(get('vernier-caliper-reading', { zero: '-3' }, 'Corrected reading'), 23.9);
  close(get('screw-gauge-reading', {}, 'Corrected reading'), 2.87);
  close(get('least-count-calculator', {}, 'Least count'), 0.1);
  close(get('least-count-calculator', { mode: 'screw', pitch: '0.5', nc: '50' }, 'Least count'), 0.01);
});

test('lab: errors and dimensions', () => {
  close(get('measurement-error-calculator', {}, 'Mean absolute error'), 0.1072);
  close(get('error-propagation', {}, 'Percentage error'), 7);
  close(get('error-propagation', { mode: 'sum', a: '100', da: '3', b: '200', db: '4' }, /Absolute error/), 7);
  assert.equal(labelKey(get('dimensional-formula', {}, 'Dimensional formula')), labelKey('[M L^2 T^-2]'));
  assert.match(get('dimensional-consistency-check', {}, 'Verdict'), /consistent/i);
  assert.match(get('dimensional-consistency-check', { f: 'v = u + a' }, 'Verdict'), /not|in/i);
  bad('measurement-error-calculator', { list: '' });
});

test('mechanics: vectors, relative velocity, collisions', () => {
  close(get('resultant-of-forces', {}, 'Resultant magnitude'), 5);
  close(get('resultant-of-forces', {}, /Direction/), 53.130102, 1e-6);
  close(get('rain-umbrella-relative-velocity', {}, /Hold umbrella/), (Math.atan(12 / 35) * 180) / Math.PI);
  close(get('river-boat-crossing', {}, /Shortest crossing time/), 15);
  close(get('river-boat-crossing', {}, 'Drift downstream'), 750);
  close(get('collision-1d', {}, 'Final velocity v2'), 4);
  close(get('collision-1d', { type: 'inelastic' }, 'Kinetic energy lost'), 3);
  close(get('coefficient-of-restitution', {}, /Coefficient/), 0.8);
});

test('mechanics: rotation, SHM, gravitation, circular motion', () => {
  close(get('moment-of-inertia-bodies', {}, 'Moment of inertia'), 0.25);
  close(get('moment-of-inertia-bodies', { body: 'sphere' }, 'Moment of inertia'), 0.2);
  close(get('rolling-on-incline', { g: '9.8' }, /Acceleration/), 3.5);
  close(get('simple-harmonic-motion', {}, 'Period T'), Math.PI / 10);
  close(get('spring-combination', {}, /Effective/), 200 / 3);
  close(get('spring-combination', { conn: 'parallel' }, /Effective/), 300);
  close(get('banking-of-roads', { g: '9.8' }, /Optimum speed \(/), Math.sqrt(300 * 9.8 * Math.tan(Math.PI / 12)));
  close(get('conical-pendulum', { g: '9.8' }, 'Period'), 2 * Math.PI * Math.sqrt(0.5 / 9.8));
  close(get('kepler-third-law', { body: 'earth', find: 'a', T: '0.99726958' }, 'Semi-major axis'), 42164, 1e-3);
});

test('properties of matter', () => {
  close(get('youngs-modulus-calculator', {}, /Extension/), 1.5915, 1e-4);
  close(get('youngs-modulus-calculator', { find: 'Y', dl: '1.5915494' }, /Young|Y/), 200, 1e-5);
  close(get('bulk-modulus-calculator', {}, /Volume decrease/), 1.3364, 1e-4);
  close(get('shear-modulus-calculator', {}, /displacement/), 0.16071, 1e-4);
  close(get('stokes-terminal-velocity', { find: 'eta', g: '9.8' }, /iscosity|Î·/), 0.9917, 1e-3);
  close(get('capillary-rise', {}, /Rise height/), 2.9694, 1e-4);
  close(get('torricelli-efflux', {}, /Speed of efflux/), Math.sqrt(2 * 9.80665 * 2));
  close(get('continuity-equation', {}, /Speed at section 2/), 8);
  close(get('excess-pressure-drop-bubble', {}, 'Excess pressure'), 20);
  bad('continuity-equation', { find: 'v2', v1: '', d1: '4', d2: '2' });
});

test('heat and thermodynamics', () => {
  close(get('newtons-law-of-cooling', {}, /NCERT/), 0.7, 1e-9);
  close(get('heat-conduction-slab', {}, 'Heat current H'), 916.06, 1e-4);
  close(get('heat-conduction-slab', {}, /junction/), 42.021, 1e-4);
  bad('heat-conduction-slab', { layers: 'abc' });
  close(get('carnot-engine-refrigerator', {}, 'Carnot efficiency'), 40);
  close(get('thermodynamic-process-work', {}, /Work done/), 8.314462618 * 300 * Math.LN2);
  close(get('gas-molecular-speeds', {}, /RMS/), 516.84, 1e-4);
  close(get('mean-free-path', {}, 'Mean free path'), 2.86e-7, 1e-3);
  close(get('ice-water-mixing', {}, 'Final temperature'), 6.7367, 1e-4);
  close(get('wiens-displacement-law', { find: 't', l: '500' }, 'Temperature'), 2.897771955e-3 / 500e-9);
});

test('waves and sound', () => {
  close(get('string-harmonics', {}, 'Fundamental frequency'), 45, 1e-3);
  close(get('organ-pipe-harmonics', {}, 'Fundamental frequency'), 550);
  assert.match(get('organ-pipe-harmonics', {}, '1100 Hz'), /n = 2/);
  close(get('organ-pipe-harmonics', { type: 'closed' }, 'Fundamental frequency'), 275);
  assert.match(get('organ-pipe-harmonics', { type: 'closed' }, '1100 Hz'), /not|No/i);
  close(get('beat-frequency', {}, 'Beat frequency'), 4);
  close(get('resonance-tube', {}, 'Speed of sound'), 348.16);
  close(get('resonance-tube', {}, /End correction/), 1);
  close(get('sound-intensity-distance', {}, 'Change in level'), -20);
});

test('electrostatics', () => {
  close(get('coulombs-law', { q1: '1e6', q2: '1e6', r: '1' }, 'Force magnitude'), 8.9875517923e9);
  assert.match(get('coulombs-law', { q1: '1', q2: '1' }, 'Nature'), /Repulsive/);
  close(get('coulombs-law', { k: '80' }, 'Force magnitude'), 5.3925 / 80, 1e-4);
  close(get('point-charge-field-potential', {}, /Net field/), 5.3925e6, 1e-4);
  close(get('point-charge-field-potential', {}, 'Potential V'), 0);
  bad('point-charge-field-potential', { list: '1 0 0' });
  bad('point-charge-field-potential', { list: '1 2' });
  close(get('electric-dipole', {}, 'Field on axial line'), 2.6645e5, 1e-3);
  close(get('electric-dipole', {}, 'Field on equatorial line'), 1.3309e5, 1e-3);
  bad('electric-dipole', { r: '0.1' });
  close(get('parallel-plate-capacitor', {}, 'Capacitance'), 17.708, 1e-4);
  close(get('parallel-plate-capacitor', { k: '6' }, 'Capacitance'), 106.25, 1e-4);
  // half-filled slab: C = Îµ0A/(d âˆ’ t + t/K)
  close(get('parallel-plate-capacitor', { k: '6', t: '1.5' }, 'Capacitance'), ((EPS0 * 60e-4) / (1.5e-3 + 0.25e-3)) * 1e12);
  bad('parallel-plate-capacitor', { t: '4' });
  close(get('capacitor-energy-sharing', {}, /Energy stored/), 4.5e-6);
  close(get('capacitor-energy-sharing', {}, /Common potential/), 50);
  close(get('capacitor-energy-sharing', {}, /Energy lost/), 2.25e-6);
});

test('current electricity', () => {
  close(get('drift-velocity', {}, 'Drift velocity'), 1.1014, 1e-4);
  close(get('wheatstone-bridge', {}, /S for balance/), 30);
  close(get('wheatstone-bridge', { s: '30' }, 'Galvanometer current'), 0);
  assert.match(get('wheatstone-bridge', { s: '30' }, 'Bridge'), /Balanced/);
  // Unbalanced: P=10,Q=20,R=15,S=15,G=50,E=2 by Thevenin
  const vth = (2 * 20) / 30 - (2 * 15) / 30;
  const rth = 200 / 30 + 225 / 30;
  close(get('wheatstone-bridge', { s: '15' }, 'Galvanometer current'), (vth / (rth + 50)) * 1e6);
  close(get('metre-bridge', {}, 'Unknown resistance X'), (12.5 * 39.5) / 60.5);
  close(get('potentiometer-calculator', {}, 'Unknown EMF E2'), (1.02 * 82.3) / 67.3);
  close(get('potentiometer-calculator', { mode: 'internal', l1: '76.3', l2: '64.8' }, 'Internal resistance r'), 9.5 * (76.3 / 64.8 - 1));
  bad('potentiometer-calculator', { mode: 'internal', l1: '50', l2: '60' });
  close(get('cells-series-parallel', {}, 'Current I'), 1);
  close(get('cells-series-parallel', { mode: 'two', e: '2', r: '1', e2: '1', r2: '1', conn: 'parallel' }, 'Equivalent EMF'), 1.5);
  close(get('cells-series-parallel', { mode: 'two', e: '2', r: '1', e2: '1', r2: '1', conn: 'parallel' }, 'Equivalent internal resistance'), 0.5);
  bad('cells-series-parallel', { mode: 'two', r: '0', r2: '0', conn: 'parallel' });
  // Kirchhoff: verify loop rule E âˆ’ IR = V in every branch
  const V = get('kirchhoff-two-loop', {}, /Top junction/);
  close(12 - get('kirchhoff-two-loop', {}, /left branch/) * 2, V);
  close(6 - get('kirchhoff-two-loop', {}, /right branch/) * 3, V);
  close(get('kirchhoff-two-loop', {}, /Junction rule/) + 1, 1);
});

test('magnetism and EMI', () => {
  close(get('magnetic-field-current', {}, 'Magnetic field B'), 6.2832e-3, 1e-4);
  close(get('magnetic-field-current', { cfg: 'wire', i: '35', r: '20' }, 'Magnetic field B'), 3.5e-5, 1e-6);
  close(get('magnetic-field-current', { cfg: 'centre', n: '100', r: '10', i: '1' }, 'Magnetic field B'), 6.2832e-4, 1e-4);
  close(get('magnetic-field-current', { cfg: 'toroid', n: '3500', i: '11', r: '25.5' }, 'Magnetic field B'), 3.02e-2, 1e-2);
  close(get('magnetic-field-current', { cfg: 'axis', n: '1', i: '1', r: '10', x: '0' }, 'Magnetic field B'), MU0 / 0.2);
  close(get('charged-particle-magnetic-field', {}, 'Radius of path'), 0.2843, 1e-3);
  close(get('charged-particle-magnetic-field', {}, /Cyclotron frequency/), 16.8e6, 1e-2);
  bad('charged-particle-magnetic-field', { p: 'custom', q: '0' });
  close(get('parallel-currents-force', {}, 'Force per unit length'), 2e-7, 1e-9);
  assert.match(get('parallel-currents-force', { i2: '-1' }, 'Nature'), /Repulsive/);
  close(get('faraday-induced-emf', {}, /Induced EMF/), 1.0102e-3, 1e-4);
  close(get('faraday-induced-emf', {}, 'Induced current'), 2.0203e-3, 1e-4);
  close(get('motional-emf', { mode: 'spin', b: '0.5', w: '400', l: '1' }, 'Induced EMF'), 100);
  close(get('motional-emf', { mode: 'coil', n: '20', b: '0.03', w: '50', a: String(Math.PI * 64) }, /Peak EMF/), 0.603, 1e-3);
  close(get('solenoid-inductance-energy', {}, 'Self-inductance L'), 0.19739, 1e-4);
  close(get('ac-rms-peak-average', {}, 'Peak value'), 311.127, 1e-5);
  close(get('ac-rms-peak-average', { x: '10', type: 'peak', wave: 'triangle' }, 'RMS value'), 10 / Math.sqrt(3));
});

test('optics', () => {
  close(get('lens-power-combination', {}, 'Equivalent power'), 5);
  close(get('lens-power-combination', {}, 'Equivalent focal length'), 20);
  close(get('lens-power-combination', { list: '10, 10', d: '5' }, 'Equivalent power'), 10 + 10 - 0.05 * 100);
  assert.match(get('lens-power-combination', { list: '10, -10' }, 'Equivalent focal length'), /Infinite/);
  bad('lens-power-combination', { list: '10, 0' });
  bad('lens-power-combination', { list: '10, 20, 30', d: '2' });
  close(get('lens-makers-formula', {}, 'Focal length'), 20);
  close(get('lens-makers-formula', { nm: '1.33' }, 'Focal length'), 78.235, 1e-4);
  close(get('lens-makers-formula', { r1: '', r2: '-20' }, 'Focal length'), 40);
  bad('lens-makers-formula', { nm: '1.5' });
  close(get('prism-deviation', {}, 'Refractive index n'), Math.SQRT2);
  close(get('prism-deviation', { mode: 'dev', n: '1.5' }, 'Minimum deviation'), 37.1808, 1e-5);
  bad('prism-deviation', { mode: 'dev', n: '2.5', a: '90' });
  assert.match(get('prism-deviation', { i: '10' }, /Deviation at i/), /No emergent/);
  const table = res('prism-deviation', {}).table.rows;
  assert.ok(Math.min(...table.map((r) => r[1])) >= 30 - 1e-9);
  close(get('prism-dispersion', {}, /Dispersive power/), 0.018 / 0.523);
  bad('prism-dispersion', { nv: '1.5', nr: '1.6' });
  close(get('apparent-depth', { find: 'n', app: '9.4', real: '12.5', n: '' }, /Refractive index/), 12.5 / 9.4);
  close(get('youngs-double-slit', {}, 'Fringe width'), 3);
  close(get('youngs-double-slit', {}, /bright fringe 4/), 12);
  close(get('single-slit-diffraction', {}, /Central maximum width/), 5);
  bad('single-slit-diffraction', { lam: '500', a: '0.0001' });
  close(get('malus-law', {}, 'Transmitted intensity'), 12.5);
  close(get('malus-law', { list: '0, 90' }, 'Transmitted intensity'), 0);
  close(get('malus-law', { unpol: false, pol: '0', list: '60' }, 'Transmitted intensity'), 25);
  close(get('brewsters-angle', {}, /Brewster angle/), 56.3099, 1e-5);
  close(get('brewsters-angle', { mode: 'index', tb: '60' }, /Refractive index/), Math.sqrt(3));
  close(get('resolving-power-rayleigh', {}, 'Limit of resolution'), 2.882e-7, 1e-3);
  close(get('microscope-telescope-magnification', { inst: 'telescope', fo: '1500', fe: '1' }, 'Magnifying power'), 1500);
  close(get('microscope-telescope-magnification', { inst: 'simple', adj: 'near', fo: '5' }, 'Magnifying power'), 6);
});

test('modern physics and semiconductors', () => {
  close(get('photoelectric-effect', {}, 'Maximum kinetic energy'), 0.3414, 1e-3);
  assert.match(get('photoelectric-effect', { metal: '5.65' }, 'Result'), /No photoemission/);
  close(get('photoelectric-effect', { mode: 'nm', x: '400', metal: 'custom', phi: '2' }, 'Stopping potential'), HC_EV_NM / 400 - 2);
  close(get('bohr-model', {}, 'Energy E'), -13.6057, 1e-5);
  close(get('bohr-model', {}, 'Orbit radius'), 0.529177, 1e-5);
  close(get('bohr-model', {}, 'Electron speed'), 2.18769e6, 1e-5);
  close(get('bohr-model', { z: '2', n: '2' }, 'Energy E'), -13.6057, 1e-5);
  close(get('hydrogen-spectral-lines', {}, 'Wavelength'), 656.112, 1e-5);
  close(get('hydrogen-spectral-lines', { rh: true }, 'Wavelength'), 656.112 * (1 + M_E / M_P), 1e-6);
  close(get('hydrogen-spectral-lines', { n1: '1', n2: '2' }, 'Wavelength'), 1e9 / (R_INF * 0.75));
  bad('hydrogen-spectral-lines', { n1: '3', n2: '3' });
  close(get('mass-defect-binding-energy', {}, 'Binding energy'), 127.62, 1e-4);
  close(get('mass-defect-binding-energy', {}, 'Binding energy per nucleon'), 7.976, 1e-3);
  bad('mass-defect-binding-energy', { nuc: 'custom', z: '10', a: '5' });
  close(get('nuclear-q-value', {}, 'Q-value'), 3.27, 1e-3);
  bad('nuclear-q-value', { react: '1, -2' });
  close(get('xray-cutoff-moseley', {}, /Cut-off/), 41.328, 1e-4);
  close(get('xray-cutoff-moseley', {}, 'K wavelength'), 155, 1e-2);
  close(get('relativistic-energy-momentum', {}, 'Lorentz factor'), 5 / 3);
  close(get('relativistic-energy-momentum', {}, /Kinetic energy/), 0.340666, 1e-5);
  close(get('relativistic-energy-momentum', {}, /Contracted length/), 0.6);
  close(get('relativistic-energy-momentum', { mode: 'ke', ke: String((2 / 3) * 0.51099895) }, 'Speed'), 80, 1e-6);
  close(get('transistor-alpha-beta', {}, /I_C \/ I_B/), 49);
  close(get('transistor-alpha-beta', { mode: 'beta', beta: '99' }, /I_C \/ I_E/), 0.99);
  close(get('transistor-alpha-beta', { mode: 'currents', ib: '20', ic: '2' }, /I_C \/ I_B/), 100);
});
