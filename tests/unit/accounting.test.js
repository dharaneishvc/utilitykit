import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run, defaults } from '../../site/src/core/engine.js';
import {
  blackScholes, equivalentUnits, fstr, parseFrac, parseRatio, ratioText, valueInventory,
} from '../../site/src/lib/accounting-core.js';

const tools = await loadTools({ cats: ['accounting'], strict: true });
const byId = new Map(tools.map((tool) => [tool.id, tool]));

function calc(id, overrides = {}) {
  const tool = byId.get(id);
  assert.ok(tool, `missing accounting tool ${id}`);
  const input = { ...defaults(tool) };
  for (const [key, value] of Object.entries(overrides)) {
    assert.ok(key in input, `${id} has no input ${key}`);
    input[key] = String(value);
  }
  return run(tool, input);
}

function row(result, label) {
  assert.ok(result.ok, `expected success, got ${result.error}`);
  const found = result.out.rows.find((item) => item.label === label);
  assert.ok(found, `missing result row "${label}"`);
  return found.value;
}

const near = (actual, expected, tolerance = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected} (±${tolerance})`);

test('accounting tool ids are unique and the stock-level tool has no re-order row', () => {
  assert.equal(new Set(tools.map((tool) => tool.id)).size, tools.length);
  const levels = calc('inventory-stock-levels');
  assert.ok(levels.ok);
  assert.equal(levels.out.rows.some((item) => item.label === 'Re-order level'), false);
});

test('NCERT accounting equation, inventory and partnership references', () => {
  near(row(calc('accounting-equation', { find: 'c', a: 1000, l: 400, tx: '' }), 'Capital'), 600);
  const trial = calc('trial-balance-check', { rows: 'Cash, 100, 0\nCapital, 0, 100' });
  assert.equal(row(trial, 'Trial balance'), 'Agrees (debits = credits)');
  near(row(calc('bank-reconciliation-statement'), 'Balance as per pass book'), 54700);
  const fifo = calc('inventory-valuation-fifo-lifo', { method: 'fifo' });
  near(row(fifo, 'Closing stock value'), 1750);
  near(row(fifo, 'Cost of materials issued (COGS)'), 7150);
  near(row(calc('inventory-valuation-fifo-lifo', { method: 'lifo' }), 'Closing stock value'), 1400);
  near(row(calc('inventory-valuation-fifo-lifo', { method: 'avg' }), 'Closing stock value'), 1596);
  near(row(calc('partnership-profit-sharing'), 'C'), 25000);
  assert.equal(calc('inventory-valuation-fifo-lifo', { rows: 'Opening, 10, 5\nIssue, 11' }).ok, false);
});

test('Class 12 partnership and company-account references', () => {
  near(row(calc('interest-on-capital'), 'Total interest on capital'), 62000);
  near(row(calc('interest-on-drawings'), 'Interest on drawings'), 1950);
  assert.equal(row(calc('new-profit-sharing-ratio'), 'New profit sharing ratio'), '12 : 8 : 5');
  near(row(calc('goodwill-valuation'), 'Goodwill — Average profit × years\' purchase'), 300000);
  near(row(calc('revaluation-account'), 'Revaluation profit'), 43000);
  near(row(calc('share-issue-calculator'), 'Share capital (called and paid)'), 1000000);
  near(row(calc('share-issue-calculator'), 'Excess adjusted towards allotment'), 90000);
  near(row(calc('share-forfeiture-reissue'), 'Capital reserve (gain on reissue)'), 3200);
  near(row(calc('comparative-statement'), 'Items compared'), 5);
  near(row(calc('cash-flow-operating-activities'), 'Net cash from operating activities'), 281000);
});

test('BCom financial statement and cost accounting references', () => {
  const ratios = calc('ratio-analysis');
  near(row(ratios, 'Current ratio'), 2.5);
  near(row(ratios, 'Quick ratio'), 1.5);
  near(row(ratios, 'Debt–equity ratio'), 0.5);
  near(row(ratios, 'ROCE %'), 28);
  near(row(calc('common-size-statement'), 'Base amount (100%)'), 1000000);
  const costSheet = calc('cost-sheet');
  near(row(costSheet, 'Cost of sales'), 380000);
  near(row(costSheet, 'Profit'), 76000);
  near(row(calc('marginal-costing-cvp'), 'Break-even sales (₹)'), 500000);
  near(row(calc('overhead-absorption-rate'), 'Overhead charged to the job'), 1800);
  near(row(calc('labour-incentive-plans'), 'Halsey (50% of time saved)'), 2200);
  near(row(calc('machine-hour-rate'), 'Machine hour rate'), 134);
  const material = calc('material-variances');
  near(row(material, 'Material cost variance'), 200);
  near(row(calc('labour-variances'), 'Labour cost variance'), -6200);
  near(row(calc('overhead-variances'), 'Variable OH cost variance'), -4000);
  near(row(calc('process-costing-equivalent-units'), 'Total cost per equivalent unit'), 23.6333, 0.001);
  near(row(calc('economic-batch-quantity'), 'Economic batch quantity'), Math.sqrt((2 * 24000 * 1500) / (3 * 0.75)), 0.02);
  near(row(calc('inventory-stock-levels'), 'Minimum stock level'), 600);
  near(row(calc('inventory-stock-levels'), 'Maximum stock level'), 2500);
  near(row(calc('labour-turnover-rate'), 'Separation method'), 7.5);
});

test('CA and MBA capital-budgeting references', () => {
  near(row(calc('wacc-calculator'), 'WACC'), 11.425);
  near(row(calc('cost-of-equity', { method: 'capm' }), 'Cost of equity'), 14.2);
  near(row(calc('cost-of-debt-preference', { kind: 'debt', red: 'red' }), 'After-tax cost of debt (approximation)'), 9.5);
  near(row(calc('dividend-discount-model', { model: 'gordon' }), 'Intrinsic value P₀'), 176.6666667, 1e-6);
  near(row(calc('operating-financial-leverage'), 'Degree of operating leverage (DOL)'), 2);
  near(row(calc('operating-financial-leverage'), 'Degree of financial leverage (DFL)'), 1.5);
  near(row(calc('eps-ebit-indifference'), 'Indifference EBIT'), 240000);
  near(row(calc('accounting-rate-of-return'), 'ARR on average investment'), 29.09);
  near(row(calc('mirr-calculator', { flows: '-100, 60, 60', fr: 0, rr: 0 }), 'MIRR'), 9.54);
  near(row(calc('equivalent-annual-annuity', { r: 10, a: '-100, 110', b: '' }), 'EAA — project A'), 0);
  const pi = calc('profitability-index', { r: 0, flows: '-100, 30, 40, 50' });
  near(row(pi, 'Profitability index'), 1.2);
  near(row(pi, 'Net present value'), 20);
  const payback = calc('discounted-payback-period', { r: 0, flows: '-100, 30, 40, 50' });
  near(row(payback, 'Discounted payback period'), 2.6);
  near(row(calc('two-asset-portfolio'), 'Portfolio expected return'), 10.4);
  near(row(calc('risk-adjusted-return-ratios'), 'Sharpe ratio'), 8 / 18, 1e-4);
  near(row(calc('beta-from-returns', { stock: '0, 2, 4, 6', mkt: '0, 1, 2, 3' }), 'Beta'), 2);
  near(row(calc('black-scholes-option', { s: 100, k: 100, days: 365, r: 5, vol: 20, q: 0 }), 'Call price'), 10.4506, 0.01);
  assert.match(row(calc('put-call-parity'), 'Parity'), /^Holds/);
  near(row(calc('futures-fair-price', { s: 2000, r: 7, days: 30, y: 0, div: 0 }), 'Fair futures price'), 2011.51);
  near(row(calc('bond-duration-convexity', { face: 1000, c: 10, y: 10, n: 1, m: '1', dy: 0 }), 'Macaulay duration'), 1);
  near(row(calc('interest-rate-parity', { spot: 84, rh: 7, rf: 3, days: 365 }), 'Forward rate'), 84 * 1.07 / 1.03, 1e-4);
  near(row(calc('implied-forward-rate', { r1: 6, t1: 1, r2: 7, t2: 2 }), 'Forward rate from year 1 to 2 (annual)'), 8.01);
  assert.equal(calc('discounted-payback-period', { r: 20, flows: '-100, 10, 10' }).out.rows[0].value, 'Not recovered within the entered cash-flow horizon');
});

test('partnership fractions, inventory ledger and option-pricing helper references', () => {
  assert.equal(fstr(parseFrac('20%')), '1/5');
  assert.equal(ratioText(parseRatio('1/2 : 1/3 : 1/6')), '3 : 2 : 1');
  assert.throws(() => parseFrac('1/0'), /denominator cannot be zero/);
  const inventory = valueInventory([{ type: 'in', qty: 10, rate: 2 }, { type: 'out', qty: 4 }], 'fifo');
  near(inventory.cogs, 8);
  near(inventory.closingValue, 12);
  near(equivalentUnits({ opening: { units: 100, pct: 40 }, introduced: 900, closing: { units: 100, pct: 50 }, method: 'avg' }).eu, 950);
  near(blackScholes({ S: 100, K: 100, T: 1, r: 0.05, sigma: 0.2 }).call, 10.45058, 0.001);
});
