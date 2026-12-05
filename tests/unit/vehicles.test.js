import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { parseTyre, speedAt, rpmAt } from '../../site/src/lib/vehicles-tyre.js';
import { settle } from '../../site/src/lib/vehicles-trip.js';

const tools = await loadTools({ cats: ['vehicles'], strict: true });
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

test('tyre parsing', () => {
  const t = parseTyre('205/55 R16');
  near(t.diameter, 631.9);
  near(t.sidewall, 112.75);
  near(t.revsPerKm, 1e6 / (Math.PI * 631.9));
  near(parseTyre('P215/65R15 95H').diameter, 381 + 279.5);
  near(parseTyre('195/80-15').diameter, 381 + 312);
  const f = parseTyre('31x10.50R15');
  near(f.diameter, 787.4);
  near(f.width, 266.7);
  for (const s of ['abc', '', '205/55', '999/55 R16', '205/55 R99']) assert.equal(parseTyre(s), null, s);
  near(rpmAt(speedAt(3000, 0.9, 4, 2000), 0.9, 4, 2000), 3000);
  near(speedAt(6000, 0.725, 4.07, Math.PI * 621.5), 238.2, 1e-3);
});

test('tyre comparison and speedometer', () => {
  const o = go('tyre-size-comparison', { a: '185/65 R15', b: '195/55 R16' });
  near(val(o, 'Diameter difference'), -0.1);
  near(val(o, 'Speedometer shows 100 km/h, actual'), 99.9);
  bad('tyre-size-comparison', { a: 'x', b: '195/55 R16' });
  const s = go('speedometer-error', { ind: '100', gps: '95' });
  near(val(s, 'Speedometer error'), 5.26);
  assert.equal(val(s, 'Reads'), 'High (over-reads)');
  const g = go('gear-speed-rpm');
  near(val(g, 'Top speed at 6000 rpm'), 238.2);
  bad('gear-speed-rpm', { gears: '3.5, abc' });
});

test('running costs', () => {
  const t = go('trip-fuel-cost', { km: '350', rt: '1', kmpl: '15', fp: '103', toll: '600', ppl: '4' });
  near(val(t, 'Fuel needed'), 46.7);
  assert.equal(val(t, 'Total trip cost'), 5407);
  assert.equal(val(t, 'Per person'), 1352);
  const m = go('fuel-mileage', { o1: '12000', o2: '12450', L: '30' });
  near(val(m, 'Mileage'), 15);
  near(val(m, 'US mpg'), 35.3);
  near(val(m, 'UK mpg'), 42.4);
  bad('fuel-mileage', { o1: '500', o2: '400' });
  const e = go('ev-charging-cost', { kwh: '30', from: '20', to: '80', tariff: '8', kw: '7.2', eff: '90', kmkwh: '7' });
  near(val(e, 'Energy from the grid'), 20);
  assert.equal(val(e, 'Charging cost'), 160);
  assert.equal(val(e, 'Charging time (approx.)'), '2 h 47 min');
  assert.equal(val(e, 'Range added'), 126);
  bad('ev-charging-cost', { from: '80', to: '20' });
  assert.equal(val(go('ev-range', { kwh: '30', soc: '90', wh: '140', adj: '0', res: '10' }), 'Range'), 171);
  const c = go('ev-vs-petrol-cng');
  assert.equal(val(c, 'Petrol per month'), 10300);
  assert.equal(val(c, 'EV per month'), 1714);
  assert.match(val(c, 'CNG break-even'), /^18\.6 months/);
  const k = go('cost-per-km', { kmm: '1000', kmpl: '20', fp: '100', ins: '0', svc: '0', tyres: '0', park: '0' });
  near(val(k, 'Cost per km'), 5);
  const own = go('ownership-cost', { price: '1000000', yrs: '5', resale: '50', kmy: '10000', kmpl: '20', fp: '100', ins: '0', svc: '0', int: '0' });
  assert.equal(val(own, 'Total cost of ownership'), 750000); // 5 lakh depreciation + 2.5 lakh fuel
});

test('vehicle math', () => {
  near(val(go('engine-displacement', { bore: '73', stroke: '74.5', cyl: '4' }), 'Displacement'), 1247.2);
  const swept = Math.PI / 4 * 86 ** 2 * 86 / 1000;
  const clear = 40 + Math.PI / 4 * 88 ** 2 / 1000 + Math.PI / 4 * 86 ** 2 * 0.2 / 1000 + 5;
  assert.equal(val(go('compression-ratio'), 'Compression ratio'), `${Math.round((swept + clear) / clear * 100) / 100} : 1`);
  bad('compression-ratio', { ch: '0', gth: '0', deck: '0', dish: '-10' });
  const s = go('stopping-distance', { v: '80', rt: '1.5', mu: '0.7', grade: '0' });
  near(val(s, 'Reaction distance'), 33.3);
  near(val(s, 'Braking distance'), 36);
  near(val(s, 'Total stopping distance'), 69.3);
  bad('stopping-distance', { mu: '0.1', grade: '-20' });
  const q = go('quarter-mile-hp', { kg: '1400', et: '14.5', trap: '155' });
  assert.equal(val(q, 'HP from ET'), 200);
  assert.equal(val(q, 'HP from trap speed'), 215);
  bad('quarter-mile-hp', { et: '', trap: '' });
  const a = go('acceleration-0-100', { v0: '0', v1: '100', su: 'kmh', t: '10' });
  near(val(a, 'Average acceleration'), 2.78);
  near(val(a, 'g-force'), 0.283);
  near(val(a, 'Distance covered'), 138.9);
});

test('trips', () => {
  const t = go('travel-time', { km: '550', v: '60', stops: '2', mins: '20', dep: '2024-02-28', t: '20:00' });
  assert.equal(val(t, 'Total time'), '9 h 50 min');
  assert.equal(val(t, 'Arrival'), '05:50 (+1 day)');
  assert.match(val(t, 'Arrival date'), /29 February 2024/);
  const a = go('average-speed');
  near(val(a, 'Average speed'), 64);
  bad('average-speed', { legs: '100, 0' });
  assert.equal(val(go('jet-lag-planner', { off: '5.5' }), 'Estimated recovery'), 6);
  assert.equal(val(go('jet-lag-planner', { off: '-6' }), 'Estimated recovery'), 4);
  assert.equal(val(go('jet-lag-planner', { off: '0' }), 'Estimated recovery'), 0);
});

test('settlement with weighted shares', () => {
  const r = settle([{ name: 'A', paid: 300, weight: 2 }, { name: 'B', paid: 0, weight: 1 }]);
  near(r.shares[0].share, 200);
  assert.deepEqual(r.transfers, [['B', 'A', 100]]);
});
