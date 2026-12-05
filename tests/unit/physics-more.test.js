import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTool } from '../../site/src/registry.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import tools from '../../site/src/tools/physics-more.js';
import physics from '../../site/src/tools/physics.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { fraction, solveNetwork, halfDeflection, coilSensitivity } from '../../site/src/lib/physics-more-circuits.js';
import { airSpeed, echo } from '../../site/src/lib/physics-more-sound.js';
import { twoBodies, liftReading, pushedBlocks, parseBodies, centreOfMass, boatShift, verticalCircle } from '../../site/src/lib/physics-more-mechanics.js';
import { linearFit } from '../../site/src/lib/physics-more-practical.js';
import { H, E_CHARGE } from '../../site/src/lib/physics-core.js';

const close = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-300), `${a} ≉ ${b}`);
const zero = (a, tol = 1e-9) => assert.ok(Math.abs(a) <= tol, `${a} ≉ 0`);
const find = (id) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing tool ${id}`);
  return t;
};
const go = (id, raw = {}) => {
  const t = find(id);
  const r = run(t, { ...defaults(t), ...raw });
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const bad = (id, raw, re) => {
  const t = find(id);
  const r = run(t, { ...defaults(t), ...raw });
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(raw)}`);
  assert.match(r.error, re);
};
const row = (out, label) => {
  const r = out.rows.find((x) => (typeof label === 'string' ? x.label === label : label.test(x.label)));
  assert.ok(r, `no row ${label} in ${out.rows.map((x) => x.label).join(' | ')}`);
  return r;
};
const val = (out, label) => row(out, label).value;

test('pack tools are valid and sit in the declared physics topics', () => {
  const groups = {
    'resistor-network-solver': 'Current electricity', 'galvanometer-half-deflection': 'Current electricity',
    'echo-sonar-calculator': 'Oscillations and waves', 'connected-bodies-pulley-lift': 'Dynamics',
    'centre-of-mass-calculator': 'Dynamics', 'vertical-circle-motion': 'Circular and rotational motion',
    'practical-graph-fit': 'Units, measurement and errors',
  };
  assert.deepEqual(tools.map((t) => t.id), Object.keys(groups));
  for (const t of tools) {
    assert.deepEqual(validateTool(t), [], t.id);
    assert.equal(t.group, groups[t.id]);
    assert.ok(CATEGORY_BY_ID.physics.topics.includes(t.group), `${t.id}: "${t.group}" is not a physics topic`);
    assert.ok(t.desc.length <= 140 && t.keywords.length >= 8 && t.keywords.length <= 12, t.id);
  }
});

// ---- Resistor network ----

test('resistor network: default 5 + (10 | 15) at 6 V for 60 s', () => {
  const out = go('resistor-network-solver');
  close(val(out, 'Equivalent resistance'), 11);
  close(val(out, 'Total current'), 6 / 11);
  close(val(out, 'Total power'), 36 / 11);
  close(val(out, /^Heat produced \(/), (36 / 11) * 60);
  close(val(out, 'Heat produced in calories'), ((36 / 11) * 60) / 4.184);
  close(val(out, 'Energy in kilowatt-hours'), ((36 / 11) * 60) / 3.6e6);
  assert.equal(val(out, 'Network as read'), '5 + (10 ‖ 15)');
  assert.deepEqual(out.rows.filter((r) => /^Step/.test(r.label)).map((r) => r.value), ['10 ‖ 15 = 6 Ω', '5 + 6 = 11 Ω']);
  assert.deepEqual(out.table.rows.map((r) => r[0]), ['Whole network', 'R1', 'R2 ‖ R3', 'R2', 'R3']);
  const [, r1, par, r2, r3] = out.table.rows;
  close(r1[2], 30 / 11); // 5 Ω takes 5/11 of 6 V
  close(par[2], 36 / 11);
  close(r2[3], 36 / 110);
  close(r3[3], 36 / 165);
  close(r3[4], (36 / 11) ** 2 / 15);
  close(r3[5], ((36 / 11) ** 2 / 15) * 60);
});

test('resistor network: NCERT examples (5, 10, 30 ohm in parallel on 12 V; 100, 50, 500 ohm on 220 V; iron 20 ohm, 5 A, 30 s)', () => {
  const a = go('resistor-network-solver', { net: '5 | 10 | 30', v: '12' });
  close(val(a, 'Equivalent resistance'), 3);
  close(val(a, 'Total current'), 4);
  assert.deepEqual(a.table.rows.slice(1).map((r) => r[3]), [2.4, 1.2, 0.4]);
  const b = go('resistor-network-solver', { net: '100 | 50 | 500', v: '220' });
  close(val(b, 'Equivalent resistance'), 31.25);
  close(val(b, 'Total current'), 7.04);
  assert.match(val(b, 'Step 1: parallel'), /= 31\.25 Ω$/);
  const c = go('resistor-network-solver', { net: '20', v: '100', t: '30' });
  close(val(c, /^Heat produced \(/), 15000);
  close(val(c, 'Energy in kilowatt-hours'), 15000 / 3.6e6);
});

test('resistor network: any bracketing obeys Kirchhoff and conserves power', () => {
  const walk = (n, leaves = []) => {
    close(n.V, n.I * n.R, 1e-9);
    if (n.type === 's') {
      close(n.kids.reduce((a, k) => a + k.V, 0), n.V, 1e-9);
      n.kids.forEach((k) => close(k.I, n.I, 1e-9));
    } else if (n.type === 'p') {
      close(n.kids.reduce((a, k) => a + k.I, 0), n.I, 1e-9);
      n.kids.forEach((k) => close(k.V, n.V, 1e-9));
    } else leaves.push(n);
    (n.kids ?? []).forEach((k) => walk(k, leaves));
    return leaves;
  };
  for (const net of ['5 + (10 | 15)', '((1 | 2) + 3 | (4 + 5)) + 6 | 7', '2 + 3 + 4', '1k | 2.2k | 4.7k + 100', '3 | 6 | (2 + 2)']) {
    const s = solveNetwork(net, 12);
    const leaves = walk(s.root);
    assert.equal(leaves.length, s.count);
    close(leaves.reduce((a, l) => a + l.P, 0), s.root.P, 1e-9);
  }
});

test('resistor network: precedence, suffixes, spellings and exact fractions', () => {
  assert.equal(solveNetwork('10 + 20 | 30 + 40', 6).reading, '10 + (20 ‖ 30) + 40');
  close(solveNetwork('10 + 20 | 30 + 40', 6).root.R, 62, 1e-12);
  close(solveNetwork('5k | 10k', 1).root.R, 10000 / 3, 1e-12);
  close(solveNetwork('1 | 1M', 1).root.R, 1e6 / (1e6 + 1), 1e-12);
  close(solveNetwork('2e3 + 1.5k', 1).root.R, 3500, 1e-12);
  for (const net of ['10 ‖ 15', '10 || 15', '１０ | १५', '10 Ω | 15 ohm', '10\u2126 | 15Ω']) close(solveNetwork(net, 6).root.R, 6, 1e-12);
  assert.equal(solveNetwork('1 | 2 | 3', 6).exact, '6/11');
  assert.equal(solveNetwork('100 | 200 | 300', 6).exact, '600/11');
  assert.equal(solveNetwork('10 | 15', 6).exact, '');
  assert.equal(fraction(2 / 3), '2/3');
  assert.equal(fraction(7), '');
  assert.equal(fraction(Math.PI), '');
  assert.match(go('resistor-network-solver', { net: '1 | 2 | 3' }).rows[0].hint, /6\/11/);
});

test('resistor network: heat is optional and bad networks are explained', () => {
  const out = go('resistor-network-solver', { t: '' });
  assert.ok(!out.rows.some((r) => /Heat|kilowatt/.test(r.label)));
  assert.equal(out.table.head.length, 5);
  bad('resistor-network-solver', { net: '5 + (10 | 15' }, /bracket is not closed/);
  bad('resistor-network-solver', { net: '5 + 10) ' }, /closing bracket/);
  bad('resistor-network-solver', { net: '5 ++ 3' }, /not expected here/);
  bad('resistor-network-solver', { net: '5 6' }, /between the resistor values/);
  bad('resistor-network-solver', { net: '5 - 3' }, /"-" is not allowed/);
  bad('resistor-network-solver', { net: '1e-7 + 5' }, /between 1e-6 and 1e12/);
  bad('resistor-network-solver', { net: Array.from({ length: 13 }, () => '5').join(' + ') }, /at most 12 resistors/);
  assert.ok(run(find('resistor-network-solver'), { net: Array.from({ length: 12 }, () => '5').join(' | ') }).ok);
  bad('resistor-network-solver', { v: '0' }, /greater than 0/);
});

// ---- Galvanometer practicals ----

test('galvanometer: half-deflection G = RS/(R − S) reproduces a halved current in the circuit', () => {
  const out = go('galvanometer-half-deflection');
  close(val(out, /^Galvanometer resistance/), 168000 / 2740);
  assert.equal(val(out, 'Working'), 'G = (2800 × 60) ÷ (2800 − 60)');
  close(halfDeflection(5000, 100), 5000 * 100 / 4900, 1e-12);
  for (const [R, S] of [[2800, 60], [5000, 100], [10000, 250]]) {
    const G = halfDeflection(R, S);
    const before = 2 / (R + G);
    const after = (2 / (R + (G * S) / (G + S))) * (S / (S + G));
    close(after, before / 2, 1e-12);
  }
  bad('galvanometer-half-deflection', { R: '50', S: '60' }, /R must be larger than the shunt S/);
  bad('galvanometer-half-deflection', { R: '60', S: '60' }, /R must be larger than the shunt S/);
});

test('galvanometer: figure of merit k = E/((R + G)θ) and current sensitivity 1/k', () => {
  const out = go('galvanometer-half-deflection', { mode: 'merit' });
  const k = 2 / ((2800 + 61.3) * 30);
  close(val(out, /^Figure of merit k/), k * 1e6);
  assert.equal(row(out, /^Figure of merit k/).unit, 'µA per division');
  close(val(out, 'Figure of merit in amperes'), k);
  close(val(out, /^Current sensitivity 1\/k/), 1 / k);
  close(val(out, 'Current through the galvanometer'), (2 / 2861.3) * 1e6);
  close(val(go('galvanometer-half-deflection', { mode: 'merit', E: '1.5', R: '4000', G: '100', theta: '20' }), /^Figure of merit k/), (1.5 / (4100 * 20)) * 1e6);
});

test('galvanometer: NAB/c sensitivities, doubling the turns doubles only the current sensitivity', () => {
  const out = go('galvanometer-half-deflection', { mode: 'sens' });
  close(val(out, /^Current sensitivity φ\/I/), 1000);
  assert.equal(row(out, /^Current sensitivity φ\/I/).hint, '1 rad per mA');
  close(val(out, 'Current sensitivity in degrees'), 180 / Math.PI);
  close(val(out, /^Voltage sensitivity/), 1000 / 61.3);
  const one = coilSensitivity({ N: 100, areaCm2: 1, B: 0.1, c: 1e-6, G: 61.3 });
  const two = coilSensitivity({ N: 200, areaCm2: 1, B: 0.1, c: 1e-6, G: 122.6 });
  close(two.perAmp, 2 * one.perAmp, 1e-12);
  close(two.perVolt, one.perVolt, 1e-12);
  assert.match(val(out, 'If the turns are doubled'), /doubles to 2000 rad\/A.*voltage sensitivity stays 16\.3132 rad\/V/);
  close(val(go('galvanometer-half-deflection', { mode: 'sens', N: '50', area: '2', B: '0.2', c: '2e-6', G: '50' }), /^Current sensitivity φ\/I/), (50 * 2e-4 * 0.2) / 2e-6);
});

// ---- Echo and SONAR ----

test('echo: distance from the delay in air, sea water and a custom speed (NCERT Class 9 problems)', () => {
  const air = go('echo-sonar-calculator');
  close(val(air, 'Distance of the reflecting surface'), 343);
  close(val(air, 'Round-trip path of the sound'), 686);
  close(val(air, /^Speed of sound in air at 20/), 343);
  close(val(air, 'Minimum distance for a distinct echo'), 17.15);
  assert.match(val(air, 'Heard as a separate echo?'), /^Yes/);
  // ship's ultrasound returns after 3.42 s in sea water at 1531 m/s: seabed 2618 m away
  close(val(go('echo-sonar-calculator', { t: '3.42', medium: 'sea' }), 'Distance of the reflecting surface'), 2618.01);
  // clap and echo from a cliff after 2 s at 346 m/s
  close(val(go('echo-sonar-calculator', { medium: 'custom', vcustom: '346' }), 'Distance of the reflecting surface'), 346);
  close(val(go('echo-sonar-calculator', { medium: 'steel', t: '1' }), 'Distance of the reflecting surface'), 2980);
});

test('echo: time from the distance, the shortest distinct echo and the speed from temperature', () => {
  const time = go('echo-sonar-calculator', { mode: 'time' });
  assert.equal(time.rows[0].label, 'Time for the echo to return');
  close(time.rows[0].value, 680 / 343);
  close(val(go('echo-sonar-calculator', { mode: 'time', medium: 'custom', vcustom: '340', d: '17' }), 'Time for the echo to return'), 0.1);
  assert.match(val(go('echo-sonar-calculator', { mode: 'time', medium: 'custom', vcustom: '340', d: '17' }), 'Heard as a separate echo?'), /^Yes/);
  assert.match(val(go('echo-sonar-calculator', { mode: 'time', d: '10' }), 'Heard as a separate echo?'), /^No/);
  assert.match(val(go('echo-sonar-calculator', { t: '0.05' }), 'Heard as a separate echo?'), /^No/);
  // 344 m/s gives the textbook 17.2 m
  const least = go('echo-sonar-calculator', { mode: 'minimum', medium: 'custom', vcustom: '344' });
  assert.equal(least.rows[0].label, 'Minimum distance for a distinct echo');
  close(least.rows[0].value, 17.2);
  assert.equal(go('echo-sonar-calculator', { mode: 'speed', temp: '0' }).rows[0].value, 331);
  assert.equal(go('echo-sonar-calculator', { mode: 'speed', temp: '25', medium: 'steel' }).rows[0].value, 346);
  assert.equal(airSpeed(-50), 301);
  close(val(go('echo-sonar-calculator', { mode: 'speed', freq: '440' }), 'Wavelength'), 343 / 440);
  assert.ok(!go('echo-sonar-calculator').rows.some((r) => r.label === 'Wavelength'));
  assert.equal(echo({ mode: 'time', v: 340, d: 17 }).distinct, true);
  assert.equal(echo({ mode: 'distance', v: 340, t: 0.09 }).distinct, false);
});

// ---- Connected bodies, lifts and pushed blocks ----

test('pulleys: default table + hanging mass, Atwood and friction textbook values', () => {
  const out = go('connected-bodies-pulley-lift');
  close(val(out, 'Acceleration'), 3.675);
  close(val(out, 'Tension in the string'), 18.375);
  close(val(out, /^Load on the pulley/), Math.hypot(18.375, 18.375));
  close(val(out, 'Speed after 1 s from rest'), 3.675);
  assert.equal(val(out, 'Motion'), 'm₂ falls; m₁ slides along the table towards the pulley');
  // Atwood machine, g = 10: m₁ = 3 kg, m₂ = 2 kg
  const atwood = go('connected-bodies-pulley-lift', { m1: '3', m2: '2', theta1: '90', g: '10' });
  close(val(atwood, 'Acceleration'), 2);
  close(val(atwood, 'Tension in the string'), 24);
  assert.equal(val(atwood, 'Motion'), 'm₁ falls; m₂ rises');
  // rough table: a = (m₂ − μm₁)g / (m₁ + m₂), T = m₂(g − a)
  const rough = go('connected-bodies-pulley-lift', { mu: '0.2' });
  close(val(rough, 'Acceleration'), 2.45);
  close(val(rough, 'Tension in the string'), 3 * (9.8 - 2.45));
  close(val(rough, 'Kinetic friction on the masses'), 9.8);
});

test('pulleys: incline, double incline and a pulley with mass', () => {
  const incline = go('connected-bodies-pulley-lift', { theta1: '30' });
  close(val(incline, 'Acceleration'), 0.6125);
  close(val(incline, 'Tension in the string'), 27.5625);
  assert.equal(val(incline, 'Motion'), 'm₂ falls; m₁ moves up its slope');
  const wedge = twoBodies({ m1: 4, m2: 2, th1: 30, th2: 60, mu: 0, M: 0, g: 9.8 });
  close(wedge.a, ((4 * 0.5 - 2 * Math.sin(Math.PI / 3)) * 9.8) / 6, 1e-12);
  close(wedge.T[0], 4 * 9.8 * 0.5 - 4 * wedge.a, 1e-12);
  close(wedge.T[1], 2 * wedge.a + 2 * 9.8 * Math.sin(Math.PI / 3), 1e-12);
  close(wedge.T[0], wedge.T[1], 1e-12);
  // solid-disc pulley of mass M: a = D / (m₁ + m₂ + M/2) and T₂ − T₁ = Ma/2 (m₂ hangs)
  const disc = twoBodies({ m1: 5, m2: 3, th1: 0, th2: 90, mu: 0, M: 2, g: 9.8 });
  close(disc.a, 29.4 / 9, 1e-12);
  close(disc.T[1] - disc.T[0], disc.a, 1e-12);
  close(disc.T[0], 5 * disc.a, 1e-12);
  close(disc.axle, Math.hypot(disc.T[0], disc.T[1] + 2 * 9.8), 1e-12);
  const rows = go('connected-bodies-pulley-lift', { pulley: '2' });
  close(val(rows, /^Tension T₂/), disc.T[1]);
  assert.match(row(rows, /^Tension T₂/).hint, /pulley turns/);
});

test('pulleys: friction can hold the masses or the pulls can balance', () => {
  const held = go('connected-bodies-pulley-lift', { mu: '0.8' });
  close(val(held, 'Acceleration'), 0);
  assert.equal(val(held, 'Motion'), 'Stays at rest: friction holds it');
  close(val(held, 'Tension in the string'), 29.4);
  close(val(held, 'Largest friction available'), 39.2);
  // 6 kg on a smooth 30° slope against 3 kg hanging: m₁g sin30° = m₂g, with no float noise
  const balanced = go('connected-bodies-pulley-lift', { m1: '6', theta1: '30' });
  assert.equal(val(balanced, 'Acceleration'), 0);
  assert.equal(val(balanced, 'Motion'), 'Stays at rest: the pulls balance');
  assert.equal(val(balanced, 'Net driving force'), 0);
  // just overcoming friction starts the motion
  const slip = twoBodies({ m1: 5, m2: 3, th1: 0, th2: 90, mu: 0.5, M: 0, g: 10 });
  assert.equal(slip.moving, true);
  close(slip.a, (30 - 25) / 8, 1e-12);
  assert.equal(twoBodies({ m1: 5, m2: 3, th1: 0, th2: 90, mu: 0.6, M: 0, g: 10 }).moving, false);
  // two heavy blocks on one slope each: the string tension is only bounded
  const range = twoBodies({ m1: 6, m2: 5, th1: 30, th2: 30, mu: 0.5, M: 0, g: 9.8 });
  assert.equal(range.T, null);
  close(range.range[0], 24.5, 1e-9);
  close(range.range[1], 29.4, 1e-9);
  assert.match(val(go('connected-bodies-pulley-lift', { m1: '6', m2: '5', theta1: '30', theta2: '30', mu: '0.5' }), 'Tension in the string'), /^between 24\.5 and 29\.4 N$/);
  bad('connected-bodies-pulley-lift', { theta1: '0', theta2: '0' }, /nothing pulls the string/);
});

test('lift: apparent weight up, down, free fall and the impossible case', () => {
  const up = go('connected-bodies-pulley-lift', { setup: 'lift', m1: '60', liftA: '2' });
  close(val(up, 'Apparent weight (normal force)'), 708);
  close(val(up, 'Apparent weight in kgf'), 708 / 9.8);
  close(val(up, 'True weight mg'), 588);
  assert.equal(val(up, 'It feels'), 'Heavier than the true weight');
  const down = go('connected-bodies-pulley-lift', { setup: 'lift', m1: '60', liftA: '2', liftDir: 'down' });
  close(val(down, 'Apparent weight (normal force)'), 468);
  assert.equal(val(down, 'It feels'), 'Lighter than the true weight');
  const free = go('connected-bodies-pulley-lift', { setup: 'lift', liftA: '9.8', liftDir: 'down' });
  assert.equal(val(free, 'Apparent weight (normal force)'), 0);
  assert.equal(val(free, 'It feels'), 'Weightless (free fall)');
  assert.equal(val(go('connected-bodies-pulley-lift', { setup: 'lift', liftA: '0' }), 'It feels'), 'The same as the true weight');
  bad('connected-bodies-pulley-lift', { setup: 'lift', liftA: '12', liftDir: 'down' }, /faster than g/);
  assert.equal(liftReading({ m: 70, g: 10, a: 3, up: true }).kgf, 91);
  close(liftReading({ m: 70, g: 10, a: 3, up: false }).N, 490, 1e-12);
});

test('blocks pushed in contact: a = F/(m₁ + m₂), contact force m₂F/(m₁ + m₂) with or without friction', () => {
  const out = go('connected-bodies-pulley-lift', { setup: 'contact' });
  close(val(out, 'Common acceleration'), 2.5);
  close(val(out, 'Contact force between the blocks'), 7.5);
  const rough = go('connected-bodies-pulley-lift', { setup: 'contact', mu: '0.2' });
  close(val(rough, 'Common acceleration'), 0.54);
  close(val(rough, 'Contact force between the blocks'), 7.5);
  close(val(rough, 'Friction on m₁'), 9.8);
  close(val(rough, 'Friction on m₂'), 5.88);
  const stuck = go('connected-bodies-pulley-lift', { setup: 'contact', mu: '0.2', force: '10' });
  assert.equal(val(stuck, 'Common acceleration'), 0);
  assert.equal(val(stuck, 'Contact force between the blocks'), 'between 0.2 and 5.88 N');
  assert.equal(pushedBlocks({ m1: 5, m2: 3, F: 0, mu: 0, g: 10 }).moving, false);
  assert.equal(pushedBlocks({ m1: 5, m2: 3, F: 15.68, mu: 0.2, g: 9.8 }).moving, false);
});

// ---- Centre of mass ----

test('centre of mass: default particles, 1-D, 3-D and velocities', () => {
  const out = go('centre-of-mass-calculator');
  close(val(out, 'x of the centre of mass'), 2.2);
  close(val(out, 'y of the centre of mass'), 3);
  close(val(out, /^Distance of the centre/), Math.hypot(2.2, 3));
  close(val(out, /^Total mass/), 10);
  assert.deepEqual(out.table.head, ['Body', 'm', 'x', 'y', 'm·x', 'm·y']);
  assert.deepEqual(out.table.rows.at(-1), ['Total', 10, '', '', 22, 30]);
  assert.equal(val(go('centre-of-mass-calculator', { data: '2, 0\n3, 5' }), 'x of the centre of mass'), 3);
  const cube = go('centre-of-mass-calculator', { data: '1, 1, 0, 0\n1, 0, 1, 0\n1, 0, 0, 1' });
  for (const ax of ['x', 'y', 'z']) close(val(cube, `${ax} of the centre of mass`), 1 / 3);
  close(val(cube, /^Distance of the centre/), Math.sqrt(3) / 3);
  const moving = go('centre-of-mass-calculator', { data: '2, 0, 0, 3, 0\n3, 4, 0, 0, 2' });
  assert.equal(val(moving, 'Velocity of the centre of mass'), '(1.2, 1.2)');
  assert.equal(val(moving, 'Total momentum'), '(6, 6)');
  const space = parseBodies('2, 0, 0, 0, 1, 0, 0\n2, 2, 0, 0, -1, 0, 0');
  assert.equal(space.dim, 3);
  assert.deepEqual(centreOfMass(space).V, [0, 0, 0]);
});

test('centre of mass: parts with holes use negative weights (superposition)', () => {
  // disc of radius R = 2 (area 4 in units of π) with a hole of radius 1 centred R/2 = 1 away: the centre moves R/6 the other way
  const disc = go('centre-of-mass-calculator', { data: '4, 0, 0\n-1, 1, 0' });
  close(val(disc, 'x of the centre of mass'), -1 / 3);
  close(val(disc, 'y of the centre of mass'), 0);
  close(val(disc, /^Total mass/), 3);
  assert.equal(val(disc, /^Shift of the centre when/), '(-0.333333, 0)');
  assert.equal(disc.table.rows[1][0], '2 (removed)');
  // square plate of side 2 with a 1 × 1 corner square cut off: (5/6, 5/6)
  const plate = centreOfMass(parseBodies('4, 1, 1\n-1, 1.5, 1.5'));
  plate.R.forEach((x) => close(x, 5 / 6, 1e-12));
  plate.shifts[0].shift.forEach((x) => close(x, 5 / 6 - 1, 1e-12));
  // two holes: each is reported against what is left of the plate
  assert.equal(centreOfMass(parseBodies('10, 0\n-1, 1\n-2, -1')).shifts.length, 2);
  bad('centre-of-mass-calculator', { data: '2, 0\n-3, 1' }, /total mass \(or area\) must be positive/);
});

test('centre of mass: man on a boat (internal forces cannot move the centre)', () => {
  const out = go('centre-of-mass-calculator', { mode: 'boat' });
  close(val(out, 'Boat moves backward by'), 1.5);
  close(val(out, /^Man moves forward/), 3.5);
  close(val(out, /^Man’s walk relative/), 5);
  assert.match(val(out, /^Centre of mass of man and boat/), /stays fixed, 0\.7 of the way/);
  const raft = boatShift({ m: 40, M: 60, L: 3 });
  close(raft.boat, 1.2, 1e-12);
  close(raft.man, 1.8, 1e-12);
  close(40 * raft.man - 60 * raft.boat, 40 * 1.8 - 60 * 1.2, 1e-12);
  close(val(go('centre-of-mass-calculator', { mode: 'boat', manMass: '50', boatMass: '50', walk: '4' }), 'Boat moves backward by'), 2);
});

test('centre of mass: bad body lists are explained', () => {
  bad('centre-of-mass-calculator', { data: '2, 0\n3, 4, 1' }, /every line needs the same number of values/);
  bad('centre-of-mass-calculator', { data: '2, 0\n3, 4, 1, 1, 1, 1' }, /line 2: found 6 values, expected 2, 3, 4, 5 or 7/);
  bad('centre-of-mass-calculator', { data: '2, 0, 0, 1, 1, 1' }, /found 6 values/);
  bad('centre-of-mass-calculator', { data: 'm, x\n2, 1' }, /line 1: "m" is not a number/);
  bad('centre-of-mass-calculator', { data: Array.from({ length: 31 }, (_, i) => `1, ${i}`).join('\n') }, /at most 30 lines/);
  assert.ok(run(find('centre-of-mass-calculator'), { ...defaults(find('centre-of-mass-calculator')), data: Array.from({ length: 30 }, (_, i) => `1, ${i}`).join('\n') }).ok);
  bad('centre-of-mass-calculator', { data: '1e308, 0, 0\n1e308, 1e308, 0\n1e308, 0, 1e308' }, /too large to combine/);
});

// ---- Vertical circle ----

test('vertical circle: default 7.5 m/s string at the horizontal position', () => {
  const out = go('vertical-circle-motion');
  close(val(out, 'Speed at 90°'), Math.sqrt(36.65));
  close(val(out, 'Tension in the string at 90°'), 18.325);
  close(val(out, 'Tension in the string at the lowest point'), 33.025);
  close(val(out, /^Minimum speed at the lowest point/), 7);
  close(val(out, 'Minimum speed at the top'), Math.sqrt(9.8));
  close(val(out, 'Speed at the top'), Math.sqrt(17.05));
  close(val(out, 'Tension in the string at the top'), 3.625);
  close(val(out, 'Tension in the string at the lowest point') - val(out, 'Tension in the string at the top'), 6 * 0.5 * 9.8);
  assert.match(val(out, 'What happens'), /^Completes the circle/);
  close(val(go('vertical-circle-motion', { theta: '0' }), 'Speed at 0°'), 7.5);
  close(val(go('vertical-circle-motion', { theta: '0' }), 'Tension in the string at 0°'), 33.025);
});

test('vertical circle: string goes slack between √(2gL) and √(5gL), where T = 0', () => {
  const out = go('vertical-circle-motion', { vb: '6', theta: '150' });
  const slack = (Math.acos((19.6 - 36) / 29.4) * 180) / Math.PI;
  close(slack, 123.905, 1e-5);
  assert.match(val(out, 'What happens'), /goes slack at 123\.905°/);
  assert.equal(val(out, 'Speed at 150°'), 'Not reached');
  assert.equal(val(out, 'Tension in the string at 150°'), 'Not reached');
  close(val(out, 'Speed when the string goes slack'), Math.sqrt(36 - 19.6 * (1 - Math.cos((slack * Math.PI) / 180))));
  close(val(out, /^Height above the lowest point where/), 1 - Math.cos((slack * Math.PI) / 180));
  const at = go('vertical-circle-motion', { vb: '6', theta: '100' });
  close(val(at, 'Speed at 100°'), Math.sqrt(36 - 19.6 * (1 - Math.cos((100 * Math.PI) / 180))));
  const edge = verticalCircle({ rod: false, L: 1, vb: 6, theta: slack, m: 0.5, g: 9.8 });
  zero(edge.T);
});

test('vertical circle: swing, minimum speed exactly met, and the rod', () => {
  const swing = go('vertical-circle-motion', { vb: '4' });
  assert.match(val(swing, 'What happens'), /^Swings up to 79\.4162° and falls back/);
  close(val(swing, 'Height reached above the lowest point'), 16 / 19.6);
  assert.equal(val(swing, 'Speed at 90°'), 'Not reached');
  // exactly √(5gL): the string is just taut at the top
  const edge = verticalCircle({ rod: false, L: 1, vb: 7, theta: 180, m: 0.5, g: 9.8 });
  assert.equal(edge.regime, 'full');
  zero(edge.topT);
  close(edge.topV, Math.sqrt(9.8), 1e-9);
  const g10 = verticalCircle({ rod: false, L: 0.4, vb: Math.sqrt(20), theta: 180, m: 1, g: 10 });
  assert.equal(g10.regime, 'full');
  const rod = go('vertical-circle-motion', { support: 'rod', vb: '5', theta: '180' });
  assert.match(val(rod, 'What happens'), /^Swings up to 105\.992° and falls back/);
  close(val(rod, /^Minimum speed at the lowest point/), Math.sqrt(39.2));
  assert.equal(val(rod, 'Minimum speed at the top'), 0);
  close(val(rod, 'Force in the rod at the lowest point'), 0.5 * 25 + 4.9);
  const round = go('vertical-circle-motion', { support: 'rod', vb: '6.5', theta: '180' });
  close(val(round, 'Speed at 180°'), Math.sqrt(42.25 - 39.2));
  close(val(round, 'Force in the rod at 180° (+ pull, − push)'), 0.5 * (42.25 - 39.2) - 4.9);
  assert.ok(val(round, 'Force in the rod at 180° (+ pull, − push)') < 0);
  close(val(go('vertical-circle-motion', { vb: '0', theta: '0' }), 'Tension in the string at 0°'), 4.9);
});

test('vertical circle: energy and force balance hold at every reachable angle', () => {
  for (const [rod, L, vb, m, g] of [[false, 1, 8, 0.5, 9.8], [false, 2.5, 12, 2, 10], [true, 0.8, 5, 1, 9.8], [true, 1.2, 4.1, 0.3, 9.81]]) {
    for (const theta of [0, 30, 60, 90, 120, 150, 180]) {
      const r = verticalCircle({ rod, L, vb, theta, m, g });
      if (!r.reached) continue;
      const c = Math.cos((theta * Math.PI) / 180);
      close(r.v ** 2 + 2 * g * L * (1 - c), vb ** 2, 1e-9);
      close(r.T, (m * r.v ** 2) / L + m * g * c, 1e-9);
    }
  }
});

// ---- Practical graph fit ----

const lines = (pts) => pts.map((p) => p.join(', ')).join('\n');
const L_CM = [50, 60, 70, 80, 90, 100];

test('least squares: textbook regression with standard errors and r²', () => {
  const xs = [1, 2, 3, 4, 5];
  const ys = [2.2, 4.3, 6.1, 7.8, 10.2];
  const f = linearFit(xs, ys);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  close(f.slope, (5 * sum(xs.map((x, i) => x * ys[i])) - sum(xs) * sum(ys)) / (5 * sum(xs.map((x) => x * x)) - sum(xs) ** 2), 1e-12);
  close(f.slope, 1.95, 1e-12);
  close(f.intercept, 0.27, 1e-12);
  close(f.sse, 0.123, 1e-12);
  close(f.r2, 1 - 0.123 / 38.148, 1e-12);
  close(f.seSlope, Math.sqrt(0.041 / 10), 1e-12);
  close(f.seIntercept, Math.sqrt(0.041 * 1.1), 1e-12);
  const exact = linearFit([0.1, 0.2, 0.3, 0.4], [1, 2, 3, 4]);
  assert.deepEqual([exact.intercept, exact.sse, exact.seSlope, exact.r2], [0, 0, 0, 1]);
  assert.throws(() => linearFit([2, 2, 2], [1, 2, 3]), /same/);
});

test('graph fit: default pendulum readings give g near 9.8 and the extreme-point slope', () => {
  const out = go('practical-graph-fit');
  close(val(out, /^Acceleration due to gravity/), 9.78386, 1e-5);
  close(val(out, 'Slope'), 4.03506, 1e-5);
  close(val(out, 'Intercept'), -0.0103762, 1e-4);
  close(val(out, 'r²'), 0.999731, 1e-6);
  assert.equal(row(out, 'Slope').hint, '± 0.033');
  assert.equal(val(out, 'Points used'), 6);
  close(val(out, 'Slope from the two extreme points'), (4.0401 - 2.0164) / 0.5, 1e-9);
  close(val(out, 'Result from that slope'), (4 * Math.PI ** 2) / 4.0474, 1e-5);
  close(val(out, /^End correction/), -0.257151, 1e-5);
  close(val(out, /^Length of a seconds pendulum/), val(out, /^Acceleration/) / Math.PI ** 2, 1e-6);
  assert.deepEqual(out.table.head, ['L (m)', 'T² (s²)', 'Fitted T² (s²)', 'Residual']);
  assert.equal(out.table.rows.length, 6);
  close(val(go('practical-graph-fit', { accepted: '9.8' }), 'Deviation from the accepted value'), (Math.abs(9.78386 - 9.8) / 9.8) * 100, 1e-3);
});

test('graph fit: exact pendulum data in cm and in m, with an end correction', () => {
  const g = 9.8;
  const timed = (lCm, e = 0) => 10 * 2 * Math.PI * Math.sqrt((lCm + e) / 100 / g);
  const exact = go('practical-graph-fit', { data: lines(L_CM.map((l) => [l, timed(l)])) });
  close(val(exact, /^Acceleration/), g, 1e-9);
  close(val(exact, /^End correction/), 0, 1e-6);
  const inMetres = go('practical-graph-fit', { lunit: 'm', data: lines(L_CM.map((l) => [l / 100, timed(l)])) });
  close(val(inMetres, /^Acceleration/), g, 1e-9);
  const corrected = go('practical-graph-fit', { data: lines(L_CM.map((l) => [l, timed(l, 1.5)])) });
  close(val(corrected, /^Acceleration/), g, 1e-9);
  close(val(corrected, /^End correction/), 1.5, 1e-9);
  const twenty = go('practical-graph-fit', { n: '20', data: lines(L_CM.map((l) => [l, 2 * timed(l)])) });
  close(val(twenty, /^Acceleration/), g, 1e-9);
});

test('graph fit: Ohm, lens, spring and photoelectric graphs recover the physics', () => {
  const ohm = go('practical-graph-fit', { experiment: 'ohm', iunit: 'mA', data: lines([10, 20, 30, 40, 50].map((i) => [i, i / 10])) });
  close(val(ohm, /^Resistance/), 100, 1e-9);
  assert.equal(row(ohm, /^Resistance/).unit, 'Ω');
  close(val(go('practical-graph-fit', { experiment: 'ohm', data: '0.1, 1.02\n0.2, 1.98\n0.3, 3.05' }), /^Resistance/), 10.15, 1e-3);
  const lens = go('practical-graph-fit', { experiment: 'lens', data: lines([30, 40, 50, 60, 80].map((u) => [u, (u * 20) / (u - 20)])) });
  close(val(lens, /^Focal length/), 20, 1e-9);
  close(val(lens, /^Slope \(ideally/), -1, 1e-9);
  close(val(lens, /^Mean of f/), 20, 1e-9);
  assert.equal(lens.table.rows[0].at(-1), 20);
  const spring = go('practical-graph-fit', { experiment: 'spring', n: '20', data: lines([0.1, 0.2, 0.3, 0.4, 0.5].map((m) => [m, 20 * 2 * Math.PI * Math.sqrt((m + 0.02) / 20)])) });
  close(val(spring, /^Spring constant/), 20, 1e-9);
  close(val(spring, /^Effective mass/), 0.06, 1e-9);
  const photo = go('practical-graph-fit', { experiment: 'photo', accepted: '6.626e-34', data: lines([6, 7, 8, 9, 10].map((nu) => [nu, ((H / E_CHARGE) * nu * 1e14) - 2.28])) });
  close(val(photo, /^Planck constant/), H);
  close(val(photo, /^Work function/), 2.28);
  close(val(photo, /^Threshold frequency/), (2.28 * E_CHARGE) / H);
  assert.equal(row(photo, /^Planck constant/).fmt, 'sci');
  close(val(photo, 'Deviation from the accepted value'), (Math.abs(H - 6.626e-34) / 6.626e-34) * 100, 1e-3);
  const line = go('practical-graph-fit', { experiment: 'line', data: '1, 2.2\n2, 4.3\n3, 6.1\n4, 7.8\n5, 10.2' });
  assert.equal(val(line, 'Best-fit line'), 'y = 1.95 × x + 0.27');
  close(val(line, /^Slope m/), 1.95, 1e-12);
  assert.ok(!line.rows.some((r) => r.label === 'Slope'));
});

test('graph fit: readings that cannot give a result are explained', () => {
  bad('practical-graph-fit', { data: '50, 14\n60, 15' }, /at least 3 lines/);
  bad('practical-graph-fit', { data: 'L, T\n50, 14\n60, 15\n70, 16' }, /line 1: "L" is not a number/);
  bad('practical-graph-fit', { data: '50, 14, 3\n60, 15, 3\n70, 16, 3' }, /found 3 values, expected 2/);
  bad('practical-graph-fit', { data: '50, 14\n50, 15\n50, 16' }, /x values are the same/);
  bad('practical-graph-fit', { data: '50, 20\n60, 15\n70, 10' }, /slope of T² against L is not positive/);
  bad('practical-graph-fit', { data: '50, 0\n60, 15\n70, 16' }, /every length and every time must be positive/);
  bad('practical-graph-fit', { experiment: 'lens', data: '30, -60\n40, 40\n50, 33' }, /positive magnitudes/);
  bad('practical-graph-fit', { experiment: 'lens', data: '10, 10\n20, 20\n40, 40' }, /intercept of 1\/v against 1\/u is not positive/);
  bad('practical-graph-fit', { experiment: 'ohm', data: '1, 5\n2, 4\n3, 3' }, /slope of V against I is not positive/);
  bad('practical-graph-fit', { data: Array.from({ length: 41 }, (_, i) => `${i + 1}, ${i + 2}`).join('\n') }, /at most 40 lines/);
  assert.ok(run(find('practical-graph-fit'), { ...defaults(find('practical-graph-fit')), data: Array.from({ length: 40 }, (_, i) => `${i + 1}, ${(i + 1) / 4 + 1}`).join('\n') }).ok);
  assert.ok(run(find('practical-graph-fit'), { ...defaults(find('practical-graph-fit')), data: '50, 14\n60, 15\n70, 16.5' }).ok);
});

// ---- Lens and mirror equation, magnification (tools/physics.js) ----

const optic = (id, raw = {}) => {
  const t = physics.find((x) => x.id === id);
  assert.ok(t, `missing tool ${id}`);
  const r = run(t, { ...defaults(t), ...raw });
  return r.ok ? Object.fromEntries(r.out.rows.map((x) => [x.label, x.value])) : r;
};

test('lens and mirror equation: NCERT cases in the New Cartesian convention (the default)', () => {
  const concave = optic('lens-mirror-equation', { device: 'concave-mirror', find: 'v', f: '-15', u: '-30' });
  assert.deepEqual([concave['Image distance'], concave['Magnification m'], concave.Image, concave['Image position']], [-30, -1, 'Real, inverted, same size', 'In front of the mirror']);
  const near = optic('lens-mirror-equation', { device: 'concave-mirror', find: 'v', f: '-15', u: '-25' });
  close(near['Image distance'], -37.5);
  close(near['Magnification m'], -1.5);
  const bus = optic('lens-mirror-equation', { device: 'convex-mirror', find: 'v', f: '150', u: '-500' });
  close(bus['Image distance'], 115.384615, 1e-6);
  close(bus['Magnification m'], 0.230769, 1e-5);
  assert.deepEqual([bus.Image, bus['Image position']], ['Virtual, upright, diminished', 'Behind the mirror']);
  const lens = optic('lens-mirror-equation', { device: 'convex-lens', find: 'v', f: '10', u: '-15' });
  assert.deepEqual([lens['Image distance'], lens['Magnification m'], lens.Image, lens['Power of the lens']], [30, -2, 'Real, inverted, magnified', 10]);
  const diverging = optic('lens-mirror-equation', { device: 'concave-lens', find: 'u', f: '-15', v: '-10' });
  assert.equal(diverging['Object distance'], -30);
  close(diverging['Magnification m'], 1 / 3, 1e-12);
  close(diverging['Power of the lens'], -100 / 15, 1e-12);
  assert.equal(diverging['Image position'], 'On the same side of the lens as the object');
  assert.equal(optic('lens-mirror-equation').Image, 'Real, inverted, diminished');
  assert.equal(optic('lens-mirror-equation')['Focal length'], 10);
  assert.equal(optic('lens-mirror-equation', { device: 'concave-mirror', find: 'f', u: '-30', v: '-30' })['Focal length'], -15);
});

test('lens and mirror equation: the real-is-positive convention', () => {
  const mirror = optic('lens-mirror-equation', { device: 'concave-mirror', convention: 'real', find: 'v', f: '15', u: '30' });
  assert.deepEqual([mirror['Image distance'], mirror['Magnification m'], mirror.Image], [30, -1, 'Real, inverted, same size']);
  const convex = optic('lens-mirror-equation', { device: 'convex-mirror', convention: 'real', find: 'v', f: '-15', u: '30' });
  assert.equal(convex['Image distance'], -10);
  close(convex['Magnification m'], 1 / 3, 1e-12);
  assert.equal(convex.Image, 'Virtual, upright, diminished');
  const lens = optic('lens-mirror-equation', { device: 'convex-lens', convention: 'real', find: 'v', f: '10', u: '15' });
  assert.deepEqual([lens['Image distance'], lens['Magnification m']], [30, -2]);
  const concave = optic('lens-mirror-equation', { device: 'concave-lens', convention: 'real', find: 'v', f: '-15', u: '30' });
  assert.equal(concave['Image distance'], -10);
  assert.equal(concave['Image position'], 'On the same side of the lens as the object');
  assert.equal(optic('lens-mirror-equation', { device: 'convex-lens', convention: 'real', find: 'f', u: '30', v: '15' })['Focal length'], 10);
  assert.equal(optic('lens-mirror-equation', { device: 'convex-lens', convention: 'real', find: 'u', f: '10', v: '30' })['Object distance'], 15);
});

test('lens and mirror equation: both conventions describe the same image, and every unknown round-trips', () => {
  const cases = [['convex-lens', [8, 10, 20]], ['concave-lens', [-8, -10, -20]], ['concave-mirror', [-8, -10, -20]], ['convex-mirror', [8, 10, 20]]];
  for (const [device, fs] of cases) {
    const mirror = device.endsWith('mirror');
    for (const f of fs) {
      for (const u of [-5, -12, -15, -30, -60]) {
        if (u === -f) continue;
        const c = optic('lens-mirror-equation', { device, find: 'v', f: String(f), u: String(u) });
        const r = optic('lens-mirror-equation', { device, convention: 'real', find: 'v', f: String(mirror ? -f : f), u: String(-u) });
        const v = c['Image distance'];
        close(r['Image distance'], mirror ? -v : v, 1e-9);
        for (const key of ['Magnification m', 'Image', 'Image position']) assert.equal(r[key], c[key], `${device} f=${f} u=${u} ${key}`);
        close(optic('lens-mirror-equation', { device, find: 'f', u: String(u), v: String(v) })['Focal length'], f, 1e-9);
        close(optic('lens-mirror-equation', { device, find: 'u', f: String(f), v: String(v) })['Object distance'], u, 1e-9);
      }
    }
  }
});

test('lens and mirror equation: wrong signs, parallel rays and virtual objects are explained', () => {
  assert.match(optic('lens-mirror-equation', { device: 'concave-mirror', find: 'v', f: '15', u: '-30' }).error, /concave mirror has a negative focal length in the New Cartesian convention, but these values give f = 15 cm/);
  assert.match(optic('lens-mirror-equation', { device: 'concave-mirror', convention: 'real', find: 'v', f: '-15', u: '30' }).error, /concave mirror has a positive focal length in the real-is-positive convention/);
  assert.match(optic('lens-mirror-equation', { device: 'concave-lens', find: 'f', u: '-30', v: '15' }).error, /concave lens has a negative focal length/);
  assert.match(optic('lens-mirror-equation', { device: 'convex-lens', find: 'v', f: '10', u: '-10' }).error, /image distance comes out infinite/);
  assert.match(optic('lens-mirror-equation', { find: 'v', f: '0', u: '-30' }).error, /focal length cannot be zero/);
  assert.match(optic('lens-mirror-equation', { find: 'f', u: '-30', v: '' }).error, /Enter image distance/);
  const virtual = optic('lens-mirror-equation', { device: 'convex-lens', find: 'v', f: '10', u: '5' });
  close(virtual['Image distance'], 10 / 3, 1e-9);
  assert.equal(virtual.Object, 'Virtual object');
  assert.ok(!('Object' in optic('lens-mirror-equation')));
});

test('magnification calculator: image height and nature in both conventions', () => {
  const mirror = optic('optical-magnification', { device: 'concave-mirror', ho: '4', u: '-25', v: '-37.5' });
  assert.deepEqual([mirror['Magnification m'], mirror['Image height'], mirror.Orientation, mirror.Size, mirror.Image], [-1.5, -6, 'Inverted', 'Magnified', 'Real: in front of the mirror']);
  const lens = optic('optical-magnification', { ho: '2', u: '-15', v: '30' });
  assert.deepEqual([lens['Magnification m'], lens['Image height'], lens.Image], [-2, -4, 'Real: on the other side of the lens']);
  const same = optic('optical-magnification', { device: 'convex-lens', convention: 'real', ho: '2', u: '15', v: '30' });
  assert.deepEqual([same['Magnification m'], same['Image height']], [-2, -4]);
  const virtual = optic('optical-magnification', { device: 'concave-lens', convention: 'real', ho: '2', u: '30', v: '-10' });
  assert.equal(virtual.Orientation, 'Upright');
  assert.equal(virtual.Size, 'Diminished');
  assert.match(virtual.Image, /^Virtual/);
  assert.match(optic('optical-magnification', { u: '0' }).error, /object distance cannot be zero/);
  assert.match(optic('optical-magnification', { v: '0' }).error, /image distance cannot be zero/);
});
