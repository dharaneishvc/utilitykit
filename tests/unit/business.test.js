import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { normCdf, normInv, twoProportionZ, mmc } from '../../site/src/lib/business-stats.js';

const tools = await loadTools({ cats: ['business'], strict: true });
const byId = Object.fromEntries(tools.map((t) => [t.id, t]));

function calc(id, over = {}) {
  const t = byId[id];
  assert.ok(t, `missing tool ${id}`);
  const raw = { ...defaults(t) };
  for (const [k, v] of Object.entries(over)) {
    assert.ok(k in raw, `${id} has no input ${k}`);
    raw[k] = String(v);
  }
  return run(t, raw);
}
function row(res, label) {
  assert.ok(res.ok, `expected ok, got ${res.error}`);
  const r = res.out.rows.find((x) => x.label === label);
  assert.ok(r, `row ${label} not in ${res.out.rows.map((x) => x.label)}`);
  return r.value;
}
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (±${tol})`);

test('lib: normal distribution', () => {
  near(normCdf(1.96), 0.975, 1e-4);
  near(normCdf(-1), 0.158655, 1e-5);
  near(normInv(0.95), 1.644854, 1e-5);
  near(normInv(0.5), 0, 1e-9);
  assert.ok(Number.isNaN(normInv(1)));
});

test('lib: two-proportion z-test', () => {
  const r = twoProportionZ(5000, 250, 5000, 300);
  near(r.z, 2.1932, 1e-4);
  near(r.pTwo, 0.0283, 1e-4);
});

test('lib: M/M/c queue', () => {
  const one = mmc(2, 3, 1);
  near(one.wq, 2 / 3, 1e-9);
  near(one.lq, 4 / 3, 1e-9);
  near(mmc(2, 3, 2).lq, 1 / 12, 1e-9);
  assert.equal(mmc(3, 3, 1), null);
});

test('invoicing tools', () => {
  const r = calc('invoice-total-calculator', { lines: 'A, 2, 100\nB, 1, 50', disc: 10, tax: 18, ship: 0 });
  near(row(r, 'Subtotal'), 250);
  near(row(r, 'Grand total'), 265.5);
  const discounted = calc('invoice-total-calculator', {
    lines: 'A, 2, 100, 10\nB, 1, 50', disc: 10, tax: 18, ship: 0, rounding: 'rupee',
  });
  near(row(discounted, 'Subtotal'), 230);
  near(row(discounted, 'Grand total'), 244);
  near(row(discounted, 'Round-off'), -0.26);
  assert.deepEqual(discounted.out.table.head, ['Item', 'Qty', 'Price', 'Line discount %', 'Amount']);
  assert.equal(discounted.out.table.rows[1][3], 0);
  assert.equal(calc('invoice-total-calculator', { lines: 'A, 1, 100, 101' }).ok, false);
  assert.equal(calc('invoice-total-calculator', { lines: '' }).ok, false);
  near(row(calc('combined-sales-tax-calculator'), 'Sales tax'), 20.63);
});

test('marketing tools', () => {
  near(row(calc('nps-calculator'), 'NPS'), 45);
  assert.equal(calc('nps-calculator', { pro: 0, pas: 0, det: 0 }).ok, false);
  near(row(calc('ab-test-significance'), 'p-value'), 0.0283, 1e-4);
  near(row(calc('conversion-rate-calculator'), 'Conversion rate'), 2.25);
});

test('operations tools', () => {
  near(row(calc('eoq-calculator'), 'EOQ'), 948.7, 0.05);
  near(row(calc('safety-stock-calculator'), 'Safety stock'), 52.2, 0.05);
  near(row(calc('littles-law-calculator', { solve: 'W', L: 40, lam: 8 }), 'Time in system (W)'), 5);
  assert.equal(calc('queue-wait-time-calculator', { lam: 60, mu: 12, c: 5 }).ok, false);
  near(row(calc('churn-rate-calculator'), 'Churn rate'), 7.5);
  near(row(calc('cap-table-dilution'), 'Investor ownership'), 20);
});

test('shift roster fills every slot', () => {
  const r = calc('shift-roster-generator');
  assert.ok(r.ok);
  near(row(r, 'Total shifts'), 14 * 3 * 2);
  assert.equal(r.out.table.rows.length, 14);
});
