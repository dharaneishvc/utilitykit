import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/engineering-thermal-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import * as vib from '../../site/src/lib/engineering-thermal-b-vibration.js';
import * as lev from '../../site/src/lib/engineering-thermal-b-lever.js';

const GROUPS = { 'vibration-single-dof': 'Theory of machines', 'iron-carbon-lever-rule': 'Materials science' };
const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const val = (id, v, label) => {
  const row = label ? out(id, v).rows.find((x) => x.label === label) : out(id, v).rows[0];
  assert.ok(row, `${id}: no row "${label}"`);
  return row.value;
};
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  if (pattern) assert.match(r.error, pattern);
};
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tol ${tol})`);
const rel = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${a} ≉ ${b} (rel ${tol})`);

const VIB = 'vibration-single-dof';
const FE = 'iron-carbon-lever-rule';
const DATA = { cAlpha: 0.022, cEut: 0.76, cFe3C: 6.67 };

test('both tools sit in their agreed engineering topics with tidy metadata', () => {
  const topics = CATEGORY_BY_ID.engineering.topics;
  assert.deepEqual(tools.map((t) => t.id).sort(), Object.keys(GROUPS).sort());
  for (const t of tools) {
    assert.equal(t.group, GROUPS[t.id]);
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not an engineering topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.ok(t.note && t.formula, `${t.id}: note and formula are needed`);
  }
});

// ---------- Vibration library ----------

test('system properties of the 10 kg, 40 kN/m, 100 N·s/m example', () => {
  const s = vib.system(10, 40000, 100);
  close(s.wn, Math.sqrt(4000), 1e-9);
  close(s.fn, 10.0658, 1e-4);
  close(s.period, 0.099346, 1e-6);
  close(s.deflection, 10 * 9.81 / 40000, 1e-12);
  close(s.cc, 1264.911, 1e-3);
  close(s.zeta, 0.0790569, 1e-7);
  assert.equal(vib.dampingClass(s.zeta), 'Underdamped');
  assert.equal(vib.dampingClass(0), 'Undamped');
  assert.equal(vib.dampingClass(1), 'Critically damped');
  assert.equal(vib.dampingClass(1.5), 'Overdamped');
});

test('log decrement and damping ratio are inverses, and match a textbook decay record', () => {
  close(vib.decrement(0.01), 0.062835, 1e-6);
  close(vib.decrement(0.01), 2 * Math.PI * 0.01, 1e-5);
  for (const z of [0.005, 0.05, 0.3, 0.7, 0.95]) close(vib.zetaFromDecrement(vib.decrement(z)), z, 1e-12);
  // amplitude falls to a quarter in 5 cycles: δ = ln 4 / 5, ζ = δ/√(4π² + δ²)
  close(vib.zetaFromDecrement(Math.log(4) / 5), 0.0440841, 1e-6);
  close(vib.decrement(0.0790569), 0.498289, 1e-5);
});

test('frequency response: static, resonance, √2 crossover and the isolation region', () => {
  const static0 = vib.response(0, 0.2);
  assert.deepEqual([static0.magnification, static0.transmissibility, static0.phase], [1, 1, 0]);
  const peak = vib.response(1, 0.1);
  close(peak.magnification, 5, 1e-9);
  close(peak.phase, 90, 1e-9);
  close(peak.transmissibility, Math.sqrt(1 + 0.04) / 0.2, 1e-9);
  for (const z of [0, 0.05, 0.3, 1, 2]) close(vib.response(Math.SQRT2, z).transmissibility, 1, 1e-9);
  const undamped = vib.response(2, 0);
  close(undamped.magnification, 1 / 3, 1e-12);
  close(undamped.phase, 180, 1e-12);
  assert.equal(vib.response(1, 0), null);
  assert.ok(vib.response(0.5, 0.1).transmissibility > 1 && vib.response(3, 0.1).transmissibility < 1);
  assert.ok(vib.response(3, 0.3).transmissibility > vib.response(3, 0.05).transmissibility, 'damping hurts isolation above √2');
  close(vib.response(1e6, 0.5).magnification, 1e-12, 1e-13);
});

test('shaft masses are parsed line by line with clear errors', () => {
  const loads = vib.parseLoads('20, 0.8\n\n  35 1.2  \r\n');
  assert.deepEqual(loads, [{ mass: 20, deflection: 0.0008 }, { mass: 35, deflection: 0.0012 }]);
  for (const bad of ['', '  \n ', 'abc', '5', '1, 2, 3', '0, 1', '1, -2', 'x'.repeat(50), '😀 १२३', '1, Infinity']) {
    assert.throws(() => vib.parseLoads(bad), /Shaft masses/, JSON.stringify(bad));
  }
  assert.throws(() => vib.parseLoads('1, 2\n'.repeat(vib.MAX_LOADS + 1)), /at most 50/);
  assert.equal(vib.parseLoads('1, 2\n'.repeat(vib.MAX_LOADS)).length, vib.MAX_LOADS);
});

test("Dunkerley's formula: one mass gives √(g/δ), identical masses divide the frequency by √n", () => {
  const one = vib.dunkerley(vib.parseLoads('10, 1'));
  close(one.wc, Math.sqrt(9.81 / 0.001), 1e-9);
  const two = vib.dunkerley(vib.parseLoads('10, 1\n10, 1'));
  close(two.wc, one.wc / Math.SQRT2, 1e-9);
  const d = vib.dunkerley(vib.parseLoads('20, 0.8\n35, 1.2'));
  close(d.wc, Math.sqrt(9.81 / 0.002), 1e-9);
  close(1 / d.wc ** 2, d.parts.reduce((a, p) => a + 1 / p.w ** 2, 0), 1e-12);
  close(vib.rpm(d.wc), 668.79, 0.01);
  close(vib.rpm(2 * Math.PI), 60, 1e-12);
  assert.ok(d.wc < Math.min(...d.parts.map((p) => p.w)), 'the combined critical speed is below every single-mass one');
});

// ---------- Vibration tool ----------

test('free vibration of the default system', () => {
  const l = (label) => val(VIB, {}, label);
  rel(l('Natural frequency ωn'), 63.246, 1e-4);
  rel(l('Natural frequency fn'), 10.066, 1e-4);
  rel(l('Time period T'), 0.099346, 1e-4);
  rel(l('Static deflection δst'), 2.4525, 1e-4);
  rel(l('Critical damping cc'), 1264.9, 1e-4);
  rel(l('Damping ratio ζ'), 0.079057, 1e-4);
  assert.equal(l('Damping class'), 'Underdamped');
  rel(l('Damped natural frequency ωd'), 63.048, 1e-4);
  rel(l('Logarithmic decrement δ'), 0.49829, 1e-4);
  rel(l('Cycles to halve the amplitude'), 1.3911, 1e-4);
  rel(l('Log decrement from the readings'), Math.log(10 / 6), 1e-4);
  rel(l('Damping ratio from the readings'), 0.081033, 1e-4);
  rel(l('Damping coefficient from the readings'), 102.5, 1e-3);
  assert.equal(out(VIB, {}).rows[0].label, 'Natural frequency ωn');
});

test('free vibration: readings over several cycles, blank readings, and the other damping classes', () => {
  rel(val(VIB, { x1: '10', x2: '2.5', cycles: '4' }, 'Log decrement from the readings'), Math.log(4) / 4, 1e-4);
  const none = out(VIB, { x1: '', x2: '' }).rows.map((r) => r.label);
  assert.ok(!none.some((x) => x.includes('readings')));
  assert.equal(val(VIB, { c: '0' }, 'Damping class'), 'Undamped');
  assert.equal(val(VIB, { c: '0' }, 'Logarithmic decrement δ'), 0);
  assert.match(val(VIB, { c: '0' }, 'Cycles to halve the amplitude'), /never/);
  const cc = 2 * Math.sqrt(40000 * 10);
  assert.equal(val(VIB, { c: String(cc) }, 'Damping class'), 'Critically damped');
  assert.equal(val(VIB, { c: '2000' }, 'Damping class'), 'Overdamped');
  assert.match(val(VIB, { c: '2000' }, 'Damped natural frequency ωd'), /does not oscillate/);
  assert.match(val(VIB, { c: '2000' }, 'Logarithmic decrement δ'), /does not oscillate/);
  assert.match(val(VIB, { c: '2000' }, 'Cycles to halve the amplitude'), /does not oscillate/);
  fails(VIB, { x2: '' }, /both amplitudes/);
  fails(VIB, { x1: '' }, /both amplitudes/);
  fails(VIB, { x1: '5', x2: '5' }, /smaller than x₁/);
  fails(VIB, { x1: '5', x2: '9' }, /smaller than x₁/);
  fails(VIB, { m: '0' });
  fails(VIB, { c: '-1' });
});

test('forced vibration at 15 Hz reproduces the worked check (r 1.49, M 0.80, X 1.0 mm)', () => {
  const l = (label, v = {}) => val(VIB, { mode: 'forced', ...v }, label);
  rel(l('Frequency ratio r'), 1.4902, 1e-4);
  rel(l('Magnification factor M'), 0.80438, 1e-4);
  rel(l('Steady-state amplitude X'), 1.0055, 1e-4);
  rel(l('Static deflection F₀/k'), 1.25, 1e-9);
  rel(l('Phase lag φ'), 169.07, 1e-3);
  rel(l('Force transmitted to the support'), 41.32, 1e-3);
  // F_T = X·√(k² + (cω)²) as an independent route
  const w = 2 * Math.PI * 15;
  rel(l('Force transmitted to the support'), (l('Steady-state amplitude X') / 1000) * Math.hypot(40000, 100 * w), 1e-4);
  assert.equal(out(VIB, { mode: 'forced' }).rows[0].label, 'Steady-state amplitude X');
});

test('forced vibration: resonance, static limit, rotating unbalance and the response table', () => {
  const near = (v) => val(VIB, { mode: 'forced', ...v }, 'Frequency ratio r');
  close(near({ f: '0' }), 0, 0);
  rel(val(VIB, { mode: 'forced', f: '0' }, 'Steady-state amplitude X'), 1.25, 1e-9);
  assert.equal(val(VIB, { mode: 'forced', f: '0' }, 'Phase lag φ'), 0);
  const fn = Math.sqrt(4000) / (2 * Math.PI);
  rel(val(VIB, { mode: 'forced', f: String(fn) }, 'Magnification factor M'), 1 / (2 * 0.0790569), 1e-4);
  fails(VIB, { mode: 'forced', m: '1', k: '39.47841760435743', c: '0', f: '1' }, /resonance/);
  fails(VIB, { mode: 'base', m: '1', k: '39.47841760435743', c: '0', f: '1' }, /resonance/);
  rel(val(VIB, { mode: 'forced', me: '0.005' }, 'Amplitude from the rotating unbalance'), 0.89313, 1e-3);
  rel(val(VIB, { mode: 'forced', me: '0.005' }, 'Force transmitted by the unbalance'), 0.005 * (2 * Math.PI * 15) ** 2 * 0.82641, 1e-3);
  assert.ok(!out(VIB, { mode: 'forced' }).rows.some((r) => r.label.includes('unbalance')));
  const t = out(VIB, { mode: 'forced' }).table;
  assert.equal(t.rows.length, 32);
  assert.deepEqual(t.rows.map((r) => r[0]), t.rows.map((r) => r[0]).slice().sort((a, b) => a - b));
  assert.deepEqual(t.rows[0].slice(0, 3), [0, 0, 1]);
  assert.equal(t.rows[10][0], 1);
  rel(t.rows[10][2], 1 / (2 * 0.0790569), 1e-4);
  const root2 = t.rows.find((r) => r[0] === 1.4142);
  close(root2[4], 1, 1e-4);
  assert.equal(t.rows.at(-1)[0], 3);
  const undamped = out(VIB, { mode: 'forced', c: '0' }).table.rows[10];
  assert.deepEqual(undamped.slice(2), ['∞', '—', '∞']);
});

test('base excitation: transmissibility, isolation zone and forces', () => {
  const l = (label, v = {}) => val(VIB, { mode: 'base', ...v }, label);
  rel(l('Transmissibility TR = X/Y'), 0.82641, 1e-4);
  rel(l('Amplitude of the mass X'), 4.132, 1e-3);
  rel(l('Isolation efficiency'), 17.36, 1e-3);
  assert.match(l('Isolation zone (r > √2)'), /^Yes/);
  rel(l('Relative motion Z of the mass to the base'), 8.9313, 1e-3);
  rel(l('Peak force through the spring and damper'), 10 * (2 * Math.PI * 15) ** 2 * 0.004132, 1e-3);
  assert.equal(out(VIB, { mode: 'base' }).rows[0].label, 'Transmissibility TR = X/Y');
  // forced and base transmissibility are the same function of r and ζ
  rel(l('Transmissibility TR = X/Y'), val(VIB, { mode: 'forced' }, 'Force transmitted to the support') / 50, 1e-4);
  const low = (v) => l('Transmissibility TR = X/Y', v);
  assert.ok(low({ f: '5' }) > 1);
  assert.match(l('Isolation zone (r > √2)', { f: '5' }), /^No/);
  assert.ok(l('Isolation efficiency', { f: '5' }) < 0);
  close(low({ f: '0' }), 1, 1e-12);
  close(low({ f: String(Math.SQRT2 * Math.sqrt(4000) / (2 * Math.PI)) }), 1, 1e-6);
  assert.match(l('Isolation zone (r > √2)', { f: String(Math.SQRT2 * Math.sqrt(4000) / (2 * Math.PI)) }), /^No/);
  assert.ok(low({ f: '60' }) < 0.1);
  assert.equal(out(VIB, { mode: 'base' }).table.rows.length, 32);
});

test('shaft critical speed by Dunkerley with its table', () => {
  const l = (label, v = {}) => val(VIB, { mode: 'shaft', ...v }, label);
  rel(l('Critical speed Nc (Dunkerley)'), 668.79, 1e-4);
  rel(l('Critical speed ωc'), 70.036, 1e-4);
  rel(l('Critical frequency fc'), 11.147, 1e-3);
  rel(l('Total static deflection Σδ'), 2, 1e-9);
  const { rows, head } = out(VIB, { mode: 'shaft' }).table;
  assert.equal(rows.length, 2);
  assert.equal(head.length, rows[0].length);
  assert.deepEqual(rows[0].slice(0, 3), [1, 20, 0.8]);
  rel(rows[0][3], 245250, 1e-9);
  assert.ok(l('Critical speed Nc (Dunkerley)', { mass: '10, 1\n10, 1' }) < l('Critical speed Nc (Dunkerley)', { mass: '10, 1' }));
  fails(VIB, { mode: 'shaft', mass: '' }, /Shaft masses/);
  fails(VIB, { mode: 'shaft', mass: '20, 0.8\n35' }, /line 2/);
  fails(VIB, { mode: 'shaft', mass: '20, 0.8\n35, 1.2, 4' }, /line 2.*only the mass/);
  fails(VIB, { mode: 'shaft', mass: '20, 0' }, /above zero/);
  assert.ok(run(tool(VIB), { mode: 'free', mass: 'not used here' }).ok);
});

// ---------- Lever rule library ----------

test('general lever rule: textbook Cu–Ni point (35 wt% Ni between 31.5 and 42.5)', () => {
  const { wa, wb } = lev.lever(35, 31.5, 42.5);
  close(wa, 0.68, 0.005);
  close(wb, 0.32, 0.005);
  close(wa + wb, 1, 1e-12);
  const swapped = lev.lever(35, 42.5, 31.5);
  close(swapped.wa, wb, 1e-12);
  assert.equal(lev.lever(10, 10, 80).wa, 1);
  assert.equal(lev.lever(80, 10, 80).wb, 1);
  assert.throws(() => lev.lever(5, 10, 80), /between the two phase compositions/);
  assert.throws(() => lev.lever(90, 80, 10), /between the two phase compositions/);
  assert.throws(() => lev.lever(5, 10, 10), /must be different/);
});

test('volume fractions follow from the weight fractions and densities', () => {
  const q = lev.byVolume(0.5, 0.5, 2, 4);
  close(q.va, 2 / 3, 1e-12);
  close(q.vb, 1 / 3, 1e-12);
  close(q.density, 8 / 3, 1e-12);
  const same = lev.byVolume(0.3, 0.7, 5, 5);
  close(same.va, 0.3, 1e-12);
  close(same.density, 5, 1e-12);
});

test('Fe–Fe₃C fractions: spec values and the Callister 0.35 wt% C example', () => {
  const a = lev.steel(0.4, DATA);
  assert.equal(a.kind, 'hypoeutectoid');
  close(a.pro, 0.488, 5e-4);
  close(a.pearlite, 0.512, 5e-4);
  close(a.ferrite, 0.943, 5e-4);
  close(a.cementite, 0.057, 5e-4);
  const b = lev.steel(1.2, DATA);
  assert.equal(b.kind, 'hypereutectoid');
  close(b.pro, 0.4400 / 5.91, 1e-12);
  close(b.pearlite, 5.47 / 5.91, 1e-12);
  const c = lev.steel(0.35, { cAlpha: 0.022, cEut: 0.76, cFe3C: 6.7 });
  close(c.ferrite, 0.95, 0.005);
  close(c.cementite, 0.05, 0.005);
  close(c.pro, 0.56, 0.005);
  close(c.pearlite, 0.44, 0.005);
  close(c.inPearlite.ferrite, 0.395, 5e-4); // the textbook's 0.39 subtracts the rounded 0.95 − 0.56
});

test('Fe–Fe₃C fractions obey the mass balances for every carbon content', () => {
  for (let c0 = 0; c0 <= 2.14; c0 += 0.01) {
    const s = lev.steel(c0, DATA);
    close(s.ferrite + s.cementite, 1, 1e-12);
    if (s.kind === 'ferrite') continue;
    close(s.pro + s.pearlite, 1, 1e-12);
    close(s.inPearlite.ferrite + s.inPearlite.cementite, s.pearlite, 1e-12);
    // carbon balance: Σ fraction × carbon content of the phase = c0
    close(s.ferrite * DATA.cAlpha + s.cementite * DATA.cFe3C, c0, 1e-12);
    if (s.kind === 'hypoeutectoid') close(s.inPearlite.ferrite + s.pro, s.ferrite, 1e-12);
    if (s.kind === 'hypereutectoid') close(s.inPearlite.cementite + s.pro, s.cementite, 1e-12);
  }
  assert.equal(lev.steel(0.76, DATA).kind, 'eutectoid');
  assert.equal(lev.steel(0.76, DATA).pearlite, 1);
  assert.equal(lev.steel(0.022, DATA).kind, 'ferrite');
  assert.equal(lev.steel(0, DATA).ferrite, 1);
  close(lev.steel(0.76, DATA).ferrite, 5.91 / 6.648, 1e-12);
});

test('carbon from the pearlite fraction, with the second solution only inside the steel range', () => {
  const half = lev.carbonFromPearlite(0.5, DATA);
  close(half.hypo, 0.391, 1e-12);
  assert.equal(half.hyper, null);
  const high = lev.carbonFromPearlite(0.9, DATA);
  close(high.hypo, 0.6862, 1e-12);
  close(high.hyper, 1.351, 1e-12);
  const full = lev.carbonFromPearlite(1, DATA);
  close(full.hypo, 0.76, 1e-12);
  close(full.hyper, 0.76, 1e-12);
  const edge = (6.67 - lev.STEEL_LIMIT) / (6.67 - 0.76);
  assert.equal(lev.carbonFromPearlite(edge - 1e-6, DATA).hyper, null);
  assert.ok(lev.carbonFromPearlite(edge + 1e-6, DATA).hyper <= lev.STEEL_LIMIT);
  // round trip: the pearlite fraction of the carbon found is the one observed
  close(lev.steel(high.hypo, DATA).pearlite, 0.9, 1e-12);
  close(lev.steel(high.hyper, DATA).pearlite, 0.9, 1e-12);
  assert.throws(() => lev.steelData({ cAlpha: 0.8, cEut: 0.76, cFe3C: 6.67 }), /above the carbon solubility/);
  assert.deepEqual(lev.steelData(DATA), DATA);
});

// ---------- Lever rule tool ----------

test('steel mode: 0.4 wt% C gives 48.8 % proeutectoid ferrite and 51.2 % pearlite', () => {
  const l = (label, v = {}) => val(FE, v, label);
  assert.equal(l('Steel class'), 'Hypoeutectoid steel');
  close(l('Proeutectoid ferrite'), 48.78, 0.01);
  close(l('Pearlite'), 51.22, 0.01);
  close(l('Total ferrite (α)'), 94.31, 0.01);
  close(l('Total cementite (Fe₃C)'), 5.69, 0.01);
  close(l('Ferrite inside the pearlite'), 45.53, 0.01);
  close(l('Cementite inside the pearlite'), 5.69, 0.01);
  assert.equal(out(FE, {}).rows[0].label, 'Steel class');
  assert.ok(out(FE, {}).rows.every((r) => r.label === 'Steel class' || r.fmt === 'pct'));
  assert.match(out(FE, {}).rows[1].hint, /0\.76 − 0\.4\) \/ \(0\.76 − 0\.022/);
});

test('steel mode: hypereutectoid, eutectoid, ferrite and custom diagram constants', () => {
  const l = (label, v) => val(FE, v, label);
  assert.equal(l('Steel class', { c0: '1.2' }), 'Hypereutectoid steel');
  close(l('Pearlite', { c0: '1.2' }), 92.55, 0.01);
  close(l('Proeutectoid cementite', { c0: '1.2' }), 7.45, 0.01);
  close(l('Total ferrite (α)', { c0: '1.2' }), 82.28, 0.01);
  assert.ok(!out(FE, { c0: '1.2' }).rows.some((r) => r.label === 'Proeutectoid ferrite'));
  assert.equal(l('Steel class', { c0: '0.76' }), 'Eutectoid steel');
  assert.equal(l('Pearlite', { c0: '0.76' }), 100);
  assert.ok(!out(FE, { c0: '0.76' }).rows.some((r) => r.label.startsWith('Proeutectoid')));
  assert.equal(l('Steel class', { c0: '0.01' }), 'Single-phase ferrite');
  assert.equal(l('Total ferrite (α)', { c0: '0' }), 100);
  assert.equal(out(FE, { c0: '0' }).rows.length, 2);
  assert.equal(l('Steel class', { c0: '0.8', cEut: '0.8' }), 'Eutectoid steel');
  close(l('Pearlite', { c0: '0.4', cEut: '0.8', cAlpha: '0.025' }), (0.4 - 0.025) / (0.8 - 0.025) * 100, 0.01);
  fails(FE, { cAlpha: '0.09', cEut: '0.05' }, /above the carbon solubility/);
  fails(FE, { cAlpha: '0.05', cEut: '0.05' }, /above the carbon solubility/);
  fails(FE, { c0: '2.2' }, /at most 2.14/);
});

test('carbon-from-pearlite mode', () => {
  const l = (label, v = {}) => val(FE, { mode: 'carbon', ...v }, label);
  close(l('Carbon content if hypoeutectoid'), 0.391, 1e-9);
  assert.match(l('Carbon content if hypereutectoid'), /not possible/);
  close(l('Proeutectoid phase'), 50, 1e-9);
  close(l('Carbon content if hypoeutectoid', { pearlitePct: '90' }), 0.6862, 1e-9);
  close(l('Carbon content if hypereutectoid', { pearlitePct: '90' }), 1.351, 1e-9);
  const eutectoid = out(FE, { mode: 'carbon', pearlitePct: '100' }).rows;
  assert.equal(eutectoid[0].label, 'Carbon content (eutectoid steel)');
  close(eutectoid[0].value, 0.76, 1e-9);
  close(l('Carbon content if hypoeutectoid', { pearlitePct: '0' }), 0.022, 1e-9);
  fails(FE, { mode: 'carbon', cAlpha: '0.09', cEut: '0.05' }, /above the carbon solubility/);
});

test('general lever rule mode with and without densities', () => {
  const l = (label, v = {}) => val(FE, { mode: 'general', ...v }, label);
  close(l('Weight fraction of phase α'), 64.29, 0.01);
  close(l('Weight fraction of phase β'), 35.71, 0.01);
  close(l('Volume fraction of phase α'), 63.66, 0.01);
  close(l('Volume fraction of phase β'), 36.34, 0.01);
  close(l('Mean density of the alloy'), 7.7937, 1e-3);
  assert.match(l('Degrees of freedom (Gibbs phase rule)'), /F = C − P \+ 1/);
  assert.equal(out(FE, { mode: 'general' }).rows[0].label, 'Weight fraction of phase α');
  const bare = out(FE, { mode: 'general', rhoA: '', rhoB: '' }).rows.map((r) => r.label);
  assert.ok(!bare.some((x) => x.includes('Volume') || x.includes('density')));
  close(l('Weight fraction of phase α', { ca: '80', cb: '10' }), 35.71, 0.01);
  close(l('Weight fraction of phase α', { co: '10' }), 100, 1e-9);
  fails(FE, { mode: 'general', rhoB: '' }, /both densities/);
  fails(FE, { mode: 'general', rhoA: '' }, /both densities/);
  fails(FE, { mode: 'general', co: '90' }, /between the two phase compositions/);
  fails(FE, { mode: 'general', ca: '80' }, /must be different/);
});
