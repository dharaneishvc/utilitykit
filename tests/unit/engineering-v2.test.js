import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import {
  mohrCircle, polytropicProcess, lmtd, compositeConduction, soilPhase,
  terzaghi, horizontalCurve, bowditchTraverse,
} from '../../site/src/lib/engineering-v2.js';

const tools = await loadTools({ cats: ['engineering'], strict: true });
const get = (id) => tools.find((tool) => tool.id === id);
const out = (id, inputs = {}) => {
  const result = run(get(id), inputs);
  assert.equal(result.ok, true, `${id}: ${result.error}`);
  return result.out;
};
const value = (result, label) => {
  const row = result.rows.find((item) => item.label === label);
  assert.ok(row, `Missing ${label}`);
  return row.value;
};
const near = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${actual} ≉ ${expected}`);
const bad = (id, inputs) => assert.equal(run(get(id), inputs).ok, false, `${id} should reject invalid input`);

test('beam shear and moment, bending stress and shaft torsion', () => {
  const beam = out('beam-shear-moment-diagram');
  near(value(beam, 'Left reaction'), 5);
  near(value(beam, 'Right reaction'), 5);
  near(value(beam, 'Maximum absolute bending moment'), 15);
  assert.equal(beam.table.rows.length, 5);
  near(value(out('beam-shear-moment-diagram', { type: 'cant-point', L: '4', load: '10' }), 'Maximum absolute bending moment'), 40);
  near(value(out('beam-shear-moment-diagram', { type: 'cant-udl', L: '4', load: '2' }), 'Maximum absolute bending moment'), 16);
  near(value(out('bending-stress-section'), 'Bending stress magnitude'), 125);
  near(value(out('circular-shaft-torsion-design'), 'Maximum torsional shear stress'), 16 * 500000 / (Math.PI * 30 ** 3));
  bad('beam-shear-moment-diagram', { type: 'ss-point', position: '6' });
});

test('Euler buckling, Mohr circle, thin cylinder, thermal stress and axial energy', () => {
  const euler = out('euler-column-buckling');
  near(value(euler, 'Euler critical load'), Math.PI ** 2 * 200000 * 8e6 / 3000 ** 2 / 1000);
  const mohr = mohrCircle(80, 20, 30);
  near(mohr.s1, 50 + Math.sqrt(1800));
  near(value(out('mohr-circle-stress'), 'Maximum in-plane shear stress'), Math.sqrt(1800));
  near(value(out('thin-cylinder-stress'), 'Hoop (circumferential) stress'), 50);
  near(value(out('thin-cylinder-stress'), 'Longitudinal stress'), 25);
  near(value(out('restrained-thermal-stress'), 'Axial thermal stress magnitude'), 120);
  near(value(out('axial-strain-energy'), 'Strain energy'), 25);
  bad('thin-cylinder-stress', { t: '60' });
});

test('cycle, engine performance, polytropic process, LMTD and layered conduction', () => {
  near(value(out('ideal-thermal-cycle-efficiency'), 'Ideal thermal efficiency'), (1 - 1 / 8 ** 0.4) * 100);
  near(value(out('refrigeration-cop-capacity'), 'Refrigerator COP'), 10.5506 / 2.5);
  near(value(out('refrigeration-cop-capacity'), 'Cooling capacity (tons of refrigeration)'), 10.5506 / 3.51685284);
  const engine = out('ic-engine-performance');
  near(value(engine, 'Friction power'), 5);
  near(value(engine, 'Mechanical efficiency'), 75);
  near(value(engine, 'Brake torque'), 15 * 1000 * 60 / (2 * Math.PI * 1500));
  const poly = polytropicProcess({ p1: 100, v1: 1, t1: 300, v2: 0.5, exponent: 1.3, mass: 1, cv: 0.718 });
  near(poly.p2, 100 * 2 ** 1.3);
  near(value(out('polytropic-process'), 'Final pressure'), poly.p2);
  near(lmtd(80, 60), 20 / Math.log(4 / 3));
  const cr = 3 / 5;
  const ntu = 500 * 10 / 1000 / 3;
  near(value(out('heat-exchanger-ntu-effectiveness'), 'Heat-exchanger effectiveness'), ((1 - Math.exp(-ntu * (1 - cr))) / (1 - cr * Math.exp(-ntu * (1 - cr)))) * 100);
  const composite = compositeConduction({ geometry: 'plane', layers: '100,0.8\n50,0.04', area: 10, length: 1, radius: 0.1, hot: 100, cold: 20 });
  near(composite.resistance, 0.1375);
  near(composite.heatRate, 80 / 0.1375);
  near(value(out('composite-wall-conduction'), 'Steady heat-transfer rate'), composite.heatRate);
  near(value(out('newton-law-cooling-rate'), 'Heat-transfer rate magnitude'), 3000);
  bad('polytropic-process', { exponent: '1' });
  bad('lmtd-heat-exchanger', { tco: '160' });
});

test('open-channel flow, meters, hydraulic jump, pump affinity and press', () => {
  const manning = out('manning-open-channel-flow');
  const expectedV = 0.6 ** (2 / 3) * Math.sqrt(0.001) / 0.015;
  near(value(manning, 'Discharge'), 3 * expectedV);
  near(value(out('weir-discharge'), 'Discharge'), (2 / 3) * 0.62 * Math.sqrt(2 * 9.80665) * 0.2 ** 1.5);
  const meter = out('venturimeter-orifice-flow');
  const area = Math.PI * 0.05 ** 2 / 4;
  const flow = area * Math.sqrt(2 * 9.80665 * 0.5 / (1 - 0.5 ** 4));
  near(value(meter, 'Discharge'), 0.98 * flow);
  near(value(out('venturimeter-orifice-flow', { meter: 'orifice' }), 'Discharge'), 0.61 * flow);
  near(value(out('venturimeter-orifice-flow', { meter: 'orifice', cd: '0.65' }), 'Discharge'), 0.65 * flow);
  near(value(out('venturimeter-orifice-flow', { meter: 'orifice' }), 'Discharge coefficient used'), 0.61);
  const jump = out('hydraulic-jump-calculator');
  const f = 5 / Math.sqrt(9.80665 * 0.3);
  near(value(jump, 'Downstream sequent depth'), 0.3 * (Math.sqrt(1 + 8 * f ** 2) - 1) / 2);
  near(value(out('pump-affinity-laws'), 'Scaled head'), 30 * (1750 / 1450) ** 2);
  near(value(out('hydraulic-press-force'), 'Ideal output force'), 10000);
  bad('venturimeter-orifice-flow', { d2: '100' });
  bad('hydraulic-jump-calculator', { v1: '1' });
});

test('soil mechanics and environmental design calculations', () => {
  const soil = soilPhase({ Gs: 2.65, e: 0.65, water: 0.15 });
  near(soil.porosity, 0.65 / 1.65);
  near(value(out('soil-phase-relations'), 'Dry unit weight'), 9.80665 * 2.65 / 1.65);
  near(value(out('soil-darcy-seepage'), 'Darcy discharge'), 2e-6);
  // Terzaghi's tabulated factors (Terzaghi and Peck; Das, Principles of Foundation Engineering)
  const factors = (phi) => terzaghi({ shape: 'strip', c: 0, phi, gamma: 18, depth: 1, width: 1, factor: 3 });
  for (const [phi, nc, nq, ng] of [[0, 5.7, 1, 0], [10, 9.61, 2.69, 1.2], [15, 12.86, 4.45, 2.5], [20, 17.69, 7.44, 5], [25, 25.13, 12.72, 9.7], [30, 37.16, 22.46, 19.7], [35, 57.75, 41.44, 42.4], [40, 95.66, 81.27, 100.4], [50, 347.5, 415.14, 1153.2]]) {
    const f = factors(phi);
    near(f.nc, nc, 0.005);
    near(f.nq, nq, 0.005);
    near(f.ng, ng, 1e-9);
  }
  near(factors(2.5).ng, 0.25);
  near(factors(32.5).ng, Math.sqrt(19.7 * 42.4));
  const strip = out('terzaghi-bearing-capacity');
  near(value(strip, 'Ultimate gross bearing capacity'), 25 * 37.16 + 18 * 22.46 + 0.5 * 18 * 2 * 19.7, 1e-3);
  near(value(strip, 'Allowable gross bearing pressure'), value(strip, 'Ultimate gross bearing capacity') / 3);
  near(value(out('terzaghi-bearing-capacity', { shape: 'square' }), 'Ultimate gross bearing capacity'), 1.3 * 25 * 37.16 + 18 * 22.46 + 0.4 * 18 * 2 * 19.7, 1e-3);
  near(value(out('terzaghi-bearing-capacity', { shape: 'circle' }), 'Ultimate gross bearing capacity'), 1.3 * 25 * 37.16 + 18 * 22.46 + 0.3 * 18 * 2 * 19.7, 1e-3);
  bad('terzaghi-bearing-capacity', { phi: '55' });
  near(value(out('atterberg-consistency-indices'), 'Plasticity index PI'), 25);
  near(value(out('population-water-demand-forecast'), 'Forecast population'), 140000);
  near(value(out('bod-test-calculator'), 'BOD5 (diluted sample)'), 50);
  near(value(out('rational-runoff-method'), 'Peak runoff discharge'), 0.00278 * 0.7 * 50 * 10);
  bad('atterberg-consistency-indices', { ll: '20', pl: '25' });
});

test('road geometry, sight distance, traverse and stadia surveying', () => {
  const curve = horizontalCurve(250, 30);
  near(value(out('horizontal-curve-elements'), 'Tangent length T'), curve.tangent);
  near(value(out('road-superelevation-radius'), 'Required superelevation'), (80 ** 2 / (127 * 300) - 0.15) * 100);
  const sight = out('sight-distance-calculator');
  near(value(sight, 'Stopping sight distance'), 0.278 * 80 * 2.5 + 80 ** 2 / (254 * 0.35));
  // IRC:66 overtaking sight distance: overtaken vehicle 16 km/h slower, 2 s reaction, s = 0.7·vb + 6, T = √(4s/a)
  const vb = 64 / 3.6;
  const spacing = 0.7 * vb + 6;
  const overtake = Math.sqrt(4 * spacing / 0.7);
  near(value(sight, 'Overtaking sight distance'), 2 * vb + vb * overtake + 2 * spacing + 80 / 3.6 * overtake);
  near(value(sight, 'Overtaking sight distance'), 483.1, 1e-3);
  near(value(out('sight-distance-calculator', { grade: '-3' }), 'Stopping sight distance'), 0.278 * 80 * 2.5 + 80 ** 2 / (254 * 0.32));
  near(value(out('sight-distance-calculator', { grade: '3' }), 'Stopping sight distance'), 0.278 * 80 * 2.5 + 80 ** 2 / (254 * 0.38));
  bad('sight-distance-calculator', { friction: '0.2', grade: '-25' });
  bad('sight-distance-calculator', { slower: '80' });
  near(value(out('vertical-curve-design'), 'Mid-ordinate offset'), 3 * 100 / 800);
  const traverse = bowditchTraverse('100,0\n0,100\n-99,0\n0,-99');
  near(traverse.error, Math.sqrt(2));
  near(traverse.rows.reduce((total, leg) => total + leg[6], 0), 0);
  near(value(out('bowditch-traverse-adjustment'), 'Linear closing error'), Math.sqrt(2));
  near(value(out('tacheometry-stadia-distance'), 'Horizontal distance'), 125.3);
  assert.equal(value(out('compass-bearing-converter'), 'Quadrant bearing'), 'S 45° E');
});

test('manufacturing calculations use user-entered properties and rates', () => {
  const machining = out('machining-mrr-time');
  near(value(machining, 'Material removal rate'), 40);
  near(value(out('taylor-tool-life'), 'Estimated tool life'), 81);
  near(value(out('bearing-l10-life'), 'Basic rating life L10'), 64);
  near(value(out('weld-joint-strength'), 'Estimated tensile capacity'), 2 * 6 * Math.SQRT1_2 * 100 * 80 / 1000);
  near(value(out('hole-shaft-fit-calculator'), 'Minimum clearance (negative = interference)'), 0.009);
  near(value(out('machining-cycle-cost'), 'Estimated total cost per part'), 800 * 4 / 60 + 100 + 500 / 100);
  bad('hole-shaft-fit-calculator', { holeHigh: '-1' });
  bad('bearing-l10-life', { P: '30' });
});

