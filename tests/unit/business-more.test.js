import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/business-more.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { oee, reliability, takt, timeStudy, parseTiers, eoqTiers, abcAnalysis, parseDemand, newsvendor, normalLoss, orderGrid } from '../../site/src/lib/business-operations.js';
import { marketplaceOrder, parcelWeight, containerLoad, landedCost, parseInvoiceLines, gstInvoice } from '../../site/src/lib/business-commerce.js';
import { evm } from '../../site/src/lib/business-project.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const calc = (id, values = {}) => {
  const r = run(tool(id), values);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, values, label) => {
  const row = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(row, `${id}: no row starting "${label}"`);
  return row.value;
};
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);

test('every tool sits in a declared Business management topic', () => {
  const groups = {
    'oee-takt-standard-time': 'Operations and supply chain',
    'eoq-quantity-discount': 'Operations and supply chain',
    'abc-pareto-analysis': 'Operations and supply chain',
    'newsvendor-model': 'Operations and supply chain',
    'marketplace-seller-profit-calculator': 'E-commerce and retail',
    'volumetric-weight-cbm-calculator': 'E-commerce and retail',
    'landed-cost-calculator': 'E-commerce and retail',
    'gst-invoice-multi-rate': 'Invoicing and billing',
    'earned-value-management': 'Project and team planning',
  };
  for (const [id, group] of Object.entries(groups)) {
    assert.equal(tool(id).group, group, id);
    assert.ok(CATEGORY_BY_ID.business.topics.includes(group), `${group} is not a business topic`);
  }
  for (const t of tools) assert.ok(CATEGORY_BY_ID.business.topics.includes(t.group), `${t.id}: ${t.group}`);
});

// ---------- OEE, MTBF, takt time and standard time ----------

test('OEE: the defaults give 79.2% (A 90.2, P 90.1, Q 97.4), and OEE = ideal cycle × good parts ÷ planned time', () => {
  const id = 'oee-takt-standard-time';
  near(val(id, {}, 'OEE'), 79.17, 0.005);
  near(val(id, {}, 'Availability'), 90.21, 0.005);
  near(val(id, {}, 'Performance'), 90.07, 0.005);
  near(val(id, {}, 'Quality'), 97.44, 0.005);
  near(val(id, {}, 'Run time'), 433);
  assert.equal(val(id, {}, 'Good parts'), 760);
  assert.match(val(id, {}, 'Against'), /^5\.83 percentage points below/);
  const o = oee({ planned: 480, stops: 47, ideal: 0.5, total: 780, rejects: 20 });
  near(o.oee, (0.5 * 760) / 480, 1e-12);
});

test('OEE: textbook example (420 min planned, 47 min down, 60 parts a minute, 19,271 made, 423 rejected) gives 74.8%', () => {
  const o = oee({ planned: 420, stops: 47, ideal: 1 / 60, total: 19271, rejects: 423 });
  near(o.availability, 0.8881, 5e-5);
  near(o.performance, 0.8611, 5e-5);
  near(o.quality, 0.9780, 5e-5);
  near(o.oee, 0.748, 5e-4);
  near(o.lost.availability + o.lost.performance + o.lost.quality + o.productive, 420, 1e-9);
});

test('OEE: the loss table adds up to the planned time and bad combinations are rejected', () => {
  const out = calc('oee-takt-standard-time');
  const [planned, ...rest] = out.table.rows;
  near(rest.reduce((s, r) => s + r[1], 0), planned[1], 0.011);
  near(rest.reduce((s, r) => s + r[2], 0), 100, 0.011);
  fails('oee-takt-standard-time', { stops: '480' }, /Stops must be shorter/);
  fails('oee-takt-standard-time', { rejects: '781' }, /Rejected parts/);
  fails('oee-takt-standard-time', { ideal: '0.6' }, /above 100%/);
  fails('oee-takt-standard-time', { total: '0' }, /at least 1/);
});

test('MTBF mode: 8 failures in 1,000 h with 24 h of repairs give MTBF 125 h, MTTR 3 h, A 97.7% and R(100 h) = 0.449', () => {
  const v = { mode: 'mtbf' };
  const id = 'oee-takt-standard-time';
  near(val(id, v, 'MTBF'), 125);
  near(val(id, v, 'MTTR'), 3);
  near(val(id, v, 'Inherent availability'), 97.656, 5e-4);
  near(val(id, v, 'Failure rate'), 0.008, 1e-12);
  near(val(id, v, 'Reliability over 100 h'), 0.4493, 5e-5);
  near(reliability({ opHours: 1000, failures: 8, repairHours: 24, mission: 125 }).survival, Math.exp(-1), 1e-12);
  near(val(id, { ...v, mission: '0' }, 'Reliability'), 1);
});

test('takt mode: 450 min for 225 units gives 2 min takt, 4 stations and 81.3% line efficiency', () => {
  const v = { mode: 'takt' };
  const id = 'oee-takt-standard-time';
  near(val(id, v, 'Takt time'), 2);
  near(val(id, v, 'Takt time in seconds'), 120);
  assert.equal(val(id, v, 'Minimum stations'), 4);
  near(val(id, v, 'Line efficiency'), 81.25);
  near(val(id, v, 'Balance delay'), 18.75);
  near(val(id, v, 'Bottleneck capacity'), 225);
  assert.match(val(id, v, 'Against takt'), /^Pass/);
  assert.equal(takt({ avail: 360, demand: 180, work: 6, stations: 3, bottleneck: 2 }).minStations, 3);
});

test('takt mode: a slow bottleneck fails against takt, and impossible station counts are rejected', () => {
  const id = 'oee-takt-standard-time';
  const slow = { mode: 'takt', bottleneck: '2.5' };
  assert.match(val(id, slow, 'Against takt'), /^Fail.*45 units short/);
  near(val(id, slow, 'Line efficiency'), 65);
  fails(id, { mode: 'takt', stations: '3' }, /cannot fit/);
  fails(id, { mode: 'takt', demand: '0' }, /greater than 0/);
});

test('standard time mode: mean 0.531 min × 110% rating × 1.15 allowance = 0.672 min (89 pieces an hour)', () => {
  const v = { mode: 'std' };
  const id = 'oee-takt-standard-time';
  near(val(id, v, 'Standard time'), 0.6717, 5e-5);
  near(val(id, v, 'Mean observed time'), 0.531, 5e-5);
  near(val(id, v, 'Normal time'), 0.5841, 5e-5);
  near(val(id, v, 'Pieces per hour'), 89.32, 0.005);
  near(val(id, v, 'Pieces per 8-hour shift'), 714.6, 0.05);
  assert.equal(val(id, v, 'Readings needed'), 2);
  near(val(id, { ...v, allowBasis: 'working' }, 'Standard time'), 0.5841 / 0.85, 5e-5);
});

test('time study: Niebel example (0.80 min × 90% rating, 15% allowance = 0.828 min) and Barnes sample size', () => {
  near(timeStudy([0.8, 0.8], 90, 15, 'normal').standard, 0.828, 1e-12);
  near(timeStudy([0.8, 0.8], 90, 15, 'working').standard, 0.72 / 0.85, 1e-12);
  const x = [0.52, 0.55, 0.5, 0.54, 0.53, 0.51, 0.56, 0.52, 0.53, 0.55];
  const n = x.length;
  const mean = x.reduce((a, b) => a + b, 0) / n;
  const s = Math.sqrt(x.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  near(timeStudy(x, 100, 0, 'normal').needed, 1600 * ((n - 1) / n) * (s / mean) ** 2, 1e-9);
  assert.equal(timeStudy([0.8, 0.8], 100, 0, 'normal').needed, 0);
});

test('standard time mode: rejects too few, non-positive and non-numeric readings', () => {
  const v = { mode: 'std' };
  fails('oee-takt-standard-time', { ...v, obs: '0.5' }, /at least 2/);
  fails('oee-takt-standard-time', { ...v, obs: '0.5, 0, 0.6' }, /more than zero/);
  fails('oee-takt-standard-time', { ...v, obs: '0.5, abc' }, /not a number/);
  fails('oee-takt-standard-time', { ...v, obs: Array(501).fill('0.5').join(' ') }, /at most 500/);
});

// ---------- EOQ with quantity discounts ----------

const HEIZER = { demand: '5000', orderCost: '49', holdVal: '20', breaks: '1, 5.00\n1000, 4.80\n2000, 4.75' };

test('EOQ with discounts: the defaults give about 1,491 units at ₹9.00 for ₹92,683', () => {
  const id = 'eoq-quantity-discount';
  near(val(id, {}, 'Best order quantity'), 1491, 1);
  near(val(id, {}, 'Unit price'), 9);
  near(val(id, {}, 'Total annual cost'), 92683.28, 0.01);
  near(val(id, {}, 'Orders per year'), 6.71, 0.01);
  near(val(id, {}, 'Saving'), 102828.43 - 92683.28, 0.02);
});

test('EOQ with discounts: Heizer and Render example (D 5,000, S $49, 20% holding) orders 1,000 at $4.80 for $24,725', () => {
  const id = 'eoq-quantity-discount';
  assert.equal(val(id, HEIZER, 'Best order quantity'), 1000);
  near(val(id, HEIZER, 'Total annual cost'), 24725, 1e-6);
  near(val(id, HEIZER, 'Saving'), 25700 - 24725, 1e-6);
  const [t1, t2, t3] = calc(id, HEIZER).table.rows;
  assert.equal(t1[5], 700);
  near(t1[9], 25700, 1e-6);
  assert.equal(t2[5], 1000);
  assert.equal(t3[5], 2000);
  near(t3[9], 24822.5, 1e-6);
  assert.deepEqual([t1[10], t2[10], t3[10]], ['', '✓', '']);
  assert.deepEqual([t1[2], t2[2], t3[2]], [999, 1999, 'No limit']);
});

test('EOQ with discounts: a fixed holding cost, unsorted tiers and the tier costs recompute from first principles', () => {
  const id = 'eoq-quantity-discount';
  const fixed = { demand: '12000', orderCost: '150', holdMode: 'fixed', holdVal: '4', breaks: '600, 9\n1, 10' };
  const eoq = Math.sqrt((2 * 12000 * 150) / 4);
  const r = eoqTiers(12000, 150, () => 4, parseTiers(fixed.breaks));
  assert.deepEqual(r.rows.map((t) => t.min), [1, 600]);
  near(r.rows[0].eoq, eoq, 1e-9);
  const cost = (q, p) => 12000 * p + (12000 / q) * 150 + (q / 2) * 4;
  near(r.rows[1].total, cost(r.rows[1].q, 9), 1e-9);
  near(val(id, fixed, 'Total annual cost'), r.best.total, 1e-9);
  assert.ok(r.rows.every((t) => t.total >= r.best.total - 1e-9));
});

test('EOQ with discounts: invalid tiers and holding rates are rejected', () => {
  const id = 'eoq-quantity-discount';
  fails(id, { breaks: '1, 10' }, /at least 2/);
  fails(id, { breaks: '1, 10\n1, 9' }, /same minimum/);
  fails(id, { breaks: '1, 10\n2.5, 9' }, /whole number/);
  fails(id, { breaks: '0, 10\n5, 9' }, /at least 1/);
  fails(id, { breaks: '1, 10\n5, 0' }, /more than zero/);
  fails(id, { breaks: '1, 10\n5' }, /expected/);
  fails(id, { holdVal: '150' }, /above 100%/);
});

// ---------- ABC and Pareto analysis ----------

test('ABC: the default 12 items split into A (2 items, 75.8% of value), B (3 items) and C (7 items)', () => {
  const id = 'abc-pareto-analysis';
  const out = calc(id);
  assert.match(out.rows[0].value, /^2 items \(16\.7% of items\) hold 75\.8% of the value$/);
  assert.match(out.rows[1].value, /^3 items \(25% of items\) hold 17\.5% of the value$/);
  assert.match(out.rows[2].value, /^7 items \(58\.3% of items\) hold 6\.8% of the value$/);
  assert.equal(val(id, {}, 'Total value'), 858000);
  assert.equal(val(id, {}, 'Items'), 12);
  near(val(id, {}, 'Value held by the top 20%'), 78.6, 0.05);
  assert.deepEqual(out.table.rows.map((r) => r[6]), ['A', 'A', 'B', 'B', 'B', 'C', 'C', 'C', 'C', 'C', 'C', 'C']);
  near(out.table.rows.at(-1)[4], 100, 1e-9);
});

test('ABC: the item crossing the cut-off stays in A, ties keep their order and the shares add to 100%', () => {
  const a = abcAnalysis([{ name: 'x', value: 70 }, { name: 'y', value: 30 }], 70, 90);
  assert.deepEqual(a.rows.map((r) => r.cls), ['A', 'B']);
  const b = abcAnalysis([{ name: 'p', value: 60 }, { name: 'q', value: 30 }, { name: 'r', value: 10 }], 50, 90);
  assert.deepEqual(b.rows.map((r) => r.cls), ['A', 'B', 'C']);
  const ties = abcAnalysis([{ name: 'a', value: 5 }, { name: 'b', value: 5 }, { name: 'c', value: 5 }, { name: 'd', value: 5 }, { name: 'e', value: 5 }], 60, 90);
  assert.deepEqual(ties.rows.map((r) => r.name), ['a', 'b', 'c', 'd', 'e']);
  near(ties.top20, 20, 1e-9);
  near(b.classes.reduce((s, c) => s + c.valueShare, 0), 100, 1e-9);
  near(b.classes.reduce((s, c) => s + c.itemShare, 0), 100, 1e-9);
});

test('ABC: value mode, zero-value items fall in class C and bad input is rejected', () => {
  const id = 'abc-pareto-analysis';
  const out = calc(id, { valueMode: 'value', rows: 'Cracks, 40\nScratches, 30\nDents, 20\nChips, 10\nOther, 0', cutA: '70', cutB: '100' });
  assert.deepEqual(out.table.rows.map((r) => r[6]), ['A', 'A', 'B', 'B', 'C']);
  fails(id, { rows: 'One, 1, 1' }, /at least 2/);
  fails(id, { rows: 'A, 1, -5\nB, 2, 3' }, /negative/);
  fails(id, { rows: 'A, 0, 5\nB, 2, 0' }, /more than zero/);
  fails(id, { rows: 'A, 1\nB, 2' }, /expected/);
  fails(id, { cutA: '80', cutB: '60' }, /at least cut-off A/);
});

// ---------- Newsvendor (single-period) inventory ----------

const NEWS = { price: 150, cost: 90, salvage: 40, shortage: 0 };

// Independent check: integrate profit(Q, D) against the demand density with Simpson's rule, split at the kinks of the profit function.
function simpson(f, a, b, n = 2000) {
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let k = 1; k < n; k++) s += f(a + k * h) * (k % 2 ? 4 : 2);
  return (s * h) / 3;
}
const integrate = (f, breaks) => {
  const pts = [...new Set(breaks)].sort((a, b) => a - b);
  return pts.slice(1).reduce((s, hi, k) => s + simpson(f, pts[k], hi), 0);
};
const sold = ({ price, cost, salvage, shortage }, d, q) => price * Math.min(d, q) + salvage * Math.max(q - d, 0) - cost * q - shortage * Math.max(d - q, 0);
function normalProfit(v, mean, sd, q) {
  const [lo, hi] = [mean - 10 * sd, mean + 10 * sd];
  const density = (x) => Math.exp(-0.5 * ((x - mean) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
  return integrate((x) => sold(v, Math.max(x, 0), q) * density(x), [lo, 0, q, hi].filter((x) => x >= lo && x <= hi));
}
const uniformProfit = (v, lo, hi, q) => integrate((x) => sold(v, x, q) / (hi - lo), [lo, Math.min(Math.max(q, lo), hi), hi]);

test('newsvendor: the defaults give critical ratio 6/11, exact optimum 204.57, an order of 205 and ₹10,255.96', () => {
  const id = 'newsvendor-model';
  assert.equal(val(id, {}, 'Underage cost'), 60);
  assert.equal(val(id, {}, 'Overage cost'), 50);
  near(val(id, {}, 'Critical ratio'), 6 / 11, 5e-5);
  near(val(id, {}, 'Exact optimum'), 200 + 40 * 0.11419, 1e-3);
  assert.equal(val(id, {}, 'Best order quantity'), 205);
  near(val(id, {}, 'In-stock probability'), 54.97, 0.01);
  near(val(id, {}, 'Expected profit'), normalProfit(NEWS, 200, 40, 205), 0.01);
  near(val(id, {}, 'Expected sales') + val(id, {}, 'Expected lost sales'), 200, 1e-3);
  near(val(id, {}, 'Expected sales') + val(id, {}, 'Expected leftover'), 205, 1e-3);
  near(val(id, {}, 'Fill rate'), 93.21, 0.01);
});

test('newsvendor: every table row matches numerical integration and the order is the best whole number', () => {
  const out = calc('newsvendor-model');
  assert.equal(out.table.rows.filter((r) => r[5] === '✓').length, 1);
  for (const [q, sales, leftover, lost, profit] of out.table.rows) {
    near(profit, normalProfit(NEWS, 200, 40, q), 0.01);
    near(sales + lost, 200, 2e-4);
    near(q - sales, leftover, 2e-4);
  }
  const n = newsvendor(NEWS, { kind: 'normal', mean: 200, sd: 40 });
  let top = 0;
  for (let q = 1; q <= 500; q++) if (n.at(q).profit > n.at(top).profit) top = q;
  assert.equal(n.best.q, top);
});

test('newsvendor: uniform demand on 0–100 with price 10, cost 6 and salvage 2 orders 50 for an expected profit of 100', () => {
  const id = 'newsvendor-model';
  const u = { dist: 'uniform', price: '10', cost: '6', salvage: '2', minD: '0', maxD: '100' };
  near(val(id, u, 'Critical ratio'), 0.5, 1e-12);
  assert.equal(val(id, u, 'Best order quantity'), 50);
  assert.equal(val(id, u, 'Exact optimum'), 50);
  near(val(id, u, 'Expected sales'), 37.5, 1e-9);
  near(val(id, u, 'Expected lost sales'), 12.5, 1e-9);
  near(val(id, u, 'Expected leftover'), 12.5, 1e-9);
  near(val(id, u, 'Fill rate'), 75, 1e-9);
  near(val(id, u, 'Expected profit'), 100, 1e-9);
});

test('newsvendor: uniform demand on 50–150 with CR 2/3 has its exact optimum at 116.67 and orders the nearer whole number', () => {
  const id = 'newsvendor-model';
  const u = { dist: 'uniform', price: '10', cost: '4', salvage: '1', minD: '50', maxD: '150' };
  near(val(id, u, 'Critical ratio'), 2 / 3, 5e-5);
  near(val(id, u, 'Exact optimum'), 50 + 100 * (2 / 3), 1e-3);
  assert.equal(val(id, u, 'Best order quantity'), 117);
  near(val(id, u, 'Expected profit'), uniformProfit({ price: 10, cost: 4, salvage: 1, shortage: 0 }, 50, 150, 117), 1e-6);
  near(val(id, u, 'In-stock probability'), 67, 1e-9);
});

test('newsvendor: a scenario list orders the smallest demand whose chance reaches the critical ratio', () => {
  const id = 'newsvendor-model';
  const d = { dist: 'list' };
  assert.equal(val(id, d, 'Best order quantity'), 200);
  assert.equal(calc(id, d).rows.some((r) => r.label === 'Exact optimum'), false);
  near(val(id, d, 'In-stock probability'), 70, 1e-9);
  near(val(id, d, 'Expected sales'), 180, 1e-9);
  near(val(id, d, 'Expected lost sales'), 20, 1e-9);
  near(val(id, d, 'Expected leftover'), 20, 1e-9);
  near(val(id, d, 'Fill rate'), 90, 1e-9);
  near(val(id, d, 'Expected profit'), 9800, 1e-6);
  assert.deepEqual(calc(id, d).table.rows.map((r) => r[4]), [6000, 8450, 9800, 8950, 7000]);
});

test('newsvendor: a scenario whose cumulative chance equals the critical ratio is enough, and the next one only ties', () => {
  const id = 'newsvendor-model';
  const tie = { dist: 'list', salvage: '30', list: '100, 20\n150, 30\n200, 50' };
  assert.equal(val(id, tie, 'Best order quantity'), 150);
  assert.deepEqual(calc(id, tie).table.rows.map((r) => r[4]), [6000, 7800, 7800]);
});

test('newsvendor: a shortage penalty raises the underage cost and the order, and is charged on lost sales', () => {
  const id = 'newsvendor-model';
  const v = { shortage: '20' };
  assert.equal(val(id, v, 'Underage cost'), 80);
  near(val(id, v, 'Critical ratio'), 80 / 130, 5e-5);
  near(val(id, v, 'Exact optimum'), 200 + 40 * 0.29338, 2e-3);
  assert.equal(val(id, v, 'Best order quantity'), 212);
  near(val(id, v, 'Expected profit'), normalProfit({ ...NEWS, shortage: 20 }, 200, 40, 212), 0.01);
  near(val(id, { dist: 'list', shortage: '20' }, 'Expected profit'), 9800 - 20 * 20, 1e-6);
});

test('newsvendor: a normal curve with mass below zero is floored at zero demand and the note says so', () => {
  const id = 'newsvendor-model';
  const v = { mean: '50', sd: '40' };
  const out = calc(id, v);
  assert.match(out.note, /below zero.*52\.02 rather than 50/);
  const q = val(id, v, 'Best order quantity');
  near(val(id, v, 'Expected sales') + val(id, v, 'Expected lost sales'), 50 * 0.89435 + 40 * 0.182649, 1e-3);
  near(val(id, v, 'Expected profit'), normalProfit(NEWS, 50, 40, q), 0.01);
  assert.equal(calc(id).note, undefined);
});

test('newsvendor: impossible costs, bad ranges and bad scenario lists are explained', () => {
  const id = 'newsvendor-model';
  fails(id, { salvage: '90' }, /salvage value must be below/);
  fails(id, { price: '80' }, /does not even cover/);
  fails(id, { price: '90.0000000001' }, /too far apart/);
  fails(id, { dist: 'uniform', minD: '300', maxD: '100' }, /Maximum demand must be more/);
  fails(id, { dist: 'list', list: '100, 50\n200, 40' }, /add up to 90%/);
  fails(id, { dist: 'list', list: '-5, 50\n10, 50' }, /zero or more/);
  fails(id, { dist: 'list', list: '100, 150\n200, -50' }, /between 0 and 100/);
  fails(id, { dist: 'list', list: '100, 100' }, /at least 2/);
});

test('newsvendor helpers: scenario parsing merges and sorts, the normal loss function and the order grid', () => {
  assert.deepEqual(parseDemand('200, 50\n100, 25\n200, 25'), [{ demand: 100, prob: 0.25 }, { demand: 200, prob: 0.75 }]);
  near(normalLoss(0), 0.3989423, 1e-7);
  near(normalLoss(1), 0.0833155, 1e-7);
  near(normalLoss(-1), normalLoss(1) + 1, 1e-12);
  assert.deepEqual(orderGrid({ kind: 'uniform', lo: 0, hi: 100 }, 50), [25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75]);
  assert.ok(orderGrid({ kind: 'normal', mean: 10, sd: 40 }, 3).every((q) => q >= 0));
});

// ---------- Marketplace seller profit ----------

const SELLER = { price: 999, gst: 5, cost: 450, pack: 20, commission: 14, commBase: 'incl', fixedFee: 25, shipFee: 70, otherFee: 0, feeGst: 18, registered: true, tcs: 0.5, tds: 0.1, returnPct: 10, returnLoss: 140, ads: 30, targetMargin: 15 };

// Independent profit per order sold, written straight from the spec, and a bisection root finder (the spec's own method).
function sellerProfit(v, price) {
  const taxable = price / (1 + v.gst / 100);
  const fees = (v.commission / 100) * (v.commBase === 'incl' ? price : taxable) + v.fixedFee + v.shipFee + v.otherFee;
  const r = v.returnPct / 100;
  return (1 - r) * (taxable - fees - (v.registered ? 0 : (fees * v.feeGst) / 100) - v.cost - v.pack) - r * v.returnLoss - v.ads;
}
function bisect(f, lo, hi) {
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

test('marketplace: the defaults give a payout of ₹716.16 and a profit of ₹177.91 per order sold', () => {
  const id = 'marketplace-seller-profit-calculator';
  near(val(id, {}, 'Profit per order sold'), 177.9117, 5e-4);
  near(val(id, {}, 'Net payout'), 716.1566, 5e-4);
  near(val(id, {}, 'Profit margin'), 18.7, 0.005);
  near(val(id, {}, 'ROI'), 37.85, 0.005);
  near(val(id, {}, 'Marketplace fees'), 234.86, 1e-9);
  near(val(id, {}, 'GST on fees'), 42.2748, 1e-9);
  near(val(id, {}, 'TCS'), 4.7571, 5e-5);
  near(val(id, {}, 'TDS'), 0.9514, 5e-5);
});

test('marketplace: break-even and target-margin prices match bisection on the spec formula', () => {
  const id = 'marketplace-seller-profit-calculator';
  const be = val(id, {}, 'Break-even');
  near(be, bisect((p) => sellerProfit(SELLER, p), 0, 100 * 999), 1e-6);
  near(sellerProfit(SELLER, be), 0, 1e-9);
  const target = val(id, {}, 'Selling price for a 15% margin');
  near(target, bisect((p) => sellerProfit(SELLER, p) - (0.15 * p) / 1.05, 0, 100 * 999), 1e-6);
  const unregistered = { ...SELLER, registered: false, commBase: 'excl' };
  const raw = { registered: '', commBase: 'excl' };
  near(val(id, raw, 'Profit per order sold'), sellerProfit(unregistered, 999), 1e-9);
  near(val(id, raw, 'Break-even'), bisect((p) => sellerProfit(unregistered, p), 0, 100 * 999), 1e-6);
  assert.match(val(id, { commission: '100' }, 'Break-even'), /^Not reachable/);
  near(val(id, { cost: '0', pack: '0', ads: '0', returnLoss: '0', fixedFee: '0', shipFee: '0', commission: '0' }, 'Break-even'), 0);
  assert.equal(val(id, { cost: '0', pack: '0' }, 'ROI'), 'No cost entered');
});

test('marketplace: the waterfall table reconciles from the customer price to the payout and the profit', () => {
  const o = marketplaceOrder(SELLER);
  const s = o.steps.map(([, amount]) => amount);
  const total = (a, b) => s.slice(a, b + 1).reduce((x, y) => x + y, 0);
  near(total(0, 7), s[8], 1e-9);
  near(total(8, 12), s[13], 1e-9);
  near(total(13, 15), s[16], 1e-9);
  near(s[16], sellerProfit(SELLER, 999), 1e-9);
  const table = calc('marketplace-seller-profit-calculator').table;
  assert.equal(table.rows.length, 17);
  near(table.rows[0][2], 100);
  near(table.rows[16][1], o.profit, 1e-9);
  assert.match(marketplaceOrder({ ...SELLER, registered: false }).steps[10][0], /^Credits back: TCS, TDS$/);
});

// ---------- Volumetric weight, CBM and container load ----------

test('parcel: 40 × 30 × 20 cm ÷ 5000 = 4.8 kg, billed as 5 kg in 0.5 kg slabs, and shrinking the box saves 2.5 kg', () => {
  const id = 'volumetric-weight-cbm-calculator';
  near(val(id, {}, 'Volume per piece'), 24000);
  near(val(id, {}, 'Volumetric weight'), 4.8);
  near(val(id, {}, 'Chargeable weight per piece'), 5);
  near(val(id, {}, 'Chargeable weight for 1,000'), 5000);
  near(val(id, {}, 'Saving'), 2.5);
  const out = calc(id, { rate: '60' });
  near(out.rows.find((r) => r.label === 'Freight cost').value, 300000);
  assert.match(out.rows.find((r) => r.label.startsWith('Saving')).hint, /47\.9%.*12500 cm³/);
  const heavy = parcelWeight({ l: 40, w: 30, h: 20, unit: 'cm', actual: 7.2, divisor: 5000, roundTo: 0.5 });
  assert.equal(heavy.governs, 'actual');
  near(heavy.chargeable, 7.5);
  near(parcelWeight({ l: 40, w: 30, h: 20, unit: 'cm', actual: 1, divisor: 5000, roundTo: 0 }).chargeable, 4.8);
  near(parcelWeight({ l: 25, w: 20, h: 10, unit: 'cm', actual: 1, divisor: 5000, roundTo: 0.5 }).chargeable, 1, 1e-12);
});

test('parcel: every length unit gives the same volume, and 5000 cm³/kg matches the 139 in³/lb rule of US carriers', () => {
  const base = { l: 50, w: 40, h: 30, actual: 1, divisor: 5000, roundTo: 0 };
  const box = (unit, k) => parcelWeight({ ...base, unit, l: 50 / k, w: 40 / k, h: 30 / k });
  for (const [unit, k] of [['mm', 0.1], ['m', 100], ['in', 2.54], ['ft', 30.48]]) near(box(unit, k).volume, 60000, 1e-6);
  near(box('cm', 1).volumetric, 12, 1e-12);
  const inches = parcelWeight({ ...base, unit: 'in', l: 20, w: 16, h: 12 });
  near(inches.volumetric / 0.45359237, (20 * 16 * 12) / 139, 0.5);
});

test('container load: 0.024 m³ cartons, 40 ft at 85% usable volume, give 2,397 per container and 41.7% fill', () => {
  const id = 'volumetric-weight-cbm-calculator';
  const v = { mode: 'container' };
  assert.equal(val(id, v, 'Containers needed'), 1);
  near(val(id, v, 'CBM per carton'), 0.024);
  near(val(id, v, 'Total CBM'), 24);
  assert.equal(val(id, v, 'Cartons per container by volume'), 2397);
  assert.equal(val(id, v, 'Cartons per container by weight'), 10400);
  assert.equal(val(id, v, 'Limiting factor'), 'Volume');
  near(val(id, v, 'Fill of the last container'), 41.7, 0.05);
  near(val(id, v, 'Total weight'), 2500);
  assert.equal(containerLoad({ l: 40, w: 30, h: 20, unit: 'cm', qty: 1000, actual: 2.5, nominal: 33.2, efficiency: 85, maxPayload: 26000 }).byVolume, 1175);
});

test('container load: payload can limit the load, several containers are counted, and impossible loads are rejected', () => {
  const id = 'volumetric-weight-cbm-calculator';
  const heavy = { mode: 'container', actual: '20', qty: '2000' };
  assert.equal(val(id, heavy, 'Limiting factor'), 'Weight');
  assert.equal(val(id, heavy, 'Containers needed'), 2);
  near(val(id, heavy, 'Fill of the last container'), (700 / 1300) * 100, 0.05);
  assert.equal(val(id, { ...heavy, container: 'custom', customCbm: '10', actual: '0' }, 'Cartons per container by weight'), 'No limit: the cartons weigh nothing');
  near(val(id, { mode: 'container', unit: 'in', l: '15.748', w: '11.811', h: '7.874' }, 'CBM per carton'), 0.024, 1e-5);
  fails(id, { mode: 'container', l: '500', w: '500', h: '500' }, /does not fit/);
  fails(id, { mode: 'container', maxPayload: '1' }, /does not fit/);
  fails(id, { divisor: '0' }, /greater than 0/);
});

// ---------- Import landed cost ----------

test('landed cost: the defaults give assessable value ₹91,47,949, total duty ₹28,34,035 and ₹20,358 a unit', () => {
  const id = 'landed-cost-calculator';
  near(val(id, {}, 'CIF value'), 109125 * 83, 1e-6);
  near(val(id, {}, 'Assessable value'), 109125 * 83 * 1.01, 1e-6);
  near(val(id, {}, 'Basic customs duty'), 914794.875, 1e-6);
  near(val(id, {}, 'Social welfare surcharge'), 91479.4875, 1e-6);
  near(val(id, {}, 'IGST'), 1827760.16025, 1e-5);
  near(val(id, {}, 'Total duty payable'), 2834034.52275, 1e-5);
  near(val(id, {}, 'Landed cost, total'), 10179223.1125, 1e-5);
  near(val(id, {}, 'Landed cost per unit'), 20358.446225, 1e-6);
  near(val(id, {}, 'Duty as'), 34.14, 0.005);
  near(val(id, {}, 'Landed cost above'), 22.64, 0.005);
  assert.equal(calc(id).rows.some((r) => r.label.startsWith('Margin')), false);
});

test('landed cost: a rupee invoice of ₹10 lakh with 7.5% BCD, 10% SWS and 18% IGST cascades to ₹13,04,637', () => {
  const id = 'landed-cost-calculator';
  const w = { goods: '1000000', fx: '1', freight: '0', bcd: '7.5', clearing: '0', qty: '1' };
  near(val(id, w, 'Assessable value'), 1021362.5, 1e-6);
  near(val(id, w, 'Total duty payable'), 283274.889375, 1e-6);
  near(val(id, { ...w, igstCredit: '' }, 'Landed cost per unit'), 1304637.389375, 1e-6);
  near(val(id, w, 'Landed cost per unit'), 1105624.90625, 1e-6);
  const l = landedCost({ goods: 1e6, fx: 1, freight: 0, insurance: 1.125, landing: 1, bcd: 7.5, sws: 10, otherDuty: 0, igst: 18, clearing: 0, qty: 1, igstCredit: false });
  near(l.landed, 1021362.5 * (1 + 0.075 * 1.1) * 1.18, 1e-6);
});

test('landed cost: other duties join the IGST base, a non-creditable IGST joins the cost and the margin follows the selling price', () => {
  const id = 'landed-cost-calculator';
  const w = { goods: '1000', fx: '1', freight: '0', insurance: '0', landing: '0', bcd: '10', sws: '0', otherDuty: '5', igst: '12', clearing: '100', qty: '10', igstCredit: '' };
  near(val(id, w, 'Other duties'), 50, 1e-9);
  near(val(id, w, 'IGST'), 1150 * 0.12, 1e-9);
  near(val(id, w, 'Landed cost, total'), 1000 + 100 + 50 + 138 + 100, 1e-9);
  near(val(id, { ...w, sellPrice: '150' }, 'Margin per unit'), 150 - 138.8, 1e-9);
  const d = { sellPrice: '30000' };
  near(val(id, d, 'Margin per unit'), 30000 - 20358.446225, 1e-6);
  near(val(id, d, 'Margin on the selling price'), 32.14, 0.005);
  near(val(id, d, 'Markup on landed cost'), 47.36, 0.005);
});

test('landed cost: with no duty, freight or clearing the landed cost is the invoice, and the table adds up to it', () => {
  const id = 'landed-cost-calculator';
  const bare = { fx: '1', freight: '0', insurance: '0', landing: '0', bcd: '0', sws: '0', igst: '0', clearing: '0', qty: '4', goods: '2000' };
  near(val(id, bare, 'Landed cost per unit'), 500, 1e-9);
  near(val(id, bare, 'Duty as'), 0, 1e-9);
  for (const igstCredit of ['1', '']) {
    const rows = calc(id, { igstCredit }).table.rows;
    const total = rows.pop();
    near(rows.reduce((s, r) => s + r[2], 0), total[2], 0.05);
    near(rows.reduce((s, r) => s + r[4], 0), 100, 0.05);
  }
});

test('landed cost: impossible values are rejected', () => {
  const id = 'landed-cost-calculator';
  fails(id, { goods: '0' }, /greater than 0/);
  fails(id, { fx: '0' }, /greater than 0/);
  fails(id, { qty: '0' }, /at least 1/);
  fails(id, { qty: '2.5' }, /whole number/);
  fails(id, { insurance: '150' }, /at most 100/);
  fails(id, { bcd: '-1' }, /at least 0/);
  fails(id, { sellPrice: '0' }, /greater than 0/);
});

// ---------- Multi-rate GST invoice ----------

const bill = (lines, more = {}) => ({ lines, round: 'none', ...more });

test('GST invoice: 2 × ₹500 at 18% gives taxable ₹1,000, CGST ₹90, SGST ₹90 and ₹1,180', () => {
  const id = 'gst-invoice-multi-rate';
  const v = bill('Widget, 2, 500, 18');
  assert.equal(val(id, v, 'Grand total'), 1180);
  assert.equal(val(id, v, 'Taxable value'), 1000);
  assert.equal(val(id, v, 'CGST'), 90);
  assert.equal(val(id, v, 'SGST'), 90);
  assert.equal(val(id, v, 'GST 18%'), 180);
  assert.deepEqual(calc(id, v).table.rows, [['Widget', 2, 1000, 18, 180, 1180]]);
});

test('GST invoice: rates that include GST give back the same price, with the tax taken out of it', () => {
  const id = 'gst-invoice-multi-rate';
  const v = bill('Widget, 1, 1180, 18', { priceMode: 'incl' });
  assert.equal(val(id, v, 'Taxable value'), 1000);
  assert.equal(val(id, v, 'GST 18%'), 180);
  assert.equal(val(id, v, 'Grand total'), 1180);
  const odd = gstInvoice(parseInvoiceLines('Gadget, 3, 33.33, 12'), { inter: false, inclusive: true, cess: 0, freight: 0, freightGst: 18, rounding: 'none' });
  assert.equal(odd.items[0].total, 99.99);
  assert.equal(odd.grand, 99.99);
});

test('GST invoice: the odd paisa of a rate goes to SGST', () => {
  const id = 'gst-invoice-multi-rate';
  const v = bill('Item, 1, 100.10, 5');
  assert.equal(val(id, v, 'GST 5%'), 5.01);
  assert.equal(val(id, v, 'CGST'), 2.5);
  assert.equal(val(id, v, 'SGST'), 2.51);
  assert.match(calc(id, v).rows.find((r) => r.label === 'GST 5%').hint, /CGST ₹2\.50 \+ SGST ₹2\.51/);
});

test('GST invoice: a line discount comes off before the tax (3 × ₹99.99 less 7.5% at 12% is ₹310.77)', () => {
  const id = 'gst-invoice-multi-rate';
  const v = bill('Item, 3, 99.99, 12, 7.5');
  assert.equal(val(id, v, 'Taxable value'), 277.47);
  assert.equal(val(id, v, 'GST 12%'), 33.3);
  assert.equal(val(id, v, 'Grand total'), 310.77);
});

test('GST invoice: the defaults give ₹17,439 after a ₹0.01 round-off, with CGST ₹1,042.49 and SGST ₹1,042.50', () => {
  const id = 'gst-invoice-multi-rate';
  assert.equal(val(id, {}, 'Taxable value'), 15354);
  assert.equal(val(id, {}, 'CGST'), 1042.49);
  assert.equal(val(id, {}, 'SGST'), 1042.5);
  assert.equal(val(id, {}, 'Round-off'), 0.01);
  assert.equal(val(id, {}, 'Grand total'), 17439);
  assert.equal(val(id, {}, 'GST 5%'), 261.05);
  assert.equal(val(id, {}, 'GST 18%'), 1823.94);
  const rates = calc(id).rows.filter((r) => /^GST \d+%$/.test(r.label)).map((r) => r.label);
  assert.deepEqual(rates, ['GST 5%', 'GST 18%']);
});

test('GST invoice: supply to another state is all IGST', () => {
  const id = 'gst-invoice-multi-rate';
  const rows = calc(id, { supply: 'inter' }).rows;
  assert.equal(rows.some((r) => r.label === 'CGST' || r.label === 'SGST'), false);
  near(val(id, { supply: 'inter' }, 'IGST'), 2084.99, 1e-9);
  assert.doesNotMatch(rows.find((r) => r.label === 'GST 5%').hint, /CGST/);
  assert.equal(val(id, { supply: 'inter' }, 'Grand total'), val(id, {}, 'Grand total'));
});

test('GST invoice: cess goes on top of the taxable value, also when rates include GST, and freight is taxed at its own rate', () => {
  const id = 'gst-invoice-multi-rate';
  const base = bill('Tobacco, 1, 1000, 28', { cess: '12' });
  assert.equal(val(id, base, 'Cess'), 120);
  assert.equal(val(id, base, 'Grand total'), 1400);
  assert.equal(val(id, bill('Tobacco, 1, 1280, 28', { cess: '12', priceMode: 'incl' }), 'Grand total'), 1400);
  const shipped = bill('Widget, 2, 500, 18', { freight: '100', freightGst: '18' });
  assert.equal(val(id, shipped, 'Freight with its GST'), 118);
  assert.equal(val(id, shipped, 'GST 18%'), 198);
  assert.equal(val(id, shipped, 'Grand total'), 1298);
  assert.equal(val(id, bill('Widget, 2, 500, 18', { freight: '100', freightGst: '5' }), 'GST 5%'), 5);
  assert.deepEqual(calc(id, shipped).table.rows.at(-1), ['Freight and other charges', '', 100, 18, 18, 118]);
  assert.equal(calc(id, base).table.head.includes('Cess'), true);
});

test('GST invoice: rounding to the rupee shows a signed round-off and the lines add up to the total before it', () => {
  const id = 'gst-invoice-multi-rate';
  const down = bill('Pen, 1, 100.40, 0', { round: 'rupee' });
  assert.equal(val(id, down, 'Grand total'), 100);
  near(val(id, down, 'Round-off'), -0.4, 1e-9);
  near(val(id, bill('Pen, 1, 100.50, 0', { round: 'rupee' }), 'Grand total'), 101, 1e-9);
  for (const extra of [{}, { supply: 'inter', priceMode: 'incl', cess: '1', freight: '77.7' }]) {
    const out = calc(id, { ...extra, round: 'none' });
    near(out.table.rows.reduce((s, r) => s + r[r.length - 1], 0), out.rows[0].value, 1e-9);
  }
  assert.equal(calc(id, bill('Pen, 1, 100.40, 0')).rows.some((r) => r.label === 'Round-off'), false);
});

test('GST invoice: paise reconcile exactly on pseudo-random invoices', () => {
  let seed = 12345;
  const next = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const rates = [0, 0.25, 3, 5, 12, 18, 28];
  for (let k = 0; k < 300; k++) {
    const text = Array.from({ length: 1 + Math.floor(next() * 6) }, (_, i) => `Item ${i + 1}, ${1 + Math.floor(next() * 20)}, ${(next() * 2000).toFixed(2)}, ${rates[Math.floor(next() * rates.length)]}, ${Math.floor(next() * 4) * 5}`).join('\n');
    const lines = parseInvoiceLines(text);
    const opts = { inter: next() < 0.3, inclusive: next() < 0.5, cess: next() < 0.3 ? 5 : 0, freight: next() < 0.5 ? +(next() * 500).toFixed(2) : 0, freightGst: 18, rounding: 'rupee' };
    const g = gstInvoice(lines, opts);
    const paise = (x) => Math.round(x * 100);
    const lineTax = paise(g.items.reduce((s, x) => s + x.tax, 0) + g.freightTax);
    assert.equal(paise(g.tax), lineTax, text);
    assert.equal(paise(g.cgst) + paise(g.sgst) + paise(g.igst), paise(g.tax));
    if (!opts.inter) assert.ok(paise(g.sgst) - paise(g.cgst) >= 0 && paise(g.sgst) - paise(g.cgst) <= g.byRate.length, text);
    assert.equal(paise(g.taxableItems) + paise(g.freight) + paise(g.tax) + paise(g.cess), paise(g.subtotal), text);
    assert.equal(paise(g.grand), paise(g.subtotal) + paise(g.roundOff));
    assert.equal(paise(g.grand) % 100, 0);
    assert.ok(Math.abs(g.roundOff) <= 0.5 + 1e-9);
    if (opts.inclusive && !opts.cess) g.items.forEach((x, i) => near(x.total, lines[i].qty * lines[i].rate * (1 - lines[i].discount / 100), 0.0051));
  }
});

test('GST invoice: bad lines and impossible values are explained', () => {
  const id = 'gst-invoice-multi-rate';
  fails(id, bill('Widget, 0, 500, 18'), /Line 1: the quantity must be more than zero/);
  fails(id, bill('Widget, 1, -5, 18'), /rate must be zero or more/);
  fails(id, bill('Widget, 1, 500, 101'), /GST must be between 0 and 100%/);
  fails(id, bill('Widget, 1, 500, 18, 101'), /discount must be between 0 and 100%/);
  fails(id, bill('Widget, 1e6, 1e6, 18'), /amount is too large/);
  fails(id, bill('Widget, 1, 500'), /expected a name and 3–4 numbers/);
  fails(id, bill('Widget, one, 500, 18'), /is not a number/);
  fails(id, bill('Widget, 1, 500, 18\nBad line, 2'), /Line 2/);
  fails(id, bill(Array.from({ length: 101 }, () => 'Widget, 1, 5, 18').join('\n')), /at most 100/);
  fails(id, bill('# nothing here'), /at least 1/);
});

// ---------- Earned value management ----------

test('EVM: the defaults give CPI 0.857, SPI 0.90, EAC ≈ 583,333 and TCPI 1.10', () => {
  const id = 'earned-value-management';
  near(val(id, {}, 'Cost performance'), 0.857, 5e-4);
  near(val(id, {}, 'Schedule performance'), 0.9, 1e-12);
  near(val(id, {}, 'Estimate at completion'), 583333.33, 0.01);
  near(val(id, {}, 'Estimate to complete'), 373333.33, 0.01);
  near(val(id, {}, 'Variance at completion'), -83333.33, 0.01);
  near(val(id, {}, 'Cost variance'), -30000);
  near(val(id, {}, 'Schedule variance'), -20000);
  near(val(id, {}, 'TCPI to finish within the BAC'), 1.103, 5e-4);
  near(val(id, {}, 'TCPI to finish within the EAC'), 0.857, 5e-4);
  near(val(id, {}, 'Work complete'), 36);
  near(val(id, {}, 'Budget spent'), 42);
  assert.equal(val(id, {}, 'Status'), 'Over budget and behind schedule');
});

test('EVM: all four EAC methods and a textbook example (BAC 1,000,000, PV 500,000, EV 400,000, AC 450,000)', () => {
  const book = { bac: 1000000, pv: 500000, ev: 400000, ac: 450000, method: 'cpi' };
  const e = evm(book);
  near(e.cpi, 0.8889, 5e-5);
  near(e.spi, 0.8);
  near(e.eac, 1125000, 1e-6);
  near(e.etc, 675000, 1e-6);
  near(e.vac, -125000, 1e-6);
  near(e.tcpiBudget, 600000 / 550000, 1e-12);
  const mine = { bac: 500000, pv: 200000, ev: 180000, ac: 210000 };
  near(evm({ ...mine, method: 'budget' }).eac, 530000, 1e-6);
  near(evm({ ...mine, method: 'both' }).eac, 210000 + 320000 / ((180 / 210) * 0.9), 1e-6);
  near(evm({ ...mine, method: 'bottom', etcBottom: 400000 }).eac, 610000, 1e-6);
  near(evm({ ...mine, method: 'bottom', etcBottom: 400000 }).tcpiEac, 320000 / 400000, 1e-12);
  assert.equal(val('earned-value-management', { ev: '260000', pv: '250000', ac: '240000' }, 'Status'), 'Under budget and ahead of schedule');
  assert.equal(val('earned-value-management', { ev: '200000', pv: '200000', ac: '200000' }, 'Status'), 'On budget and on schedule');
});

test('EVM: impossible combinations and unusable ratios are explained', () => {
  const id = 'earned-value-management';
  fails(id, { ev: '600000' }, /cannot be more than the budget/);
  fails(id, { pv: '600000' }, /cannot be more than the budget/);
  fails(id, { eacMethod: 'bottom' }, /bottom-up/);
  fails(id, { ev: '0' }, /Earned value is zero/);
  assert.match(val(id, { ac: '500000' }, 'TCPI to finish within the BAC'), /^Not possible/);
  near(val(id, { ev: '0', eacMethod: 'budget' }, 'Estimate at completion'), 710000);
  assert.match(val(id, { eacMethod: 'bottom', etcBottom: '0' }, 'TCPI to finish within the EAC'), /^Not meaningful/);
});
