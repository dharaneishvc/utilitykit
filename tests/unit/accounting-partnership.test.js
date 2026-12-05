import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/accounting-partnership.js';
import { run } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { admit, parsePartners, settleExit } from '../../site/src/lib/accounting-partnership.js';
import { byName, cellNumber, parseLines } from '../../site/src/lib/accounting-lines.js';
import { npoAccount, parseItems } from '../../site/src/lib/accounting-npo.js';
import { addDays, addMonths, billTerms, wholeMonths } from '../../site/src/lib/accounting-bills.js';
import { isoDate, parseDate } from '../../site/src/core/kit.js';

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
const close = (a, b, tol = 0.005) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

const GROUPS = {
  'partner-admission-calculator': 'Partnership accounts',
  'partner-retirement-death-settlement': 'Partnership accounts',
  'partnership-dissolution-realisation': 'Partnership accounts',
  'npo-income-expenditure': 'Not-for-profit accounts',
  'incomplete-records-calculator': 'Financial accounting',
  'bills-of-exchange-calculator': 'Financial accounting',
  'final-accounts-from-trial-balance': 'Financial accounting',
};

test('every pack tool has its agreed topic, a crisp description and tidy keywords', () => {
  assert.deepEqual(tools.map((t) => t.id).sort(), Object.keys(GROUPS).sort());
  for (const t of tools) {
    assert.equal(t.group, GROUPS[t.id], t.id);
    assert.ok(CATEGORY_BY_ID.accounting.topics.includes(t.group), `${t.id}: unknown topic ${t.group}`);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.ok(t.note && t.formula, `${t.id}: note and formula needed`);
  }
});

// ---------- line parsing ----------

test('lines: blank lines and # comments are skipped, and commas, semicolons, tabs or bars separate the cells', () => {
  const cells = parseLines('# heading\n\nA, 1, 2\nB; 3; 4\nC\t5\t6\nD | 7 | 8\n', { noun: 'row', shape: 'name, x, y', cols: 3, max: 10 });
  assert.deepEqual(cells, [['A', '1', '2'], ['B', '3', '4'], ['C', '5', '6'], ['D', '7', '8']]);
  assert.throws(() => parseLines('A, 3,00,000, 3', { noun: 'partner', shape: 'name, capital, ratio part', cols: 3 }), /without digit-grouping commas/);
  assert.throws(() => parseLines('', { noun: 'partner', shape: 'x', cols: 3, min: 2 }), /at least 2 partners/);
  assert.equal(cellNumber('₹5k', 'x'), 5000);
  assert.equal(cellNumber('12*3', 'x'), 36);
  assert.throws(() => cellNumber('1e13', 'x'), /not a usable number/);
  assert.equal(byName([{ name: 'Asha' }, { name: 'Bala' }], ' bala '), 1);
});

test('lines: partner ratio parts may be fractions or percentages, and a blank name gets a default', () => {
  const p = parsePartners('A, 100, 1/2\n, 200, 50%\nC, 300, 0.25', ['capital', 'ratio']);
  assert.deepEqual(p.map((x) => x.name), ['A', 'Partner 2', 'C']);
  assert.deepEqual(p.map((x) => x.ratio), [[1, 2], [1, 2], [1, 4]]);
  assert.throws(() => parsePartners('A, 1, 1\nB, 2, 1\nC, 3, 1\nD, 4, 1\nE, 5, 1\nF, 6, 1\nG, 7, 1', ['capital', 'ratio']), /at most 6 partners/);
});

// ---------- admission of a partner ----------

const admission = (over = {}) => admit({
  partners: parsePartners('A, 300000, 3\nB, 200000, 2', ['capital', 'ratio']), newShare: '1/5', sacrifice: '3:2', premium: 30000, firmGoodwill: null,
  bookGoodwill: 0, newCapital: 100000, reserves: 0, revaluation: 0, hidden: false, adjust: true, ...over,
});
const fr = (fs) => fs.map(([n, d]) => (d === 1 ? `${n}` : `${n}/${d}`));
const fstrAll = (fs) => fr(fs).join(',');

test('admission: A and B (3:2) admit C for 1/5 with a premium of 30,000 and capital of 1,00,000', () => {
  const r = admission();
  assert.deepEqual(fr(r.newShares), ['12/25', '8/25', '1/5']);
  assert.deepEqual(fr(r.sacrifice), ['3/25', '2/25']);
  close(r.goodwill, 150000);
  close(r.share, 30000);
  assert.deepEqual(r.credit.map((x) => Math.round(x)), [18000, 12000]);
  assert.deepEqual(r.after.map((x) => Math.round(x)), [318000, 212000]);
  close(r.firmCapital, 500000);
  assert.deepEqual(r.required.map((x) => Math.round(x)), [240000, 160000]);
  assert.deepEqual(r.diff.map((x) => Math.round(x)), [-78000, -52000]);
});

test('admission: the sacrifice may differ from the old ratio, and blank means the old ratio', () => {
  const r = admission({ sacrifice: '2:1', premium: 0, adjust: false });
  assert.deepEqual(fr(r.newShares), ['7/15', '1/3', '1/5']);
  assert.deepEqual(fr(r.sacrifice), ['2/15', '1/15']);
  assert.deepEqual(fr(admission({ sacrifice: '' }).sacrifice), ['3/25', '2/25']);
});

test('admission: hidden goodwill from the new partner\'s capital (X 60,000, Y 40,000, Z brings 40,000 for 1/4)', () => {
  const r = admission({
    partners: parsePartners('X, 60000, 3\nY, 40000, 2', ['capital', 'ratio']), newShare: '1/4', sacrifice: '', premium: 0, newCapital: 40000, hidden: true, adjust: false,
  });
  close(r.goodwill, 20000);
  close(r.share, 5000);
  close(r.shortfall, 5000);
  assert.deepEqual(r.credit.map((x) => Math.round(x)), [3000, 2000]);
  assert.deepEqual(r.after.map((x) => Math.round(x)), [63000, 42000]);
  // the same answer as raising goodwill in the old ratio and writing it off in the new ratio
  const viaAccount = [60000 + 20000 * 0.6 - 20000 * (9 / 20), 40000 + 20000 * 0.4 - 20000 * (6 / 20)];
  close(r.after[0], viaAccount[0]);
  close(r.after[1], viaAccount[1]);
});

test('admission: no hidden goodwill when the new partner brings less than his proportionate capital', () => {
  const r = admission({ premium: 0, hidden: true, adjust: false });
  assert.equal(r.goodwill, 0);
});

test('admission: book goodwill, reserves and revaluation go to the old partners in the old ratio', () => {
  const r = admission({ bookGoodwill: 20000, reserves: 50000, revaluation: -10000, adjust: false });
  assert.deepEqual(r.before.map((x) => Math.round(x)), [312000, 208000]);
  assert.deepEqual(r.after.map((x) => Math.round(x)), [330000, 220000]);
  close(r.hiddenGoodwill, 130000);
});

test('admission: a premium that is only part of his share leaves the rest to his current account', () => {
  const r = admission({ firmGoodwill: 150000, premium: 20000, adjust: false });
  close(r.share, 30000);
  close(r.shortfall, 10000);
  assert.ok(r.journal.some(([side, account, amount]) => side === 'Dr' && account === "New partner's current A/c" && amount === 10000));
  assert.throws(() => admission({ firmGoodwill: 100000, premium: 30000 }), /more than the new partner's share/);
});

test('admission: every journal balances and the required capitals add up to the new firm capital', () => {
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  for (const over of [{}, { premium: 0, firmGoodwill: 90000 }, { bookGoodwill: 15000, reserves: -8000, revaluation: 12000, newCapital: 250000 }, { hidden: true, premium: 0, newCapital: 400000 }]) {
    const r = admission(over);
    const side = (s) => sum(r.journal.filter(([x]) => x === s).map(([, , amount]) => amount));
    close(side('Dr'), side('Cr'), 0.02);
    close(sum(r.required), r.firmCapital - (over.newCapital ?? 100000));
  }
});

test('admission: the new share may be a decimal or a percentage, and accumulated losses are debited to the old partners', () => {
  assert.deepEqual(fr(admission({ newShare: '20%' }).newShares), fr(admission({ newShare: '0.2' }).newShares));
  const r = admission({ reserves: -10000, premium: 0, adjust: false });
  assert.deepEqual(r.before.map((x) => Math.round(x)), [294000, 196000]);
  assert.ok(r.journal.some(([s, account, x]) => s === 'Cr' && account === 'Accumulated losses A/c' && x === 10000));
});

test('admission: tool rows for the default case', () => {
  const id = 'partner-admission-calculator';
  assert.equal(val(id, {}, 'New profit-sharing ratio'), '12 : 8 : 5');
  assert.equal(val(id, {}, 'Sacrificing ratio'), '3 : 2');
  assert.equal(val(id, {}, 'A: new share'), '12/25');
  assert.equal(val(id, {}, 'Goodwill of the whole firm'), 150000);
  assert.equal(val(id, {}, 'A: goodwill credited'), 18000);
  assert.equal(val(id, {}, 'Capital of the new firm'), 500000);
  assert.equal(val(id, {}, 'A: cash to withdraw'), 78000);
  assert.equal(val(id, {}, 'B: cash to withdraw'), 52000);
  const t = out(id, {}).table;
  assert.deepEqual(t.head, ['Dr / Cr', 'Account', 'Amount (₹)']);
  assert.deepEqual(t.rows[0], ['Dr', 'Bank A/c', 130000]);
});

test('admission: a partner may need to bring cash in, and the adjustment can be switched off', () => {
  const id = 'partner-admission-calculator';
  assert.equal(val(id, { premium: '0', newCapital: '150000' }, 'A: cash to bring in'), 60000);
  assert.equal(val(id, { premium: '0', newCapital: '150000' }, 'B: cash to bring in'), 40000);
  const off = out(id, { adjust: '' });
  assert.ok(!off.rows.some((r) => /cash to|Capital of the new firm/.test(r.label)));
  assert.equal(val(id, { sacrifice: '', premium: '0' }, 'Goodwill of the whole firm'), 0);
});

test('admission: invalid input gives a helpful message', () => {
  const id = 'partner-admission-calculator';
  fails(id, { newShare: '3/2' }, /between 0 and 1/);
  fails(id, { newShare: 'abc' }, /fraction/);
  fails(id, { sacrifice: '1:1:1' }, /needs 2 parts/);
  fails(id, { sacrifice: '1:0' , newShare: '2/3' }, /more than their whole share/);
  fails(id, { partners: 'A, 100000, 1' }, /at least 2 partners/);
  fails(id, { partners: 'A, 1000, 1\nA, 2000, 1' }, /different name/);
  fails(id, { partners: 'A, 1000\nB, 2000, 1' }, /expected "name, capital, ratio part"/);
  fails(id, { partners: 'A, 1000, 0\nB, 2000, 0' }, /cannot all be zero/);
  fails(id, { hidden: '1', newCapital: '0' }, /new partner's capital/);
  fails(id, { adjust: '1', newCapital: '0' }, /capital above zero/);
});

// ---------- retirement or death of a partner ----------

const exit = (over = {}) => settleExit({
  partners: parsePartners('A, 200000, 20000, 3, 0\nB, 150000, 10000, 2, 0\nC, 100000, 5000, 1, 8000', ['capital', 'current', 'ratio', 'drawings']),
  leaving: 'C', event: 'death', gain: '', gainIs: 'gain', firmGoodwill: 90000, bookGoodwill: 0, reserves: 24000, revaluation: 6000,
  profitBasis: 'time', lastProfit: 120000, months: 3, salesSoFar: null, salesLastYear: null, interestRate: 6, jlp: 0, ...over,
});
const lineOf = (r, label) => r.account.find(([l]) => l.startsWith(label))[1];

test('retirement or death: C (1/6) dies after 3 months, as in the default example', () => {
  const r = exit();
  assert.equal(fstrAll(r.newShares), '3/5,2/5');
  assert.equal(fstrAll(r.gains), '1/10,1/15');
  assert.equal(lineOf(r, 'Capital'), 100000);
  assert.equal(lineOf(r, "Share of the firm's goodwill"), 15000);
  assert.equal(lineOf(r, 'Share of reserves'), 4000);
  assert.equal(lineOf(r, 'Share of revaluation'), 1000);
  assert.equal(lineOf(r, 'Share of profit'), 5000);
  assert.equal(lineOf(r, 'Interest on capital'), 1500);
  assert.equal(r.due, 123500);
  assert.deepEqual(r.burden.map((x) => Math.round(x)), [9000, 6000]);
  close(r.burden[0] + r.burden[1], r.goodwillShare);
});

test('retirement: the new ratio may be given instead of the gain (5:3:2, C retires, A and B share 3:2)', () => {
  const r = exit({
    partners: parsePartners('A, 0, 0, 5, 0\nB, 0, 0, 3, 0\nC, 100000, 0, 2, 0', ['capital', 'current', 'ratio', 'drawings']),
    event: 'retirement', gain: '3:2', gainIs: 'new', firmGoodwill: 100000, profitBasis: 'none', interestRate: 0, reserves: 0, revaluation: 0,
  });
  assert.equal(fstrAll(r.gains), '1/10,1/10');
  assert.equal(fstrAll(r.newShares), '3/5,2/5');
  assert.deepEqual(r.burden, [10000, 10000]);
  assert.equal(r.due, 120000);
});

test('retirement: the gain can be given in a ratio other than the old one', () => {
  const r = exit({ gain: '1:1' });
  assert.equal(fstrAll(r.gains), '1/12,1/12');
  assert.equal(fstrAll(r.newShares), '7/12,5/12');
});

test('death: sales basis, joint life policy and book goodwill', () => {
  const r = exit({ profitBasis: 'sales', lastProfit: 240000, salesSoFar: 300000, salesLastYear: 1200000, jlp: 60000, bookGoodwill: 30000, firmGoodwill: 90000, interestRate: 0 });
  assert.equal(lineOf(r, 'Share of profit'), 10000);
  assert.equal(lineOf(r, 'Share of joint life policy'), 10000);
  assert.equal(lineOf(r, 'Book goodwill written off'), -5000);
  assert.equal(r.due, 100000 + 5000 + 15000 - 5000 + 4000 + 1000 + 10000 + 10000 - 8000);
});

test('death: the survivor of a two-partner firm takes the whole share', () => {
  const r = exit({ partners: parsePartners('A, 100000, 0, 1, 0\nB, 50000, 0, 1, 0', ['capital', 'current', 'ratio', 'drawings']), leaving: 'B' });
  assert.equal(fstrAll(r.newShares), '1');
  assert.equal(fstrAll(r.gains), '1/2');
  assert.deepEqual(r.burden, [45000]);
  assert.equal(r.due, 50000 + 45000 + 12000 + 3000 + 15000 + 750);
});

test('retirement tool: rows, table and the amount due', () => {
  const id = 'partner-retirement-death-settlement';
  assert.equal(val(id, {}, 'Amount due to C'), 123500);
  assert.equal(val(id, {}, 'New profit-sharing ratio'), '3 : 2');
  assert.equal(val(id, {}, 'Gaining ratio'), '3 : 2');
  assert.equal(val(id, {}, "Leaving partner's share"), '1/6');
  assert.equal(val(id, {}, 'A: bears goodwill'), 9000);
  const t = out(id, {}).table;
  assert.deepEqual(t.rows.at(-1), ['Amount due to C', 123500]);
  assert.deepEqual(t.rows.find(([l]) => l === 'Less: drawings'), ['Less: drawings', -8000]);
  assert.ok(!t.rows.some(([l]) => /joint life|written off/.test(l)), 'zero lines are left out');
  assert.equal(val(id, { leaving: 'a', event: 'retirement', profitBasis: 'none', interestRate: '0' }, 'Amount due to A'), 200000 + 20000 + 45000 + 12000 + 3000);
  assert.equal(val(id, { partners: 'A, 1000, 0, 1, 5000\nB, 1000, 0, 1, 0', leaving: 'A', firmGoodwill: '0', reserves: '0', revaluation: '0', profitBasis: 'none', interestRate: '0' }, 'Amount due to A'), -4000);
});

test('retirement: invalid input gives a helpful message', () => {
  const id = 'partner-retirement-death-settlement';
  fails(id, { leaving: 'Z' }, /"Z" is not one of the partners \(A, B, C\)/);
  fails(id, { event: 'retirement', jlp: '5000' }, /pays out on death/);
  fails(id, { profitBasis: 'sales' }, /sales basis needs/);
  fails(id, { profitBasis: 'sales', salesSoFar: '1000', salesLastYear: '0' }, /sales basis needs/);
  fails(id, { gain: '1:1:1' }, /Gaining ratio needs 2 parts/);
  fails(id, { gain: '1', gainIs: 'new' }, /New ratio needs 2 parts/);
  fails(id, { partners: 'A, 1, 1, 1, 1\nB, 1, 1, 0, 1', leaving: 'A' }, /take over/);
  fails(id, { partners: 'A, 1, 1, 1\nB, 1, 1, 1', leaving: 'A' }, /expected "name, capital, current account, ratio part, drawings"/);
});

// ---------- dissolution of a firm ----------

const DISSOLUTION = 'partnership-dissolution-realisation';
const settleOf = (v, name) => {
  const row = out(DISSOLUTION, v).rows.find((x) => x.label.startsWith(`${name}: cash`));
  assert.ok(row, `no settlement row for ${name}`);
  return row.label.endsWith('paid') ? row.value : -row.value;
};
const total = (v) => ['Profit on realisation', 'Loss on realisation'].map((l) => out(DISSOLUTION, v).rows.find((x) => x.label === l)).find(Boolean);

test('dissolution: the default firm closes with a profit of 3,000 on realisation', () => {
  const rows = out(DISSOLUTION, {}).rows;
  const get = (label) => rows.find((x) => x.label === label).value;
  assert.equal(get('Profit on realisation'), 3000);
  assert.equal(get('Realisation account: debit side'), 363000);
  assert.equal(get('Realisation account: credit side'), 366000);
  assert.equal(get('A: share of profit'), 1800);
  assert.equal(get('B: share of profit'), 1200);
  assert.equal(get('A: cash paid'), 111800);
  assert.equal(get('B: cash paid'), 91200);
  assert.equal(get('Cash available for the partners'), 203000);
  assert.equal(get('Cash left after settling the partners'), 0);
  const t = out(DISSOLUTION, {}).table;
  assert.deepEqual(t.rows.find(([l]) => l === 'Building'), ['Building', 'Asset', 120000, 150000, 30000]);
  assert.deepEqual(t.rows.find(([l]) => l === 'Creditors'), ['Creditors', 'Liability', 70000, 68000, 2000]);
  assert.deepEqual(t.rows.at(-1), ['Profit (loss) on realisation', '', '', '', 3000]);
  // the gains and losses of every row add up to the profit
  assert.equal(t.rows.slice(0, -1).reduce((a, r) => a + r[4], 0), 3000);
});

test('dissolution: an asset taken over by a partner and expenses paid by a partner', () => {
  const v = { takeOver: 'furniture, 35000, A', expensesBy: 'B' };
  assert.equal(total(v).value, 8000);
  assert.equal(settleOf(v, 'A'), 79800);
  assert.equal(settleOf(v, 'B'), 98200);
  assert.equal(out(DISSOLUTION, v).rows.find((x) => x.label === 'Cash available for the partners').value, 178000);
  assert.ok(out(DISSOLUTION, v).table.rows.some(([l]) => l === 'Furniture (taken over by A)'));
});

test('dissolution: a partner\'s loan is repaid with his capital, and reserves are shared in the ratio', () => {
  assert.equal(settleOf({ partners: 'A, 90000, 0, 20000, 3\nB, 90000, 0, 0, 2' }, 'A'), 111800);
  const v = { partners: 'A, 105000, 0, 0, 3\nB, 85000, 0, 0, 2', reserves: '10000' };
  assert.equal(settleOf(v, 'A'), 112800);
  assert.equal(settleOf(v, 'B'), 90200);
});

test('dissolution: a loss can leave a partner who must bring in cash', () => {
  const v = { partners: 'A, 10000, 0, 0, 3\nB, 50000, 0, 0, 2', assets: 'Stock, 60000, 10000', liabilities: '', cash: '0', expenses: '0' };
  assert.equal(total(v).label, 'Loss on realisation');
  assert.equal(total(v).value, 50000);
  assert.equal(settleOf(v, 'A'), -20000);
  assert.equal(settleOf(v, 'B'), 30000);
  assert.equal(out(DISSOLUTION, v).rows.find((x) => x.label === 'A: cash to bring in').value, 20000);
});

test('dissolution: unrecorded assets and liabilities, and no assets at all', () => {
  const v = { assets: 'Stock, 50000, 42000\nDebtors, 60000, 54000\nFurniture, 40000, 30000\nBuilding, 120000, 150000\nGoodwill, 0, 9000', liabilities: 'Creditors, 70000, 68000\nBills payable, 20000, 20000\nUnrecorded claim, 0, 1000' };
  assert.equal(total(v).value, 3000 + 9000 - 1000);
  assert.equal(total({ partners: 'A, 10000, 0, 0, 1\nB, 10000, 0, 0, 1', assets: '', liabilities: '', cash: '20000', expenses: '0' }).value, 0);
});

test('dissolution: invalid input gives a helpful message', () => {
  fails(DISSOLUTION, { cash: '25000' }, /does not balance: assets and cash exceed capital, loans, reserves and liabilities by ₹5000/);
  fails(DISSOLUTION, { cash: '15000' }, /capital, loans, reserves and liabilities exceed assets and cash by ₹5000/);
  fails(DISSOLUTION, { expensesBy: 'Z' }, /"Z": enter "firm" or the name of a partner/);
  fails(DISSOLUTION, { takeOver: 'Land, 1000, A' }, /"Land" is not in the assets list/);
  fails(DISSOLUTION, { takeOver: 'Stock, 1000, Z' }, /"Z" is not one of the partners/);
  fails(DISSOLUTION, { takeOver: 'Stock, 1000, A\nStock, 2000, B' }, /taken over twice/);
  fails(DISSOLUTION, { takeOver: 'Stock, 1000' }, /Take-over 1: expected "asset name, value, partner"/);
  fails(DISSOLUTION, { assets: 'Stock, -5, 3' }, /Asset 1: amounts cannot be negative/);
  fails(DISSOLUTION, { liabilities: 'Creditors, 70000' }, /Liability 1: expected "name, book value, amount paid"/);
  fails(DISSOLUTION, { assets: 'Stock, 1, 1\n'.repeat(21) }, /at most 20 assets/);
  fails(DISSOLUTION, { partners: 'A, 1, 0, 0' }, /at least 2 partners/);
});

// ---------- not-for-profit accounts ----------

test('npo: the default receipts and payments give the textbook income and expenditure account', () => {
  const id = 'npo-income-expenditure';
  assert.equal(val(id, {}, 'Surplus (income over expenditure)'), 11000);
  assert.equal(val(id, {}, 'Total income'), 63000);
  assert.equal(val(id, {}, 'Total expenditure'), 52000);
  assert.equal(val(id, {}, 'Opening capital fund'), 350000);
  assert.equal(val(id, {}, 'Closing capital fund'), 364000);
  const t = out(id, {}).table;
  assert.deepEqual(t.rows[0], ['Subscriptions', 'Income', 52000, 2000, 54000]);
  assert.deepEqual(t.rows.find((x) => x[0] === 'Rent'), ['Rent', 'Expenditure', 12000, -1000, 11000]);
  assert.deepEqual(t.rows.find((x) => x[0] === 'Sports material'), ['Sports material', 'Stock consumed', 12000, -2000, 10000]);
  assert.deepEqual(t.rows.find((x) => x[0] === 'Furniture purchased'), ['Furniture purchased', 'Capital payment', 15000, '—', '—']);
});

test('npo: subscriptions with outstanding and advance balances', () => {
  // Received 5,20,000; last year 25,000 outstanding and 10,000 paid in advance; this year 35,000 outstanding and 12,000 in advance.
  const r = npoAccount({ items: parseItems('Subscriptions, I, 520000, 15000, 23000'), assets: null, liabilities: null, capitalise: false });
  assert.equal(r.income, 520000 - 15000 + 23000);
  assert.equal(r.openingFund, null);
});

test('npo: a deficit, accruals and prepayments, and a non-cash expense', () => {
  const id = 'npo-income-expenditure';
  const items = 'Subscriptions, I, 10000\nSalaries, E, 30000, 5000, 2000\nDepreciation, E, 4000\nLegacy, K, 50000';
  assert.equal(val(id, { items }, 'Deficit (expenditure over income)'), 21000);
  assert.equal(val(id, { items }, 'Total expenditure'), 31000);
  assert.equal(val(id, { items }, 'Capital receipts (not in the account)'), 50000);
});

test('npo: the closing capital fund follows the capitalise switch', () => {
  const id = 'npo-income-expenditure';
  const items = 'Subscriptions, I, 40000\nSalaries, E, 25000\nEntrance fees, K, 6000';
  assert.equal(val(id, { items, assets: '100000', liabilities: '10000' }, 'Closing capital fund'), 90000 + 15000 + 6000);
  assert.equal(val(id, { items, assets: '100000', liabilities: '10000', capitalise: '' }, 'Closing capital fund'), 90000 + 15000);
  assert.equal(val(id, { items, assets: '100000', liabilities: '' }, 'Opening capital fund'), 100000);
  assert.ok(!out(id, { items, assets: '', liabilities: '' }).rows.some((r) => /capital fund/.test(r.label)));
});

test('npo: invalid lines are reported with the line number', () => {
  const id = 'npo-income-expenditure';
  fails(id, { items: 'Subscriptions, X, 1000' }, /Item 1: kind must be I/);
  fails(id, { items: 'Salaries, E' }, /Item 1: expected "item, kind, amount, opening, closing"/);
  fails(id, { items: 'Salaries, E, -5' }, /without a sign/);
  fails(id, { items: 'Stock, S, 100, -5, 10' }, /stock cannot be negative/);
  fails(id, { items: 'Salaries, E, abc' }, /Item 1 amount/);
  fails(id, { items: 'Subscriptions, I, 1000', assets: '', liabilities: '5000' }, /total assets/);
});

// ---------- accounts from incomplete records ----------

const RECORDS = 'incomplete-records-calculator';

test('incomplete records: total debtors account gives credit sales of 3,48,000 by default', () => {
  assert.equal(val(RECORDS, {}, 'Credit sales'), 348000);
  const t = out(RECORDS, {}).table;
  assert.deepEqual(t.rows[0], ['Balance b/d', 40000, 'Cash received', 300000]);
  assert.ok(t.rows.some((r) => r[0] === 'Credit sales (balancing figure)' && r[1] === 348000));
  assert.deepEqual(t.rows.at(-1), ['Total', 388000, 'Total', 388000]);
  assert.ok(!t.rows.some((r) => r[2] === 'Bills receivable dishonoured' || r[0] === 'Bills receivable dishonoured'), 'zero lines are left out');
});

test('incomplete records: dishonoured bills raise the opening side, so credit sales fall', () => {
  assert.equal(val(RECORDS, { dishonoured: '5000' }, 'Credit sales'), 343000);
});

test('incomplete records: total creditors account (credit purchases = 1,70,000 in the classic example)', () => {
  const v = { mode: 'purchases', opening: '20000', closing: '25000', cash: '150000', discount: '2000', returns: '3000', bills: '10000', badDebts: '9999', dishonoured: '9999' };
  assert.equal(val(RECORDS, v, 'Credit purchases'), 170000);
  assert.equal(val(RECORDS, { mode: 'purchases' }, 'Credit purchases'), 345000);
  const t = out(RECORDS, v).table;
  assert.deepEqual(t.rows.at(-1), ['Total', 190000, 'Total', 190000]);
  assert.ok(t.rows.some((r) => r[2] === 'Credit purchases (balancing figure)' && r[3] === 170000));
});

test('incomplete records: cash sales or purchases give the totals', () => {
  assert.equal(val(RECORDS, { cashSales: '52000' }, 'Total sales (credit and cash)'), 400000);
  assert.equal(val(RECORDS, { mode: 'purchases', cashSales: '10000' }, 'Total purchases (credit and cash)'), 355000);
  assert.ok(!out(RECORDS, {}).rows.some((r) => /Total/.test(r.label)));
});

test('incomplete records: net worth method', () => {
  assert.equal(val(RECORDS, { mode: 'profit' }, 'Net profit'), 120000);
  assert.equal(val(RECORDS, { mode: 'profit' }, 'Increase in capital'), 60000);
  assert.equal(val(RECORDS, { mode: 'profit', introduced: '50000' }, 'Net profit'), 70000);
  assert.equal(val(RECORDS, { mode: 'profit', closeCap: '200000', drawings: '10000' }, 'Net loss'), 40000);
  assert.deepEqual(out(RECORDS, { mode: 'profit' }).table.rows.at(-1), ['Net profit (loss)', 120000]);
});

test('incomplete records: an impossible balancing figure is explained', () => {
  fails(RECORDS, { cash: '0', closing: '0', opening: '100000', discount: '0', returns: '0', badDebts: '0', bills: '0' }, /Credit sales come out negative \(−₹100000\)/);
  fails(RECORDS, { mode: 'purchases', opening: '100000', cash: '0', closing: '0', discount: '0', returns: '0', bills: '0' }, /Credit purchases come out negative/);
});

// ---------- bills of exchange ----------

const BILL = 'bills-of-exchange-calculator';
const day = (s) => parseDate(s);
const iso = (d) => isoDate(d);

test('bills: months are added by calendar month and clamped to the month end (NI Act s. 23)', () => {
  assert.equal(iso(addMonths(day('2025-01-15'), 3)), '2025-04-15');
  assert.equal(iso(addMonths(day('2025-01-31'), 1)), '2025-02-28');
  assert.equal(iso(addMonths(day('2024-01-31'), 1)), '2024-02-29');
  assert.equal(iso(addMonths(day('2024-02-29'), 12)), '2025-02-28');
  assert.equal(iso(addMonths(day('2025-11-30'), 3)), '2026-02-28');
  assert.equal(iso(addMonths(day('2025-03-31'), -1)), '2025-02-28');
  assert.equal(iso(addDays(day('2025-01-01'), 90)), '2025-04-01');
});

test('bills: whole months between two dates', () => {
  assert.equal(wholeMonths(day('2025-02-05'), day('2025-04-18')), 2);
  assert.equal(wholeMonths(day('2025-01-31'), day('2025-02-28')), 1);
  assert.equal(wholeMonths(day('2025-02-05'), day('2025-02-28')), 0);
  assert.equal(wholeMonths(day('2025-02-05'), day('2025-02-05')), 0);
});

test('bills: the default bill falls due on 18 April 2025 with a discount of 1,183.56', () => {
  const rows = out(BILL, {}).rows;
  const get = (label) => rows.find((x) => x.label === label).value;
  assert.equal(get('Legal due date'), 'Friday, 18 April 2025');
  assert.equal(get('Nominal due date'), 'Tuesday, 15 April 2025');
  assert.equal(get('Days from the discount date to the due date'), 72);
  assert.equal(get('Discount charged by the bank'), 1183.56);
  assert.equal(get('Net proceeds from the bank'), 48816.44);
  assert.equal(get('Amount recoverable if dishonoured'), 50000);
});

test('bills: the Sunday rule moves a due date to the day before', () => {
  const v = { drawDate: '2025-01-17' };
  assert.equal(val(BILL, v, 'Legal due date'), 'Saturday, 19 April 2025');
  assert.equal(val(BILL, { ...v, sunday: '' }, 'Legal due date'), 'Sunday, 20 April 2025');
  assert.equal(val(BILL, { ...v, discountDate: '2025-03-01' }, 'Days from the discount date to the due date'), 49);
});

test('bills: a bill after so many days, a bill at sight, noting charges and the whole-month basis', () => {
  assert.equal(val(BILL, { drawDate: '2025-01-01', termUnit: 'days', term: '90' }, 'Nominal due date'), 'Tuesday, 1 April 2025');
  assert.equal(val(BILL, { drawDate: '2025-01-01', termUnit: 'days', term: '90' }, 'Legal due date'), 'Friday, 4 April 2025');
  const sight = { term: '0', grace: '0', drawDate: '2025-02-05' };
  assert.equal(val(BILL, sight, 'Legal due date'), 'Wednesday, 5 February 2025');
  assert.equal(val(BILL, sight, 'Discount charged by the bank'), 0);
  assert.equal(val(BILL, { noting: '250' }, 'Amount recoverable if dishonoured'), 50250);
  assert.equal(val(BILL, { basis: 'months' }, 'Discount charged by the bank'), 1000);
  assert.equal(val(BILL, { basis: 'months' }, 'Whole months counted'), 2);
  assert.equal(val(BILL, { rate: '0' }, 'Net proceeds from the bank'), 50000);
});

test('bills: the discount equals face × rate × days ÷ 365 and proceeds add back to the face value', () => {
  const t = billTerms({ draw: day('2025-01-15'), term: 3, unit: 'months', grace: 3, face: 80000, discountDate: day('2025-03-10'), rate: 9, basis: 'days', noting: 0, sunday: true });
  assert.equal(t.days, 39);
  assert.ok(Math.abs(t.discount - (80000 * 0.09 * 39) / 365) < 1e-9);
  assert.ok(Math.abs(t.discount + t.proceeds - 80000) < 1e-9);
});

test('bills: impossible dates are explained', () => {
  fails(BILL, { discountDate: '2025-01-01' }, /earlier than the date of the bill/);
  fails(BILL, { discountDate: '2025-04-19' }, /falls due on Friday, 18 April 2025, before the discount date/);
  assert.equal(run(tool(BILL), { discountDate: '2025-04-18' }).ok, true);
  assert.equal(val(BILL, { discountDate: '2025-04-18' }, 'Days from the discount date to the due date'), 0);
});

// ---------- final accounts from a trial balance ----------

const FINAL = 'final-accounts-from-trial-balance';
const SMALL_TB = [
  'Capital, Cr, 100000, capital', 'Drawings, Dr, 10000, drawings', 'Purchases, Dr, 80000, purchases', 'Sales, Cr, 120000, sales', 'Opening stock, Dr, 20000, opening-stock',
  'Wages, Dr, 5000, direct-expense', 'Salaries, Dr, 12000, indirect-expense', 'Rent, Dr, 6000, indirect-expense', 'Debtors, Dr, 30000, debtors', 'Creditors, Cr, 25000, current-liability',
  'Furniture, Dr, 40000, fixed-asset', 'Cash, Dr, 43000, current-asset', 'Bad debts, Dr, 1000, indirect-expense', 'Provision for doubtful debts, Cr, 2000, provision',
].join('\n');
const SMALL_ADJ = { tb: SMALL_TB, closingStock: '25000', outstanding: '2000', prepaid: '1000', accrued: '0', advance: '0', deprPct: '10', badDebts: '2000', pddPct: '5', interestCapPct: '5' };

test('final accounts: the default trader makes a gross profit of 1,32,000 and a net profit of 32,650', () => {
  const rows = out(FINAL, {}).rows;
  const get = (label) => rows.find((x) => x.label === label).value;
  assert.equal(get('Net profit'), 32650);
  assert.equal(get('Gross profit'), 132000);
  assert.equal(get('Net sales'), 526000);
  assert.equal(get('Cost of goods sold'), 394000);
  assert.equal(get('Balance sheet total'), 275650);
  assert.equal(get('Assets = capital + liabilities'), 'Yes');
});

test('final accounts: a hand-worked example with old provision, further bad debts and interest on capital', () => {
  // Net sales 1,20,000 − COGS 80,000 = GP 40,000; expenses 20,000 + 4,000 + 2,000 − 600 + 5,000 = 30,400; NP 9,600.
  const rows = out(FINAL, SMALL_ADJ).rows;
  const get = (label) => rows.find((x) => x.label === label).value;
  assert.equal(get('Gross profit'), 40000);
  assert.equal(get('Net profit'), 9600);
  assert.equal(get('Balance sheet total'), 131600);
  const t = out(FINAL, SMALL_ADJ).table.rows;
  const line = (label) => t.find(([, l]) => l === label)[2];
  assert.equal(line('Depreciation'), 4000);
  assert.equal(line('Provision for doubtful debts (new − old)'), -600);
  assert.equal(line('Interest on capital'), 5000);
  assert.equal(line('Capital at the end'), 104600);
  assert.equal(line('Less: provision for doubtful debts'), -1400);
  assert.equal(line('Furniture (after depreciation)'), 36000);
  assert.equal(line('Total assets'), line('Total liabilities and capital'));
});

test('final accounts: a gross loss and a net loss are shown as losses', () => {
  const tb = 'Capital, Cr, 50000, capital\nCash, Dr, 50000, current-asset\nSales, Cr, 10000, sales\nPurchases, Dr, 30000, purchases\nWages, Dr, 4000, indirect-expense\nCreditors, Cr, 24000, current-liability';
  const v = { tb, closingStock: '5000', outstanding: '0', prepaid: '0', accrued: '0', advance: '0', deprPct: '0', badDebts: '0', pddPct: '0', interestCapPct: '0' };
  assert.equal(val(FINAL, v, 'Gross loss'), 15000);
  assert.equal(val(FINAL, v, 'Net loss'), 19000);
  const t = out(FINAL, v).table.rows;
  assert.ok(t.some(([, l, x]) => l === 'Gross loss b/d' && x === 15000));
  assert.ok(t.some(([, l, x]) => l === 'Less: net loss' && x === -19000));
});

test('final accounts: income received in advance and accrued income', () => {
  const adj = { tb: SMALL_TB.replace('Rent, Dr, 6000, indirect-expense', 'Rent, Dr, 6000, indirect-expense\nCommission, Cr, 3000, indirect-income').replace('Cash, Dr, 43000', 'Cash, Dr, 46000'), closingStock: '25000', outstanding: '0', prepaid: '0', accrued: '500', advance: '800', deprPct: '0', badDebts: '0', pddPct: '0', interestCapPct: '0' };
  const base = { ...adj, accrued: '0', advance: '0' };
  assert.equal(val(FINAL, adj, 'Net profit') - val(FINAL, base, 'Net profit'), 500 - 800);
  assert.equal(val(FINAL, adj, 'Assets = capital + liabilities'), 'Yes');
});

test('final accounts: the balance sheet balances for every combination of adjustments', () => {
  for (const o of [{ deprPct: '15', pddPct: '10' }, { interestCapPct: '12', advance: '700', accrued: '300' }, { badDebts: '0', prepaid: '9000', outstanding: '4000' }, { closingStock: '0' }]) {
    assert.equal(val(FINAL, { ...SMALL_ADJ, ...o }, 'Assets = capital + liabilities'), 'Yes');
  }
});

test('final accounts: a trial balance that does not agree, or a type on the wrong side, is refused', () => {
  fails(FINAL, { tb: SMALL_TB.replace('Cash, Dr, 43000', 'Cash, Dr, 42000') }, /does not agree: debits ₹246000, credits ₹247000; the credit side is higher by ₹1000/);
  fails(FINAL, { tb: SMALL_TB.replace('Sales, Cr', 'Sales, Dr') }, /Account 4: "Sales" has type sales, which is a credit item, but it is marked Dr/);
  fails(FINAL, { tb: SMALL_TB.replace('capital', 'equity') }, /type "equity" is not one of sales, sales-return/);
  fails(FINAL, { tb: SMALL_TB.replace('Cr, 100000', 'X, 100000') }, /second column must be Dr or Cr/);
  fails(FINAL, { tb: SMALL_TB.replace('100000', '-100000') }, /without a sign/);
  fails(FINAL, { tb: 'Cash, Dr, 100\nCapital, Cr, 100, capital\nX, Dr, 0, drawings' }, /Account 1: expected "account, Dr or Cr, amount, type"/);
  fails(FINAL, { tb: 'Cash, Dr, 100, current-asset\nCapital, Cr, 100, capital' }, /at least 3 accounts/);
  fails(FINAL, { tb: SMALL_TB, badDebts: '31000' }, /Further bad debts \(₹31000\) are more than the debtors \(₹30000\)/);
});

test('final accounts: type names are forgiving about case and spaces', () => {
  const tb = SMALL_TB.replace('opening-stock', 'Opening Stock').replace('Cr, 120000', 'credit, 120000');
  assert.equal(val(FINAL, { ...SMALL_ADJ, tb }, 'Net profit'), 9600);
});
