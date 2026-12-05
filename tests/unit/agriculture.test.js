import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';

const tools = await loadTools({ cats: ['agriculture'], strict: true });
const T = (id) => tools.find((t) => t.id === id);
const go = (id, raw = {}) => {
  const r = run(T(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (out, label, i = 0) => {
  const row = out.rows.filter((r) => r.label === label)[i];
  assert.ok(row, `row "${label}" missing`);
  return row.value;
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const bad = (id, raw) => assert.equal(run(T(id), raw).ok, false);
const HA = { a: '1', au: 'ha' };

test('fertilizer from NPK requirement', () => {
  // 120:60:40 with DAP: DAP = 60/0.46, urea = (120 − 0.18 × DAP)/0.46, MOP = 40/0.6.
  const o = go('fertilizer-npk', { n: '120', p: '60', k: '40', src: 'dap', ...HA });
  near(val(o, 'DAP'), 130.4, 1e-3);
  near(val(o, 'Urea'), 209.8, 1e-3);
  near(val(o, 'MOP'), 66.7, 1e-3);
});

test('fertilizer bags follow the typed bag sizes', () => {
  const base = { n: '120', p: '60', k: '40', src: 'dap', ...HA };
  const bags = (raw) => go('fertilizer-npk', raw).table.rows.map((r) => r[3]);
  assert.deepEqual(bags(base), [4.66, 2.61, 1.33]); // the defaults: 45 kg urea, 50 kg DAP and MOP
  const custom = { ...base, bu: '50', bp: '25', bm: '40' };
  assert.deepEqual(bags(custom), [4.2, 5.22, 1.67]);
  assert.deepEqual(bags({ ...base, a: '2' }), [9.33, 5.22, 2.67]);
  assert.deepEqual(bags({ ...base, src: 'ssp', bp: '25' }), [5.8, 15, 1.33]); // 375 kg SSP per ha
  const prices = { pu: '270', pd: '1350', pm: '1700' };
  assert.equal(val(go('fertilizer-npk', { ...base, ...prices }), 'Fertilizer cost'), 7047);
  assert.equal(val(go('fertilizer-npk', { ...custom, ...prices }), 'Fertilizer cost'), 11010);
  bad('fertilizer-npk', { ...base, bu: '0' });
  bad('fertilizer-npk', { ...base, bm: '-5' });
});

test('nutrient content', () => {
  assert.equal(val(go('nutrient-content', { f: 'urea', kg: '50' }), 'Nitrogen (N)'), 23);
  const o = go('nutrient-content', { f: 'custom', kg: '100', grade: '20-20-0-13' });
  assert.equal(val(o, 'Sulphur (S)'), 13);
  bad('nutrient-content', { f: 'custom', kg: '100', grade: 'abc' });
  bad('nutrient-content', { f: 'custom', kg: '100', grade: '60-60-0' });
});

test('seed rate and plant population', () => {
  near(val(go('seed-rate', { mode: 'pop', pop: '250', tgw: '40', germ: '90', em: '90', ...HA }), 'Seed rate'), 123.5, 1e-3);
  assert.equal(val(go('plant-population', { rs: '60', ps: '20', pat: 'rect', gap: '0', ...HA }), 'Plants per hectare'), 83333);
});

test('irrigation, drip and sprinkler', () => {
  // 50 mm over 1 ha at 100% efficiency = 500 m³; at 10 L/s that is 13 h 53 min.
  const o = go('irrigation-depth-volume', { ...HA, mm: '50', eff: '100', q: '10' });
  assert.equal(val(o, 'Gross water needed'), 500);
  assert.equal(val(o, 'Pumping time'), '13 h 53 min');
  // 4 L/h at 0.5 × 2 m = 4 mm/h; 4 mm/day at 100% → 60 min; 10,000 drippers per ha.
  const d = go('drip-irrigation', { q: '4', se: '0.5', sl: '2', et: '4', wet: '100', eff: '100', ...HA });
  assert.equal(val(d, 'Application rate'), 4);
  assert.equal(val(d, 'Run time per day'), 60);
  assert.equal(val(d, 'Drippers for your area'), 10000);
  const s = go('sprinkler-coverage', { q: '1440', s: '12', l: '12', r: '12', mm: '10', eff: '100', ...HA });
  assert.equal(val(s, 'Precipitation rate'), 10);
  assert.equal(val(s, 'Run time per set'), '1 h 00 min');
  assert.equal(val(s, 'Sprinklers for your area'), 70);
  assert.equal(val(s, 'Spacing check'), 'Head-to-head (good uniformity)');
});

test('crop yield and Pearson square', () => {
  assert.equal(val(go('crop-yield-estimate', { heads: '400', grains: '40', tgw: '40', loss: '0', ...HA }), 'Yield'), 6400);
  // 18% CP from 45% and 9%: parts 9 : 27 → 25 kg and 75 kg per 100 kg.
  const o = go('livestock-feed-ratio', { pa: '45', pb: '9', t: '18', batch: '100' });
  assert.equal(val(o, 'Groundnut cake'), 25);
  assert.equal(val(o, 'Maize'), 75);
  bad('livestock-feed-ratio', { pa: '45', pb: '9', t: '50' });
  bad('livestock-feed-ratio', { pa: '20', pb: '20', t: '20' });
});

test('milk SNF and poultry EPEF', () => {
  // BIS: 28/4 + 0.21 × 4.5 + 0.36 = 8.305.
  const m = go('milk-fat-snf', { fat: '4.5', clr: '28', f: 'bis', L: '10', rf: '300', rs: '200' });
  near(val(m, 'SNF'), 8.31, 1e-3);
  near(val(m, 'Milk weight'), 10.28, 1e-6);
  // 10.28 kg × (4.5% × 300 + 8.305% × 200) = 309.53.
  near(val(m, 'Milk value'), 309.53, 1e-4);
  // 95% liveability, 2.2 kg, 38 days, FCR 1.6 → EPEF 343.75 → 344.
  const p = go('poultry-fcr', { placed: '1000', sold: '950', wt: '2090', feed: '3344', age: '38' });
  assert.equal(val(p, 'FCR'), 1.6);
  assert.equal(val(p, 'EPEF'), 344);
  bad('poultry-fcr', { placed: '100', sold: '200' });
});

test('fish stocking and compost C:N', () => {
  const f = go('fish-pond-stocking', { ...HA, dens: '8000', mix: 'Catla, 30\nRohu, 30\nMrigal, 40', surv: '80', hw: '1' });
  assert.equal(val(f, 'Fingerlings to stock'), 8000);
  assert.equal(val(f, 'Expected harvest'), 6400);
  assert.deepEqual(f.table.rows.map((r) => r[2]), [2400, 2400, 3200]);
  // 100 kg at 1% N, C:N 20 plus 100 kg at 1% N, C:N 40 → 30 : 1.
  const c = go('compost-cn-ratio', { list: 'Dung, 100, 1, 20\nStraw, 100, 1, 40' });
  assert.equal(val(c, 'Mix C:N ratio'), '30 : 1');
  assert.equal(val(c, 'Assessment'), 'Good (ideal 25–30)');
  bad('compost-cn-ratio', { list: 'Dung, 100, 0, 20' });
});
