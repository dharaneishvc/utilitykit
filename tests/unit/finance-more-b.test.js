import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/finance-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { PAYMENT, annuity, futureValue, growingPv, presentValue } from '../../site/src/lib/finance-more-b-annuity.js';
import { MAX_VALUES, analyse, parseSeries, seriesRows } from '../../site/src/lib/finance-series.js';
import { legPayoff, parseLegs, strategy } from '../../site/src/lib/finance-options.js';
import { lifeCover, parseGoals } from '../../site/src/lib/finance-more-b-cover.js';
import { PURITIES, goldPrice } from '../../site/src/lib/finance-more-b-gold.js';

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

test('every tool sits in a declared Finance topic', () => {
  const groups = {
    'growing-deferred-annuity': 'Time value of money',
    'return-series-analysis': 'Investment returns',
    'option-strategy-payoff': 'Trading and technical analysis',
    'life-cover-needs': 'Financial planning',
    'gold-jewellery-calculator': 'Shopping and discounts',
  };
  for (const [id, group] of Object.entries(groups)) assert.equal(tool(id).group, group, id);
  for (const t of tools) assert.ok(CATEGORY_BY_ID.finance.topics.includes(t.group), `${t.id}: ${t.group}`);
});

// ---------- growing, increasing and deferred annuities ----------

const base = { kind: 'level', pmt: 10000, rate: 9, g: 5, step: 1000, n: 10, defer: 0, due: false };
const aN = (i, n) => (1 - (1 + i) ** -n) / i;

test('annuity lib: level annuity matches the textbook factors a(10, 9%) = 6.417658 and s(10, 9%) = 15.19293', () => {
  const a = annuity(base);
  near(a.pv, 64176.58);
  near(a.fv, 151929.3);
  near(a.total, 100000);
  assert.equal(a.last, 10000);
});

test('annuity lib: growing annuity matches PV = C/(r − g)·[1 − ((1 + g)/(1 + r))ⁿ] and FV = PV·(1 + r)ⁿ', () => {
  const a = annuity({ ...base, kind: 'growing' });
  const closed = (10000 / 0.04) * (1 - (1.05 / 1.09) ** 10);
  near(a.pv, closed, 1e-6);
  near(a.pv, 77984.33);
  near(a.fv, closed * 1.09 ** 10, 1e-6);
  near(a.fv, 184617.26);
  near(a.last, 10000 * 1.05 ** 9, 1e-9);
  near(a.total, (10000 * (1.05 ** 10 - 1)) / 0.05, 1e-6);
});

test('annuity lib: worked examples (100 growing at 3% for 10 years at 10%; ₹1,000 for 8 years deferred 4 years at 10%)', () => {
  near(annuity({ ...base, kind: 'growing', pmt: 100, rate: 10, g: 3 }).pv, 688.37);
  near(annuity({ ...base, pmt: 1000, rate: 10, n: 8, defer: 4 }).pv, 3643.83);
});

test('annuity lib: increasing annuity matches PV = C·a + G·(a − n·vⁿ)/r', () => {
  const a = annuity({ ...base, kind: 'increasing' });
  const v = 1.09 ** -10;
  near(a.pv, 10000 * aN(0.09, 10) + (1000 * (aN(0.09, 10) - 10 * v)) / 0.09, 1e-6);
  near(a.pv, 88549.3, 0.1);
  near(a.last, 19000);
  near(a.total, 145000);
});

test('annuity lib: rate equal to growth gives n·C/(1 + r); a zero rate gives plain sums', () => {
  near(annuity({ ...base, kind: 'growing', rate: 8, g: 8, n: 5 }).pv, (5 * 10000) / 1.08, 1e-8);
  const zero = (kind, extra) => annuity({ ...base, kind, rate: 0, n: 10, ...extra });
  near(zero('level').pv, 100000, 1e-8);
  near(zero('increasing').pv, 10 * 10000 + (1000 * 10 * 9) / 2, 1e-8);
  near(zero('growing').pv, (10000 * (1.05 ** 10 - 1)) / 0.05, 1e-8);
  near(zero('growing').fv, zero('growing').pv, 1e-8);
  near(annuity({ ...base, kind: 'growing', rate: 8, g: 8.000001, n: 5 }).pv, (5 * 10000) / 1.08, 0.05);
});

test('annuity lib: deferment multiplies PV by (1 + r)^−m, an annuity due by (1 + r), and FV does not depend on the deferment', () => {
  const plain = annuity(base);
  const deferred = annuity({ ...base, defer: 5 });
  near(deferred.pv, plain.pv * 1.09 ** -5, 1e-8);
  near(deferred.pv, 41710.37, 0.01);
  near(deferred.fv, plain.fv, 1e-8);
  near(deferred.fv, deferred.pv * 1.09 ** 15, 1e-6);
  near(deferred.atStart, plain.pv, 1e-8);
  const due = annuity({ ...base, due: true });
  near(due.pv, plain.pv * 1.09, 1e-8);
  near(due.fv, plain.fv * 1.09, 1e-8);
  const both = annuity({ ...base, kind: 'growing', defer: 3, due: true });
  near(both.pv, annuity({ ...base, kind: 'growing' }).pv * 1.09 ** -2, 1e-8);
  near(both.fv, both.pv * 1.09 ** 13, 1e-6);
});

test('annuity lib: the table runs by the time of each payment and its present values add up to the PV', () => {
  const a = annuity({ ...base, kind: 'growing', defer: 2 });
  assert.deepEqual(a.rows.map((r) => r[0]), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  near(a.rows.reduce((s, r) => s + r[3], 0), a.pv, 1e-8);
  near(a.rows[0][2], 1.09 ** -3, 1e-12);
  const due = annuity({ ...base, due: true, defer: 2 });
  assert.equal(due.rows[0][0], 2);
  assert.equal(due.rows.at(-1)[0], 11);
  near(due.rows.reduce((s, r) => s + r[3], 0), due.pv, 1e-8);
});

test('annuity lib: a long schedule shows its first and last 100 payments', () => {
  const a = annuity({ ...base, rate: 1, n: 600 });
  assert.equal(a.rows.length, 201);
  assert.deepEqual(a.rows[100], ['…', '…', '…', '…']);
  assert.equal(a.rows[0][0], 1);
  assert.equal(a.rows[101][0], 501);
  assert.equal(a.rows.at(-1)[0], 600);
  near(a.pv, 10000 * aN(0.01, 600), 1e-4);
});

test('annuity lib: payments that turn negative and figures that are too large are rejected', () => {
  assert.throws(() => annuity({ ...base, kind: 'increasing', step: -2000 }), /turn negative/);
  assert.doesNotThrow(() => annuity({ ...base, kind: 'increasing', step: -1000 }));
  assert.throws(() => annuity({ ...base, kind: 'growing', rate: 100, g: 100, n: 600 }), /too large/);
});

test('annuity lib: generic pv and fv helpers', () => {
  const pay = PAYMENT.increasing({ pmt: 100, step: 10 });
  near(presentValue(pay, 0.05, 3), 100 / 1.05 + 110 / 1.05 ** 2 + 120 / 1.05 ** 3, 1e-9);
  near(futureValue(pay, 0.05, 3), 100 * 1.05 ** 2 + 110 * 1.05 + 120, 1e-9);
  near(growingPv(1000, 0.1, 0.1, 4), 4000 / 1.1, 1e-9);
});

test('growing-deferred-annuity: the default is the growing annuity worked example', () => {
  const out = calc('growing-deferred-annuity');
  near(out.rows[0].value, 77984.33);
  assert.match(out.rows[1].label, /Future value at the end of period 10/);
  near(out.rows[1].value, 184617.26);
  assert.equal(out.table.rows.length, 10);
  assert.equal(out.table.rows[0].length, out.table.head.length);
});

test('growing-deferred-annuity: kinds, timing and deferment through the form', () => {
  const v = { kind: 'level', pmt: '10000', rate: '9', n: '10' };
  near(val('growing-deferred-annuity', v, 'Present value'), 64176.58);
  near(val('growing-deferred-annuity', { ...v, timing: 'start' }, 'Present value'), 69952.47, 0.1);
  near(val('growing-deferred-annuity', { ...v, defer: '5' }, 'Present value'), 41710.37, 0.01);
  near(val('growing-deferred-annuity', { ...v, defer: '5' }, 'Value at the end of period 5'), 64176.58);
  near(val('growing-deferred-annuity', { ...v, kind: 'increasing', step: '1000' }, 'Last payment'), 19000);
  near(val('growing-deferred-annuity', { ...v, kind: 'growing', rate: '8', g: '8', n: '5' }, 'Present value'), 46296.3);
});

test('growing-deferred-annuity: bad combinations are explained', () => {
  fails('growing-deferred-annuity', { kind: 'increasing', step: '-5000' }, /turn negative/);
  fails('growing-deferred-annuity', { rate: '100', g: '100', n: '600' }, /too large/);
  fails('growing-deferred-annuity', { n: '601' }, /at most 600/);
  fails('growing-deferred-annuity', { rate: '-1' }, /at least 0/);
});

// ---------- return and risk from a price series ----------

const PRICES = [100, 110, 99, 118.8];
const stats = (rs, ppy, rf) => {
  const m = rs.reduce((s, r) => s + r, 0) / rs.length;
  const sd = Math.sqrt(rs.reduce((s, r) => s + (r - m) ** 2, 0) / (rs.length - 1));
  const f = (1 + rf / 100) ** (1 / ppy) - 1;
  const dd = Math.sqrt(rs.reduce((s, r) => s + Math.min(0, r - f) ** 2, 0) / rs.length);
  return { m, sd, sharpe: ((m - f) / sd) * Math.sqrt(ppy), sortino: ((m - f) / dd) * Math.sqrt(ppy) };
};

test('series lib: prices 100, 110, 99, 118.8 (returns +10%, −10%, +20%) give the hand-worked statistics', () => {
  const a = analyse({ values: PRICES, kind: 'prices', ppy: 12, rf: 0 });
  assert.equal(a.n, 3);
  near(a.total, 0.188, 1e-12);
  near(a.cagr, 1.188 ** 4 - 1, 1e-12);
  near(a.mean, 0.2 / 3, 1e-12);
  near(a.geometric, 1.188 ** (1 / 3) - 1, 1e-12);
  near(a.sd, Math.sqrt(7 / 300), 1e-12);
  near(a.volatility, Math.sqrt(7 / 300) * Math.sqrt(12), 1e-12);
  near(a.sharpe, 1.51186, 1e-5);
  near(a.sortino, 4, 1e-12);
  assert.equal(a.maxDrawdown.peak, 1);
  assert.equal(a.maxDrawdown.trough, 2);
  near(a.maxDrawdown.depth, -0.1, 1e-12);
  assert.equal(a.bestPeriod.period, 3);
  near(a.bestPeriod.r, 0.2, 1e-12);
  assert.equal(a.worstPeriod.period, 2);
  near(a.positive, 200 / 3, 1e-12);
});

test('series lib: the classic +50% then −50% example (arithmetic mean 0, geometric mean −13.4%)', () => {
  const a = analyse({ values: [100, 150, 75], kind: 'prices', ppy: 1, rf: 0 });
  near(a.mean, 0, 1e-12);
  near(a.geometric, Math.sqrt(0.75) - 1, 1e-12);
  near(a.total, -0.25, 1e-12);
  near(a.cagr, Math.sqrt(0.75) - 1, 1e-12);
  near(a.sd, Math.sqrt(0.5), 1e-12);
  assert.deepEqual(a.maxDrawdown, { depth: -0.5, peak: 1, trough: 2 });
  assert.equal(a.sharpe, 0);
});

test('series lib: a risk-free rate is converted to a per-period return before Sharpe and Sortino', () => {
  const rs = [0.02, -0.01, 0.03, 0.015, -0.02, 0.01];
  const prices = rs.reduce((p, r) => [...p, p.at(-1) * (1 + r)], [50]);
  const a = analyse({ values: prices, kind: 'prices', ppy: 12, rf: 6.5 });
  const ref = stats(rs, 12, 6.5);
  near(a.sharpe, ref.sharpe, 1e-9);
  near(a.sortino, ref.sortino, 1e-9);
  near(a.sd, ref.sd, 1e-12);
});

test('series lib: simple and log returns give the statistics of the prices they imply', () => {
  const byPrices = analyse({ values: PRICES, kind: 'prices', ppy: 12, rf: 6 });
  const simple = analyse({ values: [10, -10, 20], kind: 'simple', ppy: 12, rf: 6 });
  const log = analyse({ values: [10, -10, 20].map((p) => 100 * Math.log(1 + p / 100)), kind: 'log', ppy: 12, rf: 6 });
  for (const other of [simple, log]) {
    for (const key of ['total', 'cagr', 'mean', 'geometric', 'sd', 'volatility', 'sharpe', 'sortino', 'positive']) near(other[key], byPrices[key], 1e-9);
    near(other.maxDrawdown.depth, byPrices.maxDrawdown.depth, 1e-12);
  }
  near(simple.index.at(-1), 118.8, 1e-9);
  assert.equal(simple.index[0], 100);
});

test('series lib: no drawdown, no downside and no variation are reported as missing, not as numbers', () => {
  const rising = analyse({ values: [100, 101, 103, 106], kind: 'prices', ppy: 12, rf: 0 });
  assert.deepEqual(rising.maxDrawdown, { depth: 0, peak: 0, trough: 0 });
  assert.equal(rising.sortino, null);
  assert.ok(rising.sharpe > 0);
  const flat = analyse({ values: [100, 100, 100, 100], kind: 'prices', ppy: 12, rf: 0 });
  assert.equal(flat.sharpe, null);
  assert.equal(flat.sd, 0);
  const steady = analyse({ values: [100, 110, 121, 133.1], kind: 'prices', ppy: 1, rf: 0 });
  assert.equal(steady.sharpe, null);
  near(steady.cagr, 0.1, 1e-12);
});

test('series lib: a total loss, a CAGR that is too large and the drawdown of a recovering series', () => {
  const wipe = analyse({ values: [10, -100, 5], kind: 'simple', ppy: 1, rf: 0 });
  near(wipe.total, -1, 1e-12);
  near(wipe.maxDrawdown.depth, -1, 1e-12);
  const rocket = analyse({ values: [1e-3, 1e3, 1e9], kind: 'prices', ppy: 252, rf: 0 });
  assert.equal(rocket.cagr, null);
  const dips = analyse({ values: [100, 120, 90, 110, 80, 130], kind: 'prices', ppy: 4, rf: 0 });
  near(dips.maxDrawdown.depth, 80 / 120 - 1, 1e-12);
  assert.deepEqual([dips.maxDrawdown.peak, dips.maxDrawdown.trough], [1, 4]);
  near(dips.drawdown[3], 110 / 120 - 1, 1e-12);
  assert.equal(dips.drawdown[5], 0);
});

test('series lib: parsing and table rows', () => {
  assert.deepEqual(parseSeries('1, 2 3\n4;5 %'), [1, 2, 3, 4, 5]);
  assert.deepEqual(parseSeries('₹100 ₹105 −2'), [100, 105, -2]);
  assert.throws(() => parseSeries('1 2'), /at least 3/);
  assert.throws(() => parseSeries('1 2 x'), /"x" is not a number/);
  assert.throws(() => parseSeries(Array(MAX_VALUES + 1).fill(1).join(' ')), /at most 2000/);
  assert.equal(parseSeries(Array(MAX_VALUES).fill(1).join(' ')).length, MAX_VALUES);
  const rows = seriesRows(analyse({ values: PRICES, kind: 'prices', ppy: 12, rf: 0 }));
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[0], [0, 100, '—', 0, 0]);
  near(rows[3][2], 20, 1e-9);
  near(rows[3][3], 18.8, 1e-9);
  const long = seriesRows(analyse({ values: Array.from({ length: 300 }, (_, i) => 100 + i), kind: 'prices', ppy: 252, rf: 0 }));
  assert.equal(long.length, 201);
  assert.deepEqual(long[100], ['…', '…', '…', '…', '…']);
  assert.equal(long[101][0], 200);
  assert.equal(long.at(-1)[0], 299);
});

test('return-series-analysis: the default monthly series (100 to 125) gives 25% CAGR and an 8.33% drawdown', () => {
  const out = calc('return-series-analysis');
  const row = (label) => out.rows.find((r) => r.label.startsWith(label));
  const prices = [100, 102, 101, 105, 108, 104, 99, 103, 109, 112, 118, 121, 125];
  const ref = stats(prices.slice(1).map((p, k) => p / prices[k] - 1), 12, 6.5);
  assert.equal(out.rows[0].label, 'CAGR (annualised return)');
  near(row('CAGR').value, 25, 1e-4);
  near(row('Total return').value, 25, 1e-4);
  assert.equal(row('Periods').value, 12);
  near(row('Standard deviation').value, ref.sd * 100, 1e-4);
  near(row('Annualised volatility').value, ref.sd * Math.sqrt(12) * 100, 1e-4);
  near(row('Sharpe').value, ref.sharpe, 1e-3);
  near(row('Sortino').value, ref.sortino, 1e-3);
  near(row('Maximum drawdown').value, (99 / 108 - 1) * 100, 1e-4);
  assert.match(row('Maximum drawdown').hint, /period 4 .* period 6/);
  near(row('Best period').value, (109 / 103 - 1) * 100, 1e-4);
  assert.match(row('Best period').hint, /period 8/);
  assert.match(row('Worst period').hint, /period 6/);
  assert.equal(out.table.rows.length, 13);
  assert.equal(out.table.rows[0].length, out.table.head.length);
  assert.equal(out.table.head[1], 'Price');
});

test('return-series-analysis: kinds, frequency and the optional risk-free rate through the form', () => {
  const ret = { data: '10, -10, 20', kind: 'simple', ppy: '12', rf: '' };
  near(val('return-series-analysis', ret, 'Total return'), 18.8, 1e-4);
  near(val('return-series-analysis', ret, 'Sortino'), 4, 1e-3);
  assert.equal(calc('return-series-analysis', ret).table.head[1], 'Index (start 100)');
  near(val('return-series-analysis', { ...ret, ppy: '1' }, 'CAGR'), (1.188 ** (1 / 3) - 1) * 100, 1e-4);
  const flat = calc('return-series-analysis', { data: '5 5 5 5', rf: '0' }).rows;
  assert.match(flat.find((r) => r.label === 'Sharpe ratio').value, /^n\/a/);
});

test('return-series-analysis: bad data is explained', () => {
  fails('return-series-analysis', { data: '100 0 105' }, /greater than 0/);
  fails('return-series-analysis', { data: '100 105' }, /at least 3/);
  fails('return-series-analysis', { data: '100 abc 105' }, /not a number/);
  fails('return-series-analysis', { data: '5 -120 3', kind: 'simple' }, /below −100%/);
  fails('return-series-analysis', { data: '1e300 1e-300 1e300 1e-300', kind: 'prices' }, /too large/);
  fails('return-series-analysis', { data: '1 1e160 1', kind: 'prices' }, /too large/);
});

// ---------- option strategies ----------

const strat = (text, lot = 75) => strategy(parseLegs(text), lot);

test('options lib: bull call spread (buy 22000 call at 200, sell 22200 call at 90, lot 75)', () => {
  const s = strat('buy, call, 22000, 200, 1\nsell, call, 22200, 90, 1');
  near(s.netPremium, 8250);
  near(s.maxProfit, 6750);
  near(s.maxLoss, 8250);
  assert.equal(s.breakEvens.length, 1);
  near(s.breakEvens[0], 22110, 1e-6);
  near(s.pl(22150), 3000);
  near(s.pl(21000), -8250);
  near(s.pl(23000), 6750);
});

test('options lib: bear put spread, long straddle and short strangle', () => {
  const bear = strat('buy put 22200 150\nsell put 22000 70');
  near(bear.netPremium, 6000);
  near(bear.maxProfit, 9000);
  near(bear.maxLoss, 6000);
  assert.equal(bear.breakEvens.length, 1);
  near(bear.breakEvens[0], 22120, 1e-6);
  const straddle = strat('buy call 22000 200\nbuy put 22000 180');
  near(straddle.netPremium, 28500);
  assert.equal(straddle.maxProfit, Infinity);
  near(straddle.maxLoss, 28500);
  assert.equal(straddle.breakEvens.length, 2);
  near(straddle.breakEvens[0], 21620, 1e-6);
  near(straddle.breakEvens[1], 22380, 1e-6);
  const strangle = strat('sell call 22500 100\nsell put 21500 90');
  near(strangle.netPremium, -14250);
  near(strangle.maxProfit, 14250);
  assert.equal(strangle.maxLoss, Infinity);
  near(strangle.breakEvens[0], 21310, 1e-6);
  near(strangle.breakEvens[1], 22690, 1e-6);
});

test('options lib: iron condor and butterfly have bounded profit and loss', () => {
  const condor = strat('sell put 21500 90\nbuy put 21300 50\nsell call 22500 100\nbuy call 22700 55');
  near(condor.netPremium, -6375);
  near(condor.maxProfit, 6375);
  near(condor.maxLoss, 8625);
  near(condor.breakEvens[0], 21415, 1e-6);
  near(condor.breakEvens[1], 22585, 1e-6);
  const fly = strat('buy call 22000 300\nsell call 22200 180 2\nbuy call 22400 90');
  near(fly.netPremium, 2250);
  near(fly.maxProfit, 12750);
  near(fly.maxLoss, 2250);
  near(fly.breakEvens[0], 22030, 1e-6);
  near(fly.breakEvens[1], 22370, 1e-6);
});

test('options lib: stock legs (covered call, protective put, plain shares)', () => {
  const covered = strat('buy stock 22000\nsell call 22500 150');
  near(covered.netPremium, -11250);
  near(covered.maxProfit, 48750);
  near(covered.maxLoss, 1638750);
  assert.equal(covered.breakEvens.length, 1);
  near(covered.breakEvens[0], 21850, 1e-6);
  const put = strat('buy stock 22000\nbuy put 21500 120');
  assert.equal(put.maxProfit, Infinity);
  near(put.maxLoss, 46500);
  near(put.breakEvens[0], 22120, 1e-6);
  const shares = strat('buy stock 100', 10);
  assert.equal(shares.maxProfit, Infinity);
  near(shares.maxLoss, 1000);
  near(shares.breakEvens[0], 100, 1e-9);
  near(legPayoff(parseLegs('sell stock 100')[0], 90, 10), 100);
});

test('options lib: offsetting legs leave no break-even, and decimals do not create false ones', () => {
  const flat = strat('buy call 22000 100\nsell call 22000 100');
  assert.deepEqual(flat.breakEvens, []);
  assert.equal(flat.maxProfit, 0);
  assert.equal(flat.maxLoss, 0);
  const decimals = strat('buy call 100 12.35\nsell call 110 7.15\nsell call 120 3.1\nbuy call 130 1.55', 50);
  assert.ok(decimals.breakEvens.every((x) => x > 100 && x < 130));
});

test('options lib: leg parsing accepts aliases, comments and defaults, and rejects mistakes', () => {
  const legs = parseLegs('# my trade\nB CE 22000 200\n\nS pe 21500 90 3\nbuy, share, 22000');
  assert.deepEqual(legs.map((l) => [l.sign, l.type, l.strike, l.premium, l.lots]), [[1, 'call', 22000, 200, 1], [-1, 'put', 21500, 90, 3], [1, 'stock', 22000, 0, 1]]);
  assert.equal(legs[1].name, 'Sell 21500 put × 3');
  assert.equal(legs[2].name, 'Buy stock at 22000');
  assert.throws(() => parseLegs(''), /at least one leg/);
  assert.throws(() => parseLegs(Array(9).fill('buy call 100 5').join('\n')), /at most 8 legs/);
  for (const bad of ['hold call 100 5', 'constructor call 100 5', 'buy toString 100 5', 'buy']) assert.throws(() => parseLegs(bad), /start with buy or sell/, bad);
  assert.throws(() => parseLegs('buy call 100'), /premium/);
  assert.throws(() => parseLegs('buy call 100 -5'), /premium/);
  assert.throws(() => parseLegs('buy call 100 5 1.5'), /whole number/);
  assert.throws(() => parseLegs('buy call 100 5 0'), /whole number/);
  assert.throws(() => parseLegs('buy call 0 5'), /strike/);
  assert.throws(() => parseLegs('buy stock 0'), /entry price/);
  assert.throws(() => parseLegs('buy stock 100 2'), /no premium/);
  assert.throws(() => parseLegs('buy call 100 5 1 9'), /write buy, call/);
  assert.throws(() => parseLegs('buy call'), /write buy, call/);
});

test('option-strategy-payoff: the default bull call spread', () => {
  const out = calc('option-strategy-payoff');
  const row = (label) => out.rows.find((r) => r.label.startsWith(label));
  near(out.rows[0].value, 3000);
  assert.match(row('Net premium').label, /paid \(debit\)/);
  near(row('Net premium').value, 8250);
  near(row('Maximum profit').value, 6750);
  near(row('Maximum loss').value, 8250);
  near(row('Break-even').value, 22110);
  near(row('Leg 1').value, -3750);
  near(row('Leg 2').value, 6750);
  assert.equal(out.table.rows.length, 13);
  near(out.table.rows[0][0], 22150 * 0.92);
  near(out.table.rows[6][0], 22150);
  near(out.table.rows[12][0], 22150 * 1.08);
  near(out.table.rows[0][2], -8250);
  near(out.table.rows[6][2], 3000);
  near(out.table.rows[12][2], 6750);
});

test('option-strategy-payoff: unlimited loss, credits, two break-evens and no break-even through the form', () => {
  const short = calc('option-strategy-payoff', { legs: 'sell, call, 22500, 100, 1' }).rows;
  assert.equal(short.find((r) => r.label === 'Maximum loss').value, 'Unlimited');
  near(short.find((r) => r.label === 'Maximum profit').value, 7500);
  assert.match(short.find((r) => r.label.startsWith('Net premium')).label, /received \(credit\)/);
  const none = calc('option-strategy-payoff', { legs: 'buy call 22000 100\nsell call 22000 100' }).rows;
  assert.match(none.find((r) => r.label === 'Break-even price').value, /^None/);
  const fly = calc('option-strategy-payoff', { legs: 'buy call 22000 300\nsell call 22200 180 2\nbuy call 22400 90', spot: '22200', range: '1' });
  near(fly.rows[0].value, 12750);
  near(fly.rows.find((r) => r.label === 'Break-even price 1').value, 22030);
  near(fly.rows.find((r) => r.label === 'Break-even price 2').value, 22370);
  const worst = calc('option-strategy-payoff', { legs: 'buy call 100 90\nsell call 110 20', lot: '1' }).rows;
  assert.match(worst.find((r) => r.label === 'Maximum profit').hint, /loss/);
});

test('option-strategy-payoff: bad legs and inputs are explained', () => {
  fails('option-strategy-payoff', { legs: 'buy call 22000' }, /premium/);
  fails('option-strategy-payoff', { legs: '' }, /required/);
  fails('option-strategy-payoff', { legs: 'buy stock 22000 5' }, /no premium/);
  fails('option-strategy-payoff', { lot: '0' }, /at least 1/);
  fails('option-strategy-payoff', { range: '60' }, /at most 50/);
});

// ---------- life insurance cover ----------

const gpv = (c, r, g, n) => (c / (r - g)) * (1 - ((1 + g) / (1 + r)) ** n);
const family = { income: 1200000, yearsToRetire: 25, replacePct: 70, incomeGrowth: 6, expense: 600000, supportYears: 20, inflation: 6, returnRate: 7, loans: 3500000, goals: [], finalExp: 300000, assets: 1500000, existingCover: 2500000 };

test('cover lib: human life value and needs analysis match the closed-form growing annuity', () => {
  const goals = parseGoals('Child education, 2500000, 12\nMarriage, 2000000, 20');
  const c = lifeCover({ ...family, goals });
  near(c.hlv, gpv(840000, 0.07, 0.06, 25), 1e-4);
  near(c.hlv, 17575013.39, 0.01);
  near(c.expenses, gpv(600000, 0.07, 0.06, 20), 1e-4);
  near(c.goals[0].pv, 2500000 * (1.06 / 1.07) ** 12, 1e-6);
  near(c.goals[1].future, 2000000 * 1.06 ** 20, 1e-6);
  near(c.need, c.expenses + 3500000 + c.goalsPv + 300000, 1e-6);
  near(c.additional, 13964082.71, 0.01);
  near(c.hlvAdditional, 15075013.39, 0.01);
});

test('cover lib: equal rates, a goal due now, and assets that exceed the need', () => {
  near(lifeCover({ ...family, returnRate: 6, incomeGrowth: 6 }).hlv, (25 * 840000) / 1.06, 1e-6);
  near(lifeCover({ ...family, returnRate: 0, incomeGrowth: 0, inflation: 0 }).expenses, 20 * 600000, 1e-6);
  near(lifeCover({ ...family, goals: parseGoals('Down payment, 500000, 0') }).goals[0].pv, 500000, 1e-9);
  const met = lifeCover({ ...family, assets: 1e8, existingCover: 1e8 });
  assert.equal(met.additional, 0);
  assert.equal(met.hlvAdditional, 0);
  assert.ok(met.need > 0);
});

test('cover lib: goal parsing', () => {
  assert.deepEqual(parseGoals(''), []);
  assert.deepEqual(parseGoals('  \n# none'), []);
  assert.deepEqual(parseGoals('Wedding, 20L, 7.5'), [{ name: 'Wedding', cost: 2000000, years: 7.5 }]);
  assert.throws(() => parseGoals('Wedding, 2000000'), /expected a name and 2 numbers/);
  assert.throws(() => parseGoals('Wedding, 0, 5'), /cost/);
  assert.throws(() => parseGoals('Wedding, 100, 61'), /years/);
  assert.throws(() => parseGoals('Wedding, 100, -1'), /years/);
  assert.throws(() => parseGoals(Array(11).fill('a, 100, 5').join('\n')), /at most 10/);
});

test('life-cover-needs: the default family needs about ₹1.40 crore more cover and has an HLV of about ₹1.76 crore', () => {
  const out = calc('life-cover-needs');
  near(out.rows[0].value, 13964082.71, 0.01);
  assert.equal(out.rows[0].hint, '11.6 × annual income');
  near(out.rows[1].value, 17964082.71, 0.01);
  near(out.rows[2].value, 17575013.39, 0.01);
  near(out.rows[3].value, 15075013.39, 0.01);
  const rows = out.table.rows;
  const at = (label) => rows.findIndex((r) => r[0] === label);
  near(rows.slice(0, at('Total need')).reduce((s, r) => s + r[1], 0), rows[at('Total need')][1], 0.02);
  near(rows[at('Total need')][1] + rows[at('Less: assets and investments')][1] + rows[at('Less: existing life cover')][1], rows.at(-1)[1], 0.02);
  near(rows.at(-1)[2], 13964082.71 / 1200000, 0.005);
  assert.equal(rows.length, 9);
});

test('life-cover-needs: no goals, a covered family and bad inputs', () => {
  assert.equal(calc('life-cover-needs', { goals: '' }).table.rows.length, 7);
  const met = calc('life-cover-needs', { assets: '100000000' });
  assert.equal(met.rows[0].value, 0);
  assert.match(met.rows[0].hint, /already meet/);
  fails('life-cover-needs', { goals: 'Wedding, 2000000' }, /expected a name and 2 numbers/);
  fails('life-cover-needs', { goals: 'Wedding, 0, 5' }, /cost/);
  fails('life-cover-needs', { income: '0' }, /greater than 0/);
  fails('life-cover-needs', { replacePct: '101' }, /at most 100/);
  fails('life-cover-needs', { income: '1e13', incomeGrowth: '30', returnRate: '0', yearsToRetire: '60' }, /too large/);
});

// ---------- gold jewellery ----------

test('gold lib: 10 g of 22K (916) at ₹6,500 per g of pure gold with 12% making and 3% GST', () => {
  const p = goldPrice({ wt: 10, fineness: 916, rate: 6500, mtype: 'percent', mk: 12, wst: 0, stone: 0, gst: 3 });
  near(p.pure, 9.16, 1e-12);
  near(p.gold, 59540, 1e-6);
  near(p.making, 7144.8, 1e-6);
  near(p.subtotal, 66684.8, 1e-6);
  near(p.tax, 2000.544, 1e-6);
  near(p.total, 68685.344, 1e-6);
  near(p.perGram, 6868.5344, 1e-6);
  near(p.makingShare, (7144.8 / 68685.344) * 100, 1e-9);
});

test('gold lib: per-gram and flat making charges, wastage and stones', () => {
  const p = goldPrice({ wt: 8, fineness: 750, rate: 7000, mtype: 'gram', mk: 450, wst: 5, stone: 2500, gst: 3 });
  near(p.pure, 6, 1e-12);
  near(p.gold, 42000, 1e-6);
  near(p.making, 3600, 1e-6);
  near(p.wastage, 2100, 1e-6);
  near(p.subtotal, 50200, 1e-6);
  near(p.tax, 1506, 1e-6);
  near(p.total, 51706, 1e-6);
  const flat = goldPrice({ wt: 5, fineness: 999, rate: 7200, mtype: 'flat', mk: 5000, wst: 0, stone: 0, gst: 3 });
  near(flat.pure, 4.995, 1e-12);
  near(flat.gold, 35964, 1e-6);
  near(flat.making, 5000, 1e-9);
  near(flat.total, 42192.92, 0.005);
});

test('gold lib: the hallmark fineness list follows carat ÷ 24 within rounding', () => {
  assert.deepEqual(PURITIES.map(([k]) => k), [24, 23, 22, 20, 18, 14]);
  for (const [k, fineness] of PURITIES) assert.ok(Math.abs(fineness - (k / 24) * 1000) <= 2, `${k}K`);
});

test('gold-jewellery-calculator: the default 10 g of 22K gold', () => {
  const out = calc('gold-jewellery-calculator');
  const row = (label) => out.rows.find((r) => r.label.startsWith(label));
  near(out.rows[0].value, 68685.34);
  near(row('Pure gold').value, 9.16, 1e-9);
  assert.equal(row('Pure gold').unit, 'g');
  assert.match(row('Pure gold').hint, /22K/);
  near(row('Gold value').value, 59540);
  near(row('Making charge').value, 7144.8);
  assert.equal(row('Wastage'), undefined);
  assert.equal(row('Stones'), undefined);
  near(row('Subtotal').value, 66684.8);
  near(row('GST').value, 2000.544, 1e-3);
  near(row('All-in').value, 6868.53);
  near(row('Making charge as').value, 10.4);
});

test('gold-jewellery-calculator: purities, custom fineness, making types, wastage and stones through the form', () => {
  const gold = (values, label) => val('gold-jewellery-calculator', values, label);
  near(gold({ purity: '999', wt: '5', rate: '7200', mtype: 'flat', mk: '5000' }, 'Total payable'), 42192.92);
  const bill = { purity: '750', wt: '8', rate: '7000', mtype: 'gram', mk: '450', wst: '5', stone: '2500' };
  near(gold(bill, 'Total payable'), 51706, 1e-6);
  near(gold(bill, 'Wastage'), 2100, 1e-6);
  near(gold(bill, 'Stones'), 2500, 1e-9);
  near(gold({ purity: 'custom', fine: '875', gst: '0', mk: '0' }, 'Total payable'), 8.75 * 6500, 1e-6);
  assert.match(calc('gold-jewellery-calculator', { purity: 'custom', fine: '875' }).rows[1].hint, /21K/);
  near(gold({ purity: '916', fine: '5' }, 'Pure gold'), 9.16, 1e-9);
});

test('gold-jewellery-calculator: a missing custom fineness and out-of-range inputs are explained', () => {
  fails('gold-jewellery-calculator', { purity: 'custom', fine: '' }, /custom fineness/);
  fails('gold-jewellery-calculator', { purity: 'custom', fine: '1001' }, /at most 1000/);
  fails('gold-jewellery-calculator', { mk: '150' }, /cannot be above 100/);
  assert.ok(run(tool('gold-jewellery-calculator'), { mtype: 'flat', mk: '150' }).ok);
  fails('gold-jewellery-calculator', { wt: '0' }, /greater than 0/);
  fails('gold-jewellery-calculator', { rate: '0' }, /greater than 0/);
  fails('gold-jewellery-calculator', { wst: '31' }, /at most 30/);
});
