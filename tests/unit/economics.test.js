import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { giniFromShares, linearMarket, priceIndices } from '../../site/src/lib/economics-core.js';

const tools = await loadTools({ cats: ['economics'], strict: true });
const byId = new Map(tools.map((tool) => [tool.id, tool]));

function calc(id, overrides = {}) {
  const tool = byId.get(id);
  assert.ok(tool, `missing economics tool ${id}`);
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

test('economics tool ids are unique', () => {
  assert.equal(new Set(tools.map((tool) => tool.id)).size, tools.length);
});

test('NCERT demand, supply and production references', () => {
  near(row(calc('price-elasticity-of-demand', { method: 'pct', p1: 10, p2: 12, q1: 100, q2: 80 }), 'Elasticity'), -1);
  near(row(calc('income-elasticity-of-demand', { y1: 100, y2: 200, q1: 10, q2: 30 }), 'Income elasticity'), 2);
  near(row(calc('cross-price-elasticity', { py1: 20, py2: 25, qx1: 10, qx2: 15 }), 'Cross elasticity'), 2);
  near(row(calc('price-elasticity-of-supply', { method: 'pct', p1: 10, p2: 12, q1: 100, q2: 120 }), 'Elasticity of supply'), 1);
  const eq = calc('market-equilibrium-linear', { a: 100, b: 2, c: 10, d: 3 });
  near(row(eq, 'Equilibrium price P*'), 18);
  near(row(eq, 'Equilibrium quantity Q*'), 64);
  near(row(eq, 'Consumer surplus'), 1024);
  near(row(eq, 'Producer surplus'), 666);
  const tax = calc('tax-incidence-deadweight-loss', { a: 100, b: 2, c: 10, d: 3, t: 5 });
  near(row(tax, 'Price paid by buyers'), 21);
  near(row(tax, 'Price received by sellers'), 16);
  near(row(tax, 'Tax revenue'), 290);
  near(row(tax, 'Deadweight loss'), 15);
  near(row(calc('price-ceiling-floor', { a: 100, b: 2, c: 10, d: 3, kind: 'ceiling', pc: 15 }), 'Shortage'), 15);
  near(row(calc('product-schedule-tp-ap-mp', { tp: '10, 24, 36' }), 'Maximum AP'), 12);
  near(row(calc('cost-schedule-tc-ac-mc', { xs: '20, 30, 45' }), 'Minimum ATC'), 35);
  near(row(calc('revenue-schedule-tr-ar-mr', { xs: '10, 9, 8' }), 'Maximum total revenue'), 24);
  const monopoly = calc('profit-maximisation-mr-mc', { market: 'monopoly', a: 100, b: 2, c: 10, d: 0.5, f: 200 });
  near(row(monopoly, 'Profit-maximising output Q*'), 18);
  near(row(monopoly, 'Price'), 64);
  near(row(monopoly, 'Profit'), 610);
  near(row(calc('cobb-douglas-production', { A: 1, L: 4, K: 9, al: 0.5, be: 0.5 }), 'Output Q'), 6);
  near(row(calc('cobb-douglas-utility-maximisation', { a: 1, b: 1, m: 120, px: 2, py: 3 }), 'Optimal X'), 30);
  near(row(calc('budget-line-calculator', { m: 100, px: 5, py: 10, x: '', y: '' }), 'Max quantity of good 1 (x-intercept)'), 20);
  near(row(calc('firm-shutdown-break-even', { p: 40, q: 100, tfc: 1500, tvc: 3500 }), 'AVC'), 35);
});

test('NCERT national income and macroeconomic references', () => {
  const gdp = calc('gdp-expenditure-method');
  near(row(gdp, 'GDP at market price'), 1700);
  near(row(gdp, 'National income (NNP at factor cost)'), 1460);
  near(row(calc('gdp-income-method'), 'NDP at factor cost (domestic income)'), 1460);
  near(row(calc('value-added-method'), 'GDP at market price (Σ GVAmp)'), 1800);
  near(row(calc('national-income-aggregates'), 'National income (NNP at factor cost)'), 1460);
  near(row(calc('personal-disposable-income'), 'Personal disposable income (PDI)'), 4450);
  near(row(calc('real-nominal-gdp-deflator'), 'GDP deflator'), 150);
  near(row(calc('gdp-growth-per-capita', { g1: 100, g2: 121, p1: 100, p2: 110, yrs: 2 }), 'GDP growth rate (per year)'), 10);
  near(row(calc('inflation-rate-cpi', { c1: 100, c2: 110, yrs: 1 }), 'Annual inflation rate'), 10);
  near(row(calc('fisher-equation-calculator', { find: 'real', nominal: 8, inflation: 4 }), 'Real interest rate (exact Fisher)'), 3.85);
  near(row(calc('investment-multiplier', { by: 'mpc', x: 0.8, di: 1000 }), 'Change in income ΔY'), 5000);
  near(row(calc('fiscal-multipliers', { mpc: 0.8, t: 0, dg: 100, dt: 100, dtr: 0 }), 'Total change in income ΔY'), 100);
  near(row(calc('money-multiplier-credit-creation', { lrr: 20 }), 'Deposit multiplier (1/LRR)'), 5);
  near(row(calc('quantity-theory-of-money', { find: 'y', m: 50, v: 6, p: 2 }), 'Real output Y'), 150);
  near(row(calc('government-deficit-measures'), 'Fiscal deficit'), 1500);
  near(row(calc('real-wage-index'), 'Current real wage (base-year prices)'), 24000);
  near(row(calc('unemployment-rate-lfpr', { e: 4800, u: 200 }), 'Unemployment rate'), 4);
  near(row(calc('okuns-law-output-gap', { pot: 1000, u: 7, un: 5, beta: 2 }), 'Output gap'), -4);
});

test('BCom development economics and index-number references', () => {
  const index = priceIndices([[2, 10, 3, 10], [1, 20, 2, 25]]);
  near(index.laspeyres, 175);
  near(index.paasche, 177.7777778, 1e-6);
  near(index.fisher, Math.sqrt(175 * 177.7777778), 1e-5);
  near(giniFromShares([10, 20, 30, 40]).gini, 0.25);
  assert.throws(() => giniFromShares([40, 30, 20, 10]), /must not decrease/);
  const gini = calc('gini-coefficient-lorenz', { mode: 'list', xs: '1, 1, 1, 1' });
  near(row(gini, 'Gini coefficient'), 0);
  near(row(calc('ppp-exchange-rate', { ph: 400, pf: 5 }), 'PPP exchange rate (home per foreign)'), 80);
  near(row(calc('terms-of-trade', { px: 120, pm: 100 }), 'Net barter terms of trade'), 120);
  near(row(calc('bop-current-account'), 'Current account deficit'), 30);
  assert.match(row(calc('comparative-advantage'), 'Specialisation'), /England → Cloth; Portugal → Wine/);
  near(row(calc('price-index-numbers', { rows: 'A, 2, 10, 3, 10\nB, 1, 20, 2, 25' }), 'Laspeyres index'), 175);
  near(row(calc('herfindahl-hirschman-index', { xs: '50, 30, 20' }), 'HHI'), 3800);
});

test('market and index helpers reject invalid assumptions', () => {
  near(linearMarket({ a: 100, b: 2, c: 10, d: 3 }).p, 18);
  assert.throws(() => linearMarket({ a: 10, b: 0, c: 2, d: 1 }), /Slopes/);
  assert.throws(() => priceIndices([[0, 1, 1, 1]]), /Prices must be positive/);
  assert.equal(calc('price-elasticity-of-demand', { p1: 10, p2: 10 }).ok, false);
  assert.equal(calc('fisher-equation-calculator', { find: 'real', nominal: -100, inflation: 2 }).ok, false);
});
