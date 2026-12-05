import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/accounting-more-b.js';
import { run } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { borrowToDiscount, tradeCredit, workingCapital } from '../../site/src/lib/accounting-more-b-credit.js';
import { parseCeFactors, parseScenarios, presentValue, riskAnalysis } from '../../site/src/lib/accounting-more-b-risk.js';
import { parseProducts, salesVariances } from '../../site/src/lib/accounting-more-b-variance.js';
import { closingOrder, direct, parseDepartments, parseShares, reapportion, repeated, simultaneous, step } from '../../site/src/lib/accounting-more-b-overhead.js';

const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const row = (id, v, label) => {
  const found = out(id, v).rows.find((x) => x.label === label);
  assert.ok(found, `${id}: no row "${label}"`);
  return found;
};
const val = (id, v, label) => row(id, v, label).value;
const has = (id, v, label) => out(id, v).rows.some((x) => x.label === label);
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  assert.match(r.error, pattern);
};
const libFails = (fn, pattern) => assert.throws(fn, (e) => e.name === 'UserError' && pattern.test(e.message));
const close = (a, b, tol = 0.005) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

const GROUPS = {
  'trade-credit-cost': 'Working capital',
  'working-capital-estimation': 'Working capital',
  'capital-budgeting-risk-analysis': 'Capital budgeting',
  'sales-variances': 'Cost accounting',
  'overhead-reapportionment': 'Cost accounting',
};

test('every tool has its agreed topic, a crisp description and tidy keywords', () => {
  for (const t of tools) {
    assert.equal(t.group, GROUPS[t.id], t.id);
    assert.ok(CATEGORY_BY_ID.accounting.topics.includes(t.group), `${t.id}: unknown topic ${t.group}`);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
  }
  for (const id of Object.keys(GROUPS)) assert.ok(tool(id), `${id} is missing from the pack`);
});

// ---------- trade-credit-cost ----------

test('tradeCredit matches the textbook cost of skipping a cash discount', () => {
  const cases = [
    [{ disc: 2, discDays: 10, payDay: 30, year: 365 }, 37.2449, 44.5853, 2.0408],
    [{ disc: 2, discDays: 10, payDay: 30, year: 360 }, 36.7347, 43.8569, 2.0408],
    [{ disc: 1, discDays: 10, payDay: 30, year: 365 }, 18.4343, 20.1317, 1.0101],
    [{ disc: 3, discDays: 10, payDay: 60, year: 365 }, 22.5773, 24.9011, 3.0928],
    [{ disc: 2, discDays: 10, payDay: 60, year: 365 }, 14.898, 15.891, 2.0408],
  ];
  for (const [input, nominal, effective, period] of cases) {
    const r = tradeCredit(input);
    close(r.nominal, nominal, 0.0001);
    close(r.effective, effective, 0.0001);
    close(r.period, period, 0.0001);
    assert.equal(r.span, input.payDay - input.discDays);
  }
});

test('tradeCredit refuses an effective cost too large to compute', () => {
  libFails(() => tradeCredit({ disc: 99.99, discDays: 10, payDay: 11, year: 365 }), /too large/);
});

test('borrowToDiscount: discount less the interest on the discounted payment', () => {
  const r = borrowToDiscount({ invoice: 100000, disc: 2, span: 20, year: 365, bankRate: 12 });
  assert.equal(r.discount, 2000);
  assert.equal(r.paid, 98000);
  close(r.interest, 644.38);
  close(r.saving, 1355.62);
  close(borrowToDiscount({ invoice: 100000, disc: 2, span: 20, year: 365, bankRate: 40 }).saving, -147.95);
});

test('trade-credit-cost: 2/10 net 30 gives 37.2% nominal and 44.6% effective, and says to borrow at 12%', () => {
  assert.equal(val('trade-credit-cost', {}, 'Annual cost of skipping the discount (nominal)'), 37.24);
  assert.equal(val('trade-credit-cost', {}, 'Effective annual cost (compounded)'), 44.59);
  assert.equal(val('trade-credit-cost', {}, 'Cost of the extra credit (not annualised)'), 2.04);
  assert.match(val('trade-credit-cost', {}, 'Decision'), /^Take the discount/);
  assert.equal(val('trade-credit-cost', {}, 'Saving from borrowing to take the discount'), 1355.62);
  assert.equal(val('trade-credit-cost', {}, 'Discount amount'), 2000);
  assert.equal(val('trade-credit-cost', {}, 'Payment by day 10 (with the discount)'), 98000);
  assert.equal(val('trade-credit-cost', {}, 'Payment on day 30 (no discount)'), 100000);
});

test('trade-credit-cost: a dearer loan means skip the discount; equal rates are indifferent', () => {
  const dear = { bankRate: '40' };
  assert.equal(val('trade-credit-cost', dear, 'Decision'), 'Skip the discount and pay on day 30');
  assert.equal(val('trade-credit-cost', dear, 'Saving from borrowing to take the discount'), -147.95);
  const equal = { disc: '50', discDays: '0', netDays: '365', bankRate: '100' };
  assert.match(val('trade-credit-cost', equal, 'Decision'), /^Indifferent/);
  assert.equal(val('trade-credit-cost', equal, 'Annual cost of skipping the discount (nominal)'), 100);
});

test('trade-credit-cost: stretching payment lowers the cost and the decision uses the day you really pay', () => {
  const v = { payDays: '60' };
  assert.equal(val('trade-credit-cost', v, 'Nominal annual cost if you pay on day 60'), 14.9);
  assert.equal(val('trade-credit-cost', v, 'Effective annual cost if you pay on day 60'), 15.89);
  assert.equal(val('trade-credit-cost', v, 'Annual cost of skipping the discount (nominal)'), 37.24);
  assert.equal(val('trade-credit-cost', v, 'Saving from borrowing to take the discount'), 389.04);
  assert.equal(has('trade-credit-cost', { payDays: '30' }, 'Nominal annual cost if you pay on day 30'), false);
});

test('trade-credit-cost: optional invoice and bank rate only add rows', () => {
  assert.equal(has('trade-credit-cost', { invoice: '' }, 'Discount amount'), false);
  assert.equal(has('trade-credit-cost', { invoice: '' }, 'Saving from borrowing to take the discount'), false);
  assert.match(val('trade-credit-cost', { invoice: '' }, 'Decision'), /^Take the discount/);
  assert.equal(has('trade-credit-cost', { bankRate: '' }, 'Decision'), false);
  assert.equal(val('trade-credit-cost', { bankRate: '', disc: '0' }, 'Annual cost of skipping the discount (nominal)'), 0);
});

test('trade-credit-cost: rejects impossible terms', () => {
  fails('trade-credit-cost', { discDays: '30', netDays: '30' }, /Credit period must be longer/);
  fails('trade-credit-cost', { payDays: '10' }, /Payment day must be later/);
  fails('trade-credit-cost', { disc: '100' }, /Cash discount must be less than 100/);
  fails('trade-credit-cost', { disc: '99.99', discDays: '10', netDays: '11' }, /too large/);
});

// ---------- working-capital-estimation ----------

const HAND = { units: 3600, price: 10, rm: 5, labour: 2, overhead: 1, rmDays: 30, wipDays: 10, wipMat: 100, wipConv: 50, fgDays: 20, debtorDays: 30, onSales: false, creditorDays: 30, wageLag: 15, ohLag: 30, cash: 1000, year: 360, safety: 10 };

test('workingCapital: hand-checked example on a 360-day year', () => {
  const w = workingCapital(HAND);
  assert.deepEqual(w.assets.map((a) => a.amount), [1500, 650, 1600, 2400, 1000]);
  assert.deepEqual(w.liabilities.map((l) => l.amount), [1500, 300, 300]);
  assert.equal(w.totalAssets, 7150);
  assert.equal(w.totalLiabilities, 2100);
  assert.equal(w.nwc, 5050);
  close(w.required, 5555, 1e-9);
  close(w.pctOfSales, (5050 / 36000) * 100, 1e-9);
  assert.equal(w.grossCycle, 90);
  assert.equal(w.netCycle, 60);
});

test('workingCapital reproduces the ICAI-style illustration worked in weeks (52-week year)', () => {
  const w = workingCapital({ units: 156000, price: 400, rm: 160, labour: 60, overhead: 120, rmDays: 4, wipDays: 2, wipMat: 100, wipConv: 50, fgDays: 4, debtorDays: 8, onSales: false, creditorDays: 4, wageLag: 1.5, ohLag: 0, cash: 60000, year: 52, safety: 0 });
  assert.deepEqual(w.assets.map((a) => a.amount), [1920000, 1500000, 4080000, 8160000, 60000]);
  assert.deepEqual(w.liabilities.map((l) => l.amount), [1920000, 270000, 0]);
  assert.equal(w.totalAssets, 15720000);
  assert.equal(w.totalLiabilities, 2190000);
  assert.equal(w.nwc, 13530000);
});

test('workingCapital: debtors at selling price and no margin on a negative requirement', () => {
  assert.equal(workingCapital({ ...HAND, onSales: true }).assets[3].amount, 3000);
  const negative = workingCapital({ ...HAND, cash: 0, rmDays: 0, wipDays: 0, fgDays: 0, debtorDays: 0 });
  assert.equal(negative.nwc, -2100);
  assert.equal(negative.required, -2100);
});

test('working-capital-estimation: default gives net working capital of ₹14.16 lakh, ₹15.58 lakh with the margin', () => {
  const id = 'working-capital-estimation';
  assert.equal(val(id, {}, 'Working capital required (with 10% safety margin)'), 1558082.19);
  assert.equal(val(id, {}, 'Net working capital'), 1416438.36);
  assert.equal(val(id, {}, 'Current assets'), 1950684.93);
  assert.equal(val(id, {}, 'Current liabilities'), 534246.58);
  assert.equal(val(id, {}, 'Working capital as % of annual sales'), 14.16);
  assert.equal(val(id, {}, 'Net operating cycle'), 80);
  assert.equal(val(id, {}, 'Gross operating cycle'), 110);
  const table = out(id, {}).table;
  assert.deepEqual(table.rows.slice(0, 5).map((r) => r[4]), [328767.12, 236301.37, 410958.9, 924657.53, 50000]);
  assert.deepEqual(table.rows.slice(6, 9).map((r) => r[4]), [328767.12, 82191.78, 123287.67]);
  assert.equal(table.rows.at(-1)[0], 'Working capital required');
});

test('working-capital-estimation: selling-price debtors, 360-day year and a zero margin', () => {
  const id = 'working-capital-estimation';
  assert.equal(val(id, { debtorBasis: 'sales', safety: '0' }, 'Net working capital'), 1724657.53);
  assert.equal(val(id, { year: '360', safety: '0' }, 'Working capital required'), 1435416.67);
  assert.equal(out(id, { safety: '0' }).table.rows.at(-1)[0], 'Net working capital');
});

test('working-capital-estimation: a negative net working capital gets no safety margin', () => {
  const v = { cashBal: '0', rmDays: '0', wipDays: '0', fgDays: '0', debtorDays: '0' };
  const required = row('working-capital-estimation', v, 'Working capital required');
  assert.equal(required.value, -534246.58);
  assert.match(required.hint, /no margin/);
});

test('working-capital-estimation: rejects out-of-range percentages and non-positive output', () => {
  fails('working-capital-estimation', { wipConv: '120' }, /at most 100/);
  fails('working-capital-estimation', { units: '0' }, /greater than 0/);
  fails('working-capital-estimation', { rmDays: '-5' }, /at least 0/);
});

// ---------- capital-budgeting-risk-analysis ----------

const RISK = 'capital-budgeting-risk-analysis';
const CASE = 'Weak, 20, 100000, 150000, 200000\nNormal, 50, 200000, 250000, 300000\nStrong, 30, 300000, 350000, 400000';
const CASE_CE = '1, 0.9\n3, 0.7';
const caseRisk = () => riskAnalysis({ invest: 500000, rate: 12, scenarios: parseScenarios(CASE), rf: 7, alpha: parseCeFactors(CASE_CE, 3), radr: 15, step: 20 });

test('parseScenarios reads names, probabilities and cash flows, and normalises rounding in the probabilities', () => {
  const s = parseScenarios(CASE);
  assert.deepEqual(s.map((x) => x.name), ['Weak', 'Normal', 'Strong']);
  assert.deepEqual(s.map((x) => x.p), [0.2, 0.5, 0.3]);
  assert.deepEqual(s[1].flows, [200000, 250000, 300000]);
  close(parseScenarios('A, 33.33, 1\nB, 33.33, 2\nC, 33.33, 3').reduce((a, x) => a + x.p, 0), 1, 1e-12);
});

test('parseScenarios rejects malformed scenario tables', () => {
  libFails(() => parseScenarios('A, 100, 5'), /at least 2 lines/);
  libFails(() => parseScenarios(Array.from({ length: 7 }, (_, i) => `S${i}, 10, 1`).join('\n')), /at most 6 lines/);
  libFails(() => parseScenarios('A, 50, 1, 2\nB, 50, 1'), /same number of years/);
  libFails(() => parseScenarios('A, 60, 1\nB, 50, 1'), /add up to 110%/);
  libFails(() => parseScenarios('A, -10, 1\nB, 110, 1'), /probability must be between 0 and 100/);
  libFails(() => parseScenarios('A, 50\nB, 50'), /expected a name/);
  libFails(() => parseScenarios(`A, 50, ${Array(16).fill(1).join(', ')}\nB, 50, ${Array(16).fill(1).join(', ')}`), /expected a name/);
});

test('parseCeFactors fills missing years with 1 and validates years and factors', () => {
  assert.deepEqual(parseCeFactors('', 3), [1, 1, 1]);
  assert.deepEqual(parseCeFactors(CASE_CE, 3), [0.9, 1, 0.7]);
  libFails(() => parseCeFactors('4, 0.9', 3), /whole number from 1 to 3/);
  libFails(() => parseCeFactors('1.5, 0.9', 3), /whole number from 1 to 3/);
  libFails(() => parseCeFactors('1, 1.2', 3), /between 0 and 1/);
  libFails(() => parseCeFactors('1, 0.9\n1, 0.8', 3), /given twice/);
});

test('presentValue discounts year-end flows', () => {
  close(presentValue([100, 100], 0.1), 173.553719, 1e-6);
  assert.equal(presentValue([50, 60], 0), 110);
});

test('riskAnalysis matches an independent calculation of a three-year, three-scenario project', () => {
  const r = caseRisk();
  [-148779.15, 91403.97, 331587.1].forEach((x, i) => close(r.npvs[i], x, 0.01));
  close(r.mean, 115422.29, 0.01);
  close(r.sd, 168128.19, 0.01);
  close(r.cv, 1.456635, 1e-6);
  assert.equal(r.pLoss, 20);
  close(r.pLossNormal, 24.6195, 1e-4);
  assert.deepEqual(r.expected, [210000, 260000, 310000]);
  close(r.ce, 80866.22, 0.01);
  close(r.adjusted, 83036.08, 0.01);
  assert.deepEqual(r.grid.map((g) => g.change), [-40, -20, 0, 20, 40]);
  [-130746.63, -7662.17, 115422.29, 238506.74, 361591.2].forEach((x, i) => close(r.grid[i].cash, x, 0.01));
  [173781.66, 143520.16, 115422.29, 89285.4, 64929.92].forEach((x, i) => close(r.grid[i].rate, x, 0.01));
  [315422.29, 215422.29, 115422.29, 15422.29, -84577.72].forEach((x, i) => close(r.grid[i].invest, x, 0.01));
  [7.2, 9.6, 12, 14.4, 16.8].forEach((x, i) => close(r.grid[i].rateAt, x, 1e-9));
});

test('riskAnalysis break-even changes bring the expected NPV to zero', () => {
  const r = caseRisk();
  close(r.cashBreakEven, -18.754973, 1e-5);
  close(r.investBreakEven, 23.084457, 1e-5);
  close(presentValue(r.expected.map((x) => x * (1 + r.cashBreakEven / 100)), 0.12) - 500000, 0, 1e-6);
  close(presentValue(r.expected, 0.12) - 500000 * (1 + r.investBreakEven / 100), 0, 1e-6);
});

test('riskAnalysis copes with scenarios that do not differ', () => {
  const same = parseScenarios('A, 50, 300\nB, 50, 300');
  const gain = riskAnalysis({ invest: 100, rate: 10, scenarios: same, rf: 5, alpha: [1], radr: 12, step: 10 });
  assert.equal(gain.sd, 0);
  assert.equal(gain.cv, 0);
  assert.equal(gain.pLoss, 0);
  assert.equal(gain.pLossNormal, 0);
  const loss = riskAnalysis({ invest: 1000, rate: 10, scenarios: same, rf: 5, alpha: [1], radr: 12, step: 10 });
  assert.equal(loss.cv, null);
  assert.equal(loss.pLoss, 100);
  assert.equal(loss.pLossNormal, 100);
});

test('capital-budgeting-risk-analysis: default gives E(NPV) of ₹1.37 lakh, SD of ₹2.68 lakh and CV 1.95', () => {
  assert.equal(val(RISK, {}, 'Expected NPV'), 137236.03);
  assert.equal(val(RISK, {}, 'Standard deviation of NPV'), 268049.1);
  close(val(RISK, {}, 'Coefficient of variation'), 1.9532, 0.0001);
  assert.equal(val(RISK, {}, 'Probability of NPV below zero (scenarios)'), 25);
  assert.equal(val(RISK, {}, 'Probability of NPV below zero (normal approximation)'), 30.43);
  assert.equal(val(RISK, {}, 'NPV: Pessimistic (probability 25%)'), -241842.65);
  assert.equal(val(RISK, {}, 'NPV: Optimistic (probability 25%)'), 516314.71);
  assert.equal(val(RISK, {}, 'NPV by certainty equivalents (risk-free rate 6%)'), 81505.45);
  assert.equal(val(RISK, {}, 'NPV at the risk-adjusted rate (14%)'), 29924.29);
  assert.match(val(RISK, {}, 'Expected cash flow by year'), /^Year 1: 3,00,000 · Year 2: 3,00,000/);
  assert.equal(val(RISK, {}, 'Change in cash flows that makes NPV zero'), -12.07);
  assert.equal(val(RISK, {}, 'Change in investment that makes NPV zero'), 13.72);
  const { table } = out(RISK, {});
  assert.deepEqual(table.head, ['Variable', '−20%', '−10%', 'Base', '+10%', '+20%']);
  assert.deepEqual(table.rows[0].slice(1), [-90211.18, 23512.43, 137236.03, 250959.63, 364683.24]);
  assert.deepEqual(table.rows[1].slice(1), [197813.01, 166895.38, 137236.03, 108769.11, 81432.86]);
  assert.deepEqual(table.rows[2].slice(1), [337236.03, 237236.03, 137236.03, 37236.03, -62763.97]);
});

test('capital-budgeting-risk-analysis: blank CE factors mean the NPV at the risk-free rate', () => {
  const row6 = row(RISK, { ce: '' }, 'NPV by certainty equivalents (risk-free rate 6%)');
  close(row6.value, presentValue(Array(5).fill(300000), 0.06) - 1e6);
  assert.match(row6.hint, /No CE factors/);
});

test('capital-budgeting-risk-analysis: CV is not defined for a non-positive expected NPV', () => {
  assert.match(val(RISK, { invest: '2000000' }, 'Coefficient of variation'), /Not meaningful/);
  assert.match(row(RISK, { invest: '2000000' }, 'Change in cash flows that makes NPV zero').hint, /must rise/);
});

test('capital-budgeting-risk-analysis: a 50% sensitivity step reaches zero without errors', () => {
  const { table } = out(RISK, { sens: '50' });
  assert.equal(table.head[1], '−100%');
  assert.equal(table.rows[0][1], -1000000);
  assert.equal(table.rows[1][0], 'Discount rate (0% to 20%)');
  assert.equal(table.rows[1][1], 500000);
});

test('capital-budgeting-risk-analysis: rejects inconsistent scenarios and factors', () => {
  fails(RISK, { scenarios: 'A, 60, 1\nB, 50, 1' }, /add up to 110%/);
  fails(RISK, { scenarios: 'A, 50, 1, 2\nB, 50, 1' }, /same number of years/);
  fails(RISK, { ce: '9, 0.5' }, /whole number from 1 to 5/);
  fails(RISK, { invest: '0' }, /greater than 0/);
  fails(RISK, { sens: '60' }, /at most 50/);
});

// ---------- sales-variances ----------

const SV = 'sales-variances';
const PRODUCTS = 'X, 1000, 50, 30, 1100, 48\nY, 500, 80, 50, 450, 82';

test('salesVariances: the worked example in turnover and margin terms', () => {
  const v = salesVariances(parseProducts(PRODUCTS));
  const expected = { value: -300, price: -1300, volume: 1000, mix: -2000, quantity: 3000 };
  for (const k of Object.keys(expected)) close(v.turnover[k], expected[k], 1e-6);
  const margin = { value: -800, price: -1300, volume: 500, mix: -666.67, quantity: 1166.67 };
  for (const k of Object.keys(margin)) close(v.margin[k], margin[k], 0.005);
  close(v.rows[0].rbq, 1033.33, 0.005);
  close(v.rows[1].rbq, 516.67, 0.005);
  const [x, y] = v.rows;
  close(x.turnover.value, 2800, 1e-6);
  close(x.turnover.price, -2200, 1e-6);
  close(y.turnover.mix, -5333.33, 0.005);
  close(y.margin.quantity, 500, 1e-6);
});

test('salesVariances: value = price + volume and volume = mix + quantity for any data', () => {
  const v = salesVariances(parseProducts('A, 120, 35.5, 20, 150, 36\nB, 300, 12, 7.5, 260, 11.25\nC, 80, 210, 150, 95, 205'));
  for (const basis of [v.turnover, v.margin]) {
    close(basis.value, basis.price + basis.volume, 1e-9);
    close(basis.volume, basis.mix + basis.quantity, 1e-9);
  }
  close(v.turnover.value, 150 * 36 + 260 * 11.25 + 95 * 205 - (120 * 35.5 + 300 * 12 + 80 * 210), 1e-9);
  close(v.margin.value, 150 * 16 + 260 * 3.75 + 95 * 55 - (120 * 15.5 + 300 * 4.5 + 80 * 60), 1e-9);
  const averageMargin = (120 * 15.5 + 300 * 4.5 + 80 * 60) / 500;
  close(v.margin.quantity, (v.totalAq - v.totalBq) * averageMargin, 1e-9);
});

test('salesVariances: an unchanged total quantity is all mix, and one product has no mix variance', () => {
  const v = salesVariances(parseProducts('A, 100, 10, 6, 120, 11\nB, 200, 20, 12, 180, 19'));
  close(v.turnover.value, -260, 1e-9);
  close(v.turnover.price, -60, 1e-9);
  close(v.turnover.volume, -200, 1e-9);
  close(v.turnover.mix, -200, 1e-9);
  close(v.turnover.quantity, 0, 1e-9);
  close(v.margin.value, -140, 1e-9);
  close(v.margin.mix, -80, 1e-9);
  const single = salesVariances(parseProducts('Only, 100, 10, 6, 120, 9'));
  close(single.turnover.mix, 0, 1e-9);
  close(single.turnover.quantity, 200, 1e-9);
  close(single.turnover.price, -120, 1e-9);
});

test('sales-variances: default output flags favourable and adverse variances', () => {
  const checks = [
    ['Sales value variance', -300, 'Adverse'], ['Sales price variance', -1300, 'Adverse'], ['Sales volume variance', 1000, 'Favourable'],
    ['Sales mix variance', -2000, 'Adverse'], ['Sales quantity variance', 3000, 'Favourable'], ['Sales margin value variance', -800, 'Adverse'],
    ['Sales margin price variance', -1300, 'Adverse'], ['Sales margin volume variance', 500, 'Favourable'], ['Sales margin mix variance', -666.67, 'Adverse'],
    ['Sales margin quantity variance', 1166.67, 'Favourable'],
  ];
  for (const [label, value, hint] of checks) {
    const r = row(SV, {}, label);
    assert.equal(r.value, value, label);
    assert.equal(r.hint, hint, label);
  }
  assert.equal(val(SV, {}, 'Revised budget quantity'), 'X 1,033.33 · Y 516.67');
  const { table } = out(SV, {});
  assert.deepEqual(table.rows[0], ['X', 'Turnover', '2,800.00 F', '2,200.00 A', '5,000.00 F', '3,333.33 F', '1,666.67 F']);
  assert.deepEqual(table.rows.at(-2), ['Total', 'Turnover', '300.00 A', '1,300.00 A', '1,000.00 F', '2,000.00 A', '3,000.00 F']);
  assert.deepEqual(table.rows.at(-1), ['Total', 'Margin', '800.00 A', '1,300.00 A', '500.00 F', '666.67 A', '1,166.67 F']);
});

test('sales-variances: actual equal to budget is nil', () => {
  const r = row(SV, { rows: 'X, 100, 10, 6, 100, 10' }, 'Sales mix variance');
  assert.equal(r.value, 0);
  assert.equal(r.hint, 'Nil');
  assert.equal(out(SV, { rows: 'X, 100, 10, 6, 100, 10' }).table.rows[0][2], '0.00');
});

test('sales-variances: rejects bad product lines', () => {
  fails(SV, { rows: 'X, 100, 10, 6, -5, 10' }, /cannot be negative/);
  fails(SV, { rows: 'X, 0, 10, 6, 5, 10' }, /total budgeted quantity/);
  fails(SV, { rows: 'X, 100, 10' }, /expected a name and 5 numbers/);
  fails(SV, { rows: Array.from({ length: 11 }, (_, i) => `P${i}, 10, 5, 3, 10, 5`).join('\n') }, /at most 10 lines/);
  fails(SV, { rows: 'X, 100, abc, 6, 5, 10' }, /not a number/);
});

// ---------- overhead-reapportionment ----------

const OH = 'overhead-reapportionment';
const DEPTS = 'Machining, P, 120000\nAssembly, P, 90000\nMaintenance, S, 40000\nStores, S, 30000';
const SHARES = 'Maintenance, 50, 30, 0, 20\nStores, 40, 40, 20, 0';
const SIX = 'P1, P, 100000\nP2, P, 80000\nP3, P, 60000\nS1, S, 30000\nS2, S, 20000\nS3, S, 10000';
const SIX_SHARES = 'S1, 30, 20, 20, 0, 20, 10\nS2, 25, 25, 20, 10, 0, 20\nS3, 20, 30, 30, 10, 10, 0';
const plan = (d = DEPTS, s = SHARES) => {
  const depts = parseDepartments(d);
  return { depts, share: parseShares(s, depts) };
};
const closeAll = (actual, expected, tol = 0.005) => expected.forEach((x, i) => close(actual[i], x, tol));
const total = (xs) => xs.reduce((a, b) => a + b, 0);

test('parseDepartments reads name, type and primary overhead', () => {
  const d = parseDepartments('Press shop, Production, 1.5L\nPaint, p, 20000\nStores, service, 5000');
  assert.deepEqual(d.map((x) => [x.name, x.service, x.primary]), [['Press shop', false, 150000], ['Paint', false, 20000], ['Stores', true, 5000]]);
});

test('parseDepartments rejects unusable lists', () => {
  libFails(() => parseDepartments('A, P, 1\nB, S, 2'), /3 to 10 departments/);
  libFails(() => parseDepartments(Array.from({ length: 11 }, (_, i) => `D${i}, ${i ? 'S' : 'P'}, 1`).join('\n')), /3 to 10 departments/);
  libFails(() => parseDepartments('A, P, 1\nA, P, 2\nS, S, 3'), /own name/);
  libFails(() => parseDepartments('A, P, 1\nB, P, 2\nC, P, 3'), /at least one department as S/);
  libFails(() => parseDepartments('A, S, 1\nB, S, 2\nC, S, 3'), /at least one department as P/);
  libFails(() => parseDepartments('A, X, 1\nB, P, 2\nC, S, 3'), /type must be P/);
  libFails(() => parseDepartments('A, P, -1\nB, P, 2\nC, S, 3'), /zero or more/);
  libFails(() => parseDepartments('A, P\nB, P, 2\nC, S, 3'), /expected "name, P or S, primary overhead"/);
});

test('parseShares returns the fractions of each service department and checks the rows', () => {
  const { depts, share } = plan();
  assert.deepEqual(share[2], [0.5, 0.3, 0, 0.2]);
  assert.deepEqual(share[3], [0.4, 0.4, 0.2, 0]);
  assert.equal(share[0], null);
  const bad = (text, pattern) => libFails(() => parseShares(text, depts), pattern);
  bad('Maintenance, 50, 30, 0, 20', /add a row for Stores/);
  bad('Maintenance, 50, 30, 0, 30\nStores, 40, 40, 20, 0', /add up to 110%/);
  bad('Maintenance, 50, 30, 10, 10\nStores, 40, 40, 20, 0', /share to itself \(column 3\) must be 0/);
  bad('Maintenance, 50, 30, 0\nStores, 40, 40, 20, 0', /expected a name and 4 numbers/);
  bad('Canteen, 50, 30, 0, 20\nStores, 40, 40, 20, 0', /not in the department list/);
  bad('Machining, 0, 30, 30, 40\nMaintenance, 50, 30, 0, 20\nStores, 40, 40, 20, 0', /production department/);
  bad('Maintenance, 50, 30, 0, 20\nmaintenance, 50, 30, 0, 20\nStores, 40, 40, 20, 0', /appears twice/);
  bad('Maintenance, 150, -50, 0, 0\nStores, 40, 40, 20, 0', /between 0 and 100/);
  assert.deepEqual(parseShares('stores, 40, 40, 20, 0\nMAINTENANCE, 50, 30, 0, 20', depts)[2], share[2]);
});

test('closingOrder follows the list, honours a given order and appends the services left out', () => {
  const { depts } = plan();
  assert.deepEqual(closingOrder(depts, ''), [2, 3]);
  assert.deepEqual(closingOrder(depts, 'Stores, Maintenance'), [3, 2]);
  assert.deepEqual(closingOrder(depts, ' stores '), [3, 2]);
  libFails(() => closingOrder(depts, 'Machining'), /not a service department/);
  libFails(() => closingOrder(depts, 'Canteen'), /not a service department/);
  libFails(() => closingOrder(depts, 'Stores, Stores'), /listed twice/);
});

test('the four methods give the textbook overheads for the default departments', () => {
  const { depts, share } = plan();
  closeAll(direct(depts, share).totals, [160000, 120000, 0, 0], 1e-6);
  closeAll(step(depts, share, [2, 3]).totals, [159000, 121000, 0, 0], 1e-6);
  closeAll(step(depts, share, [3, 2]).totals, [160750, 119250, 0, 0], 1e-6);
  const rep = repeated(depts, share);
  closeAll(rep.totals, [159791.68, 120208.32, 0, 0]);
  assert.equal(rep.rounds, 4);
  assert.equal(rep.capped, false);
  close(rep.leftover, 0.4864, 1e-9);
  const sim = simultaneous(depts, share);
  closeAll(sim.totals, [159791.67, 120208.33, 0, 0]);
  closeAll(sim.serviceCosts.map((s) => s.total), [47916.67, 39583.33]);
  assert.deepEqual(sim.serviceCosts.map((s) => s.name), ['Maintenance', 'Stores']);
  for (const r of [direct(depts, share), step(depts, share, [2, 3]), rep, sim]) close(total(r.totals), 280000, 1e-6);
});

test('the methods agree with an exact rational calculation for three reciprocal service departments', () => {
  const { depts, share } = plan(SIX, SIX_SHARES);
  closeAll(direct(depts, share).totals.slice(0, 3), [122500, 99464.29, 78035.71]);
  closeAll(step(depts, share, [3, 4, 5]).totals.slice(0, 3), [120916.67, 100263.89, 78819.44]);
  closeAll(step(depts, share, [4, 3, 5]).totals.slice(0, 3), [121500, 99750, 78750]);
  const sim = simultaneous(depts, share);
  closeAll(sim.totals.slice(0, 3), [121518.52, 99962.96, 78518.52]);
  closeAll(sim.serviceCosts.map((s) => s.total), [34814.81, 28888.89, 19259.26]);
  const rep = repeated(depts, share);
  assert.equal(rep.rounds, 5);
  closeAll(rep.totals.slice(0, 3), [121518.52, 99962.96, 78518.52], 0.01);
  close(rep.leftover, 0.1484, 1e-3);
  for (const r of [direct(depts, share), step(depts, share, [3, 4, 5]), sim, rep]) close(total(r.totals), 300000, 1e-6);
});

test('repeated distribution stops at the round limit and spreads what is left', () => {
  const { depts, share } = plan('P1, P, 0\nS1, S, 1000000000\nS2, S, 0', 'S1, 0.1, 0, 99.9\nS2, 0.1, 99.9, 0');
  const rep = repeated(depts, share);
  assert.equal(rep.rounds, 100);
  assert.equal(rep.capped, true);
  assert.ok(rep.leftover > 1);
  close(total(rep.totals), 1e9, 1e-3);
});

test('a method that cannot work comes back with its reason while the others still run', () => {
  const { depts, share } = plan('P1, P, 1000\nS1, S, 600\nS2, S, 400', 'S1, 0, 0, 100\nS2, 50, 50, 0');
  const [d, s, r, q] = reapportion(['direct', 'step', 'repeated', 'simultaneous'], depts, share, [1, 2]);
  assert.match(d.error, /S1 gives no share to any production department/);
  assert.deepEqual(s.totals, [2000, 0, 0]);
  assert.match(r.error, /S1 gives no share/);
  closeAll(q.totals, [2000, 0, 0]);
  closeAll(q.serviceCosts.map((x) => x.total), [1600, 2000]);
});

test('departments that only serve each other leave no method able to work', () => {
  const { depts, share } = plan('P1, P, 1000\nS1, S, 600\nS2, S, 400', 'S1, 0, 0, 100\nS2, 0, 100, 0');
  const all = reapportion(['direct', 'step', 'repeated', 'simultaneous'], depts, share, [1, 2]);
  assert.ok(all.every((r) => r.error));
  assert.match(all[3].error, /closed loop/);
});

test('overhead-reapportionment: default compares the four methods', () => {
  const id = OH;
  const machining = row(id, {}, 'Machining: final overhead (simultaneous equations)');
  assert.equal(machining.value, 159791.67);
  assert.equal(machining.hint, 'Direct ₹1,60,000 · Step ₹1,59,000 · Repeated distribution ₹1,59,791.68');
  const assembly = row(id, {}, 'Assembly: final overhead (simultaneous equations)');
  assert.equal(assembly.value, 120208.33);
  assert.equal(assembly.hint, 'Direct ₹1,20,000 · Step ₹1,21,000 · Repeated distribution ₹1,20,208.32');
  assert.equal(val(id, {}, 'Total of the production departments'), 280000);
  assert.equal(val(id, {}, 'Rounds of repeated distribution'), 4);
  assert.equal(val(id, {}, 'Maintenance: total service cost (simultaneous equations)'), 47916.67);
  assert.equal(val(id, {}, 'Stores: total service cost (simultaneous equations)'), 39583.33);
  const { table, note } = out(id, {});
  assert.deepEqual(table.head, ['Department', 'Type', 'Primary overhead', 'Direct', 'Step', 'Repeated distribution', 'Simultaneous equations']);
  assert.deepEqual(table.rows[0], ['Machining', 'Production', 120000, 160000, 159000, 159791.68, 159791.67]);
  assert.deepEqual(table.rows[2], ['Maintenance', 'Service', 40000, 0, 0, 0, 0]);
  assert.deepEqual(table.rows.at(-1), ['Total', '', 280000, 280000, 280000, 280000, 280000]);
  assert.match(note, /in this order: Maintenance, Stores\./);
});

test('overhead-reapportionment: one method at a time, with a chosen closing order', () => {
  const id = OH;
  assert.equal(val(id, { method: 'direct' }, 'Machining: final overhead (direct)'), 160000);
  assert.equal(has(id, { method: 'direct' }, 'Rounds of repeated distribution'), false);
  assert.deepEqual(out(id, { method: 'direct' }).table.head.slice(3), ['Direct']);
  const stores = { method: 'step', order: 'Stores, Maintenance' };
  assert.equal(val(id, stores, 'Machining: final overhead (step)'), 160750);
  assert.equal(val(id, stores, 'Assembly: final overhead (step)'), 119250);
  assert.match(out(id, stores).note, /Stores, Maintenance\./);
  const repeatedRow = row(id, { method: 'repeated' }, 'Machining: final overhead (repeated distribution)');
  assert.equal(repeatedRow.value, 159791.68);
  assert.equal(repeatedRow.hint, 'Primary ₹1,20,000 + ₹39,791.68 from the service departments');
  assert.equal(val(id, { method: 'repeated' }, 'Rounds of repeated distribution'), 4);
  assert.equal(val(id, { method: 'simultaneous' }, 'Stores: total service cost (simultaneous equations)'), 39583.33);
});

test('overhead-reapportionment: unavailable methods are noted and the rest still show', () => {
  const v = { depts: 'P1, P, 1000\nS1, S, 600\nS2, S, 400', shares: 'S1, 0, 0, 100\nS2, 50, 50, 0' };
  assert.equal(val(OH, v, 'P1: final overhead (simultaneous equations)'), 2000);
  const { table, note } = out(OH, v);
  assert.match(note, /Direct method not possible: S1 gives no share to any production department/);
  assert.match(note, /Repeated distribution method not possible/);
  assert.deepEqual(table.rows[0], ['P1', 'Production', 1000, '—', 2000, '—', 2000]);
  fails(OH, { ...v, method: 'direct' }, /S1 gives no share to any production department/);
  fails(OH, { depts: v.depts, shares: 'S1, 0, 0, 100\nS2, 0, 100, 0' }, /Simultaneous equations method: .*closed loop/);
});

test('overhead-reapportionment: rejects inconsistent departments and shares', () => {
  fails(OH, { shares: 'Maintenance, 50, 30, 0, 20' }, /add a row for Stores/);
  fails(OH, { depts: 'A, P, 1\nB, S, 2' }, /3 to 10 departments/);
  fails(OH, { order: 'Canteen' }, /not a service department/);
  fails(OH, { shares: 'Maintenance, 50, 30, 0, 30\nStores, 40, 40, 20, 0' }, /add up to 110%/);
});
