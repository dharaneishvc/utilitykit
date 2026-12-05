// Accounting, costing and corporate finance tools (wave 2). Logic lives in lib/accounting-more-*.js.

import { fail, round, parseList, UserError } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, TA, T, S, C } from '../lib/inputs.js';
import { parseRows } from '../lib/finance-core.js';
import { parseJournal, parseOpenings, post, trialBalance, ledgerRows, findAccount, balanceSide } from '../lib/accounting-more-ledger.js';
import { RULE_HEAD, RULE_ROWS } from '../lib/accounting-more-rules.js';
import { depreciate, dayLabel } from '../lib/accounting-more-asset.js';
import { badDebtsProvision, accrualLedger } from '../lib/accounting-more-adjust.js';
import { multiBreakEven, makeOrBuy, specialOrder, shutdown } from '../lib/accounting-more-costing.js';
import { planMix } from '../lib/accounting-more-keyfactor.js';
import { cashBudget } from '../lib/accounting-more-finance.js';
import { parseCorrelation, covariance, portfolioStats, optimalWeights } from '../lib/accounting-more-portfolio.js';
import { dupont } from '../lib/accounting-more-dupont.js';

const BIG = 1e13;
const inr = (x) => `₹${fmt(round(x, 2))}`;
const withHint = (r, hint) => (hint ? { ...r, hint } : r);
const M = (label, value, hint) => withHint({ label, value: round(value, 2), fmt: 'money' }, hint);
const PC = (label, value, hint) => withHint({ label, value: round(value, 2), fmt: 'pct' }, hint);
const num = (label, value, hint, dp = 2) => withHint({ label, value: round(value, dp) }, hint);
const rupees = (id, label, value, o = {}) => N(id, label, value, { unit: '₹', min: 0, max: BIG, ...o });
const percent = (id, label, value, o = {}) => N(id, label, value, { unit: '%', min: 0, max: 100, ...o });
const FINANCE_NOTE = 'Educational estimate from the figures you enter, not financial advice.';

/** Run `fn`, adding a prefix to any user error so the message says which input is at fault. */
function within(prefix, fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof UserError) fail(`${prefix}: ${e.message}`);
    throw e;
  }
}

// ---------- Financial accounting ----------

const DEFAULT_JOURNAL = `Dr, Cash, 100000, Capital introduced
Cr, Capital, 100000

Dr, Furniture, 25000, Furniture bought for cash
Cr, Cash, 25000

Dr, Purchases, 40000, Goods bought on credit from Gupta Traders
Cr, Gupta Traders, 40000

Dr, Sharma & Co, 60000, Goods sold on credit
Cr, Sales, 60000

Dr, Cash, 35000, Cash received from Sharma & Co
Cr, Sharma & Co, 35000

Dr, Gupta Traders, 20000, Paid to Gupta Traders
Cr, Cash, 20000

Dr, Rent, 5000, Rent paid
Cr, Cash, 5000`;

const LEDGER_HEAD = ['Account', 'Entry', 'Particulars', 'Narration', 'Debit', 'Credit', 'Balance', 'Dr/Cr'];

function journalLedger({ entries, openings, show, account }) {
  const journal = parseJournal(entries);
  const accounts = post(journal, parseOpenings(openings));
  const tb = trialBalance(accounts);
  const rows = [
    {
      label: 'Trial balance agrees',
      value: tb.agrees ? 'Yes' : `No: debits ${tb.diff > 0 ? 'exceed' : 'fall short of'} credits by ${inr(Math.abs(tb.diff))}`,
      hint: tb.agrees ? 'Total debit balances equal total credit balances' : 'Every entry balances, so the opening balances must differ',
    },
    { label: 'Journal entries posted', value: journal.length, fmt: 'int' },
    M('Total of debit balances', tb.dr),
    M('Total of credit balances', tb.cr),
    { label: 'Accounts used', value: accounts.length, fmt: 'int' },
  ];
  if (show === 'tb') {
    const body = tb.rows.map((r) => [r.name, r.dr || '', r.cr || '']);
    return { rows, table: { caption: 'Trial balance', head: ['Account', 'Debit balance', 'Credit balance'], fmt: ['num', 'money', 'money'], rows: [...body, ['Total', tb.dr, tb.cr]] }, note: 'Accounts with a nil balance are left out of the trial balance. A balanced trial balance does not prove the books are error-free: errors of omission, commission, principle and compensating errors do not disturb it.' };
  }
  const chosen = show === 'one' ? [findAccount(accounts, account)] : accounts;
  if (show === 'one') {
    const [a] = chosen;
    rows.push({ label: `Balance of ${a.name}`, value: Math.abs(a.balance), fmt: 'money', ...(a.balance && { unit: balanceSide(a.balance) }) });
  }
  return { rows, table: { caption: show === 'one' ? `Ledger: ${chosen[0].name}` : 'Ledger accounts', head: LEDGER_HEAD, fmt: ['num', 'num', 'num', 'num', 'money', 'money', 'money', 'num'], rows: chosen.flatMap(ledgerRows) }, note: 'Particulars show the other account of the entry. Entry numbers follow the order of the journal; Opening is a balance brought down.' };
}

// ---------- Adjustments, disposals and provisions ----------

const DEFAULT_UNITS = '2023-03-31, 12000\n2024-03-31, 20000\n2025-03-31, 18000\n2026-03-31, 9000';

function assetSaleOutput(v) {
  const r = depreciate({ cost: v.cost, scrap: v.scrap, method: v.method, life: v.life, rate: v.rate, buyDate: v.buyDate, saleDate: v.saleDate, fyMonth: Number(v.fyEnd), byDays: v.prorata === 'days', unitsText: v.unitsByYear, unitsTotal: v.unitsTotal });
  const gain = round(v.salePrice - r.bookValue, 2);
  const last = r.rows.length - 1;
  return {
    rows: [
      gain === 0
        ? { label: 'Profit or loss on sale', value: 0, fmt: 'money', hint: 'Sold at the book value: no profit and no loss' }
        : M(gain > 0 ? 'Profit on sale of asset' : 'Loss on sale of asset', Math.abs(gain), gain > 0 ? 'Sale price − book value: an income, credited to the profit and loss account' : 'Book value − sale price: an expense, debited to the profit and loss account'),
      M('Depreciation up to the date of sale', r.total, 'Total of the accounting years in the table'),
      M('Book value at the date of sale', r.bookValue, 'Cost − depreciation'),
      M('Sale price', v.salePrice),
      M('Depreciation for the year of sale', r.rows[last].dep, 'From the start of that accounting year to the day before the sale'),
    ],
    table: {
      caption: 'Depreciation by accounting year',
      head: ['Year ending', 'Opening book value', 'Depreciation', 'Closing book value', v.method === 'units' ? 'Units used' : v.prorata === 'days' ? 'Days' : 'Months'],
      fmt: ['num', 'money', 'money', 'money', 'num'],
      rows: [
        ...r.rows.map((x, i) => [i === last ? `${dayLabel(x.end)} (to sale date)` : dayLabel(x.end), x.open, x.dep, x.close, x.used]),
        ['Total', '', r.total, '', round(r.rows.reduce((a, x) => a + x.used, 0), 2)],
      ],
    },
    note: 'The year of sale is charged only up to the day before the sale date. Depreciation never takes the book value below the scrap value.',
  };
}

const changeHint = (x, noun) => (x === 0 ? `No change from the opening ${noun}` : x > 0 ? `Increase of ${inr(x)}: an extra charge to profit and loss` : `Decrease of ${inr(-x)}: credited to profit and loss`);

function badDebtsOutput(v) {
  const r = badDebtsProvision(v);
  return {
    rows: [
      r.charge >= 0 ? M('Net charge to the profit and loss account', r.charge, 'Bad debts and provisions, less the old provisions and bad debts recovered') : M('Net credit to the profit and loss account', -r.charge, 'The old provisions and recoveries exceed the new charges'),
      M('Debtors after further bad debts', r.afterBad, 'Debtors − further bad debts'),
      M('New provision for doubtful debts', r.pdd, 'On debtors after further bad debts'),
      M('Increase (+) or decrease (−) in provision for doubtful debts', r.pddChange, changeHint(r.pddChange, 'provision')),
      M('New provision for discount on debtors', r.rdd, 'On good debtors, after the provision for doubtful debts'),
      M('Increase (+) or decrease (−) in provision for discount', r.rddChange, changeHint(r.rddChange, 'provision')),
      M('Total bad debts', r.bad, 'Bad debts in the trial balance + further bad debts'),
      M('Debtors in the balance sheet (net)', r.netDebtors, 'Debtors − further bad debts − both provisions'),
    ],
    table: {
      caption: 'Profit and loss account: bad debts and provisions',
      head: ['Item', 'Amount'],
      fmt: ['num', 'money'],
      rows: [
        ['Bad debts (trial balance + further)', r.bad],
        ['Add: new provision for doubtful debts', r.pdd],
        ['Less: old provision for doubtful debts', -v.oldPdd],
        ['Less: bad debts recovered', -v.badRecovered],
        ['Add: new provision for discount on debtors', r.rdd],
        ['Less: old provision for discount on debtors', -v.oldRdd],
        ['Charged to the profit and loss account', r.charge],
      ],
    },
    note: 'The provision for discount is calculated after the provision for doubtful debts. Provisions are shown as deductions from debtors in the balance sheet.',
  };
}

const ACCRUAL_HINT = {
  expense: 'Charged to the profit and loss account',
  income: 'Credited to the profit and loss account',
  subs: 'Credited to the income and expenditure account',
};

function accrualOutput(v) {
  const r = accrualLedger(v);
  const side = (lines, col) => lines.map(([label, x]) => [label, col === 0 ? x : '', col === 1 ? x : '']);
  const total = round(r.debit.reduce((a, [, x]) => a + x, 0), 2);
  return {
    rows: [
      M(`${r.title} for the year`, r.amount, r.amount < 0 ? 'Negative: check that each figure is on the right line' : ACCRUAL_HINT[v.kind]),
      ...r.carried.map((c) => M(c.label, c.value, 'Carried forward to the balance sheet')),
    ],
    table: {
      caption: 'Working ledger account',
      head: ['Particulars', 'Debit', 'Credit'],
      fmt: ['num', 'money', 'money'],
      rows: [...side(r.debit, 0), ...side(r.credit, 1), ['Total', total, total]],
    },
    note: 'The opening balances reverse the previous year’s adjustments, so only the current year’s expense or income reaches the profit and loss account.',
  };
}

// ---------- Management accounting ----------

function breakEvenOutput({ products, mixBasis, fixed, target, actual, alt }) {
  const list = parseRows(products, { label: 'Product', cols: 3, min: 2, max: 12 }).map(({ name, nums: [price, vc, mix] }) => ({ name, price, vc, mix }));
  for (const p of list) {
    if (!(p.price > 0)) fail(`${p.name}: the selling price must be above zero`);
    if (p.vc < 0 || p.mix < 0) fail(`${p.name}: the variable cost and the mix cannot be negative`);
  }
  const r = multiBreakEven(list, mixBasis, fixed, target ?? 0);
  const rows = [
    M('Break-even sales', r.beSales, 'Fixed costs ÷ composite P/V ratio'),
    PC('Composite P/V ratio', r.pv, 'Contribution ÷ sales at this mix'),
    num('Break-even units (all products)', r.beUnits),
    M('Weighted average contribution per unit', r.avgContribution),
    M('Weighted average selling price per unit', r.avgPrice),
    target > 0 && M('Sales for the target profit', r.targetSales, '(Fixed costs + target profit) ÷ P/V ratio'),
  ];
  if (actual != null) {
    rows.push(
      M('Margin of safety', actual - r.beSales, actual < r.beSales ? 'Negative: actual sales are below break-even' : 'Actual sales − break-even sales'),
      PC('Margin of safety ratio', actual > 0 ? ((actual - r.beSales) / actual) * 100 : 0, 'Margin of safety ÷ actual sales'),
      M('Profit at the actual sales', (actual * r.pv) / 100 - fixed, 'Actual sales × P/V ratio − fixed costs'),
    );
  }
  if (alt.trim()) {
    const mixes = parseList(alt, { label: 'Alternative mix' });
    if (mixes.length !== list.length) fail(`Alternative mix: enter ${list.length} numbers (one per product), not ${mixes.length}`);
    if (mixes.some((m) => m < 0)) fail('Alternative mix: numbers cannot be negative');
    const other = within('Alternative mix', () => multiBreakEven(list.map((p, i) => ({ ...p, mix: mixes[i] })), mixBasis, fixed, target ?? 0));
    const change = other.beSales - r.beSales;
    rows.push(
      PC('Alternative mix: composite P/V ratio', other.pv),
      M('Alternative mix: break-even sales', other.beSales),
      M('Change in break-even sales', change, change > 0 ? 'Higher: the alternative mix is less profitable per rupee of sales' : change < 0 ? 'Lower: the alternative mix is more profitable per rupee of sales' : 'No change'),
    );
  }
  const total = (f) => round(r.rows.reduce((a, x) => a + f(x), 0), 2);
  return {
    rows,
    table: {
      caption: 'Break-even position by product',
      head: ['Product', 'Break-even units', 'Break-even sales', 'Contribution at break-even', 'Share of sales (%)'],
      rows: [...r.rows.map((x) => [x.name, round(x.units, 2), round(x.sales, 2), round(x.contribution, 2), round(x.share, 2)]), ['Total', total((x) => x.units), total((x) => x.sales), total((x) => x.contribution), total((x) => x.share)]],
    },
    note: 'Assumes a constant sales mix and costs that stay linear within the relevant range. Change the mix and the break-even point moves.',
  };
}

const DECISION_UNIT = { make: 'Make in-house', buy: 'Buy from the supplier' };

function relevantOutput(v) {
  if (v.mode === 'make') {
    const r = makeOrBuy({ qty: v.qty, buyPrice: v.buyPrice, makeVc: v.makeVc, avoidFixed: v.avoidFixed, altUse: v.altUse });
    return [
      { label: 'Decision', value: r.decision === 'either' ? 'Indifferent: making and buying cost the same' : `${DECISION_UNIT[r.decision]}: saves ${inr(r.saving)}` },
      M('Relevant cost to make', r.make, 'Variable cost + avoidable fixed cost'),
      M('Relevant cost to buy', r.buy, v.altUse ? 'Purchase cost less the contribution from the freed capacity' : 'Purchase cost'),
      M('Relevant cost per unit to make', r.make / v.qty),
      M('Relevant cost per unit to buy', r.buy / v.qty),
      r.indifference == null
        ? { label: 'Indifference volume', value: 'None: buying is never dearer than making at this price', hint: 'The buying price is not above the variable cost of making' }
        : num('Indifference volume (units)', r.indifference, 'Making is cheaper above this volume, buying below it'),
      M('Highest price worth paying a supplier', r.maxBuyPrice, 'Per unit; above this price, making is cheaper'),
    ];
  }
  if (v.mode === 'order') {
    const r = specialOrder({ orderQty: v.orderQty, offerPrice: v.offerPrice, orderVc: v.orderVc, extraFixed: v.extraFixed, spare: v.spare, lostContribution: v.lostContribution });
    const small = Math.abs(r.profit) < 0.005;
    return [
      { label: 'Decision', value: small ? 'Indifferent: the order adds nothing to profit' : r.profit > 0 ? `Accept: adds ${inr(r.profit)} to profit` : `Reject: reduces profit by ${inr(-r.profit)}` },
      M('Incremental revenue', r.revenue),
      M('Relevant cost of the order', r.cost, 'Variable cost + extra fixed cost + contribution lost on displaced regular sales'),
      M('Incremental profit', r.profit),
      M('Minimum acceptable price per unit', r.minPrice, 'The price at which the order just breaks even'),
      r.displaced > 0 && num('Regular units displaced', r.displaced, 'Units of the order beyond the spare capacity'),
    ];
  }
  const r = shutdown({ segSales: v.segSales, segVc: v.segVc, avoidFixedSeg: v.avoidFixedSeg, unavoidFixedSeg: v.unavoidFixedSeg });
  return [
    { label: 'Decision', value: r.benefit >= 0 ? `Keep the segment: it adds ${inr(r.benefit)} to company profit` : `Shut down: closing it improves company profit by ${inr(-r.benefit)}` },
    M('Segment contribution', r.contribution, 'Sales − variable cost'),
    M('Avoidable fixed costs', v.avoidFixedSeg, 'Saved only if the segment closes'),
    M('Benefit of keeping the segment', r.benefit, 'Contribution − avoidable fixed costs'),
    M('Segment profit after all fixed costs', r.profit, v.unavoidFixedSeg ? 'Unavoidable fixed costs stay whether it runs or not' : undefined),
    r.closeLevel == null
      ? { label: 'Shut-down sales level', value: 'None: the contribution is not positive' }
      : M('Shut-down sales level', r.closeLevel, 'Sales below which closing becomes better'),
    M('Change in company profit if closed', -r.benefit, 'Lost contribution less the avoidable fixed costs saved'),
  ];
}

const MONTHS_HEAD = ['Month', 'Opening cash', 'Collections from sales', 'Other receipts', 'Total receipts', 'Purchases paid', 'Wages', 'Overheads', 'Other payments', 'Total payments', 'Interest', 'Cash before financing', 'Borrow (+) or repay (−)', 'Closing cash', 'Loan balance'];

const DEFAULT_MONTHS = `Jan, 200000, 120000, 20000, 15000, 0, 0
Feb, 240000, 150000, 22000, 16000, 0, 260000
Mar, 280000, 170000, 24000, 17000, 0, 0
Apr, 320000, 190000, 26000, 18000, 0, 0
May, 340000, 200000, 28000, 19000, 60000, 0
Jun, 360000, 210000, 28000, 19000, 0, 40000`;

function cashBudgetOutput({ opening, minCash, months, cashPct, c0, c1, c2, p0, p1, p2, ohLag, prevSales1, prevSales2, prevPurch1, prevPurch2, prevOh, rate, round: step }) {
  const list = parseRows(months, { label: 'Month', cols: 6, minCols: 4, min: 1, max: 12 }).map(({ name, nums: [sales, purchases, wages, overheads, otherIn = 0, otherOut = 0] }) => {
    if ([sales, purchases, wages, overheads, otherIn, otherOut].some((x) => x < 0)) fail(`${name}: amounts cannot be negative`);
    return { label: name, sales, purchases, wages, overheads, otherIn, otherOut };
  });
  if (c0 + c1 + c2 > 100 + 1e-9) fail('Collections of credit sales add to more than 100%');
  if (Math.abs(p0 + p1 + p2 - 100) > 1e-6) fail('The shares of purchases paid in the month, one month later and two months later must add to 100%');
  const rowsOut = cashBudget({
    opening, minCash, months: list, cashShare: cashPct / 100, collect: [c0, c1, c2].map((c) => c / 100), pay: [p0, p1, p2].map((p) => p / 100),
    overheadLag: ohLag === 'next', prev: { sales: [prevSales2, prevSales1], purchases: [prevPurch2, prevPurch1], overheads: prevOh ?? list[0].overheads }, rate, step,
  });
  const sum = (f) => rowsOut.reduce((a, r) => a + f(r), 0);
  const peak = rowsOut.reduce((a, r) => (r.loan > a.loan ? r : a), rowsOut[0]);
  const last = rowsOut[rowsOut.length - 1];
  return {
    rows: [
      M('Peak borrowing', peak.loan, peak.loan ? `Loan balance at the end of ${peak.label}` : 'No borrowing is needed'),
      M('Closing cash', last.cash, `At the end of ${last.label}`),
      M('Loan outstanding at the end', last.loan),
      M('Total receipts', sum((r) => r.receipts)),
      M('Total payments', sum((r) => r.payments), 'Before interest'),
      M('Interest paid', sum((r) => r.interest)),
      { label: 'Months with a deficit before financing', value: sum((r) => (r.short ? 1 : 0)), fmt: 'int', hint: 'Cash before financing is below the minimum balance' },
    ],
    table: {
      caption: 'Cash budget',
      head: MONTHS_HEAD,
      rows: rowsOut.map((r) => [r.label, r.opening, r.collections, r.otherIn, r.receipts, r.purchasesPaid, r.wages, r.overheadsPaid, r.otherOut, r.payments, r.interest, r.before, r.change, r.cash, r.loan]),
    },
    note: 'A planning aid built on assumed percentages and lags; the same cash share is applied to the earlier months’ sales. Interest is charged monthly on the opening loan. Not lending or accounting advice.',
  };
}

function keyFactorOutput({ products, available, unit, fixedCost, whole }) {
  const list = parseRows(products, { label: 'Product', cols: 4, min: 2, max: 10 }).map(({ name, nums: [price, vc, per, demand] }) => {
    if (price < 0 || vc < 0) fail(`${name}: the selling price and the variable cost cannot be negative`);
    if (per < 0 || demand < 0) fail(`${name}: the resource per unit and the maximum demand cannot be negative`);
    return { name, price, vc, per, demand };
  });
  const r = planMix(list, available, whole);
  const u = unit.trim() || 'resource units';
  const ranked = r.items.filter((x) => x.rank).sort((a, b) => a.rank - b.rank);
  const dash = (x) => (Number.isFinite(x) ? round(x, 2) : '—');
  return {
    rows: [
      M('Maximum total contribution', r.contribution, 'Contribution of the planned output'),
      fixedCost > 0 && M('Profit after fixed costs', r.contribution - fixedCost),
      { label: 'Resource used', value: round(r.used, 2), unit: u, hint: `Of ${fmt(available)} available` },
      { label: 'Resource unused', value: round(r.left, 2), unit: u },
      M('Shadow price per unit of the resource', r.shadow, r.shadow > 0 ? 'What one more unit of the resource would add to contribution' : 'The resource is not scarce at this demand, so more of it adds nothing'),
      { label: 'Demand left unmet', value: r.unmet.length ? r.unmet.map((x) => `${x.name}: ${fmt(round(x.units, 2))} units`).join(', ') : 'None' },
      { label: 'Order of preference', value: ranked.length ? ranked.map((x) => x.name).join(' › ') : 'No product has a positive contribution' },
    ],
    table: {
      caption: `Production plan (scarce resource: ${u})`,
      head: ['Product', 'Contribution per unit', 'Contribution per resource unit', 'Rank', 'Units planned', 'Resource used', 'Contribution', 'Demand left unmet'],
      fmt: ['num', 'money', 'money', 'num', 'num', 'num', 'money', 'num'],
      rows: [
        ...r.items.map((x) => [x.name, round(x.unit, 2), dash(x.ratio), x.rank ?? '—', round(x.planned, 2), round(x.planned * x.per, 2), round(x.planned * x.unit, 2), x.rank ? round(x.demand - x.planned, 2) : '—']),
        ['Total', '', '', '', '', round(r.used, 2), round(r.contribution, 2), ''],
      ],
    },
    note: `Exact for one limiting factor; use the simplex or graphical method for several. Products with no positive contribution are not made.${whole ? ' With whole units only, the last product is rounded down, so a little of the resource may be left over.' : ''}`,
  };
}

// ---------- Investment analysis ----------

const mixText = (names, w) => names.map((n, i) => `${n} ${round(w[i] * 100, 1)}%`).join(', ');

function portfolioOutput({ assets, corr, rf, find }) {
  const list = parseRows(assets, { label: 'Asset', cols: 3, minCols: 2, min: 2, max: 6 });
  const names = list.map((a) => a.name);
  const mu = list.map((a) => a.nums[0]);
  const sd = list.map((a) => a.nums[1]);
  list.forEach((a, i) => {
    if (!(mu[i] >= -100 && mu[i] <= 1000)) fail(`${a.name}: the expected return must be between −100% and 1000%`);
    if (!(sd[i] > 0 && sd[i] <= 1000)) fail(`${a.name}: the standard deviation must be above 0 and at most 1000%`);
  });
  const cov = covariance(parseCorrelation(corr, list.length), sd);
  const opt = optimalWeights(cov, mu, rf);
  const sharpe = (s) => (rf == null ? null : (s.ret - rf) / s.sd);
  let w;
  let title = 'Your portfolio';
  if (find === 'minvar') {
    w = opt.minVar;
    title = 'Minimum-variance portfolio';
  } else if (find === 'tangency') {
    if (rf == null) fail('Enter the risk-free rate to find the tangency portfolio');
    if (!opt.tangency) fail(`The risk-free rate must be below the return of the minimum-variance portfolio (${round(opt.minVarReturn, 2)}%); otherwise no tangency portfolio exists`);
    w = opt.tangency;
    title = 'Tangency portfolio';
  } else {
    if (list.some((a) => a.nums[2] === undefined)) fail('Enter a weight (%) for every asset, or choose the minimum-variance or tangency portfolio');
    const weights = list.map((a) => a.nums[2]);
    if (weights.some((x) => Math.abs(x) > 1000)) fail('Weights must be between −1000% and 1000%');
    if (Math.abs(weights.reduce((a, b) => a + b, 0) - 100) > 0.01) fail(`The weights must add to 100% (they add to ${round(weights.reduce((a, b) => a + b, 0), 4)}%)`);
    w = weights.map((x) => x / 100);
  }
  const s = portfolioStats(w, mu, cov);
  const longOnly = w.every((x) => x >= -1e-9);
  const summary = (label, weights) => {
    const t = portfolioStats(weights, mu, cov);
    const sh = sharpe(t);
    return { label, value: `${mixText(names, weights)} · return ${round(t.ret, 2)}% · SD ${round(t.sd, 2)}%${sh == null ? '' : ` · Sharpe ${round(sh, 3)}`}` };
  };
  const shorts = (label, weights) => names.filter((_, i) => weights[i] < -1e-9).map((n) => `${n} (${label})`);
  const warn = [...(find === 'analyse' ? [] : shorts(title, w)), ...(find !== 'minvar' ? shorts('minimum-variance', opt.minVar) : []), ...(find !== 'tangency' && opt.tangency ? shorts('tangency', opt.tangency) : [])];
  const rows = [
    PC(`${title}: expected return`, s.ret, 'Σ weight × expected return'),
    PC(`${title}: risk (standard deviation)`, s.sd, '√(wᵀΣw)'),
    num('Variance (%²)', s.variance, `As a decimal: ${round(s.variance / 1e4, 6)}`, 4),
    rf != null && num('Sharpe ratio', sharpe(s), '(Return − risk-free rate) ÷ standard deviation', 4),
    longOnly && num('Diversification ratio', w.reduce((a, x, i) => a + x * sd[i], 0) / s.sd, 'Weighted average SD ÷ portfolio SD; above 1 means diversification lowers risk', 3),
    find !== 'minvar' && summary('Minimum-variance portfolio', opt.minVar),
    find !== 'tangency' && opt.tangency && summary('Tangency portfolio (maximum Sharpe ratio)', opt.tangency),
    warn.length > 0 && { label: 'Short sales needed', value: warn.join(', '), hint: 'These weights are negative: the unconstrained solution sells the asset short' },
  ];
  const total = (f) => round(w.reduce((a, x, i) => a + f(x, i), 0), 4);
  return {
    rows,
    table: {
      caption: `${title}: asset by asset`,
      head: ['Asset', 'Weight (%)', 'Expected return (%)', 'Return contribution (%)', 'Standalone SD (%)', 'Marginal contribution to risk (%)', 'Share of portfolio risk (%)'],
      rows: [
        ...names.map((n, i) => [n, round(w[i] * 100, 4), mu[i], round(w[i] * mu[i], 4), sd[i], round(s.marginal[i], 4), round(s.share[i], 2)]),
        ['Portfolio', total((x) => x * 100), '', round(s.ret, 4), round(s.sd, 4), '', total((_, i) => s.share[i])],
      ],
    },
    note: `Expected returns and risks are your inputs, not forecasts. Unconstrained solutions may need short sales; Markowitz weights are very sensitive to the inputs. ${FINANCE_NOTE}`,
  };
}

// ---------- Financial statement analysis ----------

const pctText = (x) => `${fmt(round(x * 100, 2))}%`;
const timesText = (x) => `${fmt(round(x, 3))}×`;
const NOT_DEFINED = 'Not defined';

function dupontOutput(v) {
  const opening = v.basis === 'opening';
  const r = dupont({ ni: v.ni, sales: v.sales, assets: v.assets, equity: v.equity, ebt: v.ebt, ebit: v.ebit, dividends: v.dividends, opening });
  const times = (label, x, hint) => ({ ...num(label, x, hint, 3), unit: '×' });
  const rows = [
    PC('Return on equity (ROE)', r.roe * 100, 'Net profit margin × asset turnover × equity multiplier'),
    PC('Net profit margin', r.margin * 100, 'Net income ÷ sales'),
    times('Asset turnover', r.turnover, 'Sales ÷ total assets'),
    times('Equity multiplier', r.multiplier, 'Total assets ÷ equity: financial leverage'),
    PC('Return on assets (ROA)', r.roa * 100, 'Net income ÷ total assets'),
  ];
  const growthRow = (label, x, hint) => (x == null ? { label, value: NOT_DEFINED, hint: 'Retained profit would be at least the whole base, so no finite rate exists' } : PC(label, x * 100, hint));
  if (r.five) {
    rows.push(
      PC('Tax burden', r.five.tax * 100, 'Net income ÷ profit before tax'),
      PC('Interest burden', r.five.interest * 100, 'Profit before tax ÷ EBIT'),
      PC('EBIT margin', r.five.ebitMargin * 100, 'EBIT ÷ sales'),
      PC('Five-step ROE (product check)', r.five.roe * 100, 'Tax burden × interest burden × EBIT margin × turnover × multiplier; equals the three-step ROE'),
    );
  } else rows.push({ label: 'Five-step DuPont', value: 'Enter both profit before tax and EBIT to see it' });
  if (r.retention != null) {
    rows.push(
      PC('Dividend payout ratio', r.payout * 100, 'Dividends ÷ net income'),
      PC('Retention ratio', r.retention * 100, '1 − payout ratio'),
      growthRow('Sustainable growth rate', r.sgr, opening ? 'ROE × retention (ROE on opening equity)' : 'ROE × retention ÷ (1 − ROE × retention)'),
      growthRow('Internal growth rate', r.igr, opening ? 'ROA × retention (ROA on opening assets)' : 'ROA × retention ÷ (1 − ROA × retention)'),
    );
  } else rows.push({ label: 'Sustainable and internal growth', value: v.dividends == null ? 'Enter the dividends to see them' : 'Needs a positive net income' });
  const lines = [
    ['Net profit margin', pctText(r.margin), 'Net income ÷ sales', 'Higher prices, lower costs, lower tax'],
    ['Asset turnover', timesText(r.turnover), 'Sales ÷ total assets', 'More sales from the same assets'],
    ['Equity multiplier', timesText(r.multiplier), 'Total assets ÷ equity', 'More borrowing in the funding (more risk)'],
    ['ROE (three-step)', pctText(r.roe), 'Margin × turnover × multiplier', 'Any of the three above'],
    ...(r.five ? [
      ['Tax burden', pctText(r.five.tax), 'Net income ÷ profit before tax', 'A lower tax rate'],
      ['Interest burden', pctText(r.five.interest), 'Profit before tax ÷ EBIT', 'Lower interest cost'],
      ['EBIT margin', pctText(r.five.ebitMargin), 'EBIT ÷ sales', 'Better operating efficiency'],
    ] : []),
    ['ROA', pctText(r.roa), 'Net income ÷ total assets', 'Higher margin or turnover'],
    ...(r.retention != null ? [
      ['Retention ratio', pctText(r.retention), '1 − dividends ÷ net income', 'Paying out less in dividends'],
      ['Sustainable growth rate', r.sgr == null ? NOT_DEFINED : pctText(r.sgr), opening ? 'ROE × retention' : 'ROE × retention ÷ (1 − ROE × retention)', 'Higher ROE or retention'],
      ['Internal growth rate', r.igr == null ? NOT_DEFINED : pctText(r.igr), opening ? 'ROA × retention' : 'ROA × retention ÷ (1 − ROA × retention)', 'Higher ROA or retention'],
    ] : []),
  ];
  return {
    rows,
    table: { caption: 'DuPont components', head: ['Component', 'Value', 'Formula', 'What raises it'], rows: lines },
    note: opening
      ? `With opening equity and assets, growth is ROE × retention. ${FINANCE_NOTE}`
      : `With closing equity (or an average, as an approximation) the growth rate is ROE × retention ÷ (1 − ROE × retention). ${FINANCE_NOTE}`,
  };
}

export default [
  {
    id: 'journal-ledger-trial-balance', name: 'Journal to ledger and trial balance', type: 'calc', group: 'Financial accounting',
    desc: 'Post double-entry journal lines to ledger accounts and get balances and a trial balance that checks debits equal credits.',
    keywords: ['journal entry calculator', 'ledger posting', 't account maker', 'trial balance generator', 'double entry bookkeeping', 'debit credit practice', 'rojnamcha khata talpat', 'class 11 accountancy', 'ts grewal', 'ledger balancing', 'journal to ledger'],
    inputs: [
      TA('entries', 'Journal entries', DEFAULT_JOURNAL, { rows: 12, maxLength: 40000, placeholder: 'Dr, Cash, 100000, Capital introduced\nCr, Capital, 100000', help: 'One line per account: Dr or Cr, account, amount and an optional narration. Put a blank line between entries; a compound entry has several lines.' }),
      TA('openings', 'Opening balances (optional)', '', { required: false, rows: 3, maxLength: 10000, placeholder: 'Cash, Dr, 50000\nCapital, Cr, 50000', help: 'One per line: account, Dr or Cr, amount. They should balance.' }),
      S('show', 'Show', [['tb', 'Trial balance of all accounts'], ['one', 'Ledger of one account'], ['all', 'Ledgers of all accounts']]),
      T('account', 'Account for the ledger of one account', '', { required: false, maxLength: 60, placeholder: 'Cash' }),
    ],
    compute: journalLedger,
    formula: 'Each entry must have total debits = total credits. Account balance = opening balance + debits − credits, shown as Dr or Cr.\nThe trial balance lists every account with a balance; its debit and credit totals agree when all entries and openings balance.',
    note: 'Account names are matched ignoring capitals, extra spaces and a trailing “A/c”. Amounts are rounded to paise.',
  },
  {
    id: 'asset-sale-depreciation', name: 'Depreciation to date of sale and profit on disposal', type: 'calc', group: 'Financial accounting',
    desc: 'Depreciation by SLM, WDV or units with part-year purchase and sale, book value at disposal and profit or loss on sale.',
    keywords: ['depreciation on sale of asset', 'profit on sale of machinery', 'loss on sale of fixed asset', 'asset disposal account', 'depreciation pro rata months', 'slm and wdv method', 'book value at date of sale', 'class 11 accountancy', 'fixed asset schedule', 'units of production depreciation', 'depriciation calculator'],
    inputs: [
      rupees('cost', 'Cost of the asset', 500000, { gt: 0 }),
      rupees('scrap', 'Scrap (residual) value', 50000),
      S('method', 'Method of depreciation', [['slm', 'Straight line (SLM)'], ['wdv', 'Written down value (WDV)'], ['units', 'Units of production']]),
      N('life', 'Useful life (straight line)', 10, { unit: 'years', gt: 0, max: 100 }),
      N('rate', 'Rate of depreciation (written down value)', 15, { unit: '% p.a.', min: 0, max: 100 }),
      { id: 'buyDate', label: 'Date of purchase', type: 'date', value: '2022-07-01' },
      { id: 'saleDate', label: 'Date of sale', type: 'date', value: '2025-10-01' },
      S('fyEnd', 'Accounting year ends on', [['3', '31 March'], ['6', '30 June'], ['9', '30 September'], ['12', '31 December']]),
      S('prorata', 'A part year is counted', [['months', 'By months (15 days or more is a month)'], ['days', 'By days']]),
      rupees('salePrice', 'Sale price', 300000),
      N('unitsTotal', 'Total units over the asset’s life (units of production)', 100000, { gt: 0, max: 1e12 }),
      TA('unitsByYear', 'Units used each year (units of production)', DEFAULT_UNITS, { required: false, rows: 4, maxLength: 3000, help: 'One line per year: the year ending (a date, or just the year) and the units. For the year of sale give the units used up to the sale date.' }),
    ],
    compute: assetSaleOutput,
    formula: 'Straight line: (cost − scrap) ÷ life × part of the year. Written down value: opening book value × rate × part of the year. Units: (cost − scrap) × units used ÷ total units. The book value never falls below the scrap value.\nPart of a year = months ÷ 12 (a calendar month counts when the asset is held for 15 days or more of it) or days ÷ days in the accounting year. Depreciation runs from the purchase date to the day before the sale date.\nProfit or loss on sale = sale price − book value at the date of sale.',
    note: 'Educational calculation. The life, rate and scrap value are your inputs: check the current Companies Act (Schedule II) or income-tax rules for the figures that apply to you.',
  },
  {
    id: 'bad-debts-provision', name: 'Bad debts and provision for doubtful debts', type: 'calc', group: 'Financial accounting',
    desc: 'Bad debts, new provision for doubtful debts and for discount on debtors, and the net charge to the profit and loss account.',
    keywords: ['provision for doubtful debts', 'bad debts written off', 'provision for discount on debtors', 'rdd pdd calculation', 'bad debts recovered', 'debtors adjustment', 'final accounts adjustments', 'class 11 accountancy', 'ts grewal', 'doubtful debts account', 'doubtfull debts provision'],
    inputs: [
      rupees('debtors', 'Debtors per trial balance', 250000, { help: 'Before the adjustments' }),
      rupees('badTb', 'Bad debts already in the trial balance', 5000),
      rupees('badNew', 'Further bad debts (adjustment)', 10000),
      rupees('badRecovered', 'Bad debts recovered (written off earlier)', 2000),
      rupees('oldPdd', 'Opening provision for doubtful debts', 12000),
      percent('pddPct', 'New provision for doubtful debts', 5, { help: 'On debtors after further bad debts' }),
      rupees('oldRdd', 'Opening provision for discount on debtors', 3000),
      percent('rddPct', 'New provision for discount on debtors', 2, { help: 'On good debtors, after the provision for doubtful debts' }),
    ],
    compute: badDebtsOutput,
    formula: 'Debtors after bad debts = debtors − further bad debts.\nNew provision for doubtful debts = rate × debtors after bad debts. New provision for discount = rate × (debtors after bad debts − provision for doubtful debts).\nCharge to profit and loss = (bad debts in the trial balance + further bad debts) + (new − old provision for doubtful debts) − bad debts recovered + (new − old provision for discount).\nDebtors in the balance sheet = debtors − further bad debts − both provisions.',
    note: 'The rates are your assumptions or the figures given in the problem. Educational, not accounting advice.',
  },
  {
    id: 'cash-to-accrual-adjustment', name: 'Cash to accrual adjustment (expenses, incomes, subscriptions)', type: 'calc', group: 'Financial accounting',
    desc: 'Expense or income for the year from cash paid or received plus outstanding, prepaid, accrued and advance items.',
    keywords: ['outstanding expenses', 'prepaid expenses', 'accrued income', 'income received in advance', 'subscription income and expenditure account', 'receipts and payments account', 'not for profit organisation', 'cash to accrual', 'final accounts adjustments', 'class 12 accountancy'],
    inputs: [
      S('kind', 'Item', [['expense', 'Expense (rent, salary, insurance)'], ['income', 'Income (rent received, interest, commission)'], ['subs', 'Subscriptions (club or not-for-profit)']]),
      rupees('cash', 'Cash paid or received during the year', 100000),
      rupees('openOut', 'Outstanding, accrued or in arrears: at the start', 10000, { help: 'Outstanding expense, accrued income or subscription arrears' }),
      rupees('closeOut', 'Outstanding, accrued or in arrears: at the end', 15000),
      rupees('openPre', 'Prepaid or received in advance: at the start', 5000, { help: 'Prepaid expense, income received in advance or advance subscriptions' }),
      rupees('closePre', 'Prepaid or received in advance: at the end', 8000),
    ],
    compute: accrualOutput,
    formula: 'Expense for the year = cash paid + closing outstanding − opening outstanding − closing prepaid + opening prepaid.\nIncome (or subscriptions) for the year = cash received + closing accrued − opening accrued − closing advance + opening advance.\nThe ledger account shows the same working in textbook layout; the balancing figure is transferred to the profit and loss account (income and expenditure account for subscriptions).',
    note: 'Choose the item first: the same four balances mean different things for an expense and for an income.',
  },
  {
    id: 'accounting-rules-journal-sheet', name: 'Debit–credit rules and common journal entries', type: 'table', group: 'Financial accounting',
    desc: 'Debit–credit rules, normal balances and journal entries for common transactions, from purchases to company shares, with a filter box.',
    keywords: ['journal entries list', 'debit credit rules', 'golden rules of accounting', 'personal real nominal account', 'types of accounts', 'accounting entries cheat sheet', 'normal balance of accounts', 'adjusting entries', 'class 11 accountancy', 'rojnamcha entries'],
    head: RULE_HEAD, rows: RULE_ROWS,
    note: 'Standard Indian textbook treatment (NCERT, ICAI). Names in brackets are alternatives. “The asset account” or “The expense account” stands for the specific account in your transaction. A bracketed Dr or Cr in the Note column means the reverse entry for the opposite case.',
  },
  {
    id: 'multi-product-break-even', name: 'Multi-product break-even and sales mix', type: 'calc', group: 'Management accounting',
    desc: 'Break-even sales and units for several products from a sales mix, with margin of safety and the effect of a different mix.',
    keywords: ['multi product break even', 'sales mix break even', 'weighted average contribution margin', 'composite break even point', 'cvp analysis multiple products', 'margin of safety', 'break even with sales mix', 'cost accounting', 'ca inter costing', 'cma'],
    inputs: [
      TA('products', 'Products: name, selling price, variable cost per unit, mix', 'A, 100, 60, 3\nB, 150, 90, 2\nC, 80, 56, 5', { rows: 5, maxLength: 5000, help: 'One product per line (2 to 12). The mix is the units in a package, such as 3 : 2 : 5, or each product’s share of sales value.' }),
      S('mixBasis', 'The mix is given as', [['units', 'Units (ratio)'], ['value', 'Sales value (%)']]),
      rupees('fixed', 'Fixed costs', 600000),
      rupees('target', 'Target profit (optional)', 0, { optional: true }),
      rupees('actual', 'Actual sales at this mix (optional)', null, { optional: true, help: 'For the margin of safety and the profit at that level of sales' }),
      TA('alt', 'Alternative mix (optional)', '', { required: false, rows: 3, maxLength: 1000, placeholder: '2\n3\n5', help: 'One number per product, in the same order and on the same basis as the mix above' }),
    ],
    compute: breakEvenOutput,
    formula: 'Package of the mix: contribution per package = Σ mixᵢ × (priceᵢ − variable costᵢ); sales per package = Σ mixᵢ × priceᵢ.\nComposite P/V = contribution ÷ sales. Break-even sales = fixed costs ÷ P/V; product i units = mixᵢ × break-even packages.\nWith a sales-value mix, P/V = Σ shareᵢ × (priceᵢ − variable costᵢ) ÷ priceᵢ and product sales = shareᵢ × break-even sales.\nSales for a target = (fixed costs + target) ÷ P/V. Profit = sales × P/V − fixed costs.',
  },
  {
    id: 'relevant-cost-decisions', name: 'Relevant-cost decisions (make or buy, special order, shutdown)', type: 'calc', group: 'Management accounting',
    desc: 'Make-or-buy, special-order and shutdown decisions from relevant (avoidable and incremental) costs, with indifference points.',
    keywords: ['make or buy decision', 'special order pricing', 'relevant cost analysis', 'shutdown decision', 'drop a product decision', 'incremental analysis', 'opportunity cost', 'avoidable fixed cost', 'minimum acceptable price', 'differential cost', 'cma', 'ca inter costing'],
    inputs: [
      S('mode', 'Decision', [['make', 'Make or buy'], ['order', 'Accept a special order'], ['close', 'Shut down a segment']]),
      N('qty', 'Make or buy: quantity needed', 10000, { gt: 0, max: 1e12, unit: 'units' }),
      rupees('buyPrice', 'Make or buy: supplier’s price', 95, { unit: '₹/unit' }),
      rupees('makeVc', 'Make or buy: variable cost to make', 80, { unit: '₹/unit' }),
      rupees('avoidFixed', 'Make or buy: fixed cost saved if bought', 100000),
      rupees('altUse', 'Make or buy: contribution from freed capacity', 0, { help: 'Earned only if you buy and use the capacity for something else' }),
      N('orderQty', 'Special order: quantity', 2000, { gt: 0, max: 1e12, unit: 'units' }),
      rupees('offerPrice', 'Special order: price offered', 75, { unit: '₹/unit' }),
      rupees('orderVc', 'Special order: variable cost', 55, { unit: '₹/unit' }),
      rupees('extraFixed', 'Special order: extra fixed cost', 5000),
      N('spare', 'Special order: spare capacity', 1000, { min: 0, max: 1e12, unit: 'units' }),
      rupees('lostContribution', 'Special order: contribution lost per regular unit displaced', 25, { unit: '₹/unit' }),
      rupees('segSales', 'Shutdown: segment sales', 900000, { gt: 0 }),
      rupees('segVc', 'Shutdown: segment variable costs', 600000),
      rupees('avoidFixedSeg', 'Shutdown: fixed costs avoided if closed', 200000),
      rupees('unavoidFixedSeg', 'Shutdown: fixed costs that continue (allocated)', 150000),
    ],
    compute: relevantOutput,
    formula: 'Include only future, incremental and avoidable cash flows and opportunity costs; ignore sunk and unavoidable costs.\nMake = quantity × variable cost + avoidable fixed cost. Buy = quantity × price − contribution from freed capacity. Indifference volume = (avoidable fixed cost + freed-capacity contribution) ÷ (price − variable cost) when the price is higher.\nSpecial order: relevant cost = quantity × variable cost + extra fixed cost + displaced regular units × contribution lost; minimum price = relevant cost ÷ quantity.\nShutdown: keep the segment when its contribution is at least its avoidable fixed costs; shut-down sales = avoidable fixed costs ÷ contribution ratio.',
    note: 'Numbers only: capacity limits, quality, supplier risk, customer goodwill and other qualitative factors are not modelled.',
  },
  {
    id: 'cash-budget', name: 'Monthly cash budget', type: 'calc', group: 'Management accounting',
    desc: 'Month-by-month cash budget from sales, purchases and expenses with collection and payment lags, surplus, deficit and borrowing.',
    keywords: ['cash budget calculator', 'monthly cash forecast', 'cash flow budget', 'receipts and payments budget', 'collection pattern lag', 'working capital planning', 'bank overdraft requirement', 'cash surplus deficit', 'ca inter fm', 'small business cash planning'],
    inputs: [
      rupees('opening', 'Opening cash balance', 50000),
      rupees('minCash', 'Minimum cash balance to keep', 20000),
      TA('months', 'Months: month, sales, purchases, wages, overheads, other receipts, other payments', DEFAULT_MONTHS, { rows: 7, maxLength: 5000, help: '1 to 12 lines. Other receipts and other payments are optional (capital spending, tax, loan receipts).' }),
      percent('cashPct', 'Sales received in cash', 20, { help: 'The rest of the sales is on credit' }),
      percent('c0', 'Credit sales collected in the month of sale', 40),
      percent('c1', 'Credit sales collected one month later', 40),
      percent('c2', 'Credit sales collected two months later', 15, { help: 'The three shares must not exceed 100%; the balance is bad debt' }),
      percent('p0', 'Purchases paid in the month of purchase', 0),
      percent('p1', 'Purchases paid one month later', 100),
      percent('p2', 'Purchases paid two months later', 0, { help: 'The three shares must add to 100%' }),
      S('ohLag', 'Overheads are paid', [['now', 'In the month incurred'], ['next', 'One month later']]),
      rupees('prevSales1', 'Sales one month before the first month', 180000),
      rupees('prevSales2', 'Sales two months before the first month', 160000),
      rupees('prevPurch1', 'Purchases one month before the first month', 110000),
      rupees('prevPurch2', 'Purchases two months before the first month', 100000),
      rupees('prevOh', 'Overheads of the month before the first (if paid a month late)', null, { optional: true, help: 'Blank means the same as the first month' }),
      N('rate', 'Interest on borrowings', 12, { unit: '% p.a.', min: 0, max: 100 }),
      rupees('round', 'Borrow and repay in multiples of', 10000, { min: 1 }),
    ],
    compute: cashBudgetOutput,
    formula: 'Collections = cash share × sales + credit share × (c₀ × sales this month + c₁ × sales last month + c₂ × sales two months ago) + other receipts.\nPurchases paid = p₀ × purchases this month + p₁ × last month + p₂ × two months ago. Interest = opening loan × rate ÷ 12.\nCash before financing = opening cash + receipts − payments − interest. If it falls below the minimum balance, borrow the shortfall rounded up to the step; if there is a surplus and a loan, repay what the surplus allows (rounded down to the step).',
  },
  {
    id: 'limiting-factor-product-mix', name: 'Limiting factor and product mix', type: 'calc', group: 'Management accounting',
    desc: 'Rank products by contribution per scarce resource unit and plan output to maximise contribution within demand limits.',
    keywords: ['limiting factor analysis', 'key factor product mix', 'contribution per scarce resource', 'optimal product mix single constraint', 'scarce resource allocation', 'ranking of products', 'production plan limited hours', 'shadow price', 'ca inter costing', 'cma'],
    inputs: [
      TA('products', 'Products: name, selling price, variable cost per unit, scarce resource per unit, maximum demand', 'A, 120, 70, 2, 1000\nB, 100, 60, 1, 800\nC, 150, 90, 3, 500', { rows: 5, maxLength: 4000, help: '2 to 10 lines. Maximum demand is the most you can sell. A product that uses none of the scarce resource can be given 0.' }),
      N('available', 'Scarce resource available', 3000, { gt: 0, max: 1e12 }),
      T('unit', 'Name of the scarce resource', 'machine hours', { required: false, maxLength: 20 }),
      rupees('fixedCost', 'Fixed costs (optional)', 0, { optional: true }),
      C('whole', 'Whole units only (round the last product down)'),
    ],
    compute: keyFactorOutput,
    formula: 'Contribution per unit = selling price − variable cost. Rank products by contribution per unit of the scarce resource, highest first.\nAllocate the resource down the ranking, up to each product’s maximum demand, until it runs out; the last product may be only part-filled.\nShadow price = contribution per resource unit of the product the resource runs out on (the next product if it runs out exactly): the value of one more unit of the resource.',
    note: 'Exact for a single scarce resource. With several limits use the simplex method or the graphical method.',
  },
  {
    id: 'multi-asset-portfolio', name: 'Multi-asset portfolio risk and return', type: 'calc', group: 'Investment analysis',
    desc: 'Return, risk and Sharpe ratio of a 2–6 asset portfolio from weights, SDs and correlations, with minimum-variance and tangency mixes.',
    keywords: ['portfolio risk and return', 'markowitz portfolio', 'minimum variance portfolio', 'tangency portfolio', 'three asset portfolio', 'covariance matrix', 'correlation matrix', 'diversification ratio', 'portfolio standard deviation', 'sharpe ratio portfolio', 'ca final sfm', 'cfa'],
    inputs: [
      TA('assets', 'Assets: name, expected return %, standard deviation %, weight %', 'Equity, 12, 18, 50\nBonds, 7, 6, 30\nGold, 8, 14, 20', { rows: 5, maxLength: 3000, help: '2 to 6 assets. The weight is needed only for “analyse my weights” and must add to 100.' }),
      TA('corr', 'Correlation matrix (one row per asset)', '1, 0.2, 0.1\n0.2, 1, 0.3\n0.1, 0.3, 1', { rows: 5, maxLength: 3000, help: 'Symmetric, with 1 on the diagonal' }),
      N('rf', 'Risk-free rate (optional)', 6.5, { unit: '% p.a.', optional: true, min: 0, max: 100, help: 'Needed for the Sharpe ratio and the tangency portfolio' }),
      S('find', 'Find', [['analyse', 'Analyse my weights'], ['minvar', 'Minimum-variance portfolio'], ['tangency', 'Tangency (maximum Sharpe) portfolio']]),
    ],
    compute: portfolioOutput,
    formula: 'Return μp = Σ wᵢμᵢ. Variance σp² = wᵀΣw with Σᵢⱼ = ρᵢⱼσᵢσⱼ. Sharpe ratio = (μp − rf) ÷ σp.\nMinimum variance: w = Σ⁻¹1 ÷ (1ᵀΣ⁻¹1). Tangency: w = Σ⁻¹(μ − rf·1) ÷ (1ᵀΣ⁻¹(μ − rf·1)).\nRisk contribution of asset i = wᵢ(Σw)ᵢ ÷ σp². Diversification ratio = Σ wᵢσᵢ ÷ σp (long-only portfolios).',
  },
  {
    id: 'dupont-sustainable-growth', name: 'DuPont analysis and sustainable growth', type: 'calc', group: 'Financial statement analysis',
    desc: 'Split ROE into margin, asset turnover and leverage (3- and 5-step DuPont), with retention, sustainable and internal growth.',
    keywords: ['dupont analysis', 'dupont identity', 'roe decomposition', 'three step dupont', 'five step dupont', 'sustainable growth rate', 'internal growth rate', 'retention ratio', 'return on equity analysis', 'equity multiplier', 'asset turnover', 'financial statement analysis'],
    inputs: [
      N('ni', 'Net income (profit after tax)', 600000, { unit: '₹', min: -BIG, max: BIG }),
      rupees('sales', 'Sales (revenue)', 5000000, { gt: 0 }),
      rupees('assets', 'Total assets', 4000000, { gt: 0, help: 'Average of opening and closing, or the closing figure' }),
      rupees('equity', 'Shareholders’ equity', 2000000, { gt: 0, help: 'On the basis chosen below' }),
      N('ebt', 'Profit before tax (optional)', 800000, { unit: '₹', optional: true, min: -BIG, max: BIG, help: 'With EBIT, for the five-step form' }),
      N('ebit', 'EBIT: operating profit (optional)', 1000000, { unit: '₹', optional: true, min: -BIG, max: BIG }),
      rupees('dividends', 'Dividends (optional)', 200000, { optional: true, help: 'For retention, sustainable and internal growth' }),
      S('basis', 'Equity and assets are', [['closing', 'Average or closing figures'], ['opening', 'Opening figures']]),
    ],
    compute: dupontOutput,
    formula: 'ROE = net profit margin × asset turnover × equity multiplier = (net income ÷ sales) × (sales ÷ assets) × (assets ÷ equity).\nFive-step: ROE = (NI ÷ EBT) × (EBT ÷ EBIT) × (EBIT ÷ sales) × (sales ÷ assets) × (assets ÷ equity).\nRetention b = 1 − dividends ÷ NI. Sustainable growth = ROE × b ÷ (1 − ROE × b) on closing or average figures, or ROE × b on opening equity. Internal growth = ROA × b ÷ (1 − ROA × b).',
  },
];
