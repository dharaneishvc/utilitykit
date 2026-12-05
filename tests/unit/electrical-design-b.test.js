import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/electrical-design-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { validateTool } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { designConverter } from '../../site/src/lib/electrical-design-b-converter.js';
import { qfunc, SCHEMES, SCHEME_BY_ID, berAt, ebn0For, bandwidths, berText, berTable } from '../../site/src/lib/electrical-design-b-modulation.js';
import { SIGNALS, signalAt, scaleSignal, namurStatus, adcCount } from '../../site/src/lib/electrical-design-b-signal.js';
import { FLIPFLOP_HEAD, FLIPFLOP_ROWS } from '../../site/src/lib/electrical-design-b-flipflop.js';
import { parseNetlist, parsePort, analyse } from '../../site/src/lib/electrical-design-b-netlist.js';

const tool = (id) => {
  const found = tools.find((t) => t.id === id);
  assert.ok(found, `missing tool ${id}`);
  return found;
};
const calc = (id, values = {}) => {
  const r = run(tool(id), values);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const value = (id, values, label) => {
  const found = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `${id}: no row starting "${label}"`);
  return found.value;
};
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (actual, expected, rel = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} ≉ ${expected}`);
};

test('every electrical-design-b tool is valid and sits in a topic of the electrical subject', () => {
  assert.deepEqual(tools.map((t) => t.id), ['dc-dc-converter-calculator', 'digital-modulation-ber', 'signal-scaling-4-20ma', 'flip-flop-tables', 'dc-netlist-solver']);
  for (const t of tools) {
    assert.deepEqual(validateTool(t), [], t.id);
    assert.ok(CATEGORY_BY_ID.electrical.topics.includes(t.group), `${t.id}: "${t.group}" is not an electrical topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: description is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
  }
  assert.equal(tool('dc-dc-converter-calculator').group, 'Power electronics');
  assert.equal(tool('digital-modulation-ber').group, 'Communication systems');
  assert.equal(tool('signal-scaling-4-20ma').group, 'Instrumentation');
  assert.equal(tool('flip-flop-tables').group, 'Digital logic');
  assert.equal(tool('dc-netlist-solver').group, 'DC circuit analysis');
});

// ---- Digital modulation ----

const BER = 'digital-modulation-ber';
const berOf = (id, ebn0) => berAt(SCHEME_BY_ID[id], ebn0);

/** Gaussian tail by Simpson integration of the density: an independent check of the erfc-based Q. */
function qNumeric(x) {
  const n = 8000;
  const h = 40 / n;
  const f = (t) => Math.exp((-t * t) / 2) / Math.sqrt(2 * Math.PI);
  let s = f(x) + f(x + 40);
  for (let i = 1; i < n; i++) s += f(x + i * h) * (i % 2 ? 4 : 2);
  return (s * h) / 3;
}

test('Q function matches table values, the symmetry Q(−x) = 1 − Q(x) and numerical integration', () => {
  const table = { 0: 0.5, 1: 0.15865525393145707, 2: 0.022750131948179195, 3: 0.0013498980316300946, 4: 3.167124183311992e-5, 5: 2.866515718791939e-7, 6: 9.865876450376946e-10, 8: 6.22096057427178e-16, 10: 7.619853024160527e-24 };
  for (const [x, q] of Object.entries(table)) near(qfunc(Number(x)), q, 1e-12);
  near(qfunc(-1), 1 - table[1], 1e-12);
  for (const x of [0.3, 1.7, 2.964, 4.5]) near(qfunc(x), qNumeric(x), 1e-7);
  assert.equal(qfunc(60), 0);
});

test('BPSK reaches 3.87e-6 at 10 dB and QPSK has the same BER per bit', () => {
  near(berOf('bpsk', 10), 3.8721082e-6, 1e-6);
  near(value(BER, {}, 'BER at'), 3.8721082e-6, 1e-6);
  assert.equal(calc(BER, {}).rows[0].fmt, 'sci');
  for (const db of [0, 4, 8, 12]) assert.equal(berOf('qpsk', db), berOf('bpsk', db));
  near(berOf('bpsk', 0), qfunc(Math.sqrt(2)), 1e-12);
});

test('coherent ASK and FSK are exactly 3 dB worse than BPSK', () => {
  const shift = 10 * Math.log10(2);
  for (const db of [0, 5, 10]) {
    near(berOf('bask', db + shift), berOf('bpsk', db), 1e-9);
    near(berOf('bfsk', db + shift), berOf('bpsk', db), 1e-9);
  }
  near(ebn0For(SCHEME_BY_ID.bfsk, 1e-6) - ebn0For(SCHEME_BY_ID.bpsk, 1e-6), shift, 1e-6);
});

test('M-PSK and M-QAM approximations at 10 dB follow their closed forms', () => {
  near(berOf('16qam', 10), 0.75 * qfunc(Math.sqrt(8)), 1e-12);
  near(berOf('64qam', 10), (4 / 6) * (7 / 8) * qfunc(Math.sqrt((3 * 6 * 10) / 63)), 1e-12);
  near(berOf('256qam', 10), (4 / 8) * (15 / 16) * qfunc(Math.sqrt((3 * 8 * 10) / 255)), 1e-12);
  near(berOf('8psk', 10), (2 / 3) * qfunc(Math.sqrt(60) * Math.sin(Math.PI / 8)), 1e-12);
  near(berOf('8psk', 10), 1.0114e-3, 1e-3);
  near(berOf('16qam', 10), 1.7542e-3, 1e-3);
  for (const s of SCHEMES) {
    let prev = 1;
    for (let db = -10; db <= 30; db += 2) {
      const b = berAt(s, db);
      assert.ok(b <= prev && b >= 0, `${s.id}: BER must fall as Eb/N0 rises`);
      prev = b;
    }
  }
});

test('Eb/N0 needed for a target BER matches the textbook curves', () => {
  const need = (id, t) => ebn0For(SCHEME_BY_ID[id], t);
  near(need('bpsk', 1e-6), 10.53, 1e-3);
  near(need('bpsk', 1e-3), 6.79, 2e-3);
  near(need('bpsk', 1e-9), 12.55, 1e-3);
  near(need('8psk', 1e-6), 13.95, 2e-3);
  near(need('16qam', 1e-6), 14.40, 2e-3);
  near(need('64qam', 1e-6), 18.78, 2e-3);
  near(need('256qam', 1e-6), 23.51, 2e-3);
  for (const s of SCHEMES) near(berAt(s, ebn0For(s, 1e-4)), 1e-4, 1e-9);
  assert.equal(ebn0For(SCHEME_BY_ID['16qam'], 0.4), null);
  assert.ok(Number.isFinite(ebn0For(SCHEME_BY_ID.bpsk, 0.4)));
  near(value(BER, {}, 'Eb/N0 needed'), 10.5298, 1e-4);
  assert.match(calc(BER, {}).rows[1].hint, /^not met: 0\.5298 dB short/);
  assert.match(calc(BER, { ebn0: '12' }).rows[1].hint, /^met, with 1\.47 dB to spare/);
  assert.match(value(BER, { scheme: '16qam', target: '0.4' }, 'Eb/N0 needed'), /^Not reachable/);
});

test('symbol rate, bandwidth and spectral efficiency', () => {
  assert.deepEqual(bandwidths(SCHEME_BY_ID.bpsk, 1, 0.35), { rs: 1, nullToNull: 2, raisedCosine: 1.35 });
  assert.deepEqual(bandwidths(SCHEME_BY_ID.qpsk, 1, 0), { rs: 0.5, nullToNull: 1, raisedCosine: 0.5 });
  assert.deepEqual(bandwidths(SCHEME_BY_ID.bfsk, 2, 0.35), { rs: 2, nullToNull: 6, raisedCosine: null });
  assert.equal(value(BER, { scheme: 'qpsk' }, 'Constellation size'), 4);
  assert.equal(value(BER, { scheme: '64qam' }, 'Bits per symbol'), 6);
  near(value(BER, { scheme: '64qam' }, 'Symbol rate'), 1 / 6, 1e-5);
  assert.equal(value(BER, { scheme: '16qam' }, 'Spectral efficiency (null-to-null)'), 2);
  near(value(BER, { scheme: '64qam', alpha: '0' }, 'Spectral efficiency (raised cosine)'), 6);
  near(value(BER, { scheme: '16qam' }, 'Raised-cosine bandwidth'), 0.3375);
  near(value(BER, { scheme: '16qam' }, 'Es/N0'), 10 + 10 * Math.log10(4), 1e-5);
  assert.equal(value(BER, { scheme: 'bfsk' }, 'Null-to-null'), 3);
  assert.equal(value(BER, { scheme: 'bfsk' }, 'Raised-cosine'), 'Not used for FSK');
  assert.ok(!calc(BER, { scheme: 'bfsk' }).rows.some((r) => r.label === 'Spectral efficiency (raised cosine)'));
});

test('the BER table covers 0 to 14 dB for every scheme, and notes flag the approximation', () => {
  const { table } = calc(BER, {});
  assert.deepEqual(table.head, ['Eb/N0 (dB)', ...SCHEMES.map((s) => s.name)]);
  assert.deepEqual(table.rows.map((r) => r[0]), [0, 2, 4, 6, 8, 10, 12, 14]);
  assert.ok(table.rows.every((r) => r.length === 9));
  assert.equal(table.rows[5][3], '3.87 × 10⁻⁶');
  assert.equal(table.rows[0][3], '7.86 × 10⁻²');
  assert.deepEqual(berTable().rows, table.rows);
  assert.match(calc(BER, { scheme: '16qam' }).note, /approximations/);
  assert.doesNotMatch(calc(BER, {}).note, /approximations/);
});

test('BER underflow is shown as a bound and inputs outside the range are rejected', () => {
  assert.equal(berText(0), '< 1e-300');
  assert.equal(berText(1.234e-7), '1.23 × 10⁻⁷');
  assert.match(value(BER, { ebn0: '40' }, 'BER at'), /^Below 1e-300/);
  fails(BER, { target: '1e-13' }, /at least/);
  fails(BER, { target: '0.5' }, /at most/);
  fails(BER, { ebn0: '41' }, /at most 40/);
  fails(BER, { alpha: '1.1' }, /at most 1/);
  fails(BER, { rb: '0' }, /greater than 0/);
});

// ---- DC–DC converters ----

const DCDC = 'dc-dc-converter-calculator';

test('buck converter defaults: D = Vout/Vin, L ≈ 97 µH, C = 7.5 µF', () => {
  near(value(DCDC, {}, 'Duty cycle'), 5 / 12, 1e-5);
  near(value(DCDC, {}, 'Inductance'), 97.2222, 1e-5);
  near(value(DCDC, {}, 'Output capacitor'), 7.5, 1e-9);
  near(value(DCDC, {}, 'Average inductor current'), 1);
  near(value(DCDC, {}, 'Inductor ripple current'), 0.3);
  near(value(DCDC, {}, 'Peak inductor'), 1.15);
  near(value(DCDC, {}, 'Inductor valley'), 0.85);
  near(value(DCDC, {}, 'Input current'), 5 / (0.9 * 12), 1e-5);
  near(value(DCDC, {}, 'Switch and diode'), 12);
  near(value(DCDC, {}, 'Critical inductance'), 14.5833, 1e-5);
  assert.equal(value(DCDC, {}, 'Conduction mode'), 'Continuous (CCM)');
});

test('boost and buck–boost follow the textbook ideal CCM equations', () => {
  const boost = { topology: 'boost', vin: '5', vout: '12', iout: '0.5' };
  near(value(DCDC, boost, 'Duty cycle'), 1 - 5 / 12, 1e-5);
  near(value(DCDC, boost, 'Average inductor current'), 0.5 / (5 / 12), 1e-5);
  near(value(DCDC, boost, 'Inductance'), 81.0185, 1e-5);
  near(value(DCDC, boost, 'Output capacitor'), 58.3333, 1e-5);
  near(value(DCDC, boost, 'Switch and diode'), 12);
  const inverting = { topology: 'buckboost', vin: '12', vout: '12', iout: '1' };
  near(value(DCDC, inverting, 'Duty cycle'), 0.5);
  near(value(DCDC, inverting, 'Average inductor current'), 2);
  near(value(DCDC, inverting, 'Switch and diode'), 24);
  near(value(DCDC, inverting, 'Output voltage'), -12);
  assert.ok(!calc(DCDC, boost).rows.some((r) => r.label === 'Output voltage'));
});

test('critical inductance equals the textbook boundary inductance of each topology', () => {
  const base = { vin: 12, vout: 5, iout: 1, fsw: 100e3, ripple: 0.3, dv: 0.05, eff: 0.9 };
  const buck = designConverter({ ...base, topology: 'buck' });
  near(buck.lCrit, ((1 - buck.d) * 5) / (2 * 100e3));
  const boost = designConverter({ ...base, topology: 'boost', vin: 5, vout: 12 });
  near(boost.lCrit, (boost.d * (1 - boost.d) ** 2 * 12) / (2 * 100e3));
  const inverting = designConverter({ ...base, topology: 'buckboost', vin: 5, vout: 12 });
  near(inverting.lCrit, ((1 - inverting.d) ** 2 * 12) / (2 * 100e3));
});

test('worked examples: buck 50 V → 20 V, boost 20 V → 50 V and buck–boost 12 V → −18 V', () => {
  const buck = designConverter({ topology: 'buck', vin: 50, vout: 20, iout: 1, fsw: 20e3, ripple: 1.5, dv: 0.09375, eff: 1 });
  near(buck.d, 0.4);
  near(buck.dil, 1.5);
  near(buck.l, 400e-6);
  near(buck.ilPeak, 1.75);
  near(buck.ilValley, 0.25);
  near(buck.c, 100e-6);
  const boost = designConverter({ topology: 'boost', vin: 20, vout: 50, iout: 4, fsw: 40e3, ripple: 4.6154 / 10, dv: 0.3, eff: 1 });
  near(boost.d, 0.6);
  near(boost.il, 10);
  near(boost.l, 65e-6, 1e-4);
  near(boost.ilPeak, 12.31, 1e-3);
  near(boost.ilValley, 7.69, 1e-3);
  near(boost.c, 200e-6);
  const inverting = designConverter({ topology: 'buckboost', vin: 12, vout: 18, iout: 1.8, fsw: 20e3, ripple: 1.6, dv: 0.135, eff: 1 });
  near(inverting.d, 0.6);
  near(inverting.il, 4.5);
  near(inverting.l, 50e-6);
  near(inverting.ilPeak, 8.1);
  near(inverting.ilValley, 0.9);
  near(inverting.c, 400e-6);
});

test('efficiency scales only the input current; ripple above 200 % leaves continuous conduction', () => {
  const a = calc(DCDC, { eff: '100' });
  const b = calc(DCDC, { eff: '50' });
  for (const label of ['Duty cycle', 'Inductance', 'Output capacitor', 'Peak inductor']) {
    assert.equal(a.rows.find((r) => r.label.startsWith(label)).value, b.rows.find((r) => r.label.startsWith(label)).value);
  }
  near(value(DCDC, { eff: '100' }, 'Input current'), 5 / 12, 1e-5);
  near(value(DCDC, { eff: '50' }, 'Input current'), 10 / 12, 1e-5);
  near(value(DCDC, { eff: '50' }, 'Power loss'), 5, 1e-9);
  const base = { topology: 'buck', vin: 12, vout: 5, iout: 1, fsw: 1e5, dv: 0.05, eff: 1 };
  assert.equal(designConverter({ ...base, ripple: 2 }).ccm, false);
  assert.equal(designConverter({ ...base, ripple: 1.9 }).ccm, true);
  assert.equal(value(DCDC, { ripple: '100' }, 'Conduction mode'), 'Continuous (CCM)');
});

test('converter inputs that cannot work are rejected with a clear message', () => {
  fails(DCDC, { topology: 'boost', vin: '12', vout: '5' }, /boost converter steps up/);
  fails(DCDC, { topology: 'boost', vin: '5', vout: '5' }, /boost converter steps up/);
  fails(DCDC, { topology: 'buck', vin: '5', vout: '12' }, /buck converter steps down/);
  fails(DCDC, { topology: 'buck', vin: '5', vout: '5' }, /buck converter steps down/);
  fails(DCDC, { ripple: '4' }, /at least 5/);
  fails(DCDC, { eff: '101' }, /at most 100/);
});

// ---- Signal scaling ----

const SCALE = 'signal-scaling-4-20ma';

test('60 % of span is 13.6 mA, 3.40 V across 250 Ω and 2785 counts on a 12-bit 5 V ADC', () => {
  assert.equal(value(SCALE, {}, '4–20 mA signal'), 13.6);
  assert.equal(value(SCALE, {}, 'Percent of span'), 60);
  assert.equal(value(SCALE, {}, 'Voltage across'), 3.4);
  assert.equal(value(SCALE, {}, 'ADC count'), 2785);
  assert.equal(value(SCALE, {}, 'ADC counts at'), '819 to 4095');
  assert.match(value(SCALE, {}, 'NAMUR'), /^Normal/);
});

test('signal → process value reverses the scaling', () => {
  const back = { mode: 'toValue', signal: '13.6' };
  assert.equal(value(SCALE, back, 'Process value'), 60);
  assert.equal(value(SCALE, back, 'Percent of span'), 60);
  assert.equal(value(SCALE, { mode: 'toValue', signal: '4', lrv: '-50', urv: '150' }, 'Process value'), -50);
  assert.equal(value(SCALE, { mode: 'toValue', signal: '20', lrv: '-50', urv: '150' }, 'Process value'), 150);
  assert.equal(value(SCALE, { mode: 'toValue', signal: '12', lrv: '0', urv: '10', sigType: '0-20mA' }, 'Process value'), 6);
});

test('other signal types and a reverse-acting range', () => {
  assert.equal(value(SCALE, { sigType: '1-5V' }, '1–5 V signal'), 3.4);
  assert.equal(value(SCALE, { sigType: '0-10V' }, '0–10 V signal'), 6);
  assert.equal(value(SCALE, { sigType: '0-20mA' }, '0–20 mA signal'), 12);
  assert.equal(value(SCALE, { sigType: '3-15psi' }, '3–15 psi signal'), 10.2);
  assert.equal(value(SCALE, { sigType: '1-5V', adcRef: '5' }, 'ADC count'), 2785);
  assert.equal(value(SCALE, { sigType: '0-20mA', pv: '100' }, 'ADC count'), 4095);
  assert.equal(value(SCALE, { lrv: '100', urv: '0', pv: '25' }, '4–20 mA signal'), 16);
  assert.ok(!calc(SCALE, { sigType: '1-5V' }).rows.some((r) => r.label.startsWith('Voltage across') || r.label.startsWith('NAMUR')));
  assert.ok(!calc(SCALE, { sigType: '3-15psi' }).rows.some((r) => r.label.startsWith('ADC')));
});

test('square-root law: 50 % flow is 25 % differential pressure and 8 mA', () => {
  const root = { law: 'root', pv: '50' };
  assert.equal(value(SCALE, root, '4–20 mA signal'), 8);
  assert.equal(value(SCALE, root, 'Flow'), 50);
  assert.equal(value(SCALE, root, 'Differential pressure'), 25);
  const back = { law: 'root', mode: 'toValue', signal: '8' };
  near(value(SCALE, back, 'Process value'), 50);
  near(value(SCALE, back, 'Flow'), 50);
  near(value(SCALE, { law: 'root', mode: 'toValue', signal: '4.16' }, 'Flow'), 10);
  assert.equal(value(SCALE, { law: 'root', pv: '100' }, '4–20 mA signal'), 20);
});

test('NAMUR NE43 bands and the signal table', () => {
  assert.match(namurStatus(3.5), /^Failure/);
  assert.match(namurStatus(3.6), /^Failure/);
  assert.match(namurStatus(3.7), /^Outside/);
  assert.match(namurStatus(3.8), /^Normal/);
  assert.match(namurStatus(20.5), /^Normal/);
  assert.match(namurStatus(20.6), /^Outside/);
  assert.match(namurStatus(21), /^Failure/);
  assert.match(value(SCALE, { pv: '102' }, 'NAMUR'), /^Normal/);
  assert.match(value(SCALE, { pv: '104' }, 'NAMUR'), /^Outside/);
  assert.match(value(SCALE, { pv: '110' }, 'NAMUR'), /^Failure/);
  assert.match(value(SCALE, { pv: '-1.5' }, 'NAMUR'), /^Outside/);
  assert.match(value(SCALE, { pv: '-10' }, 'NAMUR'), /^Failure/);
  const { table } = calc(SCALE, {});
  assert.deepEqual(table.rows.map((r) => r[0]), Object.values(SIGNALS).map((s) => s.label));
  assert.deepEqual(table.rows.map((r) => r[1]), [13.6, 12, 3.4, 6, 10.2]);
});

test('ADC counts clip at the converter range and signal helpers agree', () => {
  const clipped = calc(SCALE, { adcRef: '3.3', pv: '100' }).rows.find((r) => r.label.startsWith('ADC count'));
  assert.equal(clipped.value, 4095);
  assert.match(clipped.hint, /clipped/);
  assert.deepEqual(adcCount(-1, 12, 5), { count: 0, raw: -819, full: 4095, clipped: true });
  assert.equal(adcCount(3.4, 12, 5).count, 2785);
  assert.equal(adcCount(2.5, 8, 5).count, 128);
  near(signalAt('4-20mA', 0.5), 12);
  const r = scaleSignal({ toSignal: true, lrv: 0, urv: 100, pv: 60, type: '4-20mA', root: false });
  assert.deepEqual([r.flowPct, r.dpPct], [60, 60]);
});

test('scaling errors: zero span, negative flow and negative differential pressure', () => {
  fails(SCALE, { lrv: '10', urv: '10' }, /must differ/);
  fails(SCALE, { law: 'root', pv: '-5' }, /cannot be below the lower range value/);
  fails(SCALE, { law: 'root', mode: 'toValue', signal: '3' }, /cannot be below its live zero/);
  fails(SCALE, { adcBits: '7' }, /at least 8/);
  fails(SCALE, { unit: 'a very long unit' }, /too long/);
});

// ---- Flip-flop tables ----

const rowsOf = (kind) => FLIPFLOP_ROWS.filter((r) => r[1] === kind);
const where = (kind, name) => rowsOf(kind).filter((r) => r[0] === name);

// Independent next-state functions on 0/1 values; SR returns null for the forbidden S = R = 1.
const NEXT_STATE = {
  SR: ({ S, R }, q) => (S && R ? null : S | ((1 - R) & q)),
  JK: ({ J, K }, q) => (J & (1 - q)) | ((1 - K) & q),
  D: ({ D }) => D,
  T: ({ T }, q) => T ^ q,
};
const INPUT_NAMES = { SR: ['S', 'R'], JK: ['J', 'K'], D: ['D'], T: ['T'] };
const assignments = (names) => names.reduce((acc, n) => acc.flatMap((a) => [0, 1].map((v) => ({ ...a, [n]: v }))), [{}]);
const parsePairs = (text) => text.split(', ').map((p) => p.split(' = '));
const parseValues = (text) => Object.fromEntries(parsePairs(text).map(([k, v]) => [k, v === 'X' ? 'X' : Number(v)]));
const literal = (token, env) => {
  const [, name, primes] = /^([A-Z])(′*)$/.exec(token.trim());
  return primes.length % 2 ? 1 - env[name] : env[name];
};
const evaluate = (expr, env) => (expr.includes('⊕')
  ? expr.split('⊕').reduce((acc, t) => acc ^ literal(t, env), 0)
  : expr.split('+').reduce((acc, term) => acc | term.split('·').reduce((p, t) => p & literal(t, env), 1), 0));

test('the flip-flop table has the right shape and sections', () => {
  const t = tool('flip-flop-tables');
  assert.equal(t.type, 'table');
  assert.deepEqual(t.head, ['Flip-flop', 'Table', 'Inputs', 'Q(t)', 'Q(t+1)', 'Note']);
  assert.equal(t.head, FLIPFLOP_HEAD);
  assert.ok(FLIPFLOP_ROWS.length >= 55 && FLIPFLOP_ROWS.length <= 70, `${FLIPFLOP_ROWS.length} rows`);
  for (const r of FLIPFLOP_ROWS) assert.ok(r.length === 6 && r.every((c) => typeof c === 'string' && c), r.join('|'));
  assert.deepEqual(['Truth table', 'Characteristic equation', 'Excitation table', 'Conversion', 'Timing note'].map((k) => rowsOf(k).length), [24, 4, 16, 12, 5]);
  assert.deepEqual(['SR', 'JK', 'D', 'T'].map((n) => where('Truth table', n).length), [8, 8, 4, 4]);
});

test('every truth table row agrees with the characteristic equation of its flip-flop', () => {
  for (const [name, , inputs, q, next] of rowsOf('Truth table')) {
    const expected = NEXT_STATE[name](parseValues(inputs), Number(q));
    assert.equal(next, expected === null ? 'X' : String(expected), `${name} ${inputs} Q=${q}`);
  }
  assert.deepEqual(where('Truth table', 'SR').filter((r) => r[4] === 'X').map((r) => r[2]), ['S = 1, R = 1', 'S = 1, R = 1']);
  assert.deepEqual(where('Truth table', 'JK').filter((r) => r[2] === 'J = 1, K = 1').map((r) => [r[3], r[4]]), [['0', '1'], ['1', '0']]);
  assert.deepEqual(where('Truth table', 'T').map((r) => [r[2], r[3], r[4]]), [['T = 0', '0', '0'], ['T = 0', '1', '1'], ['T = 1', '0', '1'], ['T = 1', '1', '0']]);
});

test('the characteristic equations match the textbook forms and the next-state functions', () => {
  const eq = Object.fromEntries(rowsOf('Characteristic equation').map((r) => [r[0], r[4]]));
  assert.deepEqual(eq, { SR: 'S + R′·Q', JK: 'J·Q′ + K′·Q', D: 'D', T: 'T ⊕ Q' });
  for (const name of ['SR', 'JK', 'D', 'T']) {
    for (const env of assignments([...INPUT_NAMES[name], 'Q'])) {
      const want = NEXT_STATE[name](env, env.Q);
      if (want !== null) assert.equal(evaluate(eq[name], env), want, `${name} ${JSON.stringify(env)}`);
    }
  }
  assert.match(where('Characteristic equation', 'SR')[0][5], /S·R = 0/);
});

test('every excitation row lists exactly the input combinations that make the transition', () => {
  for (const name of ['SR', 'JK', 'D', 'T']) {
    const rows = where('Excitation table', name);
    assert.deepEqual(rows.map((r) => `${r[3]}${r[4]}`), ['00', '01', '10', '11']);
    for (const [, , inputs, q, next] of rows) {
      const given = parseValues(inputs);
      const listed = assignments(INPUT_NAMES[name]).filter((env) => Object.entries(given).every(([k, v]) => v === 'X' || env[k] === v));
      const valid = assignments(INPUT_NAMES[name]).filter((env) => NEXT_STATE[name](env, Number(q)) === Number(next));
      assert.deepEqual(listed, valid, `${name} ${q}→${next}`);
    }
  }
  const inputs = (name) => where('Excitation table', name).map((r) => r[2]);
  assert.deepEqual(inputs('SR'), ['S = 0, R = X', 'S = 1, R = 0', 'S = 0, R = 1', 'S = X, R = 0']);
  assert.deepEqual(inputs('JK'), ['J = 0, K = X', 'J = 1, K = X', 'J = X, K = 1', 'J = X, K = 0']);
  assert.deepEqual(inputs('D'), ['D = 0', 'D = 1', 'D = 0', 'D = 1']);
  assert.deepEqual(inputs('T'), ['T = 0', 'T = 1', 'T = 1', 'T = 0']);
});

test('every conversion drives the available flip-flop so that it behaves as the wanted one', () => {
  const conversions = rowsOf('Conversion');
  assert.equal(new Set(conversions.map((r) => r[0])).size, 12);
  for (const [pair, , formulas, , equation] of conversions) {
    const [from, to] = pair.split(' → ');
    assert.notEqual(from, to);
    const wanted = rowsOf('Characteristic equation').find((r) => r[0] === to)[4];
    assert.equal(equation, wanted, pair);
    const drive = parsePairs(formulas);
    assert.deepEqual(drive.map(([name]) => name), INPUT_NAMES[from], pair);
    for (const env of assignments([...INPUT_NAMES[to], 'Q'])) {
      const want = NEXT_STATE[to](env, env.Q);
      if (want === null) continue;
      const driven = Object.fromEntries(drive.map(([name, expr]) => [name, evaluate(expr, env)]));
      assert.equal(NEXT_STATE[from](driven, env.Q), want, `${pair} ${JSON.stringify(env)}`);
    }
  }
  const formulas = Object.fromEntries(conversions.map((r) => [r[0], r[2]]));
  assert.equal(formulas['SR → JK'], 'S = J·Q′, R = K·Q');
  assert.equal(formulas['SR → D'], 'S = D, R = D′');
  assert.equal(formulas['JK → D'], 'J = D, K = D′');
  assert.equal(formulas['JK → T'], 'J = T, K = T');
  assert.equal(formulas['D → T'], 'D = T ⊕ Q');
  assert.equal(formulas['T → D'], 'T = D ⊕ Q');
  assert.equal(formulas['T → JK'], 'T = J·Q′ + K·Q');
  assert.equal(formulas['D → JK'], 'D = J·Q′ + K′·Q');
});

test('timing notes cover race-around, master–slave and setup, hold and clock-to-Q times', () => {
  const notes = rowsOf('Timing note').map((r) => r.join(' ')).join('\n');
  for (const word of [/race-around/i, /master–slave/i, /setup time/i, /hold time/i, /clock-to-Q/i]) assert.match(notes, word);
});

// ---- DC netlist solver ----

const NET = 'dc-netlist-solver';
const DEFAULT_NETLIST = 'V1 1 0 12\nR1 1 2 1k\nR2 2 0 2k\nR3 2 3 1k\nR4 3 0 1k\nI1 0 3 1m';
const solveText = (text, port = null) => {
  const circuit = parseNetlist(text);
  return analyse(circuit, port && parsePort(port, circuit.nodes));
};
const volt = (r, name) => r.nodes.find((n) => n.name === name).volt;
const element = (r, name) => r.elements.find((e) => e.name === name);

test('the default circuit has V2 = 6.25 V and V3 = 3.625 V, and its power balances', () => {
  const r = solveText(DEFAULT_NETLIST, '2 0');
  near(volt(r, '1'), 12);
  near(volt(r, '2'), 6.25);
  near(volt(r, '3'), 3.625);
  near(element(r, 'R1').current, 5.75e-3);
  near(element(r, 'R2').power, 6.25 ** 2 / 2000);
  near(element(r, 'V1').current, -5.75e-3);
  near(element(r, 'V1').power, -69e-3);
  near(element(r, 'I1').volt, -3.625);
  near(element(r, 'I1').power, -3.625e-3);
  near(r.supplied, 72.625e-3);
  near(r.absorbed, 72.625e-3);
  assert.ok(r.balanced);
  near(r.thevenin.vth, 6.25);
  near(r.thevenin.rth, 500);
  near(r.thevenin.norton, 12.5e-3);
});

test('the tool lists node voltages, the element table and the Thevenin equivalent', () => {
  const out = calc(NET);
  assert.deepEqual(out.rows.slice(0, 3).map((r) => [r.label, r.value, r.unit]), [['V(1)', 12, 'V'], ['V(2)', 6.25, 'V'], ['V(3)', 3.625, 'V']]);
  assert.equal(value(NET, {}, 'Power supplied'), '72.63 mW');
  assert.equal(value(NET, {}, 'Power balance'), 'Balanced: supplied = absorbed');
  assert.equal(value(NET, {}, 'Thevenin voltage'), '6.25 V');
  assert.equal(value(NET, {}, 'Thevenin resistance'), '500 Ω');
  assert.equal(value(NET, {}, 'Norton current'), '12.5 mA');
  assert.deepEqual(out.table.rows[0], ['V1', '1 → 0', '12 V', '12 V', '−5.75 mA', '69 mW delivered']);
  assert.deepEqual(out.table.rows[1], ['R1', '1 → 2', '1 kΩ', '5.75 V', '5.75 mA', '33.06 mW absorbed']);
  assert.deepEqual(out.table.rows[5], ['I1', '0 → 3', '1 mA', '−3.625 V', '1 mA', '3.625 mW delivered']);
  assert.equal(out.table.rows.length, 6);
  assert.ok(!calc(NET, { port: '' }).rows.some((r) => r.label.startsWith('Thevenin')));
});

test('voltage divider, balanced bridge and current-source direction', () => {
  const divider = solveText('V1 1 0 12\nR1 1 2 1k\nR2 2 0 2k');
  near(volt(divider, '2'), 8);
  near(element(divider, 'R2').current, 4e-3);
  const bridge = solveText('V1 1 0 10\nR1 1 2 100\nR2 2 0 200\nR3 1 3 150\nR4 3 0 300\nR5 2 3 1k');
  near(volt(bridge, '2'), 20 / 3);
  near(volt(bridge, '3'), 20 / 3);
  assert.equal(element(bridge, 'R5').current, 0);
  near(volt(solveText('I1 0 1 1m\nR1 1 0 1k'), '1'), 1);
  near(volt(solveText('I1 1 0 1m\nR1 1 0 1k'), '1'), -1);
});

test('a zero-volt source measures a branch current', () => {
  const r = solveText('V1 1 0 10\nR1 1 2 2k\nVm 2 3 0\nR2 3 0 3k');
  near(element(r, 'Vm').current, 2e-3);
  near(element(r, 'Vm').power, 0);
  near(volt(r, '3'), 6);
});

test('superposition: both sources together give the sum of the two single-source solutions', () => {
  const both = solveText('V1 1 0 9\nR1 1 2 330\nR2 2 0 470\nR3 2 3 220\nI1 0 3 5m\nR4 3 0 680');
  const onlyV = solveText('V1 1 0 9\nR1 1 2 330\nR2 2 0 470\nR3 2 3 220\nI1 0 3 0\nR4 3 0 680');
  const onlyI = solveText('V1 1 0 0\nR1 1 2 330\nR2 2 0 470\nR3 2 3 220\nI1 0 3 5m\nR4 3 0 680');
  for (const n of ['1', '2', '3']) near(volt(both, n), volt(onlyV, n) + volt(onlyI, n), 1e-9);
});

test('the Thevenin equivalent reproduces the voltage across a load', () => {
  const eq = solveText(DEFAULT_NETLIST, '2 0').thevenin;
  for (const load of [100, 1000, 47e3]) {
    const loaded = solveText(`${DEFAULT_NETLIST}\nRL 2 0 ${load}`);
    near(volt(loaded, '2'), (eq.vth * load) / (eq.rth + load), 1e-9);
  }
  const across = solveText('V1 1 0 10\nR1 1 2 1k\nR2 2 3 1k\nR3 3 0 2k', '2 3').thevenin;
  near(across.vth, 2.5);
  near(across.rth, 750);
  assert.equal(solveText(DEFAULT_NETLIST, '1 0').thevenin.norton, null);
  assert.equal(solveText(DEFAULT_NETLIST, '1 gnd').thevenin.rth, 0);
  near(solveText(DEFAULT_NETLIST, '0 2').thevenin.vth, -6.25);
});

// A seeded random circuit: a spanning tree of resistors and voltage sources to ground, plus extra resistors and current sources.
function randomNetlist(next) {
  const pick = (max) => Math.floor(next() * max);
  const resistor = () => (10 ** (1 + next() * 4)).toFixed(1);
  const nodes = 3 + pick(6);
  const lines = [];
  for (let node = 1; node <= nodes; node++) {
    const other = pick(node);
    lines.push(next() < 0.25 ? `V${lines.length + 1} ${node} ${other} ${(next() * 20 - 10).toFixed(3)}` : `R${lines.length + 1} ${node} ${other} ${resistor()}`);
  }
  for (let k = 0; k < 4; k++) {
    const a = pick(nodes + 1);
    const b = (a + 1 + pick(nodes)) % (nodes + 1);
    lines.push(next() < 0.5 ? `R${lines.length + 1} ${a} ${b} ${resistor()}` : `I${lines.length + 1} ${a} ${b} ${((next() - 0.5) * 0.02).toFixed(5)}`);
  }
  return lines.join('\n');
}

test('random circuits satisfy Kirchhoff’s current law, the source values and Tellegen’s theorem', () => {
  let seed = 20240607;
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let trial = 0; trial < 60; trial++) {
    const text = randomNetlist(next);
    const r = solveText(text);
    const at = (name) => (name === '0' ? 0 : volt(r, name));
    for (const node of r.nodes) {
      let net = 0;
      let flow = 0;
      for (const e of r.elements) {
        if (e.from === node.name) net += e.current;
        if (e.to === node.name) net -= e.current;
        if (e.from === node.name || e.to === node.name) flow += Math.abs(e.current);
      }
      assert.ok(Math.abs(net) <= 1e-9 * flow + 1e-15, `KCL at node ${node.name} (${net}) in\n${text}`);
    }
    const scale = Math.max(1e-9, ...r.nodes.map((n) => Math.abs(n.volt)));
    for (const e of r.elements) {
      assert.ok(Math.abs(at(e.from) - at(e.to) - e.volt) <= 1e-9 * scale, `${e.name} voltage in\n${text}`);
      if (e.kind === 'V') near(e.volt, e.value, 1e-12);
      if (e.kind === 'I') near(e.current, e.value, 1e-12);
      if (e.kind === 'R') assert.ok(Math.abs(e.volt - e.current * e.value) <= 1e-9 * (Math.abs(e.volt) + 1e-12), `${e.name} Ohm's law in\n${text}`);
    }
    assert.ok(r.balanced, `power balance in\n${text}`);
  }
});

test('the netlist parser accepts SPICE-style details', () => {
  const circuit = parseNetlist('* a comment\nVin 1 GND DC 5 ; source\n\n# another\nr1 1 Out 4k7\nR2 out 0 1meg\nI1 0 out 2.5m');
  assert.deepEqual(circuit.nodes, ['1', 'out']);
  assert.deepEqual(circuit.elements, [
    { name: 'Vin', kind: 'V', a: 0, b: -1, value: 5 },
    { name: 'r1', kind: 'R', a: 0, b: 1, value: 4700 },
    { name: 'R2', kind: 'R', a: 1, b: -1, value: 1e6 },
    { name: 'I1', kind: 'I', a: -1, b: 1, value: 2.5e-3 },
  ]);
  assert.deepEqual(parsePort('OUT, 1', circuit.nodes), [1, 0]);
  assert.deepEqual(parsePort('out gnd', circuit.nodes), [1, -1]);
  assert.equal(parsePort('  ', circuit.nodes), null);
  assert.equal(parseNetlist('R1 a b 1u\nR2 a 0 2\nR3 b 0 1M').elements[2].value, 1e6);
});

test('netlist errors are specific', () => {
  const bad = (netlist, pattern, port = '') => fails(NET, { netlist, port }, pattern);
  bad('R1 1 0', /Netlist line 1: use name, first node, second node and value/);
  bad('R1 1 0 1k\nC1 1 0 1u', /line 2: the name "C1" must start with R, V or I/);
  bad('R1 1 0 1k\nr1 1 0 2k', /line 2: the name r1 is used twice/);
  bad('R1 1 1 1k', /both ends of R1 are on node 1/);
  bad('R1 1 0 abc', /"abc" is not a value/);
  bad('R1 1 0 0', /value of R1 must be from 1e-6 to 1e12 ohms/);
  bad('R1 1 0 -5', /value of R1 must be from/);
  bad('V1 1 0 1e12', /value of V1 must be from -1e9 to 1e9/);
  bad('R1 1 2 1k', /connect at least one element to node 0/);
  bad('R1 a-b 0 1k', /node names use letters, digits and underscore/);
  bad('R1 1 0 1k\nR2 2 3 1k', /Node 2 has no path to ground/);
  bad('V1 1 0 5\nR1 1 2 1k\nI1 3 2 1m', /Node 3 has no path to ground/);
  bad('V1 1 0 5\nV2 1 0 6\nR1 1 0 1k', /V2 closes a loop of ideal voltage sources/);
  bad('V1 1 0 5\nV2 2 1 5\nV3 2 0 10\nR1 2 0 1k', /V3 closes a loop of ideal voltage sources/);
  bad(DEFAULT_NETLIST, /Port: enter two node names/, '2');
  bad(DEFAULT_NETLIST, /Port: node "9" is not in the netlist/, '2 9');
  bad(DEFAULT_NETLIST, /Port: the two nodes must be different/, '2 2');
  bad(DEFAULT_NETLIST, /Port: the two nodes must be different/, '0 gnd');
  assert.throws(() => parseNetlist('* only a comment'), /enter at least one element/);
  fails(NET, { netlist: '' }, /Netlist is required/);
});

test('size limits: 40 elements and 20 nodes', () => {
  const chain = (count) => Array.from({ length: count }, (_, i) => `R${i + 1} ${i + 1} ${i} 1k`).join('\n');
  assert.equal(parseNetlist(chain(20)).nodes.length, 20);
  assert.throws(() => parseNetlist(chain(21)), /at most 20 nodes/);
  const many = Array.from({ length: 41 }, (_, i) => `R${i + 1} 1 0 1k`).join('\n');
  assert.throws(() => parseNetlist(many), /at most 40 elements/);
  assert.equal(parseNetlist(many.split('\n').slice(0, 40).join('\n')).elements.length, 40);
  const full = solveText(`${chain(20)}\nV1 20 0 5`);
  near(volt(full, '20'), 5);
  near(volt(full, '10'), 2.5);
});
