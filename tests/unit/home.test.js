import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { petHumanAge } from '../../site/src/lib/home-pets.js';

const tools = await loadTools({ cats: ['home'], strict: true });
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

test('rent vs buy', () => {
  // ₹10 lakh loan at 8.5% for 20 years → EMI ₹8,678.
  assert.equal(val(go('rent-vs-buy', { price: '1250000', down: '20', rate: '8.5', tenure: '20' }), 'Home loan EMI'), 8678);
  // With no growth, costs or rent, both paths end with the property price.
  const o = go('rent-vs-buy', { price: '1000000', down: '100', rate: '0', rent: '0', rentUp: '0', appr: '0', ret: '0', own: '0', fees: '0', yrs: '5' });
  assert.equal(val(o, 'Net worth if you buy'), 1000000);
  assert.equal(val(o, 'Net worth if you rent and invest'), 1000000);
  assert.equal(o.table.rows.length, 5);
});

test('affordability limited by FOIR or LTV', () => {
  const a = go('home-affordability', { inc: '100000', emis: '0', foir: '50', rate: '0', tenure: '20', dp: '1000000', ltv: '80' });
  assert.equal(val(a, 'Maximum loan'), 4000000);
  assert.equal(val(a, 'Limited by'), 'Down payment (LTV)');
  const b = go('home-affordability', { inc: '100000', emis: '0', foir: '50', rate: '0', tenure: '20', dp: '1000000', ltv: '100' });
  assert.equal(val(b, 'Affordable property price'), 13000000);
  bad('home-affordability', { inc: '50000', emis: '30000', foir: '50' });
});

test('property area and rates', () => {
  const c = go('carpet-builtup-area', { from: 'c', a: '1000', wall: '15', load: '25' });
  assert.equal(val(c, 'Built-up area'), 1150);
  assert.equal(val(c, 'Super built-up area'), 1438);
  assert.equal(val(go('carpet-builtup-area', { from: 's', a: '1437.5', wall: '15', load: '25' }), 'Carpet area'), 1000);
  const p = go('price-per-sqft', { price: '7500000', a: '1250', au: 'sqft' });
  assert.equal(val(p, 'Per sq ft'), 6000);
  assert.equal(val(p, 'Per sq yd (gaj)'), 54000);
  near(val(p, 'Per sq m'), 64583);
  const s = go('rent-split');
  assert.deepEqual(s.table.rows.map((r) => r[3]), [13636, 11673, 10691]);
  bad('rent-split', { list: 'abc' });
  const r = go('rent-increase', { rent: '20000', pct: '5', yrs: '5', newRent: '22000' });
  assert.equal(val(r, 'Rent in year 5'), 24310);
  assert.equal(val(r, 'Total rent over 5 years'), 1326152); // 240000 × (1.05⁵ − 1) ÷ 0.05 = 1,326,151.5
  near(val(r, 'Increase offered'), 10);
});

test('interiors', () => {
  const c = go('curtain-fabric', { w: '150', drop: '220', full: '2', fw: '137', panels: '2', hem: '30', side: '10', rep: '0' });
  assert.equal(val(c, 'Fabric widths (drops)'), 3);
  near(val(c, 'Fabric needed'), 7.5);
  near(val(go('curtain-fabric', { rep: '64' }), 'Fabric needed'), 7.68);
  const f = go('carpet-flooring', { l: '12', w: '10', u: 'ft', tile: '60x60', box: '4', waste: '10' });
  near(val(f, 'Area with wastage'), 132);
  assert.equal(val(f, 'Tiles needed'), 35);
  assert.equal(val(f, 'Boxes'), 9);
  near(val(f, 'Coverage per box'), 15.5);
  near(val(f, 'Coverage purchased'), 139.5);
  assert.equal(val(go('carpet-flooring', { l: '12', w: '10', u: 'ft', tile: '60x60', box: '4', price: '2' }), 'Cost per box'), 31);
  const r = go('room-area-volume', { l: '12', w: '10', h: '10', u: 'ft', doors: '1', wins: '1' });
  near(val(r, 'Wall area (gross)'), 440);
  near(val(r, 'Wall area minus openings'), 403);
  const tv = go('tv-viewing-distance', { dir: 'size', v: '55', du: 'm' });
  assert.equal(val(tv, 'SMPTE (30° field)'), '2.27 m');
  assert.equal(val(tv, 'THX (40° field, cinematic)'), '1.67 m');
  assert.equal(val(go('tv-viewing-distance', { dir: 'dist', v: '2.272', du: 'm' }), 'SMPTE size (30°)'), 55);
  const wh = go('water-heater-size', { n: '2', use: '40', tc: '15', tu: '40', th: '60', kw: '2' });
  near(val(wh, 'Hot water needed'), 44.4);
  assert.equal(val(wh, 'Suggested tank size'), '50 L');
  assert.equal(val(wh, 'Heat-up time (full tank)'), 83);
  bad('water-heater-size', { tu: '70', th: '60' });
  assert.match(val(go('refrigerator-capacity', { n: '4', shop: 'w', cook: 'n' }), 'Suggested capacity'), /^290–350 litres$/);
});

test('utilities', () => {
  const l = go('lpg-cylinder-days', { kg: '14.2', hrs: '2', rate: '0.16', start: '2024-02-01', price: '900' });
  assert.equal(val(l, 'Cylinder lasts'), 44);
  assert.match(val(l, 'Expected to run out around'), /16 March 2024/);
  const w = go('household-water-usage');
  assert.equal(val(w, 'Daily use'), 454);
  assert.equal(val(w, 'Per person'), 114);
});

test('garden', () => {
  const p = go('plant-spacing', { l: '5', w: '1.2', rs: '45', ps: '30', pat: 'rect' });
  assert.equal(val(p, 'Plants (by area)'), 44);
  assert.equal(val(p, 'Plants (grid incl. edges)'), 51);
  assert.equal(val(go('seeds-per-area', { a: '10', au: 'sqm', rs: '30', ps: '10', per: '2', germ: '80' }), 'Seeds needed'), 834);
  const s = go('soil-compost-volume');
  near(val(s, 'Total volume'), 216);
  assert.equal(val(s, 'Bags'), 6);
  near(val(s, 'Compost'), 54);
  bad('soil-compost-volume', { mix: 'a:b' });
  const lawn = go('lawn-seed-fertilizer', { a: '100', au: 'sqm', seed: '30', n: '4', pctN: '46' });
  near(val(lawn, 'Grass seed'), 3);
  near(val(lawn, 'Fertilizer product'), 0.87);
  const pool = go('pool-volume-chlorine', { shape: 'rect', l: '10', w: '5', d1: '1', d2: '2', ppm: '2', prod: 'cal' });
  assert.equal(val(pool, 'Volume'), 75000);
  near(val(pool, 'Product dose'), 230.8);
  const aq = go('aquarium-volume');
  near(val(aq, 'Gross volume'), 64.8);
  near(val(aq, 'Actual water'), 53.5);
  bad('aquarium-volume', { h: '30', gap: '30' });
});

test('pet age (AVMA chart and cat scale)', () => {
  assert.equal(petHumanAge('dog', 'm', 5), 36);
  assert.equal(petHumanAge('dog', 'l', 7), 50);
  assert.equal(petHumanAge('dog', 's', 2.5), 26);
  assert.equal(petHumanAge('dog', 'g', 20), 149);
  assert.equal(petHumanAge('cat', null, 1), 15);
  assert.equal(petHumanAge('cat', null, 2), 24);
  assert.equal(petHumanAge('cat', null, 10), 56);
  assert.equal(val(go('pet-age', { sp: 'cat', y: '10' }), 'Human-equivalent age'), 56);
});
