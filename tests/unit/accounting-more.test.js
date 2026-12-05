import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/accounting-more.js';
import { run } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { accountKey, findAccount, ledgerRows, parseJournal, parseOpenings, post, trialBalance } from '../../site/src/lib/accounting-more-ledger.js';
import { RULE_HEAD, RULE_ROWS } from '../../site/src/lib/accounting-more-rules.js';
import { makeOrBuy, multiBreakEven, shutdown, specialOrder } from '../../site/src/lib/accounting-more-costing.js';
import { cashBudget } from '../../site/src/lib/accounting-more-finance.js';
import { cholesky, covariance, optimalWeights, parseCorrelation, portfolioStats, solveSpd } from '../../site/src/lib/accounting-more-portfolio.js';

const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const val = (id, v, label) => {
  const row = out(id, v).rows.find((x) => x.label === label);
  assert.ok(row, `${id}: no row "${label}"`);
  return row.value;
};
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  assert.match(r.error, pattern);
};
const libFails = (fn, pattern) => assert.throws(fn, (e) => e.name === 'UserError' && pattern.test(e.message));
const close = (a, b, tol = 0.005) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

const GROUPS = {
  'journal-ledger-trial-balance': 'Financial accounting',
  'asset-sale-depreciation': 'Financial accounting',
  'bad-debts-provision': 'Financial accounting',
  'cash-to-accrual-adjustment': 'Financial accounting',
  'accounting-rules-journal-sheet': 'Financial accounting',
  'multi-product-break-even': 'Management accounting',
  'relevant-cost-decisions': 'Management accounting',
  'cash-budget': 'Management accounting',
  'limiting-factor-product-mix': 'Management accounting',
  'multi-asset-portfolio': 'Investment analysis',
  'dupont-sustainable-growth': 'Financial statement analysis',
};

test('every tool has its agreed topic, a crisp description and tidy keywords', () => {
  for (const t of tools) {
    if (!(t.id in GROUPS)) continue;
    assert.equal(t.group, GROUPS[t.id], t.id);
    assert.ok(CATEGORY_BY_ID.accounting.topics.includes(t.group), `${t.id}: unknown topic ${t.group}`);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
  }
  for (const id of Object.keys(GROUPS)) assert.ok(tool(id), `${id} is missing from the pack`);
});

// ---------- journal to ledger and trial balance ----------

const JTB = 'journal-ledger-trial-balance';

test('journal: the default seven entries give a balanced trial balance', () => {
  const o = out(JTB);
  const get = (label) => o.rows.find((r) => r.label === label).value;
  assert.equal(get('Trial balance agrees'), 'Yes');
  assert.equal(get('Journal entries posted'), 7);
  assert.equal(get('Total of debit balances'), 180000);
  assert.equal(get('Total of credit balances'), 180000);
  assert.equal(get('Accounts used'), 8);
  const tb = Object.fromEntries(o.table.rows.map((r) => [r[0], r.slice(1)]));
  assert.deepEqual(tb.Cash, [85000, '']);
  assert.deepEqual(tb.Capital, ['', 100000]);
  assert.deepEqual(tb['Gupta Traders'], ['', 20000]);
  assert.deepEqual(tb['Sharma & Co'], [25000, '']);
  assert.deepEqual(tb.Total, [180000, 180000]);
});

test('journal: an entry whose debits and credits differ is named in the error', () => {
  fails(JTB, { entries: 'Dr, Cash, 1000\nCr, Capital, 1000\n\nDr, Rent, 500\nCr, Cash, 400' }, /Entry 2 does not balance/);
  fails(JTB, { entries: 'Dr, Cash, 1000' }, /Entry 1 does not balance/);
});

test('journal: compound entries, side synonyms and narrations with commas', () => {
  const entries = 'Debit, Cash, 70000, Capital and loan, both received\nCredit, Capital, 50000\nCr., Loan from bank, 20000\n\nDr., Rent, 5000\nDr, Salaries, 20000\nCr, Cash, 25000';
  const o = out(JTB, { entries });
  assert.equal(o.rows.find((r) => r.label === 'Journal entries posted').value, 2);
  const tb = Object.fromEntries(o.table.rows.map((r) => [r[0], r.slice(1)]));
  assert.deepEqual(tb.Cash, [45000, '']);
  assert.deepEqual(tb.Salaries, [20000, '']);
  const [entry] = parseJournal(entries);
  assert.equal(entry[0].narration, 'Capital and loan, both received');
});

test('journal: opening balances are posted and an unbalanced set is reported with its difference', () => {
  const entries = 'Dr, Cash, 1000\nCr, Capital, 1000';
  const balanced = out(JTB, { entries, openings: 'Cash, Dr, 4000\nCapital, Cr, 4000' });
  assert.equal(balanced.rows[0].value, 'Yes');
  assert.deepEqual(Object.fromEntries(balanced.table.rows.map((r) => [r[0], r.slice(1)])).Cash, [5000, '']);
  const lopsided = out(JTB, { entries, openings: 'Dr, Cash, 4000' });
  assert.match(lopsided.rows[0].value, /^No: debits exceed credits by ₹4,000$/);
  const other = out(JTB, { entries, openings: 'Capital, Cr, 4000' });
  assert.match(other.rows[0].value, /fall short of credits by ₹4,000$/);
  fails(JTB, { entries, openings: 'Cash, 4000' }, /Opening balance 1/);
});

test('journal: the ledger of one account shows each posting, the other account and a running balance', () => {
  const o = out(JTB, { show: 'one', account: 'cash' });
  assert.equal(o.table.caption, 'Ledger: Cash');
  assert.deepEqual(o.table.rows.map((r) => r.slice(1, 3)), [['1', 'Capital'], ['2', 'Furniture'], ['5', 'Sharma & Co'], ['6', 'Gupta Traders'], ['7', 'Rent'], ['', 'Closing balance']]);
  assert.deepEqual(o.table.rows.map((r) => r[6]), [100000, 75000, 110000, 90000, 85000, 85000]);
  assert.deepEqual(o.table.rows.at(-1).slice(4), [135000, 50000, 85000, 'Dr']);
  assert.equal(o.rows.find((r) => r.label === 'Balance of Cash').unit, 'Dr');
  const credit = out(JTB, { show: 'one', account: 'Gupta' });
  assert.equal(credit.rows.find((r) => r.label === 'Balance of Gupta Traders').unit, 'Cr');
});

test('journal: all ledgers list every account; an unknown or ambiguous account is explained', () => {
  const all = out(JTB, { show: 'all' });
  assert.equal(all.table.rows.filter((r) => r[2] === 'Closing balance').length, 8);
  fails(JTB, { show: 'one', account: '' }, /Type an account name/);
  fails(JTB, { show: 'one', account: 'Bank' }, /No account is named "Bank"\. Accounts used: Cash, Capital/);
  fails(JTB, { show: 'one', account: 'a', entries: 'Dr, Cash, 5\nCr, Capital, 5\n\nDr, Rent, 1\nCr, Cash, 1' }, /More than one account matches/);
});

test('journal lib: account names ignore case, spacing and a trailing A/c', () => {
  assert.equal(accountKey('Cash A/c'), accountKey('  cash '));
  assert.equal(accountKey('Sharma Account'), 'sharma');
  const accounts = post(parseJournal('Dr, Cash A/c, 10\nCr, capital, 10\n\nDr, CASH, 5\nCr, Capital A/c, 5'));
  assert.equal(accounts.length, 2);
  assert.equal(findAccount(accounts, 'CAP').balance, -15);
});

test('journal lib: malformed lines and out-of-range amounts are rejected with the line number', () => {
  libFails(() => parseJournal('Cash, 100'), /Line 1: write "Dr, account, amount"/);
  libFails(() => parseJournal('Dr, Cash, abc\nCr, Capital, 5'), /Line 1: "abc" is not a number/);
  libFails(() => parseJournal('Dr, Cash, 0\nCr, Capital, 0'), /must be more than zero/);
  libFails(() => parseJournal('Dr, Cash, -5\nCr, Capital, -5'), /must be more than zero/);
  libFails(() => parseJournal('\n\n'), /at least one journal entry/);
  libFails(() => parseJournal(Array.from({ length: 401 }, (_, i) => `${i % 2 ? 'Cr' : 'Dr'}, A, 1`).join('\n')), /at most 400 journal lines/);
  libFails(() => parseJournal('Dr, Cash, 1,00,000\nCr, Capital, 1,00,000'), /commas separate the columns/);
  assert.equal(parseJournal('Dr, Cash, 1L\nCr, Capital, 100k')[0][0].amount, 100000);
});

test('journal lib: amounts are held in paise and trial balance totals use them', () => {
  const accounts = post(parseJournal('Dr, Stock, 0.1\nCr, Capital, 0.1\n\nDr, Stock, 0.2\nCr, Capital, 0.2'));
  assert.equal(accounts[0].balance, 0.3);
  assert.equal(trialBalance(accounts).agrees, true);
  assert.deepEqual(parseOpenings('Cash, Dr, 10\nCr, Capital, 10').map((o) => [o.account, o.side]), [['Cash', 'Dr'], ['Capital', 'Cr']]);
  const [cash] = post(parseJournal('Dr, Cash, 7\nCr, Capital, 7'));
  assert.deepEqual(ledgerRows(cash)[0], ['Cash', '1', 'Capital', '', 7, '', 7, 'Dr']);
});

// ---------- debit-credit rules sheet ----------

test('rules sheet: well-formed rows in the agreed order with textbook spot values', () => {
  const t = tool('accounting-rules-journal-sheet');
  assert.deepEqual(t.head, RULE_HEAD);
  assert.ok(RULE_ROWS.length >= 70);
  for (const row of RULE_ROWS) {
    assert.equal(row.length, RULE_HEAD.length);
    assert.ok(row.every((c) => typeof c === 'string' && c.trim() === c && c.length > 0), JSON.stringify(row));
  }
  assert.equal(new Set(RULE_ROWS.map((r) => r.slice(0, 2).join('|'))).size, RULE_ROWS.length, 'a transaction is listed twice');
  const topics = [...new Set(RULE_ROWS.map((r) => r[0]))];
  assert.deepEqual(topics.slice(0, 3), ['Modern rules', 'Golden rules', 'Normal balances']);
  assert.ok(topics.includes('Company shares') && topics.includes('Closing entries'));
  const entry = (name) => {
    const row = RULE_ROWS.find((r) => r[1].startsWith(name));
    assert.ok(row, `no row for ${name}`);
    return row.slice(2, 4);
  };
  assert.deepEqual(entry('Goods sold on credit'), ['Customer (debtor)', 'Sales']);
  assert.deepEqual(entry('Goods purchased on credit'), ['Purchases', 'Supplier (creditor)']);
  assert.deepEqual(entry('Goods returned to the supplier'), ['Supplier (creditor)', 'Purchases returns']);
  assert.deepEqual(entry('Bad debt written off'), ['Bad debts', 'Customer (debtor)']);
  assert.deepEqual(entry('The proprietor withdraws cash'), ['Drawings', 'Cash (or Bank)']);
  assert.deepEqual(entry('Expense due but not yet paid'), ['The expense account', 'Outstanding expenses']);
  assert.deepEqual(entry('Expense paid for the next year'), ['Prepaid expenses', 'The expense account']);
  assert.deepEqual(entry('Income earned but not yet received'), ['Accrued income', 'The income account']);
  assert.deepEqual(entry('Application money received'), ['Bank', 'Share application']);
  assert.deepEqual(entry('Net profit transferred to capital'), ['Profit and loss account', 'Capital']);
  assert.deepEqual(entry('Assets (cash'), ['Increase', 'Decrease']);
  assert.deepEqual(entry('Liabilities (creditors'), ['Decrease', 'Increase']);
  assert.deepEqual(entry('Real account'), ['Debit what comes in', 'Credit what goes out']);
});

// ---------- multi-product break-even ----------

const BE = 'multi-product-break-even';

test('break-even: A 100/60, B 150/90, C 80/56 in a 3 : 2 : 5 mix has a 36% P/V ratio and breaks even at ₹16,66,667', () => {
  const o = out(BE);
  const get = (label) => o.rows.find((r) => r.label === label).value;
  close(get('Composite P/V ratio'), 36);
  close(get('Break-even sales'), 1666666.67);
  close(get('Break-even units (all products)'), 16666.67);
  close(get('Weighted average contribution per unit'), 36);
  close(get('Weighted average selling price per unit'), 100);
  assert.deepEqual(o.table.rows.map((r) => r[0]), ['A', 'B', 'C', 'Total']);
  assert.deepEqual(o.table.rows.map((r) => r[1]), [5000, 3333.33, 8333.33, 16666.67]);
  assert.deepEqual(o.table.rows.map((r) => r[3]), [200000, 200000, 200000, 600000]);
  assert.deepEqual(o.table.rows.map((r) => r[4]), [30, 30, 40, 100]);
  close(o.table.rows[3][2], 1666666.67);
});

test('break-even: target profit, margin of safety and the profit at actual sales', () => {
  const o = out(BE, { target: '120000', actual: '2500000' });
  const get = (label) => o.rows.find((r) => r.label === label).value;
  close(get('Sales for the target profit'), 2000000);
  close(get('Margin of safety'), 833333.33);
  close(get('Margin of safety ratio'), 33.33);
  close(get('Profit at the actual sales'), 300000);
  const below = out(BE, { actual: '1000000' });
  close(below.rows.find((r) => r.label === 'Margin of safety').value, -666666.67);
  close(below.rows.find((r) => r.label === 'Profit at the actual sales').value, -240000);
});

test('break-even: a mix given as sales-value shares is normalised', () => {
  const products = 'A, 100, 60, 50\nB, 150, 90, 50';
  for (const mix of [products, 'A, 100, 60, 1\nB, 150, 90, 1']) {
    const o = out(BE, { products: mix, mixBasis: 'value', fixed: '600000' });
    close(o.rows.find((r) => r.label === 'Composite P/V ratio').value, 40);
    close(o.rows.find((r) => r.label === 'Break-even sales').value, 1500000);
    assert.deepEqual(o.table.rows.map((r) => r[2]), [750000, 750000, 1500000]);
    assert.deepEqual(o.table.rows.slice(0, 2).map((r) => r[1]), [7500, 5000]);
  }
});

test('break-even: an alternative mix shifts the P/V ratio and the break-even point', () => {
  const o = out(BE, { alt: '5\n3\n2' });
  const get = (label) => o.rows.find((r) => r.label === label).value;
  close(get('Alternative mix: composite P/V ratio'), (428 / 1110) * 100, 0.01);
  close(get('Alternative mix: break-even sales'), (600000 * 1110) / 428);
  close(get('Change in break-even sales'), (600000 * 1110) / 428 - 1666666.67);
  fails(BE, { alt: '1\n2' }, /enter 3 numbers/);
  fails(BE, { alt: '1\n-2\n3' }, /cannot be negative/);
  fails(BE, { alt: '0\n0\n0' }, /Alternative mix: Give at least one product a mix above zero/);
});

test('break-even: impossible products and mixes are explained', () => {
  fails(BE, { products: 'A, 100, 60, 3' }, /at least 2 lines/);
  fails(BE, { products: 'A, 0, 0, 3\nB, 10, 5, 2' }, /A: the selling price must be above zero/);
  fails(BE, { products: 'A, 100, -5, 3\nB, 10, 5, 2' }, /cannot be negative/);
  fails(BE, { products: 'A, 100, 60, 0\nB, 10, 5, 0' }, /mix above zero/);
  fails(BE, { products: 'A, 100, 120, 1\nB, 50, 60, 1' }, /no break-even point/);
  assert.equal(multiBreakEven([{ name: 'A', price: 10, vc: 4, mix: 1 }, { name: 'B', price: 20, vc: 8, mix: 0 }], 'units', 600).beSales, 1000);
});

// ---------- relevant-cost decisions ----------

const RC = 'relevant-cost-decisions';

test('make or buy: making costs ₹9,00,000 against ₹9,50,000 to buy, and the indifference volume is 6,667 units', () => {
  const o = out(RC);
  const get = (label) => o.rows.find((r) => r.label === label).value;
  assert.equal(get('Decision'), 'Make in-house: saves ₹50,000');
  assert.equal(get('Relevant cost to make'), 900000);
  assert.equal(get('Relevant cost to buy'), 950000);
  close(get('Indifference volume (units)'), 6666.67);
  assert.equal(get('Highest price worth paying a supplier'), 90);
  assert.equal(get('Relevant cost per unit to make'), 90);
});

test('make or buy: contribution from freed capacity moves the decision and the indifference point', () => {
  const o = out(RC, { altUse: '120000' });
  const get = (label) => o.rows.find((r) => r.label === label).value;
  assert.equal(get('Decision'), 'Buy from the supplier: saves ₹70,000');
  close(get('Indifference volume (units)'), 220000 / 15);
  assert.equal(get('Highest price worth paying a supplier'), 102);
  const r = makeOrBuy({ qty: 10000, buyPrice: 102, makeVc: 80, avoidFixed: 100000, altUse: 120000 });
  assert.equal(r.make, r.buy);
  assert.equal(r.decision, 'either');
  const cheap = out(RC, { buyPrice: '70' });
  assert.match(cheap.rows.find((x) => x.label === 'Indifference volume').value, /^None/);
  assert.match(cheap.rows[0].value, /^Buy from the supplier/);
});

test('special order: the opportunity cost of displaced regular sales is a relevant cost', () => {
  const o = out(RC, { mode: 'order' });
  const get = (label) => o.rows.find((r) => r.label === label).value;
  assert.equal(get('Incremental revenue'), 150000);
  assert.equal(get('Relevant cost of the order'), 140000);
  assert.equal(get('Incremental profit'), 10000);
  assert.equal(get('Minimum acceptable price per unit'), 70);
  assert.equal(get('Regular units displaced'), 1000);
  assert.equal(get('Decision'), 'Accept: adds ₹10,000 to profit');
});

test('special order: indifferent at the minimum price, rejected below it, no displacement within spare capacity', () => {
  assert.match(val(RC, { mode: 'order', offerPrice: '70' }, 'Decision'), /^Indifferent/);
  assert.equal(val(RC, { mode: 'order', offerPrice: '60' }, 'Decision'), 'Reject: reduces profit by ₹20,000');
  const within = out(RC, { mode: 'order', orderQty: '800', offerPrice: '75' });
  assert.equal(within.rows.find((r) => r.label === 'Regular units displaced'), undefined);
  assert.equal(within.rows.find((r) => r.label === 'Incremental profit').value, 11000);
  close(within.rows.find((r) => r.label === 'Minimum acceptable price per unit').value, 61.25);
  assert.deepEqual(specialOrder({ orderQty: 10, offerPrice: 5, orderVc: 3, extraFixed: 0, spare: 20, lostContribution: 9 }), { revenue: 50, cost: 30, profit: 20, minPrice: 3, displaced: 0 });
});

test('shutdown: only avoidable fixed costs matter, so a segment that loses money after allocations can stay', () => {
  const o = out(RC, { mode: 'close' });
  const get = (label) => o.rows.find((r) => r.label === label).value;
  assert.equal(get('Decision'), 'Keep the segment: it adds ₹1,00,000 to company profit');
  assert.equal(get('Segment contribution'), 300000);
  assert.equal(get('Benefit of keeping the segment'), 100000);
  assert.equal(get('Segment profit after all fixed costs'), -50000);
  assert.equal(get('Shut-down sales level'), 600000);
  assert.equal(get('Change in company profit if closed'), -100000);
});

test('shutdown: close when the contribution does not cover the avoidable fixed costs', () => {
  const o = out(RC, { mode: 'close', segVc: '800000', avoidFixedSeg: '150000' });
  assert.equal(o.rows[0].value, 'Shut down: closing it improves company profit by ₹50,000');
  assert.equal(o.rows.find((r) => r.label === 'Change in company profit if closed').value, 50000);
  assert.equal(o.rows.find((r) => r.label === 'Shut-down sales level').value, 1350000);
  assert.match(val(RC, { mode: 'close', segVc: '900000' }, 'Shut-down sales level'), /^None/);
  assert.equal(shutdown({ segSales: 100, segVc: 60, avoidFixedSeg: 40, unavoidFixedSeg: 0 }).benefit, 0);
});

// ---------- cash budget ----------

const CB = 'cash-budget';
const cashRows = (v = {}) => Object.fromEntries(out(CB, v).table.rows.map((r) => [r[0], r]));

test('cash budget: hand-checked collections, payments, borrowing and interest for the default plan', () => {
  const rows = cashRows();
  // Jan collections = 20% × 2,00,000 + 80% × (40% × 2,00,000 + 40% × 1,80,000 + 15% × 1,60,000)
  assert.deepEqual(rows.Jan.slice(1, 5), [50000, 180800, 0, 180800]);
  assert.deepEqual(rows.Jan.slice(5, 11), [110000, 20000, 15000, 0, 145000, 0]);
  assert.deepEqual(rows.Jan.slice(11), [85800, 0, 85800, 0]);
  assert.deepEqual(rows.Feb.slice(1, 5), [85800, 210400, 0, 210400]);
  assert.deepEqual(rows.Feb.slice(5), [120000, 22000, 16000, 260000, 418000, 0, -121800, 150000, 28200, 150000]);
  assert.deepEqual(rows.Mar.slice(9), [191000, 1500, 82100, -60000, 22100, 90000]);
  assert.deepEqual(rows.Apr.slice(9), [214000, 900, 92000, -70000, 22000, 20000]);
  assert.deepEqual(rows.May.slice(9), [237000, 200, 157600, -20000, 137600, 0]);
  assert.deepEqual(rows.Jun.slice(11), [185000, 0, 185000, 0]);
  const o = out(CB);
  const get = (label) => o.rows.find((r) => r.label === label);
  assert.equal(get('Peak borrowing').value, 150000);
  assert.match(get('Peak borrowing').hint, /Feb/);
  assert.equal(get('Closing cash').value, 185000);
  assert.equal(get('Loan outstanding at the end').value, 0);
  assert.equal(get('Interest paid').value, 2600);
  assert.equal(get('Months with a deficit before financing').value, 1);
  assert.equal(get('Total receipts').value, 1629600);
});

test('cash budget: a lag on overheads uses the previous month, and the month before the first can be given', () => {
  const lagged = cashRows({ ohLag: 'next', prevOh: '12000' });
  assert.equal(lagged.Jan[7], 12000);
  assert.equal(lagged.Feb[7], 15000);
  assert.equal(cashRows({ ohLag: 'next' }).Jan[7], 15000);
  assert.equal(cashRows({ ohLag: 'next', prevOh: '0' }).Jan[7], 0);
});

test('cash budget: with plenty of cash nothing is borrowed', () => {
  const o = out(CB, { opening: '5000000' });
  assert.equal(o.rows[0].value, 0);
  assert.equal(o.rows[0].hint, 'No borrowing is needed');
  assert.equal(o.rows.find((r) => r.label === 'Interest paid').value, 0);
});

test('cash budget: borrowing keeps the closing cash at or above the minimum and the loan is repaid when cash allows', () => {
  const months = [{ label: 'A', sales: 0, purchases: 0, wages: 100, overheads: 0, otherIn: 0, otherOut: 0 }, { label: 'B', sales: 1000, purchases: 0, wages: 0, overheads: 0, otherIn: 0, otherOut: 0 }];
  const rows = cashBudget({ opening: 0, minCash: 50, months, cashShare: 1, collect: [0, 0, 0], pay: [1, 0, 0], overheadLag: false, prev: { sales: [0, 0], purchases: [0, 0], overheads: 0 }, rate: 12, step: 100 });
  assert.deepEqual(rows.map((r) => [r.before, r.change, r.cash, r.loan, r.interest]), [[-100, 200, 100, 200, 0], [1098, -200, 898, 0, 2]]);
  assert.ok(rows.every((r) => r.cash >= 50 && r.loan >= 0));
});

test('cash budget: inconsistent percentages and malformed months are rejected', () => {
  fails(CB, { c0: '60', c1: '40', c2: '15' }, /add to more than 100%/);
  fails(CB, { p0: '50', p1: '40' }, /must add to 100%/);
  fails(CB, { months: 'Jan, 100, 50' }, /Month 1: expected a name and 4–6 numbers/);
  fails(CB, { months: 'Jan, 100, -50, 10, 10' }, /Jan: amounts cannot be negative/);
  fails(CB, { months: Array.from({ length: 13 }, (_, i) => `M${i}, 100, 50, 10, 10`).join('\n') }, /at most 12 lines/);
  fails(CB, { months: '' }, /required/);
});

// ---------- multi-asset portfolio ----------

const PF = 'multi-asset-portfolio';
const COV = covariance([[1, 0.2, 0.1], [0.2, 1, 0.3], [0.1, 0.3, 1]], [18, 6, 14]);
const MU = [12, 7, 8];
const matVec = (m, w) => m.map((row) => row.reduce((a, c, j) => a + c * w[j], 0));

test('portfolio: 50/30/20 in equity, bonds and gold returns 9.7% with a risk of 10.33%', () => {
  const o = out(PF);
  const get = (label) => o.rows.find((r) => r.label === label).value;
  close(get('Your portfolio: expected return'), 9.7, 1e-9);
  close(get('Your portfolio: risk (standard deviation)'), Math.sqrt(106.624), 0.005);
  close(get('Variance (%²)'), 106.624, 1e-3);
  close(get('Sharpe ratio'), (9.7 - 6.5) / Math.sqrt(106.624), 1e-3);
  close(get('Diversification ratio'), (0.5 * 18 + 0.3 * 6 + 0.2 * 14) / Math.sqrt(106.624), 1e-3);
  assert.deepEqual(o.table.rows.map((r) => r[0]), ['Equity', 'Bonds', 'Gold', 'Portfolio']);
  const shares = o.table.rows.slice(0, 3).map((r) => r[6]);
  close(shares.reduce((a, b) => a + b, 0), 100, 0.02);
  close(o.table.rows[0][5], (0.5 * 324 + 0.3 * 0.2 * 108 + 0.2 * 0.1 * 252) / Math.sqrt(106.624), 1e-3);
  assert.deepEqual(o.table.rows[0].slice(1, 5), [50, 12, 6, 18]);
});

test('portfolio lib: the minimum-variance and tangency weights satisfy their first-order conditions', () => {
  const { minVar, tangency } = optimalWeights(COV, MU, 6.5);
  close(minVar.reduce((a, b) => a + b, 0), 1, 1e-12);
  const g = matVec(COV, minVar);
  g.forEach((x) => close(x, g[0], 1e-9));
  close(tangency.reduce((a, b) => a + b, 0), 1, 1e-12);
  const t = matVec(COV, tangency).map((x, i) => x / (MU[i] - 6.5));
  t.forEach((x) => close(x, t[0], 1e-9));
  const sharpe = (w) => { const s = portfolioStats(w, MU, COV); return (s.ret - 6.5) / s.sd; };
  for (const w of [[0.5, 0.3, 0.2], minVar, [1 / 3, 1 / 3, 1 / 3], [0.6, 0.1, 0.3]]) assert.ok(sharpe(tangency) >= sharpe(w) - 1e-12);
  const varOf = (w) => portfolioStats(w, MU, COV).variance;
  for (const w of [[0.5, 0.3, 0.2], tangency, [0.1, 0.8, 0.1], [0, 1, 0]]) assert.ok(varOf(minVar) <= varOf(w) + 1e-12);
});

test('portfolio lib: two assets agree with the textbook closed forms', () => {
  const cov = covariance([[1, 0.3], [0.3, 1]], [20, 10]);
  const { minVar, tangency } = optimalWeights(cov, [10, 6], 2);
  close(minVar[0], 40 / 380, 1e-12);
  close(portfolioStats(minVar, [10, 6], cov).variance, 36400 / 380, 1e-9);
  close(tangency[0], 1 / 3, 1e-12);
  assert.equal(optimalWeights(cov, [10, 6], 12).tangency, null);
  assert.equal(optimalWeights(cov, [10, 6], null).tangency, null);
});

test('portfolio: the minimum-variance and tangency modes report weights, risk and Sharpe ratio', () => {
  const mv = out(PF, { find: 'minvar' });
  const { minVar } = optimalWeights(COV, MU, 6.5);
  close(mv.table.rows[0][1], minVar[0] * 100, 1e-3);
  assert.match(mv.rows[0].label, /^Minimum-variance portfolio: expected return/);
  const tg = out(PF, { find: 'tangency' });
  assert.match(tg.rows[0].label, /^Tangency portfolio: expected return/);
  close(tg.rows.find((r) => r.label === 'Sharpe ratio').value, 0.3151, 2e-4);
  assert.ok(tg.rows.some((r) => /^Minimum-variance portfolio/.test(r.label)));
});

test('portfolio: a solution that needs short selling says so', () => {
  const o = out(PF, { assets: 'A, 10, 20, 60\nB, 8, 10, 40', corr: '1, 0.9\n0.9, 1', find: 'minvar' });
  assert.ok(o.rows.some((r) => r.label === 'Short sales needed' && /A/.test(r.value)));
  assert.ok(o.table.rows[0][1] < 0);
  assert.equal(o.rows.find((r) => r.label === 'Diversification ratio'), undefined);
});

test('portfolio: weights are optional unless you analyse your own mix', () => {
  const o = out(PF, { assets: 'A, 12, 18\nB, 7, 6\nC, 8, 14', corr: '1, 0.2, 0.1\n0.2, 1, 0.3\n0.1, 0.3, 1', find: 'minvar' });
  assert.equal(o.table.rows.length, 4);
  fails(PF, { assets: 'A, 12, 18\nB, 7, 6\nC, 8, 14' }, /Enter a weight/);
  fails(PF, { assets: 'A, 12, 18, 50, 3\nB, 7, 6, 50' }, /expected a name and 2–3 numbers/);
});

test('portfolio: inconsistent weights, correlations or risk-free rate are explained', () => {
  fails(PF, { assets: 'A, 12, 18, 50\nB, 7, 6, 30\nC, 8, 14, 10' }, /weights must add to 100%/);
  fails(PF, { assets: 'A, 12, 0, 50\nB, 7, 6, 50\nC, 8, 14, 0' }, /standard deviation must be above 0/);
  fails(PF, { corr: '1, 0.2\n0.2, 1' }, /needs 3 rows/);
  fails(PF, { corr: '1, 0.2, 0.1\n0.3, 1, 0.3\n0.1, 0.3, 1' }, /must be symmetric/);
  fails(PF, { corr: '2, 0.2, 0.1\n0.2, 1, 0.3\n0.1, 0.3, 1' }, /with itself.*must be 1/);
  fails(PF, { corr: '1, 1.5, 0.1\n1.5, 1, 0.3\n0.1, 0.3, 1' }, /between −1 and 1/);
  fails(PF, { corr: '1, 0.9, -0.9\n0.9, 1, 0.9\n-0.9, 0.9, 1' }, /not positive definite/);
  fails(PF, { find: 'tangency', rf: '' }, /Enter the risk-free rate/);
  fails(PF, { find: 'tangency', rf: '50' }, /risk-free rate must be below the return of the minimum-variance portfolio/);
  fails(PF, { assets: 'A, 12, 18, 100' }, /at least 2 lines/);
  fails(PF, { assets: Array.from({ length: 7 }, (_, i) => `A${i}, 10, 10, 10`).join('\n') }, /at most 6 lines/);
});

test('portfolio lib: Cholesky factorisation, solving and correlation parsing', () => {
  const l = cholesky([[4, 2], [2, 3]]);
  close(l[0][0], 2, 1e-12);
  close(l[1][0], 1, 1e-12);
  close(l[1][1], Math.sqrt(2), 1e-12);
  assert.equal(cholesky([[1, 2], [2, 1]]), null);
  const x = solveSpd(l, [10, 11]);
  close(4 * x[0] + 2 * x[1], 10, 1e-12);
  close(2 * x[0] + 3 * x[1], 11, 1e-12);
  assert.deepEqual(parseCorrelation('1 0.5\n0.5 1', 2), [[1, 0.5], [0.5, 1]]);
  libFails(() => parseCorrelation('1, a\n0.5, 1', 2), /"a" is not a number/);
});
