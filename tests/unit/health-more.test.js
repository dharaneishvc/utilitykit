import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/health-more.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { FACTOR_SETS, KJ_PER_KCAL, foodEnergy, energyShares } from '../../site/src/lib/health-more-energy.js';

const food = tools.find((t) => t.id === 'food-energy-calculator');
const calc = (values = {}) => {
  const r = run(food, values);
  assert.ok(r.ok, r.error);
  return r.out;
};
const row = (values, label) => {
  const found = calc(values).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `no row starting "${label}"`);
  return found;
};
const fails = (values, pattern) => {
  const r = run(food, values);
  assert.equal(r.ok, false, `should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (actual, expected, rel = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} ≉ ${expected}`);
};
// every input at zero, then the nutrients of the example
const NONE = { protein: 0, fat: 0, carb: 0, fibre: 0, alcohol: 0, acids: 0, polyols: 0 };
const kcal = (values) => row(values, 'Energy per 100 g').value;

test('every health-more tool sits in a topic of the health subject', () => {
  const topics = CATEGORY_BY_ID.health.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a health topic`);
});

test('food energy: general Atwater factors, with milk as the worked example', () => {
  // 3.4 g protein, 3.7 g fat and 4.8 g carbohydrate: 13.6 + 33.3 + 19.2 = 66.1 kcal
  const milk = { ...NONE, protein: 3.4, fat: 3.7, carb: 4.8, factors: 'atwater' };
  assert.equal(kcal(milk), 66.1);
  assert.equal(row(milk, 'Energy per 100 g in kJ').value, 277); // 66.1 × 4.184
  assert.equal(kcal({ ...NONE, carb: 100, factors: 'atwater' }), 400);
  assert.equal(kcal({ ...NONE, fat: 100, factors: 'atwater' }), 900);
  assert.equal(kcal({ ...NONE, protein: 5, alcohol: 5, fibre: 10, acids: 5, factors: 'atwater' }), 55); // fibre and acids add nothing
  assert.equal(KJ_PER_KCAL, 4.184);
});

test('food energy: EU-style factors for fibre, organic acids, polyols and alcohol', () => {
  // the example has 78.2 g carbohydrate and 1.3 g fibre: 28.8 + 9 + 312.8 + 2.6
  assert.equal(kcal({}), 353.2);
  assert.equal(row({}, 'Energy per 100 g in kJ').value, 1478);
  assert.equal(kcal({ factors: 'atwater' }), 350.6);
  // 70 g carbohydrate, 50 g of it polyols: 20 × 4 + 50 × 2.4 under the EU factors, 70 × 4 in general Atwater
  assert.equal(kcal({ ...NONE, carb: 70, polyols: 50 }), 200);
  assert.equal(kcal({ ...NONE, carb: 70, polyols: 50, factors: 'atwater' }), 280);
  assert.equal(kcal({ ...NONE, acids: 5, fibre: 10 }), 35); // 5 × 3 + 10 × 2
  assert.equal(kcal({ ...NONE, protein: 0.5, carb: 3.6, alcohol: 3.9 }), 43.7); // beer: 2 + 14.4 + 27.3
  // the kcal factors match the kJ factors of Regulation (EU) 1169/2011 (17, 37, 29, 13, 8 and 10 kJ/g) to within 5%
  const kilojoules = { protein: 17, carb: 17, fat: 37, alcohol: 29, acids: 13, fibre: 8, polyols: 10 };
  for (const [nutrient, kj] of Object.entries(kilojoules)) near(FACTOR_SETS.eu[nutrient], kj / KJ_PER_KCAL, 0.05);
});

test('food energy: custom factors, serving size, density, 100 kcal portion and the share of the day', () => {
  const custom = { factors: 'custom', kp: 5, kc: 3, kf: 8, ka: 6, kfib: 1, kpol: 2, kacid: 2 };
  assert.equal(kcal(custom), 279.9); // 36 + 8 + 234.6 + 1.3
  assert.equal(kcal({ ...custom, polyols: 10 }), 269.9); // 10 g moves from the 3 kcal/g to the 2 kcal/g factor
  assert.equal(row({ serving: 200 }, 'Energy per serving of 200 g').value, 706.4);
  assert.equal(row({ serving: 200 }, 'Energy per serving of 200 g in kJ').value, 2956);
  assert.equal(row({ serving: 200 }, 'Share of the reference day').value, 35.3); // 706.4 of 2000 kcal
  assert.equal(row({ serving: 200, daily: 1800 }, 'Share of the reference day').value, 39.2);
  assert.equal(row({}, 'Energy density').value, 3.53);
  assert.equal(row({}, 'Food that gives 100 kcal').value, 28.3); // 10 000 ÷ 353.2
});

test('food energy: the shares of energy add up to 100% and the table adds up to the total', () => {
  const out = calc({ protein: 20, fat: 10, carb: 30, fibre: 5, alcohol: 4, acids: 1, polyols: 5 });
  const shares = out.rows.filter((r) => r.label.startsWith('Energy from'));
  assert.deepEqual(shares.map((r) => r.label), ['Energy from protein', 'Energy from fat', 'Energy from carbohydrate (with polyols)', 'Energy from alcohol', 'Energy from fibre and organic acids']);
  near(shares.reduce((total, r) => total + r.value, 0), 100, 4e-3);
  const { head, rows } = out.table;
  assert.deepEqual(head, ['Nutrient', 'g per 100 g', 'kcal per g', 'kcal per 100 g', '% of energy']);
  assert.equal(rows.length, 8); // seven nutrients and the total
  const total = rows.at(-1);
  assert.equal(total[0], 'Total');
  near(rows.slice(0, -1).reduce((sum, r) => sum + r[3], 0), total[3], 1e-9);
  assert.equal(total[1], 70); // the nutrient grams, with the polyols counted once
  assert.equal(total[3], out.rows[0].value);
  const parts = foodEnergy({ protein: 20, fat: 10, carb: 30, polyols: 5, fibre: 5, acids: 1, alcohol: 4 }, FACTOR_SETS.eu);
  assert.equal(parts.parts.find((p) => p.id === 'carb').grams, 25);
  near(energyShares(parts.parts, parts.kcal).reduce((sum, [, percent]) => sum + percent, 0), 100, 1e-9);
});

test('food energy: a food with no energy, and impossible compositions', () => {
  const water = calc({ ...NONE });
  assert.equal(water.rows[0].value, 0);
  assert.ok(!water.rows.some((r) => r.label.startsWith('Energy from') || r.label.startsWith('Food that gives')));
  assert.equal(water.table.rows.at(-1)[4], 0);
  fails({ polyols: 80 }, /Polyols are part of the carbohydrate/);
  fails({ protein: 40, fat: 30, carb: 30, fibre: 1 }, /add up to more than 100 g/);
  fails({ alcohol: 50, protein: 30, fat: 20, carb: 1 }, /add up to more than 100 g/);
  assert.equal(kcal({ ...NONE, protein: 33.3, fat: 33.3, carb: 33.4 }), 566.5); // exactly 100 g is allowed
  fails({ protein: 101 }, /at most 100/);
  fails({ serving: 0 }, /greater than 0/);
  fails({ daily: 0 }, /greater than 0/);
});
