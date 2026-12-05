import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/electrical-power.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { UserError } from '../../site/src/core/kit.js';
import { C, cadd, csub, cmul, cabs, cpolar } from '../../site/src/lib/math-num.js';
import * as machines from '../../site/src/lib/electrical-power-machines.js';
import * as systems from '../../site/src/lib/electrical-power-systems.js';
import * as wiring from '../../site/src/lib/electrical-power-wiring.js';

const IDS = ['transformer-oc-sc-test', 'two-wattmeter-3-phase', 'mcb-and-wire-selector', 'induction-motor-torque-slip-starting', 'per-unit-fault-level'];
const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const row = (id, v, label) => {
  const found = out(id, v).rows.find((x) => x.label === label);
  assert.ok(found, `${id}: no row "${label}"`);
  return found;
};
const val = (id, v, label) => row(id, v, label).value;
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  if (pattern) assert.match(r.error, pattern);
};
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tol ${tol})`);
const rel = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${a} ≉ ${b} (rel ${tol})`);
const userError = (fn, pattern) => assert.throws(fn, (e) => e instanceof UserError && pattern.test(e.message));

test('every electrical-power tool sits in a real electrical topic with tidy metadata', () => {
  const topics = CATEGORY_BY_ID.electrical.topics;
  assert.deepEqual(tools.map((t) => t.id).sort(), IDS.slice().sort());
  for (const t of tools) {
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not an electrical topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.ok(t.note && t.formula, `${t.id}: note and formula are needed`);
  }
});

// ---------- Transformer OC and SC test ----------

// Independent check: V1 = V2 + I·(εr + jεx) at 1 pu secondary voltage and current x∠∓φ.
const phasorRegulation = (er, ex, pf, x, leading) => cabs(cadd(C(1), cmul(cpolar(x, -Math.acos(pf) * (leading ? -1 : 1)), C(er, ex)))) - 1;

const T25 = { kva: 25, v1: 2200, v2: 220, ocSide: 'lv', scSide: 'hv', v0: 220, i0: 3, w0: 120, vsc: 90, isc: 11.36, wsc: 350, pf: 0.8, leading: false, load: 1 };
const TOOL_T25 = { kva: '25', v1: '2200', v2: '220', ocSide: 'lv', v0: '220', i0: '3', w0: '120', scSide: 'hv', vsc: '90', isc: '11.36', wsc: '350', pf: '0.8', pfType: 'lag', load: '1' };

test('the 25 kVA 2200/220 V example gives the published parameters, regulation and efficiency', () => {
  const t = machines.analyseTransformer(T25);
  close(t.oc.cosPhi, 120 / 660, 1e-12);
  close(t.re.hv, 2.7121, 1e-4);
  close(t.xe.hv, 7.4437, 1e-3);
  close(t.ze.hv, 90 / 11.36, 1e-12);
  close(t.r0.lv, 403.33, 0.01);
  close(t.x0.lv, 74.58, 0.01);
  close(t.cuLoss, 350.22, 0.01);
  close(t.regulation * 100, 3.45, 0.005);
  close(t.efficiency * 100, 97.70, 0.005);
  close(t.best.load, 0.585, 5e-4);
  close(t.best.efficiency * 100, 97.99, 0.005);
  assert.equal(val('transformer-oc-sc-test', TOOL_T25, 'Efficiency at this load'), 97.703);
  assert.equal(val('transformer-oc-sc-test', TOOL_T25, 'Voltage regulation at this load'), 3.452);
  assert.equal(out('transformer-oc-sc-test', TOOL_T25).rows[0].label, 'Efficiency at this load');
});

test('a 5 kVA 500/250 V transformer matches a hand calculation and an independent phasor sum', () => {
  const t = machines.analyseTransformer({ kva: 5, v1: 500, v2: 250, ocSide: 'lv', scSide: 'hv', v0: 250, i0: 1, w0: 80, vsc: 20, isc: 10, wsc: 85, pf: 0.8, leading: false, load: 1 });
  close(t.re.hv, 0.85, 1e-12);
  close(t.xe.hv, Math.sqrt(4 - 0.7225), 1e-12);
  close(t.r0.lv, 781.25, 1e-9);
  close(t.r0.hv, 3125, 1e-9);
  close(t.x0.lv, 250 / Math.sqrt(1 - 0.32 ** 2), 1e-9);
  close(t.efficiency, 4000 / 4165, 1e-12);
  close(t.er, 0.017, 1e-12);
  close(t.regulation, phasorRegulation(t.er, t.ex, 0.8, 1, false), 1e-12);
  close(t.best.load, Math.sqrt(80 / 85), 1e-12);
});

test('regulation follows the phasor sum for lagging, leading and part loads', () => {
  for (const [pf, x, leading] of [[0.8, 1, false], [0.8, 1, true], [1, 1, false], [0.6, 0.5, false], [0.9, 1.25, true], [0.01, 1, false]]) {
    const t = machines.analyseTransformer({ ...T25, pf, load: x, leading });
    close(t.regulation, phasorRegulation(t.er, t.ex, pf, x, leading), 1e-12);
  }
  const leading = machines.analyseTransformer({ ...T25, leading: true });
  assert.ok(leading.regulation < 0, 'a leading load of this transformer raises the voltage');
  const o = out('transformer-oc-sc-test', { ...TOOL_T25, pfType: 'lead' });
  assert.ok(o.rows[1].value < 0 && /rises/.test(o.rows[1].hint));
});

test('the same transformer tested on the other windings gives the same equivalent circuit', () => {
  const base = machines.analyseTransformer(T25);
  const other = machines.analyseTransformer({ ...T25, ocSide: 'hv', v0: 2200, i0: 0.3, scSide: 'lv', vsc: 9, isc: 113.6 });
  for (const k of ['re', 'xe', 'ze', 'r0', 'x0']) {
    rel(other[k].hv, base[k].hv, 1e-9);
    rel(other[k].lv, base[k].lv, 1e-9);
  }
  rel(other.efficiency, base.efficiency, 1e-9);
  rel(other.regulation, base.regulation, 1e-9);
  close(base.re.lv, base.re.hv * 0.01, 1e-12);
  close(base.r0.hv, base.r0.lv * 100, 1e-9);
});

test('test readings taken away from the rated voltage or current are scaled to rated values', () => {
  const t = machines.analyseTransformer({ ...T25, v0: 110, w0: 30, i0: 1.5, isc: 5.68, vsc: 45, wsc: 87.5 });
  close(t.ironLoss, 120, 1e-9);
  close(t.cuLoss, 87.5 * (25000 / 2200 / 5.68) ** 2, 1e-9);
  close(t.re.hv, 87.5 / 5.68 ** 2, 1e-12);
});

test('maximum efficiency occurs where copper loss equals iron loss, and no other load does better', () => {
  const t = machines.analyseTransformer(T25);
  close(t.best.load ** 2 * t.cuLoss, t.ironLoss, 1e-9);
  close(t.best.kva, t.best.load * 25, 1e-12);
  for (const x of [0.2, 0.4, 0.5, 0.58, 0.59, 0.7, 1, 1.5]) assert.ok(machines.efficiency(x, 25, 0.8, t.ironLoss, t.cuLoss) <= t.best.efficiency + 1e-12);
  close(t.best.efficiency, (t.best.load * 20000) / (t.best.load * 20000 + 2 * t.ironLoss), 1e-12);
});

test('transformer tests report clear errors and warnings', () => {
  fails('transformer-oc-sc-test', { ...TOOL_T25, v1: '200', v2: '2200' }, /HV voltage must not be lower/);
  fails('transformer-oc-sc-test', { ...TOOL_T25, w0: '700' }, /W0 cannot exceed/);
  fails('transformer-oc-sc-test', { ...TOOL_T25, w0: '660' }, /no magnetising current/);
  fails('transformer-oc-sc-test', { ...TOOL_T25, wsc: '1100' }, /Wsc cannot exceed/);
  fails('transformer-oc-sc-test', { ...TOOL_T25, wsc: '0' }, /greater than 0/);
  fails('transformer-oc-sc-test', { ...TOOL_T25, load: '2' }, /at most 1.5/);
  fails('transformer-oc-sc-test', { ...TOOL_T25, pf: '0' }, /at least 0.01/);
  assert.equal(out('transformer-oc-sc-test', TOOL_T25).note, undefined);
  assert.match(out('transformer-oc-sc-test', { ...TOOL_T25, scSide: 'lv' }).note, /above 100%/);
  assert.match(out('transformer-oc-sc-test', { ...TOOL_T25, w0: '600', i0: '9' }).note, /peaks above full load/);
  const purelyResistive = machines.shortCircuitTest({ vsc: 10, isc: 5, wsc: 50 });
  assert.equal(purelyResistive.xe, 0);
});

test('the parameter table lists both sides and keeps four significant figures', () => {
  const { table } = out('transformer-oc-sc-test', TOOL_T25);
  assert.deepEqual(table.rows.map((r) => r[0].split(',')[0]), ['R0', 'X0', 'Re', 'Ze', 'Xe']);
  assert.deepEqual(table.rows[2], ['Re, equivalent resistance', 2.712, 0.02712]);
});

// ---------- Two-wattmeter method ----------

test('5000 W and 2000 W give 7000 W, 5196 var and power factor 0.803 lagging', () => {
  const m = systems.twoWattmeter(5000, 2000);
  close(m.p, 7000, 1e-9);
  close(m.q, 3000 * Math.sqrt(3), 1e-9);
  close(m.s, 8717.8, 0.05);
  close(m.pf, 0.803, 5e-4);
  close(m.phi, 36.59, 0.005);
  const star = systems.equivalentStar(m, 415);
  close(star.i, 12.13, 0.005);
  close(star.r, m.p / (3 * star.i ** 2), 1e-9);
  close(star.x, m.q / (3 * star.i ** 2), 1e-9);
  close(star.i ** 2 * 3 * Math.hypot(star.r, star.x), m.s, 1e-6);
  assert.equal(val('two-wattmeter-3-phase', {}, 'Total power P'), 7000);
  assert.equal(val('two-wattmeter-3-phase', {}, 'Power factor'), 0.803);
  assert.equal(row('two-wattmeter-3-phase', {}, 'Power factor').hint, 'lagging');
  assert.equal(val('two-wattmeter-3-phase', {}, 'Line current I'), 12.1282);
});

test('well-known readings: 1000 W and 500 W is 0.866 lagging, equal readings unity, zero reading 0.5', () => {
  close(systems.twoWattmeter(1000, 500).pf, Math.sqrt(3) / 2, 1e-12);
  close(systems.twoWattmeter(1000, 500).phi, 30, 1e-9);
  const equal = out('two-wattmeter-3-phase', { w1: '3000', w2: '3000' });
  assert.equal(equal.rows.find((r) => r.label === 'Power factor').value, 1);
  assert.match(equal.note, /power factor is 1/);
  const half = out('two-wattmeter-3-phase', { w1: '2000', w2: '0' });
  assert.equal(half.rows.find((r) => r.label === 'Power factor').value, 0.5);
  assert.equal(half.rows.find((r) => r.label === 'Load angle φ').value, 60);
  assert.match(half.note, /reads zero/);
  const low = out('two-wattmeter-3-phase', { w1: '3000', w2: '-1000' });
  close(low.rows.find((r) => r.label === 'Power factor').value, 0.2774, 1e-4);
  assert.match(low.note, /below 0.5/);
  assert.equal(out('two-wattmeter-3-phase', {}).note, undefined);
});

test('a bigger W2 means a leading load with a capacitive reactance', () => {
  const lead = out('two-wattmeter-3-phase', { w1: '2000', w2: '5000' });
  const byLabel = (l) => lead.rows.find((r) => r.label === l);
  assert.equal(byLabel('Power factor').hint, 'leading');
  assert.ok(byLabel('Reactive power Q').value < 0);
  assert.equal(byLabel('Reactance per phase X').hint, 'capacitive');
  close(byLabel('Power factor').value, 0.803, 5e-4);
});

test('finding the readings from power and power factor reproduces the same load', () => {
  for (const [p, pf, leading] of [[7000, 0.8, false], [7000, 0.8, true], [12000, 0.95, false], [500, 0.3, false], [500, 0.01, true], [9000, 1, false]]) {
    const [w1, w2] = systems.wattmeterReadings(p, pf, leading);
    close(w1 + w2, p, 1e-9 * p);
    const m = systems.twoWattmeter(w1, w2);
    close(m.pf, pf, 1e-9);
    assert.equal(m.q < 0, leading && pf < 1);
  }
  const [a, b] = systems.wattmeterReadings(7000, 0.5, false);
  assert.equal(b, 0);
  close(a, 7000, 1e-9);
  const [c, d] = systems.wattmeterReadings(1000, 0.2, false);
  assert.ok(d < 0 && c > 1000);
  const [x, y] = systems.wattmeterReadings(7000, 0.8, true);
  assert.ok(x < y, 'the larger reading moves to W2 for a leading load');
});

test('the readings mode of the tool lists W1 and W2 first, with the same totals', () => {
  const o = out('two-wattmeter-3-phase', { mode: 'find', pTotal: '7000', pf: '0.8', load: 'lag' });
  assert.deepEqual(o.rows.slice(0, 3).map((r) => r.label), ['Reading W1', 'Reading W2', 'Total power P']);
  close(o.rows[0].value + o.rows[1].value, 7000, 0.002);
  assert.equal(o.rows.find((r) => r.label === 'Power factor').value, 0.8);
  assert.match(out('two-wattmeter-3-phase', { mode: 'find', pf: '0.5' }).note, /reads zero/);
  assert.match(out('two-wattmeter-3-phase', { mode: 'find', pf: '0.3' }).note, /below 0.5/);
  assert.match(out('two-wattmeter-3-phase', { mode: 'find', pf: '1' }).note, /power factor is 1/);
});

test('line voltage is optional and two-wattmeter errors are clear', () => {
  const o = out('two-wattmeter-3-phase', { vl: '' });
  assert.ok(!o.rows.some((r) => /Line current|per phase/.test(r.label)));
  fails('two-wattmeter-3-phase', { w1: '0', w2: '0' }, /Both readings are zero/);
  fails('two-wattmeter-3-phase', { w1: '1000', w2: '-3000' }, /negative/);
  fails('two-wattmeter-3-phase', { vl: '0' }, /greater than 0/);
  fails('two-wattmeter-3-phase', { mode: 'find', pf: '1.5' }, /at most 1/);
  userError(() => systems.twoWattmeter(0, 0), /Both readings are zero/);
});

// ---------- MCB rating and wire size ----------

const MCB = (v = {}) => ({ load: '2000', ph: '1', v: '230', pf: '0.9', kind: 'mot', fac: '1.25', len: '20', drop: '3', meth: 'b1', mat: 'cu', der: '1', ...v });
const CIRCUIT = { load: 2000, three: false, v: 230, pf: 0.9, fac: 1.25, len: 20, dropLimit: 3, meth: 'b1', mat: 'cu', der: 1 };

test('a 2 kW single-phase AC circuit gets a 16 A C-curve MCB, with the wire from the IEC table', () => {
  const c = wiring.selectCircuit(CIRCUIT);
  close(c.ib, 2000 / (230 * 0.9), 1e-12);
  assert.equal(c.rating, 16);
  assert.equal(c.byCurrent.size, 1.5);
  close(c.byCurrent.iz, 17.5, 1e-12);
  close(c.chosen.drop, (100 * 2 * 0.0206 * 20 * c.ib) / (1.5 * 230), 1e-12);
  const hot = out('mcb-and-wire-selector', {});
  assert.equal(hot.rows[0].value, '16 A C-curve MCB with 2.5 mm² copper');
  assert.equal(hot.rows.find((r) => r.label === 'MCB characteristic').value, 'C curve');
  assert.equal(hot.rows.find((r) => r.label === 'Design current Ib').value, 9.66);
  close(hot.rows.find((r) => r.label === 'Wire current capacity Iz').value, 20.9, 0.05);
  assert.equal(hot.table.rows.length, 10);
  assert.deepEqual(hot.table.rows.slice(0, 2).map((r) => r[3]), ['Capacity below MCB', 'Recommended']);
});

test('a 15 kW three-phase load at 415 V: 32 A MCB and 6 mm² once three loaded conductors are derated', () => {
  const c = wiring.selectCircuit({ load: 15000, three: true, v: 415, pf: 0.85, fac: 1.25, len: 30, dropLimit: 3, meth: 'b1', mat: 'cu', der: 1 });
  close(c.ib, 24.55, 0.005);
  assert.equal(c.rating, 32);
  assert.equal(c.chosen.size, 6);
  close(c.chosen.iz, 41 * 0.88, 1e-9);
  close(c.chosen.drop, 1.0554, 5e-4);
  assert.equal(c.table.find((r) => r.size === 4).verdict, 'Capacity below MCB');
  assert.equal(val('mcb-and-wire-selector', MCB({ load: '15000', ph: '3', v: '415', pf: '0.85', len: '30' }), 'Recommended circuit'), '32 A C-curve MCB with 6 mm² copper');
});

test('a long run is upsized for voltage drop and the tool says so', () => {
  const o = out('mcb-and-wire-selector', MCB({ load: '3000', pf: '1', len: '60' }));
  assert.equal(o.rows[0].value, '20 A C-curve MCB with 6 mm² copper');
  assert.equal(o.rows.find((r) => r.label === 'Smallest wire for the current').value, '2.5 mm²');
  assert.match(o.note, /increased from 2.5 to 6 mm²/);
  assert.ok(o.rows.find((r) => r.label === 'Voltage drop').value <= 3);
});

test('the curve follows the type of load and the installation method changes the capacity', () => {
  assert.equal(val('mcb-and-wire-selector', MCB({ kind: 'res' }), 'MCB characteristic'), 'B curve');
  assert.equal(val('mcb-and-wire-selector', MCB({ kind: 'inr' }), 'MCB characteristic'), 'D curve');
  const cap = (meth) => wiring.selectCircuit({ ...CIRCUIT, meth }).table[0].iz;
  assert.deepEqual([cap('a1'), cap('b1'), cap('c')], [14.5, 17.5, 19.5]);
  assert.equal(wiring.selectCircuit({ ...CIRCUIT, meth: 'a1' }).byCurrent.size, 2.5);
  assert.equal(wiring.selectCircuit({ ...CIRCUIT, meth: 'c' }).byCurrent.size, 1.5);
});

test('aluminium starts at 16 mm² and carries 0.78 of the copper capacity', () => {
  const c = wiring.selectCircuit({ load: 30000, three: true, v: 415, pf: 0.9, fac: 1.25, len: 20, dropLimit: 3, meth: 'b1', mat: 'al', der: 1 });
  assert.equal(c.rating, 63);
  assert.deepEqual(c.table.map((r) => r.size), [16, 25, 35, 50, 70]);
  close(c.table[1].iz, 101 * 0.78 * 0.88, 1e-9);
  assert.equal(c.chosen.size, 25);
  assert.equal(out('mcb-and-wire-selector', MCB({ load: '30000', ph: '3', v: '415', pf: '0.9', len: '20', mat: 'al' })).table.rows.length, 5);
});

test('the chosen circuit always satisfies Ib ≤ In ≤ Iz with the drop in limit, using the smallest such size', () => {
  let checked = 0;
  for (const load of [500, 2000, 5000, 9000, 20000]) {
    for (const three of [false, true]) {
      for (const [meth, mat, der, len] of [['a1', 'cu', 1, 10], ['b1', 'cu', 0.87, 50], ['c', 'al', 0.7, 150], ['b1', 'cu', 0.5, 300]]) {
        let c;
        try {
          c = wiring.selectCircuit({ ...CIRCUIT, load, three, v: three ? 415 : 230, meth, mat, der, len });
        } catch (e) {
          assert.ok(e instanceof UserError);
          continue;
        }
        checked++;
        assert.ok(c.ib <= c.rating && c.rating >= c.ib * 1.25 - 1e-9 && c.rating <= c.chosen.iz);
        assert.ok(c.chosen.drop <= 3);
        assert.ok(wiring.MCB_RATINGS.includes(c.rating));
        assert.ok(c.table.filter((r) => r.verdict === 'Recommended').length === 1);
        const smaller = c.table.filter((r) => r.size < c.chosen.size);
        assert.ok(smaller.every((r) => r.iz < c.rating || r.drop > 3), 'a smaller size would also have passed');
        assert.ok(c.rating === wiring.MCB_RATINGS.find((a) => a >= c.ib * 1.25 - 1e-9));
      }
    }
  }
  assert.ok(checked > 20);
});

test('circuits that cannot be built return a helpful message', () => {
  fails('mcb-and-wire-selector', MCB({ load: '100000', ph: '3', v: '415' }), /above the 100 A MCB range.*MCCB/);
  fails('mcb-and-wire-selector', MCB({ load: '30000', ph: '3', v: '415', der: '0.3' }), /carries only .* below the .* A MCB/);
  fails('mcb-and-wire-selector', MCB({ len: '5000' }), /above the 3% limit/);
  fails('mcb-and-wire-selector', MCB({ pf: '0.2' }), /at least 0.3/);
  fails('mcb-and-wire-selector', MCB({ fac: '0.9' }), /at least 1/);
  userError(() => wiring.selectCircuit({ ...CIRCUIT, load: 1e6 }), /MCCB/);
});

// ---------- Induction motor torque–slip curve and starting ----------

const MOTOR = { vph: 415 / Math.sqrt(3), f: 50, poles: 4, r1: 0.8, x1: 1.5, r2: 0.6, x2: 1.5 };
const MOTOR_ID = 'induction-motor-torque-slip-starting';

test('the 415 V four-pole example gives the published slip, torques and currents', () => {
  const m = machines.inductionMotor(MOTOR);
  close(m.ns, 1500, 1e-9);
  close(m.sm, 0.1932, 5e-5);
  close(m.tmax, 140.4, 0.05);
  close(m.torque(1), 60.0, 0.05);
  close(m.current(1), 72.4, 0.05);
  close(m.torque(0.04), 63.6, 0.05);
  close(m.torque(0.04) * m.ws * 0.96, 9588, 5);
  close(m.current(0.04), 14.9, 0.05);
  close(m.current(1) / m.current(0.04), 4.86, 0.005);
  assert.equal(out(MOTOR_ID, {}).rows[0].label, 'Maximum torque Tmax');
  assert.equal(val(MOTOR_ID, {}, 'Maximum torque Tmax'), 140.39);
  assert.equal(val(MOTOR_ID, {}, 'Slip at maximum torque sm'), 0.1932);
  assert.equal(val(MOTOR_ID, {}, 'Starting torque Tst'), 60.02);
  assert.equal(val(MOTOR_ID, {}, 'Full-load torque Tfl'), 63.59);
  assert.equal(val(MOTOR_ID, {}, 'Starting current Ist'), 72.37);
  assert.equal(val(MOTOR_ID, {}, 'Full-load current Ifl'), 14.9);
  assert.equal(val(MOTOR_ID, {}, 'Ist / Ifl'), 4.858);
  assert.equal(val(MOTOR_ID, {}, 'Synchronous speed Ns'), 1500);
});

test('the torque peaks at the slip and value of the formulas (checked by scanning the whole curve)', () => {
  for (const p of [MOTOR, { ...MOTOR, r2: 0.2 }, { ...MOTOR, r1: 0, r2: 1.2 }, { ...MOTOR, f: 60, poles: 6 }]) {
    const m = machines.inductionMotor(p);
    let peak = [0, 0];
    for (let i = 1; i <= 100000; i++) {
      const t = m.torque(i / 100000);
      if (t > peak[1]) peak = [i / 100000, t];
    }
    close(peak[0], m.sm, 2e-5);
    rel(peak[1], m.tmax, 1e-8);
    rel(m.torque(m.sm), m.tmax, 1e-12);
  }
});

test('synchronous speed is 120f/P and the torque is zero at synchronous speed', () => {
  assert.equal(val(MOTOR_ID, { poles: '6' }, 'Synchronous speed Ns'), 1000);
  assert.equal(val(MOTOR_ID, { f: '60' }, 'Synchronous speed Ns'), 1800);
  assert.equal(machines.inductionMotor(MOTOR).torque(0), 0);
  assert.equal(machines.inductionMotor(MOTOR).current(0), 0);
});

test('extra rotor resistance of Rext raises the starting torque to the maximum', () => {
  const m = machines.inductionMotor(MOTOR);
  close(m.rext, Math.hypot(0.8, 3) - 0.6, 1e-12);
  const boosted = machines.inductionMotor({ ...MOTOR, r2: MOTOR.r2 + m.rext });
  rel(boosted.torque(1), m.tmax, 1e-12);
  rel(boosted.tmax, m.tmax, 1e-12);
  close(boosted.sm, 1, 1e-12);
  assert.equal(machines.inductionMotor({ ...MOTOR, r2: 5 }).rext, 0);
  close(val(MOTOR_ID, {}, 'Rotor resistance for maximum starting torque'), 2.5048, 1e-4);
});

test('a delta motor on the same line voltage gives three times the torque and line current of a star motor', () => {
  const star = machines.inductionMotor(MOTOR);
  const delta = machines.inductionMotor({ ...MOTOR, vph: 415 });
  rel(delta.torque(1), 3 * star.torque(1), 1e-12);
  rel(delta.tmax, 3 * star.tmax, 1e-12);
  rel(machines.startingDuty(delta, { delta: true, tap: 0.65 }).dol.current, 3 * machines.startingDuty(star, { delta: false, tap: 0.65 }).dol.current, 1e-12);
  rel(val(MOTOR_ID, { connection: 'delta' }, 'Starting torque Tst'), 3 * val(MOTOR_ID, {}, 'Starting torque Tst'), 1e-3);
  rel(val(MOTOR_ID, { connection: 'delta' }, 'Full-load current Ifl'), 3 * val(MOTOR_ID, {}, 'Full-load current Ifl'), 1e-3);
});

test('star–delta starting gives one third and an autotransformer with tap k gives k² of the direct-on-line duty', () => {
  const delta = machines.inductionMotor({ ...MOTOR, vph: 415 });
  const d = machines.startingDuty(delta, { delta: true, tap: 0.65 });
  rel(d.starDelta.current, d.dol.current / 3, 1e-12);
  rel(d.starDelta.torque, d.dol.torque / 3, 1e-12);
  rel(d.auto.current, 0.65 ** 2 * d.dol.current, 1e-12);
  rel(d.auto.torque, 0.65 ** 2 * d.dol.torque, 1e-12);
  const inStar = machines.inductionMotor({ ...MOTOR, vph: 415 / Math.sqrt(3) });
  rel(d.starDelta.torque, inStar.torque(1), 1e-12);
  rel(d.starDelta.current, inStar.current(1), 1e-12);
  const reduced = machines.inductionMotor({ ...MOTOR, vph: 415 * 0.65 });
  rel(d.auto.torque, reduced.torque(1), 1e-12);
  rel(d.auto.current, 0.65 * Math.sqrt(3) * reduced.current(1), 1e-12);
  assert.equal(machines.startingDuty(machines.inductionMotor(MOTOR), { delta: false, tap: 0.5 }).starDelta, null);
  assert.equal(val(MOTOR_ID, {}, 'Star–delta start'), 'Not available');
  close(val(MOTOR_ID, { connection: 'delta' }, 'Star–delta start: line current'), 72.37, 0.01);
  close(val(MOTOR_ID, { connection: 'delta' }, 'Star–delta start: torque'), 60.02, 0.01);
  close(val(MOTOR_ID, { tap: '0.5' }, 'Autotransformer start (tap 0.5): torque'), 0.25 * 60.02, 0.01);
  close(val(MOTOR_ID, {}, 'Autotransformer start (tap 0.65): line current'), 0.4225 * 72.37, 0.01);
});

test('the torque–slip table runs from standstill to synchronous speed and marks the key points', () => {
  const { table } = out(MOTOR_ID, {});
  const slips = table.rows.map((r) => r[0]);
  assert.deepEqual([...slips].sort((a, b) => b - a), slips);
  assert.equal(slips[0], 1);
  assert.equal(slips.at(-1), 0);
  assert.deepEqual(table.rows.filter((r) => r[4]).map((r) => r[4]), ['Starting', 'Maximum torque', 'Full load', 'Synchronous speed']);
  for (const [s, speed] of table.rows) close(speed, 1500 * (1 - s), 0.15);
  const peak = table.rows.reduce((a, r) => (r[2] > a[2] ? r : a));
  assert.equal(peak[4], 'Maximum torque');
  assert.equal(peak[2], 140.39);
  assert.equal(table.rows.find((r) => r[4] === 'Full load')[2], val(MOTOR_ID, {}, 'Full-load torque Tfl'));
  assert.equal(table.rows.find((r) => r[4] === 'Starting')[3], val(MOTOR_ID, {}, 'Starting current Ist'));
  assert.ok(table.rows.length <= 16);
});

test('the motor tool reports odd poles, an unstable full-load slip and a maximum torque beyond standstill', () => {
  fails(MOTOR_ID, { poles: '5' }, /must be even/);
  fails(MOTOR_ID, { poles: '1' }, /at least 2/);
  fails(MOTOR_ID, { r2: '0' }, /greater than 0/);
  fails(MOTOR_ID, { x1: '0' }, /greater than 0/);
  fails(MOTOR_ID, { sfl: '12' }, /at most 10/);
  fails(MOTOR_ID, { tap: '0.95' }, /at most 0.9/);
  assert.equal(out(MOTOR_ID, {}).note, undefined);
  assert.match(out(MOTOR_ID, { r2: '0.1' }).note, /unstable side/);
  const high = out(MOTOR_ID, { r2: '5' });
  assert.match(high.note, /1 or more/);
  assert.ok(!high.table.rows.some((r) => r[4] === 'Maximum torque'));
  assert.equal(high.rows.find((r) => r.label === 'Rotor resistance for maximum starting torque').value, 0);
  assert.ok(high.table.rows.length >= 12);
});

// ---------- Per-unit system and fault calculations ----------

const PU_ID = 'per-unit-fault-level';

test('base conversion follows Xnew = Xold·(Snew/Sold)·(Vold/Vnew)², keeping the ohmic value', () => {
  close(systems.rebase(8, 10, 11, 100, 11), 80, 1e-12);
  close(systems.rebase(10, 25, 11, 50, 11.5), 20 * (11 / 11.5) ** 2, 1e-12);
  for (const [x, sOld, vOld, sNew, vNew] of [[8, 10, 11, 100, 11], [10, 25, 11, 50, 11.5], [12.5, 60, 33, 15, 34.5], [100, 1, 0.415, 1000, 0.4]]) {
    const xNew = systems.rebase(x, sOld, vOld, sNew, vNew);
    close((xNew / 100) * systems.baseOhms(vNew, sNew), (x / 100) * systems.baseOhms(vOld, sOld), 1e-9 * x);
    close(systems.rebase(xNew, sNew, vNew, sOld, vOld), x, 1e-9 * x);
  }
  close(systems.baseOhms(11, 100), 1.21, 1e-12);
  close(systems.baseKa(100, 11), 5.2486, 5e-5);
  const o = out(PU_ID, { mode: 'rebase' });
  assert.deepEqual(o.rows.slice(0, 5).map((r) => r.value), [80, 0.8, 0.968, 1.21, 5.2486]);
  assert.equal(o.rows[0].label, 'Reactance on the new base');
  close(val(PU_ID, { mode: 'rebase', xOld: '10', sOld: '25', sNew: '50', vNew: '11.5' }, 'Reactance on the new base'), 18.3, 0.01);
  fails(PU_ID, { mode: 'rebase', sOld: '0' }, /greater than 0/);
});

const NETWORK = { parallel: 'G1, 50, 15\nG2, 50, 15', series: 'Transformer, 100, 10\nLine, 100, 5' };

test('the default network has 0.30 pu to the fault: 333.3 MVA and 17.50 kA at 11 kV', () => {
  const f = systems.busFault({ parallel: systems.parseElements(NETWORK.parallel, 'P'), series: systems.parseElements(NETWORK.series, 'S'), sBase: 100, vBus: 11 });
  close(f.sources[0].pu, 0.3, 1e-12);
  close(f.xSources, 0.15, 1e-12);
  close(f.xTotal, 0.3, 1e-12);
  close(f.mva, 333.333, 5e-4);
  close(f.ka, 17.4955, 5e-5);
  close(f.pu, 10 / 3, 1e-12);
  const o = out(PU_ID, {});
  assert.equal(o.rows[0].label, 'Fault level');
  assert.equal(o.rows[0].value, 333.333);
  assert.equal(val(PU_ID, {}, 'Fault current, three-phase'), 17.4955);
  assert.equal(val(PU_ID, {}, 'Total reactance to the fault'), 0.3);
  assert.equal(o.table.rows.length, 5);
  assert.deepEqual(o.table.rows[0], ['G1', 'Source, in parallel', 50, 15, 0.3]);
  assert.deepEqual(o.table.rows.at(-1), ['Total at the fault', '—', '—', '—', 0.3]);
});

test('the fault level is the same on any MVA base and matches a calculation in ohms', () => {
  const elements = { parallel: systems.parseElements('G1, 50, 15\nG2, 75, 20', 'P'), series: systems.parseElements('T, 120, 9\nL, 30, 4', 'S'), vBus: 33 };
  const ohms = (e) => (e.x / 100) * (33 * 33) / e.mva;
  const zTotal = 1 / elements.parallel.reduce((s, e) => s + 1 / ohms(e), 0) + elements.series.reduce((s, e) => s + ohms(e), 0);
  for (const sBase of [1, 10, 50, 100, 1000]) {
    const f = systems.busFault({ ...elements, sBase });
    rel(f.ka, 33 / (Math.sqrt(3) * zTotal), 1e-12);
    rel(f.mva, (Math.sqrt(3) * 33 * 33) / (Math.sqrt(3) * zTotal), 1e-12);
  }
});

test('equal sources in parallel divide the reactance, and the series list can be empty', () => {
  const f = systems.busFault({ parallel: systems.parseElements('A, 100, 20\nB, 100, 20\nC, 100, 20', 'P'), series: [], sBase: 100, vBus: 11 });
  close(f.xTotal, 0.2 / 3, 1e-12);
  close(f.mva, 1500, 1e-9);
  rel(val(PU_ID, { series: '' }, 'Fault level'), 100 / 0.15, 1e-6);
  rel(val(PU_ID, { parallel: 'Grid, 500, 10', series: '' }, 'Fault level'), 5000, 1e-9);
});

test('element lines accept optional names, commas, semicolons, tabs and a percent sign', () => {
  assert.deepEqual(systems.parseElements('G1, 50, 15\n 60; 12 %\n\nNorth grid, feeder\t100\t7.5', 'Sources'), [
    { name: 'G1', mva: 50, x: 15 },
    { name: 'Element 2', mva: 60, x: 12 },
    { name: 'North grid, feeder', mva: 100, x: 7.5 },
  ]);
  assert.equal(systems.parseElements('x'.repeat(100) + ', 1, 1', 'S')[0].name.length, 30);
  userError(() => systems.parseElements('', 'Sources'), /Sources: enter at least one line/);
  userError(() => systems.parseElements('G1, 50', 'Sources'), /Sources, line 1: use "name, MVA, %X"/);
  userError(() => systems.parseElements('G1, 50, 15\nG2, 50, x', 'Sources'), /line 2/);
  userError(() => systems.parseElements('G1, 0, 15', 'Sources'), /MVA rating must be greater than 0/);
  userError(() => systems.parseElements('G1, 50, -5', 'Sources'), /cannot be negative/);
  userError(() => systems.parseElements('1, 1, 1\n'.repeat(51), 'Sources'), /at most 50 lines/);
  userError(() => systems.busFault({ parallel: systems.parseElements('G1, 50, 0', 'P'), series: [], sBase: 100, vBus: 11 }), /0% reactance/);
});

test('the bus fault tool explains bad network lines', () => {
  fails(PU_ID, { parallel: '' }, /Sources in parallel: enter at least one line/);
  fails(PU_ID, { parallel: 'G1, 50' }, /Sources in parallel, line 1/);
  fails(PU_ID, { series: 'Line, abc, 5' }, /Series elements, line 1/);
  fails(PU_ID, { sBase: '0' }, /greater than 0/);
  fails(PU_ID, { vBus: '-11' }, /greater than 0/);
  rel(val(PU_ID, { parallel: 'G1, 50, 15%\nG2, 50, 15 %' }, 'Fault level'), 333.333, 1e-5);
});

const Z = { z1: 0.3, z2: 0.3, z0: 0.1, zf: 0 };
const A = cpolar(1, (2 * Math.PI) / 3);
const A2 = cmul(A, A);
const jz = (z) => C(0, z);
const zeroish = (c, label) => assert.ok(cabs(c) < 1e-12, `${label}: ${cabs(c)} is not 0`);

test('sequence faults at Z1 = Z2 = 0.3 and Z0 = 0.1 pu give 3.333, 4.286, 2.887 and 6.0 pu', () => {
  close(systems.sequenceFault('lll', Z).current, 1 / 0.3, 1e-12);
  close(systems.sequenceFault('slg', Z).current, 3 / 0.7, 1e-12);
  close(systems.sequenceFault('ll', Z).current, Math.sqrt(3) / 0.6, 1e-12);
  close(systems.sequenceFault('dlg', Z).current, 6, 1e-12);
  const slg = out(PU_ID, { mode: 'seq' });
  assert.equal(slg.rows[0].label, 'Fault current');
  assert.equal(slg.rows[0].value, 22.4942);
  assert.equal(val(PU_ID, { mode: 'seq' }, 'Fault current, per unit'), 4.2857);
  assert.equal(val(PU_ID, { mode: 'seq', faultType: 'dlg' }, 'Fault current, per unit'), 6);
  assert.equal(val(PU_ID, { mode: 'seq', faultType: 'lll' }, 'Fault current, per unit'), 3.3333);
  assert.equal(val(PU_ID, { mode: 'seq', faultType: 'll' }, 'Fault current, per unit'), 2.8868);
  close(val(PU_ID, { mode: 'seq', zf: '0.1' }, 'Fault current, per unit'), 3 / (0.7 + 0.3), 1e-4);
});

test('every fault type meets its phase-domain boundary conditions (independent check of the sequence formulas)', () => {
  const voltages = (r, z) => {
    const v1 = csub(C(1), cmul(jz(z.z1), r.c1));
    const v2 = cmul(C(-1), cmul(jz(z.z2), r.c2));
    const v0 = cmul(C(-1), cmul(jz(z.z0), r.c0));
    return { a: cadd(cadd(v0, v1), v2), b: cadd(cadd(v0, cmul(A2, v1)), cmul(A, v2)), c: cadd(cadd(v0, cmul(A, v1)), cmul(A2, v2)) };
  };
  for (const zf of [0, 0.05, 0.4]) {
    const z = { z1: 0.3, z2: 0.25, z0: 0.1, zf };
    const drop = (current) => cmul(jz(zf), current);
    const lll = systems.sequenceFault('lll', z);
    const vLll = voltages(lll, z);
    zeroish(csub(vLll.a, drop(lll.a)), 'LLL a');
    zeroish(csub(vLll.b, drop(lll.b)), 'LLL b');
    zeroish(csub(vLll.c, drop(lll.c)), 'LLL c');
    close(cabs(lll.a), cabs(lll.b), 1e-12);
    const slg = systems.sequenceFault('slg', z);
    zeroish(slg.b, 'LG b');
    zeroish(slg.c, 'LG c');
    zeroish(csub(voltages(slg, z).a, drop(slg.a)), 'LG voltage');
    close(slg.current, cabs(slg.a), 1e-12);
    const ll = systems.sequenceFault('ll', z);
    zeroish(ll.a, 'LL a');
    zeroish(cadd(ll.b, ll.c), 'LL b + c');
    zeroish(csub(csub(voltages(ll, z).b, voltages(ll, z).c), drop(ll.b)), 'LL voltage');
    close(ll.current, cabs(ll.b), 1e-12);
    const dlg = systems.sequenceFault('dlg', z);
    const vDlg = voltages(dlg, z);
    zeroish(dlg.a, 'LLG a');
    zeroish(csub(vDlg.b, vDlg.c), 'LLG Vb − Vc');
    zeroish(csub(vDlg.b, drop(cadd(dlg.b, dlg.c))), 'LLG Vb');
    close(dlg.current, cabs(cadd(dlg.b, dlg.c)), 1e-12);
  }
});

test('the sequence tool lists sequence and phase currents, and rejects impossible reactances', () => {
  const dlg = out(PU_ID, { mode: 'seq', faultType: 'dlg' });
  assert.deepEqual(dlg.rows.slice(2, 5).map((r) => r.value), [2.6667, 0.6667, 2]);
  assert.deepEqual(dlg.table.rows.map((r) => r[0]), ['a', 'b', 'c']);
  assert.deepEqual(dlg.table.rows[0], ['a', 0, 0, '—']);
  assert.equal(dlg.table.rows[1][1], dlg.table.rows[2][1]);
  const slg = out(PU_ID, { mode: 'seq' });
  assert.deepEqual(slg.table.rows.map((r) => r[1]), [4.2857, 0, 0]);
  assert.equal(slg.table.rows[0][2], 22.4942);
  assert.equal(slg.table.rows[0][3], -90);
  fails(PU_ID, { mode: 'seq', z1: '0' }, /greater than 0/);
  fails(PU_ID, { mode: 'seq', z2: '0' }, /greater than 0/);
  fails(PU_ID, { mode: 'seq', zf: '-0.1' }, /at least 0/);
  assert.equal(val(PU_ID, { mode: 'seq', z0: '0', faultType: 'dlg' }, 'Fault current, per unit'), 10);
});

