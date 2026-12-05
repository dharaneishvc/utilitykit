import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { pmt, fv, pv, nper, rate, npv, irr, xirr, amortize, depreciation, parseRows, effRate } from '../../site/src/lib/finance-core.js';

const tools = await loadTools({ cats: ['finance'], strict: true });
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

test('lib: spreadsheet TVM functions', () => {
  near(pmt(0.09 / 12, 240, 1e6), -8997.26);
  near(fv(0.06 / 12, 10, -200, -500, 1), 2581.40);
  near(pv(0.08 / 12, 240, 500), -59777.15);
  near(nper(0.01, -100, -1000, 10000, 1), 59.67);
  near(rate(48, -200, 8000), 0.0077014, 1e-6);
  near(effRate(0.12, 12), 0.126825, 1e-6);
});

test('lib: NPV, IRR, XIRR', () => {
  near(npv(0.1, [-10000, 3000, 4200, 6800], false), 1188.44);
  near(irr([-70000, 12000, 15000, 18000, 21000, 26000]), 0.0866309, 1e-6);
  const d = (s) => Date.parse(s);
  const flows = [['2008-01-01', -10000], ['2008-03-01', 2750], ['2008-10-30', 4250], ['2009-02-15', 3250], ['2009-04-01', 2750]].map(([t, amt]) => ({ t: d(t), amt }));
  near(xirr(flows), 0.3733625, 1e-6);
  assert.throws(() => irr([100, 200, 300]));
});

test('lib: amortize and prepayment', () => {
  const rows = amortize(1e6, 9, 240);
  assert.equal(rows.length, 240);
  near(rows[0].payment, 8997.26);
  near(rows.at(-1).balance, 0, 1e-6);
  const pre = amortize(1e6, 9, 240, { extra: 5000, reduce: 'tenure' });
  assert.ok(pre.length < 120);
  near(pre.at(-1).balance, 0, 1e-6);
});

test('lib: depreciation methods', () => {
  const sl = depreciation('sl', { cost: 1e6, salvage: 1e5, life: 10 });
  near(sl[0].dep, 90000);
  const syd = depreciation('syd', { cost: 1e6, salvage: 1e5, life: 10 });
  near(syd[0].dep, 900000 * 10 / 55);
  const ddb = depreciation('ddb', { cost: 1e6, salvage: 1e5, life: 10, factor: 2, toSL: true });
  near(ddb[0].dep, 200000);
  near(ddb.reduce((s, r) => s + r.dep, 0), 900000);
});

test('lib: parseRows', () => {
  const r = parseRows('a, 1, ₹2\nb; 3; 4%', { cols: 2, named: true });
  assert.equal(r.length, 2);
  assert.throws(() => parseRows('', { cols: 2 }));
});

test('EMI and amortization tools', () => {
  near(row(calc('emi-calculator', { p: 1000000, r: 9, t: 20 }), 'Monthly EMI'), 8997.26);
  const yearly = calc('emi-calculator', { p: 100000, r: 12, t: 1 });
  assert.equal(yearly.out.table.head[0], 'Year');
  assert.equal(yearly.out.table.rows.length, 1);
  const monthly = calc('emi-calculator', { p: 100000, r: 12, t: 1, view: 'monthly' });
  assert.equal(monthly.out.table.head[0], 'Month');
  assert.equal(monthly.out.table.rows.length, 12);
  near(monthly.out.table.rows[0][4], 92115.12);
});

test('loan solver detects impossible EMI', () => {
  assert.equal(calc('loan-solver', { solve: 'n', p: 1000000, r: 12, e: 5000 }).ok, false);
  near(row(calc('loan-solver', { solve: 'p', r: 9, n: 240, e: 8997.26 }), 'Loan amount'), 1e6, 1);
});

test('savings tools', () => {
  near(row(calc('sip-calculator', { a: 5000, r: 12, y: 10 }), 'Maturity value'), 1161695.38, 0.5);
  near(row(calc('bond-price-calculator', { face: 1000, c: 5, ytm: 6, yrs: 10, k: 2 }), 'Bond price'), 925.61);
});

test('returns tools', () => {
  near(row(calc('cagr-calculator', { a: 100, b: 250, y: 5 }), 'CAGR'), 20.11);
  const totalReturn = calc('cagr-calculator', { a: 100, tr: 21, inputMode: 'return', y: 2, period: 'months' });
  near(row(totalReturn, 'Total return'), 21);
  near(row(totalReturn, 'CAGR'), (1.21 ** 6 - 1) * 100, 0.01);
  near(row(calc('cagr-calculator', { a: 100, tr: 100, inputMode: 'return', y: 365, period: 'days' }), 'CAGR'), 100);
  assert.equal(calc('cagr-calculator', { tr: -100, inputMode: 'return' }).ok, false);
  near(row(calc('simple-interest-calculator', { p: 100000, r: 8, t: 3 }), 'Simple interest'), 24000);
  near(row(calc('future-value-calculator'), 'Future value'), 221964.02);
  assert.equal(calc('perpetuity-calculator', { r: 3, g: 5 }).ok, false);
  near(row(calc('rule-of-72-calculator'), 'Exact years to double'), 9.01);
  near(row(calc('rule-of-72-calculator'), 'Years to double (rule of 70)'), 8.75);
  near(row(calc('rule-of-72-calculator'), 'Years to double (rule of 69.3)'), 8.66);
  near(row(calc('rule-of-72-calculator', { mode: 'years', x: 10 }), 'Rate needed (rule of 70)'), 7);
});

test('planning and pay tools', () => {
  assert.ok(row(calc('savings-goal-calculator'), 'Save every month') > 0);
  near(row(calc('overtime-pay-calculator'), 'Overtime pay'), 30000 / 208 * 2 * 20);
  near(row(calc('budget-50-30-20'), 'Needs (rent, groceries, EMIs, bills)'), 40000);
});

test('business finance and tax tools', () => {
  near(row(calc('break-even-calculator'), 'Break-even units'), 1000);
  near(row(calc('gst-calculator', { a: 10000, r: 18 }), 'GST amount'), 1800);
  const igst = calc('gst-calculator', { a: 10000, r: 18, supply: 'inter' });
  near(row(igst, 'IGST'), 1800);
  assert.equal(igst.out.rows.some((item) => item.label.startsWith('CGST') || item.label.startsWith('SGST')), false);
  near(row(calc('reverse-tax-calculator'), 'Amount before tax'), 10000);
  near(row(calc('margin-markup-converter'), 'Markup'), 33.33);
});
