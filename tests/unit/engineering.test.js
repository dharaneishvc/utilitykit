import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { section } from '../../site/src/tools/engineering.js';

const tools = await loadTools({ cats: ['engineering'], strict: true });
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

test('nominal mix M20 for 1 m³ gives 8.064 bags, 0.42 m³ sand, 0.84 m³ aggregate', () => {
  const out = go('nominal-concrete-mix', { grade: 'M20', v: '1' });
  near(val(out, 'Cement'), 8.064);
  near(val(out, 'Sand'), 0.42);
  near(val(out, 'Coarse aggregate'), 0.84);
  assert.equal(out.table.rows.length, 4);
});

test('custom ratio, bricks and rebar', () => {
  near(val(go('cement-sand-aggregate', { ratio: '1:1.5:3', v: '1', waste: '0' }), 'Cement'), 8.064);
  bad('cement-sand-aggregate', { ratio: '1:x:3' });
  const b = go('brick-calculator', { l: '10', h: '3', t: '0.2', open: '0', waste: '0' });
  assert.equal(val(b, 'Bricks needed'), 3000);
  near(val(b, 'Bricks per m³'), 500);
  const r = go('rebar-weight', { dia: '12', l: '12', n: '10' });
  near(val(r, 'Weight per metre'), 144 / 162);
  near(val(r, 'Total weight'), 106.6666667);
});

test('stair, wallpaper and excavation geometry', () => {
  const s = go('stair-calculator', { rise: '3000', maxr: '175', tread: '275' });
  assert.equal(val(s, 'Risers'), 18);
  near(val(s, 'Riser height'), 3000 / 18);
  assert.equal(val(s, 'Comfort check (2R + T = 550–700 mm)'), 'OK');
  assert.equal(val(go('wallpaper-calculator'), 'Rolls needed'), 8);
  near(val(go('excavation-volume', { l: '10', w: '2', d: '1.5', s: '0' }), 'Excavation (bank) volume'), 30);
  near(val(go('excavation-volume', { l: '10', w: '2', d: '1.5', s: '1' }), 'Excavation (bank) volume'), 61.5);
});

test('beam deflection SS UDL 5 m, 10 kN/m, 200 GPa, 2235.4 cm⁴ ≈ 18.20 mm', () => {
  const out = go('beam-deflection');
  near(val(out, 'Maximum deflection'), 18.2028, 1e-4);
  near(val(out, 'Maximum bending moment'), 31.25);
  near(val(go('beam-deflection', { kind: 'cant-point', L: '2', P: '1', E: '200', I: '100' }), 'Maximum deflection'), (1000 * 8) / (3 * 200e9 * 1e-6) * 1000);
});

test('section properties of standard shapes', () => {
  const r = section('rect', 100, 200, 0, 0);
  near(r.Ix, (100 * 200 ** 3) / 12);
  near(r.Zpx, (100 * 200 ** 2) / 4);
  const c = section('tube', 100, 0, 50, 0);
  near(c.Ix, (Math.PI * 100 ** 4) / 64);
  const i = section('ibeam', 100, 200, 10, 6);
  near(i.A, 2 * 100 * 10 + 180 * 6);
  near(i.Ix, (100 * 200 ** 3 - 94 * 180 ** 3) / 12);
  near(val(go('section-modulus', { shape: 'rect', b: '100', h: '200', M: '10' }), 'Shape factor Zp/Z'), 1.5);
  bad('section-properties', { shape: 'hrect', b: '100', h: '200', t: '60' });
});

test('pipe head loss: 10 L/s, DN100, 100 m steel', () => {
  const out = go('pipe-head-loss', { Q: '10', D: '100', L: '100', eps: '0.045', nu: '1.004', C: '130' });
  near(val(out, 'Friction factor f'), 0.0196, 0.01);
  near(val(out, 'Friction loss'), 1.62, 0.01);
  near(val(out, 'Hazen–Williams friction loss'), 1.90, 0.01);
});

test('pipe flow capacity is consistent with head loss', () => {
  const hw = go('pipe-flow-capacity', { method: 'hw', D: '100', S: '1', C: '130' });
  const q = val(hw, 'Flow rate');
  near(val(go('pipe-head-loss', { Q: String(q), D: '100', L: '100', C: '130' }), 'Hazen–Williams friction loss'), 1, 1e-3);
  const dw = go('pipe-flow-capacity', { method: 'dw', D: '100', S: '1.62', eps: '0.045' });
  near(val(dw, 'Flow rate'), 10, 0.02);
});

test('pump power 36 m³/h at 30 m head', () => {
  near(val(go('pump-power', { Q: '36', H: '30' }), 'Hydraulic power'), 2.94199500);
});

test('machines: pulley, sprocket, torque, bolt, spring, thread', () => {
  near(val(go('pulley-belt'), 'Belt length'), 2 * 500 + (Math.PI * 350) / 2 + 150 ** 2 / 2000);
  near(val(go('pulley-belt'), 'Driven speed'), 576);
  assert.equal(val(go('sprocket-ratio'), 'Chain length'), 94);
  near(val(go('torque-power-rpm', { mode: 'P', T: '100', N: '1440' }), 'Power'), 15.0796447);
  near(val(go('torque-power-rpm', { mode: 'T', P: '15.0796447', N: '1440' }), 'Torque'), 100);
  const b = go('bolt-torque', { d: '12', p: '1.75', cls: '8.8', K: '0.2', pre: '75' });
  near(val(b, 'Tensile stress area'), 84.27, 1e-3);
  near(val(b, 'Tightening torque'), (0.2 * 84.2696 * 580 * 0.75 * 12) / 1000, 1e-4);
  near(val(go('spring-rate'), 'Spring rate'), 1.9825);
  near(val(go('thread-pitch', { mode: 'mm', v: '1.75', d: '12' }), 'Minor diameter (external) d₃'), 12 - 1.226869 * 1.75);
  near(val(go('thread-pitch', { mode: 'tpi', v: '20', d: '6.35' }), 'Pitch'), 1.27);
  near(val(go('gear-ratio', { teeth: '20:60\n15:45', rpm: '1440' }), 'Output speed'), 160);
  bad('gear-ratio', { teeth: '20-60' });
});

test('surveying: levelling check, shoelace area and chainage', () => {
  const lv = go('levelling-reduction');
  near(val(lv, 'Last reduced level'), 99.39);
  assert.equal(val(lv, 'Arithmetic check'), 'OK');
  assert.deepEqual(lv.table.rows[3], [4, 1.21, '', 2.36, 100.375, 99.165]);
  bad('levelling-reduction', { obs: 'IS 1.2' });
  const ch = go('chainage-table', { start: '0', end: '1250', step: '500' });
  assert.deepEqual(ch.table.rows.map((r) => r[1]), ['0+000', '0+500', '1+000', '1+250']);
});
