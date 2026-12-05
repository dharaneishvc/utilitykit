import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/finance-more.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { addMonths, daysBetween, utc, wholeMonths } from '../../site/src/lib/finance-dates.js';
import { duesSchedule, parsePayments } from '../../site/src/lib/finance-dues.js';
import { parseDate, round } from '../../site/src/core/kit.js';
import { capitalGain, gstSetOff, incomeTax, marginalRate, parseSlabs, parseTiers, slabTax } from '../../site/src/lib/finance-tax.js';
import { FACTORS, factors, gradientSeries } from '../../site/src/lib/finance-tvm.js';
import { benefitCost, parseRates } from '../../site/src/lib/finance-factors.js';
import { lifetimeCosts, parseOptions } from '../../site/src/lib/finance-cost.js';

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
const near = (a, b, tol = 0.005) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);
const d = (s) => parseDate(s);

test('every tool sits in a declared Finance topic', () => {
  const groups = {
    'interest-on-dues-calculator': 'Loans and debt',
    'income-tax-slab-calculator': 'Tax computation',
    'time-value-factor-tables': 'Time value of money',
    'product-lifetime-cost-comparison': 'Shopping and discounts',
    'capital-gains-computation': 'Tax computation',
    'gst-itc-set-off': 'Tax computation',
  };
  for (const [id, group] of Object.entries(groups)) assert.equal(tool(id).group, group, id);
  for (const t of tools) assert.ok(CATEGORY_BY_ID.finance.topics.includes(t.group), `${t.id}: ${t.group}`);
});

// ---------- calendar helpers ----------

test('dates: month arithmetic clamps to the end of the month and counts whole months', () => {
  assert.equal(addMonths(d('2025-01-31'), 1).toISOString().slice(0, 10), '2025-02-28');
  assert.equal(addMonths(d('2024-01-31'), 1).toISOString().slice(0, 10), '2024-02-29');
  assert.equal(addMonths(d('2025-01-31'), 2).toISOString().slice(0, 10), '2025-03-31');
  assert.equal(addMonths(d('2025-11-15'), 3).toISOString().slice(0, 10), '2026-02-15');
  assert.equal(daysBetween(d('2025-04-01'), d('2025-09-30')), 182);
  assert.equal(daysBetween(d('2024-02-28'), d('2024-03-01')), 2);
  assert.equal(wholeMonths(d('2018-06-15'), d('2020-06-14')), 23);
  assert.equal(wholeMonths(d('2018-06-15'), d('2020-06-15')), 24);
  assert.equal(wholeMonths(d('2025-01-31'), d('2025-02-28')), 1);
  assert.equal(utc(50, 0, 1).getUTCFullYear(), 50);
});

// ---------- interest-on-dues-calculator ----------

const DUES = { principal: '100000', rate: '12', from: '2025-04-01', to: '2025-09-30', basis: 'simple', daycount: '365', payments: '2025-09-30, 20000', appropriation: 'interest' };

test('dues: the spec example gives 5,983.56 interest over 182 days and 85,983.56 principal after the payment', () => {
  const id = 'interest-on-dues-calculator';
  near(val(id, DUES, 'Interest accrued'), 5983.56);
  near(val(id, DUES, 'Payments received'), 20000);
  near(val(id, DUES, 'Principal outstanding'), 85983.56);
  near(val(id, DUES, 'Interest outstanding'), 0);
  near(val(id, DUES, 'Total payable'), 85983.56);
  assert.equal(val(id, DUES, 'Days elapsed'), 182);
  const [start, pay] = calc(id, DUES).table.rows;
  assert.deepEqual(start.slice(0, 2), ['2025-04-01', 'Start']);
  assert.deepEqual(pay.slice(0, 3), ['2025-09-30', 'Payment', 182]);
  assert.deepEqual(pay.slice(3), [5983.56, 20000, 5983.56, 14016.44, 85983.56, 0]);
});

test('dues: the defaults run to today and keep interest running on the reduced principal', () => {
  const out = calc('interest-on-dues-calculator');
  const row = (label) => out.rows.find((r) => r.label.startsWith(label)).value;
  assert.ok(row('Interest accrued') > 5983.56);
  assert.equal(row('Days elapsed') > 182, true);
  near(row('Total payable'), row('Principal outstanding') + row('Interest outstanding'), 0.011);
});

test('dues: day counts on a simple balance', () => {
  const id = 'interest-on-dues-calculator';
  const base = { ...DUES, principal: '10000', rate: '10', payments: '', from: '2025-01-01' };
  near(val(id, { ...base, to: '2025-03-15' }, 'Interest accrued'), 200); // 73 days / 365
  near(val(id, { ...base, daycount: '360', to: '2025-03-14' }, 'Interest accrued'), 200); // 72 days / 360
  near(val(id, { ...base, daycount: '30360', from: '2025-01-31', to: '2025-03-31' }, 'Interest accrued'), 166.67); // 60 days / 360
  near(val(id, { ...base, rate: '0', to: '2026-01-01' }, 'Interest accrued'), 0);
});

test('dues: compounding with every month 30 days matches the closed forms', () => {
  const id = 'interest-on-dues-calculator';
  const base = { ...DUES, payments: '', daycount: '30360', from: '2025-04-01', to: '2026-04-01' };
  near(val(id, { ...base, basis: 'monthly' }, 'Total payable'), 100000 * 1.01 ** 12);
  near(val(id, { ...base, basis: 'quarterly' }, 'Total payable'), 100000 * 1.03 ** 4);
  near(val(id, { ...base, basis: 'yearly' }, 'Total payable'), 112000);
  near(val(id, { ...base, basis: 'yearly', to: '2027-04-01' }, 'Total payable'), 100000 * 1.12 ** 2);
  near(val(id, { ...base, basis: 'simple' }, 'Total payable'), 112000);
});

// Reference values from an independent day-by-day simulation (one day of interest at a time, rests and payments on their dates).
test('dues: part payments under compounding match a day-by-day simulation', () => {
  const id = 'interest-on-dues-calculator';
  const base = { ...DUES, to: '2026-11-30', payments: '2025-09-30, 20000\n2026-03-15, 30000' };
  const cases = [
    [{ basis: 'monthly', appropriation: 'interest' }, 16354.0771, 60942.9262, 5411.1509],
    [{ basis: 'quarterly', appropriation: 'principal' }, 16176.8581, 50000, 16176.8581],
    [{ basis: 'yearly', appropriation: 'interest' }, 15889.8001, 60676.1440, 5213.6561],
    [{ basis: 'monthly', appropriation: 'principal' }, 16351.1770, 50000, 16351.1770],
  ];
  for (const [over, interest, principal, unpaid] of cases) {
    const v = { ...base, ...over };
    near(val(id, v, 'Interest accrued'), interest, 0.01);
    near(val(id, v, 'Principal outstanding'), principal, 0.01);
    near(val(id, v, 'Interest outstanding'), unpaid, 0.01);
    near(val(id, v, 'Payments received'), 50000);
  }
});

test('dues: principal-first leaves the interest unpaid and the principal lower', () => {
  const id = 'interest-on-dues-calculator';
  const v = { ...DUES, appropriation: 'principal' };
  near(val(id, v, 'Principal outstanding'), 80000);
  near(val(id, v, 'Interest outstanding'), 5983.56);
  near(val(id, { ...v, to: '2025-12-29' }, 'Interest accrued'), 5983.56 + (80000 * 0.12 * 90) / 365);
});

test('dues: a payment on the end date and a payment that clears everything', () => {
  const id = 'interest-on-dues-calculator';
  const exact = { ...DUES, payments: '2025-09-30, 105983.56' };
  near(val(id, exact, 'Total payable'), 0, 0.01);
  near(val(id, { ...DUES, payments: '', to: '2025-04-01' }, 'Interest accrued'), 0);
  const events = calc(id, { ...DUES, payments: '2025-04-01, 1000\n2025-04-01, 500' }).table.rows;
  assert.deepEqual(events.map((r) => r[1]), ['Start', 'Payment', 'Payment', 'End']);
});

test('dues: bad payments, dates and sizes are rejected with a clear message', () => {
  const id = 'interest-on-dues-calculator';
  fails(id, { ...DUES, payments: '2025-03-31, 1000' }, /before the due date/);
  fails(id, { ...DUES, payments: '2025-10-01, 1000' }, /after the end date/);
  fails(id, { ...DUES, payments: '2025-09-30, 200000' }, /more than the/);
  fails(id, { ...DUES, payments: '2025-09-30, 0' }, /above 0/);
  fails(id, { ...DUES, payments: '30-09-2025, 100' }, /YYYY-MM-DD/);
  fails(id, { ...DUES, payments: '2025-09-30' }, /YYYY-MM-DD/);
  fails(id, { ...DUES, payments: '2025-02-30, 100' }, /not a real date/);
  fails(id, { ...DUES, to: '2025-03-31' }, /end date is before/);
  fails(id, { ...DUES, payments: Array.from({ length: 61 }, () => '2025-05-01, 1').join('\n') }, /at most 60/);
  fails(id, { ...DUES, basis: 'monthly', from: '2000-01-01', to: '2025-01-01', payments: '' }, /compounding dates/);
  near(val(id, { ...DUES, basis: 'yearly', from: '1900-01-01', to: '2025-01-01', payments: '' }, 'Days elapsed'), daysBetween(d('1900-01-01'), d('2025-01-01')));
});

test('dues: comment lines and blank lines in the payments are ignored, and payments sort by date', () => {
  const list = parsePayments('# paid\n\n2025-08-01, 5000\n2025-06-01; 3000');
  assert.deepEqual(list.map((p) => [p.date.toISOString().slice(0, 10), p.amount]), [['2025-06-01', 3000], ['2025-08-01', 5000]]);
  assert.deepEqual(parsePayments(''), []);
  assert.deepEqual(parsePayments(undefined), []);
});

test('dues: money is conserved at every step (random scenarios)', () => {
  let seed = 11;
  const next = (lo, hi) => lo + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (hi - lo);
  for (let k = 0; k < 60; k++) {
    const from = d('2024-01-01');
    const to = addMonths(from, 6 + Math.floor(next(0, 40)));
    const principal = Math.round(next(1000, 900000));
    const span = daysBetween(from, to);
    const payments = [1, 2, 3].map(() => ({ date: new Date(from.getTime() + Math.floor(next(0, span)) * 864e5), amount: Math.round(next(1, principal / 20)), line: 1 })).sort((a, b) => a.date - b.date);
    const basis = ['simple', 'monthly', 'quarterly', 'yearly'][k % 4];
    const r = duesSchedule({ principal, rate: next(0, 30), from, to, basis, daycount: ['365', '360', '30360'][k % 3], payments, appropriation: k % 2 ? 'principal' : 'interest' });
    const toInterest = r.rows.reduce((a, row) => a + row[5], 0);
    const toPrincipal = r.rows.reduce((a, row) => a + row[6], 0);
    near(toInterest + toPrincipal, r.paid, 1e-6);
    near(principal - toPrincipal, r.principal, 1e-6);
    near(r.interest - toInterest, r.unpaid, 1e-6);
    near(r.rows.reduce((a, row) => a + row[3], 0), r.interest, 1e-6);
    assert.ok(r.principal >= -1e-9 && r.unpaid >= -1e-9);
  }
});

// ---------- income-tax-slab-calculator ----------

const TAX = 'income-tax-slab-calculator';
const SLABS_TEXT = '300000, 0\n700000, 5\n1000000, 10\n1200000, 15\n1500000, 20\nabove, 30';
const TIERS_TEXT = '5000000, 10\n10000000, 15\n20000000, 25';
const taxOf = (income, over = {}) => val(TAX, { income: String(income), ...over }, 'Total tax payable');
const OLD = { slabsB: '250000, 0\n500000, 5\n1000000, 20\nabove, 30', deductionsB: '200000', rebateLimitB: '500000', rebateMaxB: '12500' };

test('slab tax: the default slabs at ₹15 lakh give ₹1,40,000 tax, ₹5,600 cess and ₹1,45,600 in all', () => {
  const out = calc(TAX);
  const row = (label) => out.rows.find((r) => r.label.startsWith(label)).value;
  near(row('Total tax payable'), 145600);
  near(row('Tax on slabs'), 140000);
  near(row('Cess'), 5600);
  near(row('Taxable income'), 1500000);
  near(row('Effective tax rate'), 9.71);
  near(row('Marginal tax rate'), 31.2, 0.05);
  near(row('Monthly tax'), 12133.33);
  near(row('Income after tax'), 1354400);
  assert.deepEqual(out.table.rows.map((r) => r[2]), [300000, 400000, 300000, 200000, 300000, 0]);
  assert.deepEqual(out.table.rows.map((r) => r[4]), [0, 20000, 30000, 30000, 60000, 0]);
  assert.equal(out.table.rows.at(-1)[1], 'and above');
  near(taxOf(1000000), 52000);
  near(taxOf(0), 0);
  near(taxOf(300000), 0);
});

test('slab tax: deductions reduce taxable income and cannot make it negative', () => {
  near(taxOf(1500000, { deductions: '200000' }), 104000);
  near(val(TAX, { deductions: '200000' }, 'Taxable income'), 1300000);
  near(taxOf(1500000, { deductions: '2000000' }), 0);
  near(val(TAX, { deductions: '2000000' }, 'Taxable income'), 0);
  near(val(TAX, { deductions: '' }, 'Taxable income'), 1500000);
});

test('slab tax: rebate, then marginal relief just above the limit', () => {
  near(taxOf(700000), 0);
  near(val(TAX, { income: '700000' }, 'Rebate'), 20000);
  near(taxOf(710000), 10400); // tax capped at the 10,000 above the limit, plus 4% cess
  near(val(TAX, { income: '710000' }, 'Marginal relief'), 11000);
  near(val(TAX, { income: '710000' }, 'Marginal tax rate'), 104, 0.01);
  near(taxOf(727778), 23688.91); // past the relief band: ordinary tax
  assert.equal(calc(TAX, { income: '727778' }).rows.some((r) => r.label.startsWith('Marginal relief')), false);
  near(taxOf(710000, { marginalRelief: '' }), 21840); // no relief: the cliff
  near(taxOf(700000, { rebateMax: '' }), 0);
  near(taxOf(700000, { rebateMax: '10000' }), 10400);
  near(taxOf(710000, { rebateMax: '10000' }), 20800);
  assert.equal(calc(TAX, { rebateLimit: '', rebateMax: '' }).rows.some((r) => r.label === 'Rebate'), false);
});

// Reference values from an independent implementation of the same rules (tax, rebate relief, tiered surcharge with relief, cess).
test('slab tax: tiered surcharge with marginal relief', () => {
  const row = (income, label, over) => val(TAX, { income: String(income), ...over }, label);
  near(taxOf(5000000), 1237600);
  near(taxOf(5100000), 1341600);
  near(row(5100000, 'Surcharge'), 70000);
  near(taxOf(5200000), 1430000);
  near(taxOf(10000000), 3077360);
  near(taxOf(10100000), 3181360);
  near(taxOf(20100000), 6909240);
  near(taxOf(21000000), 7787000);
  near(taxOf(100000000), 38597000);
  near(taxOf(5100000, { marginalRelief: '' }), 1395680);
  near(taxOf(100000000, { tiers: '' }), 30877600);
  assert.equal(calc(TAX, { tiers: '' }).rows.some((r) => r.label === 'Surcharge'), false);
  near(row(5100000, 'Marginal tax rate'), 104, 0.01);
});

test('slab tax: with marginal relief the tax never falls and never rises faster than the income (plus cess)', () => {
  const cfg = { slabs: parseSlabs(SLABS_TEXT), rebateLimit: 700000, rebateMax: 25000, relief: true, tiers: parseTiers(TIERS_TEXT), cess: 4 };
  let seed = 3;
  const next = (lo, hi) => lo + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (hi - lo);
  for (let k = 0; k < 500; k++) {
    const x = Math.round(next(0, 3e7));
    const a = incomeTax(x, cfg).total;
    const b = incomeTax(x + 1000, cfg).total;
    assert.ok(b >= a - 1e-9, `tax fell between ${x} and ${x + 1000}`);
    assert.ok(b - a <= 1000 * 1.04 + 1e-6, `tax rose faster than income between ${x} and ${x + 1000}`);
  }
  for (const x of [700000, 5000000, 10000000, 20000000]) assert.ok(incomeTax(x + 1, cfg).total - incomeTax(x, cfg).total <= 1.04 + 1e-9);
});

test('slab tax: any tiered rate works, such as commission slabs with no cess or rebate', () => {
  const v = { income: '60000', slabs: '10000, 2\n50000, 3\nabove, 5', rebateLimit: '', rebateMax: '', tiers: '', cess: '0' };
  near(taxOf(60000, v), 1900); // 200 + 1,200 + 500
  near(val(TAX, v, 'Effective tax rate'), 3.17);
  assert.equal(calc(TAX, v).table.rows.length, 3);
  const finite = { ...v, income: '50000', slabs: '10000, 2\n50000, 3' };
  near(taxOf(50000, finite), 1400);
  assert.equal(calc(TAX, finite).rows.some((r) => r.label.startsWith('Marginal tax rate')), false);
});

test('slab tax: a second slab set is compared with the first', () => {
  const both = (over = {}) => ({ ...OLD, ...over });
  near(val(TAX, both(), 'Total tax under set B'), 210600); // taxable 13 lakh: 12,500 + 1,00,000 + 90,000, plus cess
  near(val(TAX, both(), 'Difference'), 65000);
  assert.equal(val(TAX, both(), 'Lower tax'), 'Set A');
  const swapped = { slabs: OLD.slabsB, deductions: '200000', rebateLimit: '500000', rebateMax: '12500', slabsB: SLABS_TEXT, deductionsB: '', rebateLimitB: '700000', rebateMaxB: '25000' };
  assert.equal(val(TAX, swapped, 'Lower tax'), 'Set B');
  near(taxOf(1500000, swapped), 210600);
  near(val(TAX, swapped, 'Total tax under set B'), 145600);
  assert.equal(val(TAX, { slabsB: SLABS_TEXT, rebateLimitB: '700000', rebateMaxB: '25000' }, 'Lower tax'), 'Both sets give the same tax');
  assert.equal(calc(TAX).rows.some((r) => r.label.startsWith('Total tax under set B')), false);
  assert.equal(calc(TAX, both()).rows[0].hint, 'slab set A');
});

test('slab tax: parsing accepts shorthand amounts and rejects bad slabs with a line number', () => {
  const slabs = parseSlabs('7L, 5%\n1cr; 10\nabove 30');
  assert.deepEqual(slabs, [{ limit: 700000, rate: 5 }, { limit: 1e7, rate: 10 }, { limit: Infinity, rate: 30 }]);
  const t = slabTax(1.2e7, slabs);
  near(t.tax, 700000 * 0.05 + 9300000 * 0.1 + 2000000 * 0.3);
  assert.deepEqual(t.rows.map((r) => r.amount), [700000, 9300000, 2000000]);
  fails(TAX, { slabs: '300000, 0\n200000, 5' }, /line 2: amounts must be above 0 and rise/);
  fails(TAX, { slabs: '300000, 150' }, /line 1: the rate must be a number from 0 to 100/);
  fails(TAX, { slabs: '300000, -1' }, /the rate must be/);
  fails(TAX, { slabs: 'above, 30\n500000, 40' }, /"above" can only be on the last line/);
  fails(TAX, { slabs: '300000' }, /use "amount, rate"/);
  fails(TAX, { slabs: 'lots, 5' }, /is not an amount/);
  fails(TAX, { slabs: Array.from({ length: 21 }, (_, k) => `${(k + 1) * 1000}, 5`).join('\n') }, /at most 20 lines/);
  fails(TAX, { slabs: '300000, 0\n700000, 5' }, /above the last slab/);
  fails(TAX, { rebateLimit: '', rebateMax: '25000' }, /limit for the rebate/);
  fails(TAX, { tiers: '5000000' }, /use "amount, rate"/);
  fails(TAX, { tiers: 'above, 10' }, /is not an amount/);
  fails(TAX, { slabsB: 'abc' }, /Set B slabs/);
  fails(TAX, { slabsB: '300000, 0' }, /above the last slab of set B/);
  fails(TAX, { slabsB: SLABS_TEXT, rebateMaxB: '1000' }, /limit for the rebate of set B/);
  fails(TAX, { slabs: '300000, 0\n700000, 5', income: '1500000', slabsB: SLABS_TEXT }, /above the last slab of set A/);
  assert.equal(marginalRate(700000, { slabs: parseSlabs('300000, 0\n700000, 5'), cess: 0 }), null);
});

// ---------- time-value-factor-tables ----------

const TVM = 'time-value-factor-tables';
const cell = (out, n, col) => out.table.rows[n - 1][col];
const labelled = (out, label) => out.rows.find((r) => r.label.startsWith(label))?.value;

// Printed table values (4 decimals; P/G 3 decimals): key, rate %, periods, factor.
const SPOTS = [
  ['fp', 5, 10, 1.6289], ['fp', 15, 10, 4.0456], ['fp', 8, 20, 4.661],
  ['pf', 5, 5, 0.7835], ['pf', 12, 10, 0.322], ['pf', 15, 20, 0.0611],
  ['fa', 6, 5, 5.6371], ['fa', 10, 10, 15.9374], ['fa', 12, 5, 6.3528],
  ['pa', 8, 10, 6.7101], ['pa', 10, 5, 3.7908], ['pa', 5, 20, 12.4622],
  ['af', 10, 5, 0.1638], ['ap', 12, 5, 0.2774], ['ap', 10, 10, 0.16275],
  ['ag', 10, 10, 3.7255], ['ag', 8, 5, 1.8465], ['pg', 10, 10, 22.891], ['pg', 8, 5, 7.3724],
];

test('factors: spot values agree with the printed tables', () => {
  for (const [key, rate, n, want] of SPOTS) near(factors(rate / 100, n)[key], want, key === 'pg' ? 5e-4 : 6e-5);
});

test('factors: the identities between them hold, for ordinary annuities and annuities due', () => {
  for (const [i, n] of [[0.01, 1], [0.05, 7], [0.1, 10], [0.0075, 240], [0.5, 30], [1, 12]]) {
    const f = factors(i, n);
    const due = factors(i, n, true);
    near(f.fp * f.pf, 1, 1e-12);
    near(f.fa, (f.fp - 1) / i, 1e-9 * f.fa);
    near(f.pa, f.fa * f.pf, 1e-9 * f.pa);
    near(f.af * f.fa, 1, 1e-12);
    near(f.ap, f.af + i, 1e-12);
    near(f.pg, f.ag * f.pa, 1e-9 * Math.max(1, f.pg));
    near(due.fa, f.fa * (1 + i), 1e-9 * due.fa);
    near(due.pa, f.pa * (1 + i), 1e-9 * due.pa);
    near(due.af, f.af / (1 + i), 1e-12);
    near(due.ap, f.ap / (1 + i), 1e-12);
    assert.deepEqual([due.fp, due.pf, due.ag, due.pg], [f.fp, f.pf, f.ag, f.pg]);
  }
  let pw = 0;
  for (let k = 1; k <= 12; k++) pw += (k - 1) / 1.07 ** k;
  near(factors(0.07, 12).pg, pw, 1e-9);
});

test('factors: a zero or tiny rate uses the limits and stays continuous', () => {
  const z = factors(0, 8);
  assert.deepEqual([z.fp, z.pf, z.fa, z.pa, z.af, z.ap, z.ag, z.pg], [1, 1, 8, 8, 0.125, 0.125, 3.5, 28]);
  const t = factors(1e-9, 8);
  near(t.fa, 8 + (8 * 7 * 1e-9) / 2, 1e-12);
  near(t.ag, 3.5, 1e-6);
  near(t.pg, 28, 1e-6);
  assert.deepEqual(Object.values(factors(0.1, 1)).map((x) => round(x, 6)), [1.1, 0.909091, 1, 0.909091, 1, 1.1, 0, 0]);
});

test('time value tool: the classic table has periods down and rates across', () => {
  const out = calc(TVM);
  assert.deepEqual(out.table.head, ['n', '1%', '2%', '3%', '4%', '5%', '6%', '8%', '10%', '12%', '15%']);
  assert.equal(out.table.rows.length, 10);
  assert.deepEqual(out.table.fmt, ['int', ...Array(10).fill(4)]);
  assert.match(out.rows[0].value, /^PVIF \(P\/F\)$/);
  near(cell(out, 5, 5), 0.7835, 5e-5);
  near(cell(out, 10, 9), 0.322, 5e-5);
  near(cell(out, 10, 10), 0.2472, 5e-5);
  assert.deepEqual(out.table.rows.map((r) => r[0]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(calc(TVM, { decimals: '6' }).table.fmt[1], 6);
});

test('time value tool: every factor can be tabulated and matches the formulas', () => {
  for (const [key] of FACTORS) {
    const out = calc(TVM, { factor: key, rates: '7, 0', periods: '6' });
    near(cell(out, 6, 1), factors(0.07, 6)[key], 1e-12);
    near(cell(out, 6, 2), factors(0, 6)[key], 1e-12);
  }
  const fa = calc(TVM, { factor: 'fa', rates: '6, 10', periods: '5' });
  near(cell(fa, 5, 1), 5.6371, 5e-5);
  near(cell(fa, 5, 2), 6.1051, 5e-5);
  const due = calc(TVM, { factor: 'fa', rates: '6', periods: '5', timing: 'start' });
  near(cell(due, 5, 1), 5.6371 * 1.06, 5e-5);
  assert.match(due.rows[0].value, /annuity due/);
  assert.equal(cell(calc(TVM, { factor: 'fp', timing: 'start' }), 3, 3), cell(calc(TVM, { factor: 'fp' }), 3, 3));
  assert.equal(calc(TVM, { factor: 'ag', timing: 'start', periods: '1' }).table.rows.length, 1);
});

test('time value tool: all factors at one rate, with equivalent amounts and the capitalised cost', () => {
  const o = { mode: 'all', oneRate: '10', periods: '10' };
  const out = calc(TVM, o);
  near(labelled(out, 'PVIF (P/F, 10%, 10)'), 0.3855, 5e-5);
  near(labelled(out, 'FVIF (F/P, 10%, 10)'), 2.5937, 5e-5);
  near(labelled(out, 'FVIFA (F/A, 10%, 10)'), 15.9374, 5e-5);
  near(labelled(out, 'PVIFA (P/A, 10%, 10)'), 6.1446, 5e-5);
  near(labelled(out, 'SFF (A/F, 10%, 10)'), 0.06275, 5e-6);
  near(labelled(out, 'CRF (A/P, 10%, 10)'), 0.16275, 5e-6);
  near(labelled(out, '(A/G, 10%, 10)'), 3.7255, 5e-5);
  near(labelled(out, '(P/G, 10%, 10)'), 22.891, 5e-4);
  near(labelled(out, 'Present amount P'), 100000);
  near(labelled(out, 'Future amount F'), 259374.25);
  near(labelled(out, 'Uniform amount A'), 16274.54);
  near(labelled(out, 'Capitalised cost'), 162745.39);
  assert.equal(out.table.rows.length, 10);
  assert.deepEqual(out.table.head, ['n', 'FVIF', 'PVIF', 'FVIFA', 'PVIFA', 'SFF', 'CRF', 'A/G', 'P/G']);
  assert.match(calc(TVM, { ...o, factor: 'ap' }).rows[0].label, /^CRF \(A\/P, 10%, 10\)$/);
  near(labelled(calc(TVM, { ...o, known: 'F', amount: '259374.246' }), 'Present amount P'), 100000, 0.01);
  near(labelled(calc(TVM, { ...o, known: 'A', amount: '16274.5395' }), 'Present amount P'), 100000, 0.01);
  assert.equal(calc(TVM, { ...o, oneRate: '0' }).rows.some((r) => r.label.startsWith('Capitalised')), false);
});

test('time value tool: an annuity due pays at the start of each period', () => {
  const out = calc(TVM, { mode: 'all', timing: 'start', known: 'A', amount: '10000' });
  near(labelled(out, 'FVIFA (F/A, 10%, 10), annuity due'), 17.5312, 5e-5);
  near(labelled(out, 'PVIFA (P/A, 10%, 10), annuity due'), 6.759, 5e-5);
  near(labelled(out, 'Present amount P'), 67590.24);
  near(labelled(out, 'Future amount F'), 175311.67);
  near(labelled(out, 'Capitalised cost'), 110000);
  assert.ok(out.rows.some((r) => r.label === '(A/G, 10%, 10)'));
});

test('gradient series: present worth equals the discounted payments, with the equal-rate and zero-rate limits', () => {
  const s = gradientSeries({ i: 0.1, n: 10, a1: 10000, grad: 5000, g: 0.05 });
  let arith = 0;
  let geo = 0;
  for (let k = 1; k <= 10; k++) {
    arith += (10000 + (k - 1) * 5000) / 1.1 ** k;
    geo += (10000 * 1.05 ** (k - 1)) / 1.1 ** k;
  }
  near(s.arith.pw, arith, 1e-6);
  near(s.geo.pw, geo, 1e-6);
  near(s.arith.eua, 10000 + 5000 * 3.725461, 0.01);
  near(gradientSeries({ i: 0.08, n: 6, a1: 1000, grad: 0, g: 0.08 }).geo.pw, 6000 / 1.08, 1e-9);
  const z = gradientSeries({ i: 0, n: 3, a1: 100, grad: 10, g: 0.1 });
  near(z.arith.pw, 330, 1e-9);
  near(z.geo.pw, 331, 1e-9);
});

test('time value tool: gradient and geometric series', () => {
  const o = { mode: 'series' };
  const out = calc(TVM, o);
  near(labelled(out, 'Gradient series: present worth'), 175902.38);
  near(labelled(out, 'Gradient series: future worth'), 456245.48);
  near(labelled(out, 'Gradient series: equivalent'), 28627.3);
  near(labelled(out, 'Gradient series: total'), 325000);
  near(labelled(out, 'Gradient series: last'), 55000);
  near(labelled(out, 'Geometric series: present worth'), 74398.12);
  near(labelled(out, 'Geometric series: total'), 125778.93);
  near(labelled(out, 'Geometric series: last'), 15513.28);
  assert.equal(out.table.rows.length, 10);
  assert.deepEqual(out.table.rows[1], [2, 15000, 10500, 12396.69, 8677.69]);
  near(labelled(calc(TVM, { ...o, growth: '10', gradient: '0' }), 'Geometric series: present worth'), 100000 / 1.1);
  near(labelled(calc(TVM, { ...o, gradient: '-1000' }), 'Gradient series: last'), 1000);
  fails(TVM, { ...o, gradient: '-1200' }, /turns negative/);
  near(labelled(calc(TVM, { ...o, oneRate: '0' }), 'Gradient series: present worth'), 325000);
});

test('time value tool: benefit–cost ratio', () => {
  const o = { mode: 'bc', oneRate: '8', benefit: '30000', firstCost: '100000', omCost: '5000' };
  const out = calc(TVM, o);
  near(out.rows[0].value, 1.5073, 5e-5);
  near(labelled(out, 'Present worth of the benefits'), 201302.44);
  near(labelled(out, 'Present worth of the costs'), 133550.41);
  near(labelled(out, 'Net present worth'), 67752.03);
  near(labelled(out, 'Equivalent uniform annual worth'), 10097.05);
  near(labelled(out, 'Modified B/C'), 1.6775, 5e-5);
  near(benefitCost({ i: 0, n: 4, benefit: 10, first: 20, om: 0 }).bc, 2);
  assert.equal(calc(TVM, { ...o, firstCost: '0' }).rows.some((r) => r.label === 'Modified B/C'), false);
  fails(TVM, { ...o, firstCost: '0', omCost: '0' }, /first cost or a yearly running cost/);
});

test('time value tool: exact factors at any rate and number of periods', () => {
  const out = calc(TVM, { lookupRate: '0.75', lookupN: '240', factor: 'pa' });
  near(labelled(out, 'PVIFA (P/A, 0.75%, 240)'), 111.145, 5e-4);
  near(labelled(out, 'FVIF (F/P, 0.75%, 240)'), 6.0092, 5e-5);
  assert.equal(out.rows.length, 9);
  assert.equal(calc(TVM).rows.length, 1);
  fails(TVM, { lookupRate: '5' }, /both the lookup rate and the lookup periods/);
  fails(TVM, { lookupN: '12' }, /both the lookup rate and the lookup periods/);
  assert.ok(run(tool(TVM), { lookupRate: '100', lookupN: '1000' }).ok);
});

test('time value tool: the rates are parsed and checked, but only for the classic table', () => {
  assert.deepEqual(parseRates('5%, 10; 12.5 15'), [5, 10, 12.5, 15]);
  assert.equal(calc(TVM, { rates: '7.5' }).table.head[1], '7.5%');
  fails(TVM, { rates: '' }, /at least 1 number/);
  fails(TVM, { rates: '5, abc' }, /"abc" is not a number/);
  fails(TVM, { rates: '5, 101' }, /from 0 to 100/);
  fails(TVM, { rates: '-1' }, /from 0 to 100/);
  fails(TVM, { rates: Array.from({ length: 13 }, (_, k) => k + 1).join(', ') }, /at most 12 rates/);
  assert.equal(calc(TVM, { rates: Array.from({ length: 12 }, (_, k) => k + 1).join(', ') }).table.head.length, 13);
  assert.ok(run(tool(TVM), { mode: 'all', rates: 'abc' }).ok);
});

test('time value tool: every mode survives extreme inputs', () => {
  for (const mode of ['table', 'all', 'series', 'bc']) {
    for (const v of ['0', '1', '-1', '0.5', '100', '1e6', '1e12', '-1e12', '1e-9']) {
      for (const id of ['oneRate', 'periods', 'amount', 'a1', 'gradient', 'growth', 'benefit', 'firstCost', 'omCost', 'lookupRate']) {
        const r = run(tool(TVM), { mode, timing: 'start', oneRate: '100', periods: '60', [id]: v, ...(id === 'lookupRate' ? { lookupN: '1000' } : {}) });
        if (r.ok) assert.ok(r.out.rows.every((row) => typeof row.value === 'string' || Number.isFinite(row.value)), `${mode} ${id}=${v}`);
        else assert.equal(typeof r.error, 'string');
      }
    }
  }
});

// ---------- product-lifetime-cost-comparison ----------

const LIFE = 'product-lifetime-cost-comparison';
const COSTS = { days: 240, tariff: 8, years: 10, esc: 3 };
const outRow = (out, label) => out.rows.find((r) => r.label.startsWith(label))?.value;

test('lifetime cost: the default compares a 3-star with a 5-star inverter AC', () => {
  const out = calc(LIFE);
  const [a, b] = out.table.rows;
  assert.deepEqual([a[0], b[0]], ['3-star AC', '5-star inverter AC']);
  near(a[2], 2880);
  near(b[2], 1920);
  near(a[3], 24240);
  near(b[3], 16560);
  near(a[4], 38000 + 24240 * ((1.03 ** 10 - 1) / 0.03));
  near(b[4], 235841.84);
  near(a[5], 31588.44);
  near(a[6], 2632.37);
  assert.deepEqual([a[7], b[7]], [2, 1]);
  assert.equal(outRow(out, 'Cheapest to own'), '5-star inverter AC');
  near(outRow(out, 'Saving over 10 years against 3-star AC'), 80042.59);
  near(outRow(out, 'Extra upfront cost'), 8000);
  near(outRow(out, 'Yearly running-cost saving'), 7680);
  assert.equal(outRow(out, 'Break-even year'), 2);
});

test('lifetime cost: totals match a year-by-year sum, and a shorter life means replacements', () => {
  const [heater] = lifetimeCosts(parseOptions('Heater, 5000, 2000, 2, 300, 4\nOther, 1, 0, 0, 0, 1'), { days: 100, tariff: 7, years: 10, esc: 5 }).rows;
  let running = 0;
  for (let y = 0; y < 10; y++) running += (400 * 7 + 300) * 1.05 ** y;
  near(heater.kwh, 400);
  near(heater.running, running, 1e-6);
  near(heater.total, (5000 * 10) / 4 + running, 1e-6);
  const [plan] = lifetimeCosts(parseOptions('Plan, 0, 0, 0, 1200, 1\nOther, 100, 0, 0, 0, 1'), { ...COSTS, esc: 0 }).rows;
  assert.deepEqual([plan.kwh, plan.first, plan.total], [0, 1200, 12000]);
});

test('lifetime cost: break-even counts the first year the dearer option is no more costly so far', () => {
  const two = (a, b, over = {}) => lifetimeCosts(parseOptions(`${a}\n${b}`), { ...COSTS, esc: 0, ...over });
  assert.equal(two('A, 1000, 0, 0, 200, 10', 'B, 1600, 0, 0, 100, 10').breakEven, 6);
  assert.equal(two('A, 1000, 0, 0, 200, 10', 'B, 1600, 0, 0, 100, 10', { years: 5 }).breakEven, null);
  const same = two('A, 1000, 0, 0, 200, 10', 'B, 5000, 0, 0, 100, 10');
  assert.equal(same.best, same.cheapestToBuy);
  assert.equal(same.breakEven, null);
  const longLived = two('A, 1000, 0, 0, 200, 10', 'B, 5000, 0, 0, 100, 40');
  assert.equal(longLived.best.name, 'B');
  assert.equal(longLived.breakEven, null);
});

test('lifetime cost: the tool words the break-even outcomes', () => {
  const o = (opts, extra = {}) => ({ opts, esc: '0', ...extra });
  assert.equal(outRow(calc(LIFE, o('A, 1000, 0, 0, 200, 10\nB, 5000, 0, 0, 100, 10')), 'Break-even year'), 'Not needed');
  assert.equal(outRow(calc(LIFE, o('A, 1000, 0, 0, 200, 10\nB, 5000, 0, 0, 100, 40')), 'Break-even year'), 'Not within 10 years');
  const oneYear = calc(LIFE, o('A, 1000, 0, 0, 200, 10\nB, 1600, 0, 0, 100, 10', { years: '1' }));
  assert.equal(outRow(oneYear, 'Cheapest to own over 1 year'), 'B');
  assert.equal(oneYear.table.caption, 'Cost over 1 year');
  assert.equal(outRow(oneYear, 'Break-even year'), 'Not within 1 year');
});

test('lifetime cost: a longer-lived option can win even when it costs more to run', () => {
  const out = calc(LIFE, { opts: 'A, 1000, 0, 0, 100, 2\nB, 3000, 0, 0, 150, 20', esc: '0' });
  assert.equal(outRow(out, 'Cheapest to own'), 'B');
  near(outRow(out, 'Saving over 10 years'), 3000);
  near(outRow(out, 'Yearly running-cost saving'), -50);
  assert.match(out.rows.find((r) => r.label.startsWith('Yearly running-cost saving')).hint, /costs more to run/);
  assert.equal(outRow(out, 'Break-even year'), 'Not within 10 years');
});

test('lifetime cost: tied totals share a rank and four options are allowed', () => {
  const rows = lifetimeCosts(parseOptions('A, 1000, 0, 0, 100, 10\nB, 1000, 0, 0, 100, 10\nC, 2000, 0, 0, 100, 10\nD, 500, 0, 0, 100, 10'), { ...COSTS, esc: 0 }).rows;
  assert.deepEqual(rows.map((r) => r.rank), [2, 2, 4, 1]);
  assert.equal(calc(LIFE, { opts: 'A, 1000, 0, 0, 100, 10\nB, 1000, 0, 0, 100, 10\nC, 2000, 0, 0, 100, 10\nD, 500, 0, 0, 100, 10' }).table.rows.length, 4);
});

test('lifetime cost: lines accept shorthand and are checked with a line number', () => {
  const [fan, led] = parseOptions('Fan, ₹3k, 75, 10, 0, 8\nLED, 500, 9, 6, 0, 5');
  assert.deepEqual([fan.name, fan.price, fan.watts, led.hours, led.life], ['Fan', 3000, 75, 6, 5]);
  const bad = (opts) => ({ opts });
  fails(LIFE, bad('A, 1000, 0, 0, 0, 5'), /at least 2 lines/);
  fails(LIFE, bad(Array.from({ length: 5 }, (_, k) => `O${k}, 100, 0, 0, 0, 5`).join('\n')), /at most 4 lines/);
  fails(LIFE, bad('A, 1000, 100\nB, 1, 0, 0, 0, 5'), /Option 1: expected a name and 5 numbers/);
  fails(LIFE, bad('A, 1000, 0, 0, 0, 5\nB, 1, 0, 25, 0, 5'), /Option 2: hours per day must be from 0 to 24/);
  fails(LIFE, bad('A, -1, 0, 0, 0, 5\nB, 1, 0, 0, 0, 5'), /Option 1: the price must be 0 or more/);
  fails(LIFE, bad('A, 1, -5, 0, 0, 5\nB, 1, 0, 0, 0, 5'), /watts must be 0 or more/);
  fails(LIFE, bad('A, 1, 0, 0, -1, 5\nB, 1, 0, 0, 0, 5'), /other yearly cost must be 0 or more/);
  fails(LIFE, bad('A, 1, 0, 0, 0, 0\nB, 1, 0, 0, 0, 5'), /life in years must be above 0/);
  fails(LIFE, bad('A, 1, 0, 0, 0, five\nB, 1, 0, 0, 0, 5'), /"five" is not a number/);
});

// ---------- capital-gains-computation ----------

const CG = 'capital-gains-computation';
const gainRow = (out, label) => out.rows.find((r) => r.label === label);
const SHORT = { buyDate: '2024-01-10', saleDate: '2024-09-10' };

test('capital gains: the default long-term sale with indexation gives ₹17,67,857 of gain', () => {
  const out = calc(CG);
  const v = (label) => gainRow(out, label).value;
  near(v('Capital gain'), 1767857.14);
  assert.equal(v('Type of gain'), 'Long-term');
  assert.equal(v('Holding period'), 74);
  assert.match(gainRow(out, 'Holding period').hint, /5 days/);
  near(v('Indexed cost of acquisition'), (5000000 * 363) / 280);
  near(v('Cost of improvement'), 200000);
  near(v('Taxable gain after exemption'), 1767857.14);
  near(v('Tax'), 353571.43);
  near(v('Cess'), 14142.86);
  near(v('Total tax'), 367714.29);
  near(v('Effective rate on the gain'), 20.8);
  near(v('Net sale proceeds after tax'), 8082285.71);
  assert.deepEqual(out.table.rows.map((r) => r[0]).slice(0, 3), ['Sale consideration', 'Less: expenses on the sale', 'Less: indexed cost of acquisition']);
  assert.equal(out.table.rows.length, 10);
  near(out.table.rows.at(-1)[1], 367714.29);
  const plain = { buyPrice: 100, buyDate: '2020-01-01', salePrice: 200, saleDate: '2023-01-01', improve: 0, expenses: 0, ltMonths: 24, index: true, ciiBuy: 100, ciiSale: 150, ciiImprove: null, exemption: 0, stRate: 30, ltRate: 20, cess: 0 };
  const r = capitalGain(plain);
  assert.deepEqual([r.months, r.long, r.indexed, r.cost, r.gain, r.tax, r.net], [36, true, true, 150, 50, 10, 190]);
});

test('capital gains: long-term only when held for more than the set number of months', () => {
  const kind = (buyDate, saleDate, extra = {}) => val(CG, { buyDate, saleDate, ...extra }, 'Type of gain');
  assert.equal(kind('2022-01-31', '2024-01-31'), 'Short-term');
  assert.equal(kind('2022-01-31', '2024-02-01'), 'Long-term');
  assert.equal(kind('2022-02-28', '2024-02-28'), 'Short-term');
  assert.equal(kind('2022-02-28', '2024-02-29'), 'Long-term');
  assert.equal(kind('2023-03-15', '2024-03-15', { ltMonths: '12' }), 'Short-term');
  assert.equal(kind('2023-03-15', '2024-03-16', { ltMonths: '12' }), 'Long-term');
  assert.equal(val(CG, { buyDate: '2024-05-05', saleDate: '2024-05-05' }, 'Holding period'), 0);
  fails(CG, { buyDate: '2024-05-06', saleDate: '2024-05-05' }, /sale date is before the purchase date/);
});

test('capital gains: a short-term gain is not indexed and is taxed at the short-term rate', () => {
  const out = calc(CG, SHORT);
  near(gainRow(out, 'Capital gain').value, 8500000 - 50000 - 5000000 - 200000);
  assert.match(gainRow(out, 'Cost of acquisition').hint, /only to a long-term gain/);
  assert.equal(gainRow(out, 'Indexed cost of acquisition'), undefined);
  near(gainRow(out, 'Tax').value, 975000);
  near(gainRow(out, 'Cess').value, 39000);
  near(gainRow(out, 'Total tax').value, 1014000);
  assert.match(gainRow(out, 'Type of gain').hint, /short-term rate of 30%/);
  near(val(CG, { ...SHORT, stRate: '15', cess: '0' }, 'Total tax'), 487500);
});

test('capital gains: a loss carries no tax, and indexation can turn a nominal gain into a loss', () => {
  const loss = calc(CG, { ...SHORT, salePrice: '4000000' });
  assert.equal(loss.rows[0].label, 'Capital loss');
  near(loss.rows[0].value, 1250000);
  near(gainRow(loss, 'Taxable gain after exemption').value, 0);
  near(gainRow(loss, 'Total tax').value, 0);
  near(gainRow(loss, 'Effective rate on the gain').value, 0);
  near(gainRow(loss, 'Net sale proceeds after tax').value, 3950000);
  const indexed = calc(CG, { salePrice: '6500000' });
  assert.equal(indexed.rows[0].label, 'Capital loss');
  near(indexed.rows[0].value, 232142.86);
  near(val(CG, { salePrice: '6500000', index: '' }, 'Capital gain'), 1250000);
});

test('capital gains: an exemption reduces the taxable gain but never below zero', () => {
  near(val(CG, { exemption: '1000000' }, 'Taxable gain after exemption'), 767857.14);
  near(val(CG, { exemption: '1000000' }, 'Total tax'), 159714.29);
  near(val(CG, { exemption: '99999999' }, 'Taxable gain after exemption'), 0);
  near(val(CG, { exemption: '99999999' }, 'Total tax'), 0);
  const table = calc(CG, { exemption: '99999999' }).table.rows;
  near(table.find((r) => r[0] === 'Less: exemption')[1], 1767857.14);
  near(table.find((r) => r[0] === 'Taxable gain')[1], 0);
});

test('capital gains: indexation can be switched off and an improvement can be indexed with its own index', () => {
  const off = calc(CG, { index: '' });
  near(gainRow(off, 'Capital gain').value, 3250000);
  assert.equal(gainRow(off, 'Cost of acquisition').hint, undefined);
  near(val(CG, { ciiImprove: '320' }, 'Cost of improvement'), 226875);
  near(val(CG, { ciiImprove: '320' }, 'Capital gain'), 8500000 - 50000 - (5000000 * 363) / 280 - 226875);
  assert.equal(gainRow(calc(CG, { ciiImprove: '320' }), 'Cost of improvement').hint, 'indexed');
  assert.equal(calc(CG, { improve: '0' }).rows.some((r) => r.label === 'Cost of improvement'), false);
  near(val(CG, { ltRate: '12.5', index: '', cess: '0' }, 'Total tax'), 3250000 * 0.125);
});

// ---------- gst-itc-set-off ----------

const GST = 'gst-itc-set-off';
const heads = (cgst, sgst, igst) => ({ cgst, sgst, igst });
const gstOf = (label, values = {}) => calc(GST, values).rows.find((r) => r.label === label).value;

test('GST set-off: the default leaves ₹20,000 SGST to pay in cash and carries ₹60,000 of CGST credit', () => {
  const out = calc(GST);
  const v = (label) => out.rows.find((r) => r.label === label).value;
  near(v('Net GST payable in cash'), 20000);
  near(v('Total liability'), 230000);
  near(v('Input credit used'), 210000);
  assert.deepEqual(['Cash payable: CGST', 'Cash payable: SGST or UTGST', 'Cash payable: IGST'].map(v), [0, 20000, 0]);
  assert.deepEqual(['Credit carried forward: CGST', 'Credit carried forward: SGST or UTGST', 'Credit carried forward: IGST'].map(v), [60000, 0, 0]);
  assert.deepEqual(out.table.rows, [
    ['IGST', 'IGST', 50000, 0, 100000],
    ['IGST', 'CGST', 90000, 0, 10000],
    ['IGST', 'SGST', 10000, 80000, 0],
    ['SGST', 'SGST', 60000, 20000, 0],
  ]);
});

test('GST set-off: the order of the spare IGST credit moves cash between heads, and the mix can cut it to nothing', () => {
  const sgst = { order: 'sgst' };
  assert.deepEqual([gstOf('Cash payable: CGST', sgst), gstOf('Cash payable: SGST or UTGST', sgst), gstOf('Credit carried forward: SGST or UTGST', sgst)], [20000, 0, 60000]);
  const least = { order: 'least' };
  near(gstOf('Net GST payable in cash', least), 0);
  near(gstOf('Input credit used', least), 230000);
  near(gstOf('Credit carried forward: CGST', least), 40000);
  near(gstOf('Net GST payable in cash', sgst), 20000);
});

test('GST set-off: IGST credit is used up first, and CGST credit never pays SGST', () => {
  const steps = (r) => r.steps.map((s) => [s.credit, s.against, s.used]);
  let r = gstSetOff(heads(500, 0, 0), heads(500, 0, 100));
  assert.deepEqual(steps(r), [['igst', 'cgst', 100], ['cgst', 'cgst', 400]]);
  assert.deepEqual(r.carried, heads(100, 0, 0));
  r = gstSetOff(heads(0, 100, 0), heads(500, 0, 0));
  assert.deepEqual([r.cash, r.steps, r.carried], [heads(0, 100, 0), [], heads(500, 0, 0)]);
  r = gstSetOff(heads(100, 0, 0), heads(0, 500, 0));
  assert.deepEqual(r.cash, heads(100, 0, 0));
  r = gstSetOff(heads(0, 0, 300), heads(150, 100, 100));
  assert.deepEqual(steps(r), [['igst', 'igst', 100], ['cgst', 'igst', 150], ['sgst', 'igst', 50]]);
  assert.deepEqual([r.cash, r.carried], [heads(0, 0, 0), heads(0, 50, 0)]);
});

test('GST set-off: reverse-charge tax is paid in cash and never from credit', () => {
  const o = { outCgst: '0', outSgst: '0', outIgst: '0', rcm: '5000' };
  near(gstOf('Net GST payable in cash', o), 5000);
  near(gstOf('Total liability', o), 5000);
  near(gstOf('Input credit used', o), 0);
  near(gstOf('Credit carried forward: CGST', o), 60000);
  near(gstOf('Cash payable: reverse charge', o), 5000);
  near(gstOf('Net GST payable in cash', { rcm: '1500' }), 21500);
  assert.equal(calc(GST).rows.some((r) => r.label === 'Cash payable: reverse charge'), false);
  assert.deepEqual(calc(GST, { ...o, rcm: '0' }).table.rows, []);
});

test('GST set-off: credit is conserved, nothing goes negative and the least-cash mix is never worse (random cases)', () => {
  let seed = 20240723;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const amount = () => (rnd() < 0.2 ? 0 : Math.round(rnd() * 20000000) / 100);
  const some = () => heads(amount(), amount(), amount());
  const total = (h) => round(h.cgst + h.sgst + h.igst, 2);
  for (let k = 0; k < 400; k++) {
    const out = some();
    const credit = some();
    const cash = {};
    for (const split of ['cgst', 'sgst', 'least']) {
      const r = gstSetOff(out, credit, split);
      const used = round(r.steps.reduce((a, s) => a + s.used, 0), 2);
      assert.equal(round(used + total(r.cash), 2), total(out), 'liability is paid by credit or cash');
      assert.equal(round(used + total(r.carried), 2), total(credit), 'credit is used or carried forward');
      for (const x of [...Object.values(r.cash), ...Object.values(r.carried)]) assert.ok(x >= 0);
      assert.ok(r.steps.every((s) => s.credit === 'igst' || s.against === 'igst' || s.credit === s.against), 'CGST and SGST credit never pay each other');
      const lastIgst = r.steps.findLastIndex((s) => s.credit === 'igst');
      const firstOther = r.steps.findIndex((s) => s.credit !== 'igst');
      assert.ok(firstOther === -1 || lastIgst < firstOther, 'IGST credit goes first');
      if (r.carried.igst > 0) assert.equal(total(r.cash), 0, 'IGST credit is left over only when nothing is left to pay');
      cash[split] = total(r.cash);
    }
    assert.ok(cash.least <= cash.cgst && cash.least <= cash.sgst, JSON.stringify({ out, credit, cash }));
  }
});

test('GST set-off: paise amounts do not pick up floating-point noise', () => {
  const r = gstSetOff(heads(100.1, 0.2, 0.1), heads(33.3, 33.37, 0.3));
  assert.deepEqual(r.cash, heads(66.6, 0, 0));
  assert.deepEqual(r.carried, heads(0, 33.17, 0));
  near(gstOf('Total liability', { outCgst: '0.1', outSgst: '0.2', outIgst: '0', rcm: '0.3' }), 0.6, 1e-12);
});
