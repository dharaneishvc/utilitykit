import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { parseSI, eng, nearestE, nextE, prevE, E_SERIES } from '../../site/src/lib/electrical-si.js';
import { parseExpr, truthTable, simplify, minimize, kmap } from '../../site/src/lib/electrical-logic.js';

const tools = await loadTools({ cats: ['electrical'], strict: true });
const T = (id) => tools.find((t) => t.id === id);
const go = (id, raw = {}) => {
  const r = run(T(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (out, label) => {
  const row = out.rows.find((r) => r.label === label);
  assert.ok(row, `row "${label}" missing`);
  return row.value;
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const bad = (id, raw) => assert.equal(run(T(id), raw).ok, false);

test('SI helpers parse and format engineering notation', () => {
  near(parseSI('4k7'), 4700);
  near(parseSI('4.7k'), 4700);
  near(parseSI('100n'), 1e-7);
  near(parseSI('2.2uF'), 2.2e-6);
  near(parseSI('R47'), 0.47);
  near(parseSI('1M'), 1e6);
  near(parseSI('1m'), 1e-3);
  assert.ok(Number.isNaN(parseSI('abc')));
  assert.equal(eng(4700, 'Ω'), '4.7 kΩ');
  assert.equal(eng(1e-7, 'F'), '100 nF');
  assert.equal(eng(0, 'V'), '0 V');
});

test('E-series values and nearest/next/previous lookups', () => {
  assert.equal(E_SERIES.E96.length, 96);
  assert.equal(E_SERIES.E48.length, 48);
  assert.equal(E_SERIES.E24.length, 24);
  assert.deepEqual(E_SERIES.E6, [1, 1.5, 2.2, 3.3, 4.7, 6.8]);
  assert.equal(nearestE(4600, 'E24'), 4700);
  assert.equal(nearestE(9.6, 'E12'), 10);
  assert.equal(nextE(151, 'E12'), 180);
  assert.equal(prevE(276, 'E24'), 270);
  assert.equal(nearestE(1000, 'E96'), 1000);
});

test("Ohm's law and power", () => {
  const o = go('ohms-law');
  assert.equal(val(o, 'Current'), '54.55 mA');
  assert.equal(val(o, 'Power'), '654.5 mW');
  assert.equal(val(go('ohms-law', { v: '', r: '', i: '2', p: '100' }), 'Resistance'), '25 Ω');
  bad('ohms-law', { v: '12', i: '1', r: '12', p: '' });
  near(val(go('electric-power', { sys: '1', v: '230', i: '10', pf: '0.9' }), 'Real power'), 2.07);
  near(val(go('electric-power', { sys: '3', v: '415', i: '10', pf: '1' }), 'Real power'), 7.18801, 1e-5);
});

test('series/parallel combinations', () => {
  const r = go('resistor-series-parallel');
  assert.equal(val(r, 'Series total'), '7.9 kΩ');
  near(val(r, 'Parallel (Ω)'), 599.77, 1e-4);
  const c = go('capacitor-series-parallel');
  near(val(c, 'Parallel (F)'), 1.32e-6);
  near(val(go('inductor-series-parallel', { list: '10u 10u' }), 'Parallel (H)'), 5e-6);
  bad('resistor-series-parallel', { list: '1k, x' });
  bad('resistor-series-parallel', { list: '1k, 0' });
});

test('voltage and current dividers', () => {
  near(val(go('voltage-divider'), 'Output voltage'), (12 * 4.7) / 14.7);
  near(val(go('voltage-divider', { rl: '4700' }), 'Output voltage'), (12 * 2350) / 12350);
  assert.equal(val(go('voltage-divider', { target: '3.3', r1: '10000' }), 'Nearest E24 R2'), '3.9 kΩ');
  bad('voltage-divider', { target: '20' });
  const d = go('current-divider', { it: '3', list: '10, 20' });
  assert.equal(d.table.rows[0][2], 2);
  assert.equal(d.table.rows[1][2], 1);
});

test('resistor colour codes both directions', () => {
  assert.equal(val(go('resistor-color-code'), 'Resistance (Ω)'), 4700);
  assert.equal(val(go('resistor-color-code', { bands: '5', b1: 'brown', b2: 'black', b3: 'black', mult: 'red', tol: 'brown' }), 'Resistance'), '10 kΩ ±1%');
  assert.equal(val(go('resistor-color-code', { mult: 'silver' }), 'Resistance (Ω)'), 0.47);
  assert.equal(val(go('resistor-value-to-color'), 'Colour bands'), 'Yellow – Violet – Red – Gold');
  assert.equal(val(go('resistor-value-to-color', { value: '0.47', unit: '1', series: 'none' }), 'Colour bands'), 'Yellow – Violet – Silver – Gold');
  assert.equal(val(go('resistor-value-to-color', { value: '4.6', series: 'E24' }), 'Colour bands'), 'Yellow – Violet – Red – Gold');
  assert.equal(val(go('resistor-value-to-color', { value: '10', bands: '5', tol: 'brown' }), 'Colour bands'), 'Brown – Black – Black – Red – Brown');
  bad('resistor-value-to-color', { value: '0.01', unit: '1', series: 'none' });
  assert.equal(val(go('inductor-color-code'), 'Microhenries'), 22);
});

test('SMD and capacitor codes', () => {
  const smd = (code) => val(go('smd-resistor-code', { code }), 'Resistance (Ω)');
  assert.equal(smd('103'), 10000);
  assert.equal(smd('4R7'), 4.7);
  assert.equal(smd('R10'), 0.1);
  assert.equal(smd('1002'), 10000);
  assert.equal(smd('01C'), 10000);
  assert.equal(smd('68X'), 49.9);
  assert.equal(smd('000'), 0);
  bad('smd-resistor-code', { code: '97A' });
  bad('smd-resistor-code', { code: 'hello' });
  const enc = go('smd-resistor-code', { mode: 'encode', value: '10000' });
  assert.equal(val(enc, '3-digit code'), '103');
  assert.equal(val(enc, '4-digit code'), '1002');
  assert.equal(val(enc, 'EIA-96 code'), '01C');
  assert.equal(val(go('smd-resistor-code', { mode: 'encode', value: '4.7' }), '3-digit code'), '4R7');

  const capOut = go('capacitor-code');
  assert.equal(val(capOut, 'Nanofarads'), 100);
  assert.equal(val(capOut, 'Tolerance'), '±10%');
  assert.equal(val(go('capacitor-code', { code: '472J' }), 'Picofarads'), 4700);
  assert.equal(val(go('capacitor-code', { code: '229' }), 'Picofarads'), 2.2);
  assert.equal(val(go('capacitor-code', { code: '4n7' }), 'Picofarads'), 4700);
  assert.equal(val(go('capacitor-code', { mode: 'encode', value: '100', unit: '1000' }), 'Code'), '104');
  assert.equal(val(go('capacitor-code', { mode: 'encode', value: '4.7', unit: '1' }), 'Code'), '4R7');
  bad('capacitor-code', { code: '107' });
});

test('LED resistor and LED array', () => {
  const o = go('led-resistor');
  assert.equal(val(o, 'Exact resistance'), '150 Ω');
  assert.equal(val(o, 'Suggested rating (≥2× dissipation)'), '125 mW');
  assert.equal(val(go('led-resistor', { vs: '12', vf: '3.2', n: '3' }), 'Exact resistance'), '120 Ω');
  assert.equal(val(go('led-resistor', { vs: '5', vf: '3.2', ma: '20' }), 'Standard resistor (E12, next higher)'), '100 Ω');
  bad('led-resistor', { vs: '5', vf: '3', n: '2' });
  const a = go('led-array');
  assert.equal(val(a, 'LEDs per string'), 3);
  assert.equal(val(a, 'Strings'), 4);
  assert.equal(a.table.rows.length, 2);
});

test('time constants, filters and resonance', () => {
  near(val(go('rc-rl-time-constant'), 'τ (seconds)'), 1);
  near(val(go('rc-rl-time-constant', { kind: 'rl', r: '100', l: '10' }), 'τ (seconds)'), 1e-4);
  near(val(go('rc-filter-cutoff'), 'Cutoff (Hz)'), 1591.549, 1e-6);
  near(val(go('rc-filter-cutoff', { f: '1591.549431' }), 'Low-pass gain at 1.592 kHz'), -3.0103, 1e-4);
  near(val(go('lc-resonance'), 'Frequency (Hz)'), 5032921.2, 1e-6);
  const x = go('reactance');
  near(val(x, 'Xc (Ω)'), 318.30989, 1e-6);
  near(val(x, 'XL (Ω)'), 31.415927, 1e-6);
  assert.equal(val(go('rlc-impedance'), 'Impedance |Z|'), '303.8 Ω');
  assert.equal(val(go('rlc-impedance', { r: '50', v: '100' }), 'Current at resonance'), '2 A');
  assert.equal(val(go('rlc-impedance', { conn: 'parallel', r: '50', v: '100' }), 'Current at resonance'), '2 A');
});

test('555 timer, op-amp and Zener', () => {
  const t = go('timer-555');
  near(val(t, 'Frequency (Hz)'), 1 / (Math.LN2 * 21000 * 1e-5));
  near(val(t, 'Duty cycle'), (100 * 11) / 21);
  near(val(go('timer-555', { mode: 'mono', r1: '100', c: '10' }), 'Pulse width (s)'), Math.log(3));
  assert.equal(val(go('op-amp-gain'), 'Voltage gain'), 11);
  assert.equal(val(go('op-amp-gain', { mode: 'inv' }), 'Voltage gain'), -10);
  assert.equal(val(go('op-amp-gain', { vin: '2', rail: '15' }), 'Output (clipped at rail)'), 15);
  const z = go('zener-regulator');
  assert.equal(val(z, 'Series resistor (max)'), '276 Ω');
  assert.equal(val(z, 'Standard E24 (≤ max)'), '270 Ω');
  bad('zener-regulator', { vin: '5', vz: '5.1' });
});

test('power systems', () => {
  near(val(go('transformer-turns-ratio'), 'Secondary turns'), 1000 / (230 / 12));
  const k = go('kva-kw-amps');
  near(val(k, 'Real power'), 8);
  near(val(k, 'Current'), 13.91205, 1e-5);
  near(val(go('kva-kw-amps', { known: 'amps', x: '13.912054679', ph: '3' }), 'Apparent power'), 10, 1e-5);
  near(val(go('power-factor-correction'), 'Capacitor rating needed'), 27.662, 1e-4);
  bad('power-factor-correction', { pf1: '0.95', pf2: '0.9' });
  const d = go('star-delta-conversion');
  near(val(d, 'Ra'), 5);
  near(val(d, 'Rb'), 10 / 3);
  near(val(d, 'Rc'), 10);
  const s = go('star-delta-conversion', { dir: 's2d', a: '5', b: String(10 / 3), c: '10' });
  near(val(s, 'Rab'), 10);
  near(val(s, 'Rbc'), 20);
  near(val(s, 'Rca'), 30);
  near(val(go('three-phase-power'), 'Real power'), 12.2196, 1e-4);
});

test('wiring: wire size, voltage drop, cable resistance (AWG formula)', () => {
  const w = go('wire-size-calculator');
  near(val(w, 'Minimum area (voltage drop)'), 1.99884, 1e-5);
  assert.equal(val(w, 'Recommended standard size'), '4 mm²');
  const v = go('voltage-drop-calculator');
  near(val(v, 'Voltage drop'), 6.62016, 1e-5);
  near(val(v, 'Drop'), 2.87833, 1e-5);
  const c = go('cable-resistance', { size: '10', su: 'awg', len: '1000' });
  near(val(c, 'Cross-section'), 5.2612, 1e-4);
  near(val(c, 'Per km'), 3.2768, 1e-3);
  near(val(go('cable-resistance', { size: '-3', su: 'awg' }), 'Diameter (solid)'), 11.684, 1e-4);
  bad('cable-resistance', { size: '2.5', su: 'awg' });
});

test('batteries and solar', () => {
  near(val(go('battery-life'), 'Battery life'), 17);
  near(val(go('battery-bank-series-parallel'), 'Bank voltage'), 14.8);
  near(val(go('inverter-backup-time'), 'Backup hours'), 4.08);
  assert.equal(val(go('inverter-backup-time'), 'Backup time'), '4 h 5 min');
  const s = go('solar-panel-sizing');
  near(val(s, 'Array size needed'), 2.5);
  assert.equal(val(s, 'Number of panels'), 5);
  const b = go('solar-battery-sizing');
  near(val(b, 'Bank capacity needed'), 3000 / (24 * 0.5 * 0.85));
  assert.equal(val(b, 'Batteries needed'), 4);
  bad('solar-battery-sizing', { sv: '24', bv: '5' });
  near(val(go('battery-charge-time'), 'Hours'), 10);
  bad('battery-charge-time', { from: '90', to: '50' });
});

test('appliances, tariffs and motors', () => {
  const e = go('appliance-energy-use');
  near(val(e, 'Daily consumption'), 13.924);
  near(val(e, 'Monthly consumption'), 417.72);
  bad('appliance-energy-use', { list: 'Fan, 75' });
  near(val(go('electricity-cost'), 'Monthly cost'), 9 * 30 * 8);
  const bill = go('electricity-bill-estimator');
  near(val(bill, 'Energy charges'), 940);
  near(val(bill, 'Estimated bill'), 990);
  near(val(go('electricity-bill-estimator', { units: '50' }), 'Energy charges'), 0);
  bad('electricity-bill-estimator', { slabs: '200, 1\n100, 2' });
  near(val(go('motor-full-load-current'), 'Full-load current'), (5 * 745.699872) / 0.85 / (Math.sqrt(3) * 415 * 0.85));
  const g = go('generator-sizing');
  near(val(g, 'Required generator'), 46.875);
  assert.equal(val(g, 'Next common rating'), '50 kVA');
});

test('binary arithmetic and two\'s complement', () => {
  const b = go('binary-hex-arithmetic');
  assert.equal(val(b, 'Decimal'), '56');
  assert.equal(val(b, 'Result (base 2)'), '111000');
  assert.equal(val(go('binary-hex-arithmetic', { base: '16', a: 'FF', b: '0x1', op: '+' }), 'Result (base 16)'), '100');
  const d = go('binary-hex-arithmetic', { base: '10', a: '17', b: '5', op: '/' });
  assert.equal(val(d, 'Decimal'), '3');
  assert.equal(val(d, 'Remainder'), '2');
  bad('binary-hex-arithmetic', { a: '102' });
  bad('binary-hex-arithmetic', { base: '10', a: '1', b: '0', op: '/' });
});

test('logic library: parsing, truth tables, Quine–McCluskey', () => {
  assert.deepEqual(parseExpr('a and not b').vars, ['A', 'B']);
  assert.deepEqual(truthTable("A'B + AC").minterms, [2, 3, 5, 7]);
  assert.deepEqual(truthTable('A xor B').minterms, [1, 2]);
  assert.deepEqual(truthTable('A nand B').minterms, [0, 1, 2]);
  assert.deepEqual(truthTable('!(A | B)').minterms, [0]);
  assert.deepEqual(truthTable("(A + B)'").minterms, [0]);
  assert.deepEqual(truthTable('X1 X2').vars, ['X1', 'X2']);
  assert.throws(() => parseExpr('A + (B'), /parenthesis/);
  assert.throws(() => parseExpr('A + '), /ends/);
  assert.throws(() => parseExpr('ABCDEFGHI'), /at most/);
  assert.equal(simplify([1, 3, 5, 7, 6], [], ['A', 'B', 'C']).sop, 'C + AB');
  assert.equal(simplify([1, 3, 5, 7, 6], [], ['A', 'B', 'C']).pos, '(A + C)(B + C)');
  // Classic textbook example: Σm(0,1,2,5,6,7,8,9,10,14) → B'C' + CD' + A'BD
  const r = simplify([0, 1, 2, 5, 6, 7, 8, 9, 10, 14], [], ['A', 'B', 'C', 'D']);
  assert.deepEqual(r.sop.split(' + ').sort(), ["A'BD", "B'C'", "CD'"].sort());
  // With don't-cares: Σm(1,3,7,11,15) + d(0,2,5) → CD + A'D (CD + A'B' is an equally minimal alternative)
  const dcSop = simplify([1, 3, 7, 11, 15], [0, 2, 5], ['A', 'B', 'C', 'D']).sop;
  assert.equal(dcSop.split(' + ').length, 2);
  const got = truthTable(`${dcSop} + 0ABCD`).minterms.filter((x) => ![0, 2, 5].includes(x));
  assert.deepEqual(got, [1, 3, 7, 11, 15]);
  // Cyclic cover (no essential primes) is still minimal: 3 terms
  assert.equal(minimize([0, 1, 2, 5, 6, 7], [], 3).terms.length, 3);
  assert.equal(simplify([], [], ['A', 'B']).sop, '0');
  assert.equal(simplify([0, 1, 2, 3], [], ['A', 'B']).sop, '1');
  assert.equal(simplify([0, 1, 2, 3], [], ['A', 'B']).pos, '1');
  // 8 variables stays fast and correct (parity needs all 128 minterms)
  const parity = [...Array(256).keys()].filter((i) => i.toString(2).split('1').length % 2 === 0);
  assert.equal(minimize(parity, [], 8).terms.length, 128);
  const k = kmap([0, 3], [1], ['A', 'B']);
  assert.deepEqual(k.rows, [['0', '1', 'X'], ['1', '0', '1']]);
});

test('logic tools', () => {
  const g = go('logic-gate-truth-table', { n: '3' });
  assert.equal(g.table.rows.length, 8);
  assert.deepEqual(g.table.rows[7], [1, 1, 1, 1, 1, 0, 0, 1, 0]);
  const tt = go('boolean-truth-table');
  assert.equal(val(tt, 'Minterms Σm'), '2, 3, 5, 7');
  bad('boolean-truth-table', { expr: 'A + + ' });
  assert.equal(val(go('boolean-simplifier'), 'Minimal SOP'), 'C + AB');
  const m = go('boolean-simplifier', { mode: 'terms', n: '3', mins: '1,3,5,7', dcs: '' });
  assert.equal(val(m, 'Minimal SOP'), 'C');
  assert.equal(m.table.rows.length, 2);
  bad('boolean-simplifier', { mode: 'terms', n: '3', mins: '1, 9' });
  bad('boolean-simplifier', { mode: 'terms', n: '3', mins: '1, 2', dcs: '2' });
  assert.equal(val(go('boolean-simplifier', { expr: 'A + 1' }), 'Minimal SOP'), '1');
});
