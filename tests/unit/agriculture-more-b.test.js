import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/agriculture-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { LB_PER_KG, centimetres, liveWeight, weightFormula, standardise, creamAndButter, cheeseYield, overrun } from '../../site/src/lib/agriculture-livestock.js';
import { grainMoisture } from '../../site/src/lib/agriculture-crop.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (id, raw, label) => {
  const found = out(id, raw).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `${id}: no row "${label}"`);
  return found;
};
const value = (id, raw, label) => row(id, raw, label).value;
const err = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(raw)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);

test('every tool of the pack sits in a topic of the agriculture subject', () => {
  const topics = CATEGORY_BY_ID.agriculture.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not an agriculture topic`);
});

// ---- Livestock live weight ----

const WEIGHT = 'livestock-body-weight-estimator';

test('Schaeffer cattle: girth² × length ÷ 10,840 in cm and kg matches girth² × length ÷ 300 in inches and pounds', () => {
  near(liveWeight({ species: 'cattle', method: 'schaeffer', girth: 160, length: 130 }), (160 ** 2 * 130) / 10840);
  const [g, l] = [160 / 2.54, 130 / 2.54];
  const pounds = (g * g * l) / 300;
  near(pounds / LB_PER_KG, 307.07, 0.1);
  assert.ok(Math.abs(liveWeight({ species: 'cattle', method: 'schaeffer', girth: 160, length: 130 }) * LB_PER_KG / pounds - 1) < 5e-4);
});

test('Schaeffer pigs use ÷ 14,400 (about ÷ 400 in inches and pounds); sheep and goats use the cattle divisor', () => {
  near(liveWeight({ species: 'pig', method: 'schaeffer', girth: 100, length: 90 }), 62.5);
  const pounds = ((100 / 2.54) ** 2 * (90 / 2.54)) / 400;
  assert.ok(Math.abs(62.5 * LB_PER_KG / pounds - 1) < 5e-3);
  near(liveWeight({ species: 'small', method: 'schaeffer', girth: 80, length: 70 }), (80 ** 2 * 70) / 10840);
});

test('Crevat: 80 × girth³ in m, for cattle only, whatever the length; a custom divisor of 10,840 equals Schaeffer', () => {
  near(liveWeight({ species: 'cattle', method: 'crevat', girth: 160, length: 1 }), 327.68);
  near(liveWeight({ species: 'cattle', method: 'crevat', girth: 100, length: 999 }), 80);
  assert.throws(() => liveWeight({ species: 'pig', method: 'crevat', girth: 100, length: 90 }), /cattle and buffalo only/);
  near(liveWeight({ species: 'cattle', method: 'custom', girth: 160, length: 130, divisor: 10840 }), liveWeight({ species: 'cattle', method: 'schaeffer', girth: 160, length: 130 }));
  assert.equal(weightFormula({ species: 'cattle', method: 'schaeffer' }), 'girth² × length ÷ 10840, in cm and kg (Schaeffer)');
  assert.equal(weightFormula({ species: 'pig', method: 'schaeffer' }), 'girth² × length ÷ 14400, in cm and kg (Schaeffer)');
  assert.equal(weightFormula({ species: 'cattle', method: 'custom', divisor: 12000 }), 'girth² × length ÷ 12000, in cm and kg');
});

test('live weight tool: 160 cm girth and 130 cm length give 307 kg, 676.8 lb and a ±10% range of 276.3 to 337.7 kg', () => {
  near(value(WEIGHT, {}, 'Estimated live weight'), 307.0, 0.05);
  near(value(WEIGHT, {}, 'In pounds'), 676.8, 0.1);
  assert.equal(value(WEIGHT, {}, 'Likely range'), '276.3 to 337.7 kg');
  assert.match(row(WEIGHT, {}, 'Likely range').hint, /±5%: 291\.7 to 322\.4 kg/);
  near(value(WEIGHT, { method: 'crevat' }, 'Estimated live weight'), 327.7, 0.05);
  assert.match(value(WEIGHT, { method: 'crevat' }, 'Formula used'), /Crevat/);
});

test('live weight tool warns when the estimate is unusually heavy for the animal, and rejects Crevat for other animals', () => {
  assert.equal(row(WEIGHT, {}, 'Estimated live weight').hint, undefined);
  assert.match(row(WEIGHT, { species: 'small' }, 'Estimated live weight').hint, /Unusually heavy for a sheep or goat/);
  assert.match(row(WEIGHT, { species: 'pig', girth: 200, length: 180 }, 'Estimated live weight').hint, /Unusually heavy for a pig/);
  err(WEIGHT, { species: 'small', method: 'crevat' }, /cattle and buffalo only/);
  err(WEIGHT, { species: 'pig', method: 'crevat' }, /cattle and buffalo only/);
  err(WEIGHT, { method: 'custom', divisor: 300 }, /at least 1000/);
  err(WEIGHT, { girth: 39 }, /Heart girth of 39 cm is outside 40 to 260 cm/);
  err(WEIGHT, { girth: 14 }, /at least 15/);
  err(WEIGHT, { length: 221 }, /at most 220/);
  err(WEIGHT, { length: 29 }, /Body length of 29 cm is outside 30 to 220 cm/);
});

test('measurements in inches are converted: 63 in and 51 in match Schaeffer’s girth² × length ÷ 300 in pounds, and a cm value entered as inches is caught', () => {
  assert.equal(centimetres(63, 'in', 'Heart girth', [40, 260]), 160.02);
  assert.equal(centimetres(160, 'cm', 'Heart girth', [40, 260]), 160);
  near(value(WEIGHT, { unit: 'in', girth: 63, length: 51 }, 'In pounds'), (63 * 63 * 51) / 300, 0.3);
  near(value(WEIGHT, { unit: 'in', girth: 63, length: 51 }, 'Estimated live weight'), (160.02 ** 2 * 129.54) / 10840, 0.05);
  near(value(WEIGHT, { unit: 'in', girth: 63, length: 51, species: 'pig' }, 'In pounds'), (63 * 63 * 51) / 400, 2.5);
  err(WEIGHT, { unit: 'in', girth: 160, length: 130 }, /Heart girth of 406\.4 cm is outside 40 to 260 cm/);
});

// ---- Dairy calculations ----

const DAIRY = 'dairy-calculations';

test('Pearson square: 100 kg of 6% milk to 3% with 0.1% skim milk needs 100 × 3 ÷ 2.9 = 103.45 kg of skim milk', () => {
  const s = standardise({ milk: 100, fm: 6, target: 3, fadd: 0.1 });
  near(s.add, 300 / 2.9);
  near(s.final, 100 + 300 / 2.9);
  near(s.fat, 3);
  assert.equal(s.stream, 'Skim milk');
  near(s.milkParts, 2.9);
  near(s.addParts, 3);
});

test('raising the fat with cream: 100 kg of 3% milk to 4.5% with 40% cream needs 4.225 kg of cream', () => {
  const s = standardise({ milk: 100, fm: 3, target: 4.5, fadd: 40 });
  near(s.add, 150 / 35.5);
  near(s.fat, 4.5);
  assert.equal(s.stream, 'Cream');
  near(s.milkParts, 35.5);
  near(s.addParts, 1.5);
});

test('standardising: nothing to add at the target, and the added stream must lie on the right side of it', () => {
  assert.deepEqual(standardise({ milk: 100, fm: 4.5, target: 4.5, fadd: 0.05 }), { add: 0, final: 100, fat: 4.5, stream: null, milkParts: 0, addParts: 0 });
  assert.throws(() => standardise({ milk: 100, fm: 6, target: 4.5, fadd: 4.5 }), /less fat than the target/);
  assert.throws(() => standardise({ milk: 100, fm: 3, target: 4.5, fadd: 4 }), /more fat than the target/);
});

test('default: 1000 kg of 6% milk to 4.5% takes 337.08 kg of skim milk, making 1337.08 kg at 4.5% fat', () => {
  near(value(DAIRY, {}, 'Skim milk to add'), 1500 / 4.45, 0.005);
  near(value(DAIRY, {}, 'Standardised milk'), 1000 + 1500 / 4.45, 0.005);
  near(value(DAIRY, {}, 'Fat in the standardised milk'), 4.5, 1e-9);
  assert.match(row(DAIRY, {}, 'Skim milk to add').hint, /4\.45 parts of milk to 1\.5 parts of skim milk/);
  near(value(DAIRY, { fm: 3, fadd: 40 }, 'Cream to add'), 1000 * 1.5 / 35.5, 0.005);
  assert.equal(value(DAIRY, { fm: 4.5 }, 'Quantity to add'), 0);
  err(DAIRY, { fadd: 4.5 }, /less fat than the target/);
});

test('fat balance: 1000 kg of 4% milk gives 98.87 kg of 40% cream and 901.13 kg of 0.05% skim milk; the butter follows from the fat', () => {
  const c = creamAndButter({ milk: 1000, fm: 4, fs: 0.05, fc: 40, loss: 0, bf: 80 });
  near(c.cream, (1000 * 3.95) / 39.95);
  near(c.cream, 98.87, 0.005);
  near(c.skim, 1000 - c.cream);
  near(c.cream * 40 + c.skim * 0.05, 1000 * 4, 1e-9);
  near(c.fat, 39.5494, 1e-3);
  near(c.butter, c.fat / 0.8);
  near(creamAndButter({ milk: 1000, fm: 4, fs: 0.05, fc: 40, loss: 1, bf: 80 }).butter, (c.fat * 0.99) / 0.8);
});

test('cream and butter mode: 1000 kg of 6% milk gives 148.94 kg of cream, 851.06 kg of skim milk and 73.72 kg of butter', () => {
  near(value(DAIRY, { mode: 'cream' }, 'Cream'), 148.94, 0.005);
  near(value(DAIRY, { mode: 'cream' }, 'Skim milk'), 851.06, 0.005);
  near(value(DAIRY, { mode: 'cream' }, 'Fat in the cream'), 59.57, 0.005);
  near(value(DAIRY, { mode: 'cream' }, 'Butter'), 73.72, 0.005);
  near(value(DAIRY, { mode: 'cream' }, 'Butter per 100 kg'), 7.37, 0.005);
  err(DAIRY, { mode: 'cream', fm: 0.05 }, /skim milk to milk to cream/);
  err(DAIRY, { mode: 'cream', fc: 5 }, /skim milk to milk to cream/);
});

test('Van Slyke: Cheddar from 3.5% fat and 2.5% casein milk at 37% moisture gives 9.78 kg per 100 kg; the paneer default gives 21.02%', () => {
  near(cheeseYield({ fm: 3.5, casein: 2.5, frec: 93, moist: 37 }), ((0.93 * 3.5 + 2.4) * 1.09) / 0.63);
  near(cheeseYield({ fm: 3.5, casein: 2.5, frec: 93, moist: 37 }), 9.784, 1e-3);
  near(value(DAIRY, { mode: 'cheese' }, 'Yield'), 21.02, 0.005);
  near(value(DAIRY, { mode: 'cheese' }, 'Cheese or paneer from the milk'), 210.25, 0.005);
  near(value(DAIRY, { mode: 'cheese' }, 'Milk for 1 kg'), 100 / 21.0249, 0.005);
  err(DAIRY, { mode: 'cheese', fm: 0, casein: 0 }, /too low to make any cheese/);
  err(DAIRY, { mode: 'cheese', moist: 91 }, /at most 90/);
});

test('overrun: a mix of 1.1 kg/L whipped to 0.55 kg/L is 100% overrun, 200 L of ice cream from 100 L of mix', () => {
  const o = overrun(1.1, 0.55);
  near(o.pct, 100);
  near(o.litres, 200);
  near(o.mixFor100, 50);
  near(value(DAIRY, { mode: 'overrun' }, 'Overrun'), 96.4, 0.05);
  near(value(DAIRY, { mode: 'overrun' }, 'Ice cream from 100 L'), 196.4, 0.05);
  near(value(DAIRY, { mode: 'overrun' }, 'Mix for 100 L'), 50.9, 0.05);
  near(overrun(1.08, 1.08).pct, 0);
  err(DAIRY, { mode: 'overrun', icw: 1.2 }, /cannot weigh more than a litre of the mix/);
});

// ---- Grain moisture and weight adjustment ----

const GRAIN = 'grain-moisture-adjustment-calculator';

test('drying 100 kg of grain from 25% to 12% moisture leaves 100 × 75 ÷ 88 = 85.23 kg, a shrinkage of 14.77%', () => {
  const g = grainMoisture(100, 25, 12);
  near(g.w2, 7500 / 88);
  near(g.shrink, (1 - 75 / 88) * 100);
  near(g.shrink, 14.773, 1e-3);
  near(g.dry, 75);
  near(g.water, 100 - 7500 / 88);
});

test('wetting raises the weight and keeps the dry matter; the same moisture changes nothing', () => {
  const g = grainMoisture(1000, 14, 20);
  near(g.w2, 1075);
  near(g.water, -75);
  near(g.shrink, -7.5);
  near(g.dry, 860);
  const same = grainMoisture(1000, 14, 14);
  near(same.w2, 1000);
  near(same.water, 0);
});

test('default: 1000 kg at 20% moisture dried to 14% gives 930.23 kg, 69.77 kg of water, 6.98% shrinkage and 800 kg of dry matter', () => {
  near(value(GRAIN, {}, 'Weight at 14%'), 930.233, 5e-4);
  near(value(GRAIN, {}, 'Water to remove'), 69.767, 5e-4);
  near(value(GRAIN, {}, 'Shrinkage'), 6.98, 0.005);
  near(value(GRAIN, {}, 'Dry matter'), 800);
  assert.ok(!out(GRAIN, {}).rows.some((r) => r.label.startsWith('Value')), 'no value rows without a price');
});

test('wetting is labelled as a gain, and a price adds the value at the target moisture and of the weight lost, in any unit', () => {
  near(value(GRAIN, { m1: 14, m2: 20 }, 'Water to add'), 75);
  near(value(GRAIN, { m1: 14, m2: 20 }, 'Weight at 20%'), 1075);
  near(value(GRAIN, { m1: 14, m2: 20 }, 'Gain in weight'), 7.5);
  near(value(GRAIN, { price: 2300 }, 'Value at 14%'), 9.30233 * 2300, 0.01);
  near(value(GRAIN, { price: 2300 }, 'Value of the weight lost'), 0.697674 * 2300, 0.01);
  near(value(GRAIN, { price: 2300, unit: 'tonne', wt: 1.5 }, 'Value at 14%'), 13.953488 * 2300, 0.01);
  near(value(GRAIN, { price: 2300, unit: 'quintal', wt: 10 }, 'Value at 14%'), (10 * 80 * 2300) / 86, 0.01);
  near(value(GRAIN, { unit: 'quintal', wt: 10 }, 'Weight at 14%'), 9.30233, 5e-4);
});

test('moisture and weight limits are enforced', () => {
  err(GRAIN, { m1: 61 }, /at most 60/);
  err(GRAIN, { m2: -1 }, /at least 0/);
  err(GRAIN, { wt: 0 }, /greater than 0/);
  err(GRAIN, { price: -5 }, /at least 0/);
});
