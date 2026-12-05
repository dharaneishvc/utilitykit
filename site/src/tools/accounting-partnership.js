import { longDate, parseDate, round } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, I, TA, T, C, S } from '../lib/inputs.js';
import { fstr, ratioText } from '../lib/accounting-core.js';
import { admit, dissolve, parseBook, parsePartners, parseTakeOver, settleExit } from '../lib/accounting-partnership.js';
import { KINDS, npoAccount, parseItems } from '../lib/accounting-npo.js';
import { controlAccount, netWorthProfit, sideBySide } from '../lib/accounting-incomplete.js';
import { billTerms } from '../lib/accounting-bills.js';
import { TB_TYPES, finalAccounts, parseTrialBalance } from '../lib/accounting-final.js';

const BIG = 1e12;
const rs = (id, label, value, o = {}) => N(id, label, value, { unit: '₹', min: 0, max: BIG, ...o });
const signed = (id, label, value, o = {}) => rs(id, label, value, { min: -BIG, ...o });
const inr = (x) => {
  const v = round(x, 2);
  return `₹${fmt(v, Number.isInteger(v) ? 'int' : 'money')}`;
};
const money = (label, value, hint) => ({ label, value: round(value, 2), fmt: 'money', ...(hint && { hint }) });
const text = (label, value, hint) => ({ label, value: String(value), ...(hint && { hint }) });

const NPO_DEFAULT = 'Subscriptions, I, 52000, 4000, 6000\nDonations, I, 9000, 0, 0\nSalaries, E, 30000, 2000, 3000\nRent, E, 12000, -1000, -2000\nSports material, S, 12000, 5000, 7000\nEntrance fees, K, 3000, 0, 0\nFurniture purchased, P, 15000, 0, 0';
const KIND_ORDER = 'IESKP';
const TB_DEFAULT = [
  'Opening stock, Dr, 70000, opening-stock', 'Purchases, Dr, 360000, purchases', 'Sales, Cr, 536000, sales', 'Sales returns, Dr, 10000, sales-return',
  'Purchase returns, Cr, 14000, purchase-return', 'Wages and carriage inwards, Dr, 28000, direct-expense', 'Salaries, Dr, 48000, indirect-expense',
  'Rent and insurance, Dr, 18000, indirect-expense', 'Other expenses, Dr, 20200, indirect-expense', 'Commission received, Cr, 6000, indirect-income',
  'Furniture and machinery, Dr, 100000, fixed-asset', 'Sundry debtors, Dr, 86000, debtors', 'Cash and bank, Dr, 53800, current-asset', 'Drawings, Dr, 36000, drawings',
  'Sundry creditors, Cr, 62000, current-liability', 'Bank loan, Cr, 40000, long-term-liability', 'Capital, Cr, 172000, capital',
].join('\n');

export default [
  {
    id: 'partner-admission-calculator', name: 'Admission of a partner', type: 'calc', group: 'Partnership accounts',
    desc: 'New ratio, sacrifice, goodwill premium, hidden goodwill and capital adjustment when a new partner is admitted.',
    keywords: ['admission of a partner', 'sacrificing ratio', 'new profit sharing ratio', 'premium for goodwill', 'hidden goodwill', 'capital adjustment on admission', 'new partner capital', 'adjusted capital', 'class 12 accountancy', 'goodwill brought by new partner', 'naye sajhedar ka pravesh'],
    inputs: [
      TA('partners', 'Old partners: name, capital, ratio part (one per line)', 'A, 300000, 3\nB, 200000, 2', { maxLength: 1500, rows: 4 }),
      T('newShare', "New partner's share", '1/5', { maxLength: 20, help: 'A fraction, decimal or percentage: 1/5, 0.2 or 20%' }),
      T('sacrifice', 'Ratio in which the old partners sacrifice', '3:2', { required: false, maxLength: 60, help: 'One part per old partner; blank means the old ratio' }),
      rs('premium', 'Premium for goodwill brought in cash', 30000, { help: "The new partner's share of goodwill, paid in cash" }),
      rs('firmGoodwill', 'Goodwill of the whole firm', null, { optional: true, help: 'Used when no premium is brought, or when the premium is only part of his share' }),
      rs('bookGoodwill', 'Goodwill already in the books', 0, { help: 'Written off in the old ratio' }),
      rs('newCapital', "New partner's capital", 100000),
      signed('reserves', 'General reserve and accumulated profits', 0, { help: 'Negative for accumulated losses; shared in the old ratio' }),
      signed('revaluation', 'Profit (+) or loss (−) on revaluation', 0, { help: 'Shared in the old ratio' }),
      C('hidden', "Find the hidden goodwill from the new partner's capital", false, { help: 'Ignores the premium and the firm goodwill above' }),
      C('adjust', "Adjust the old partners' capitals to the new ratio", true, { help: "Fixes the firm's capital as the new partner's capital ÷ his share" }),
    ],
    compute(v) {
      const r = admit({ ...v, partners: parsePartners(v.partners, ['capital', 'ratio']) });
      const n = r.names.length;
      const who = [...r.names, 'New partner'];
      const goodwillHint = v.hidden ? "worked out from the new partner's capital" : v.firmGoodwill ? 'as given' : 'premium ÷ new share';
      const shareHint = r.share < 0.005 ? 'no goodwill to adjust' : r.shortfall < 0.005 ? 'brought in cash' : `${inr(r.brought)} in cash, ${inr(r.shortfall)} debited to his current account`;
      const rows = [
        text('New profit-sharing ratio', ratioText(r.newShares), who.join(' : ')),
        text('Sacrificing ratio', ratioText(r.sacrifice), r.names.join(' : ')),
        ...r.names.map((name, i) => text(`${name}: new share`, fstr(r.newShares[i]), `old ${fstr(r.old[i])} − sacrifice ${fstr(r.sacrifice[i])}`)),
        text('New partner: new share', fstr(r.newShares[n])),
        money('Goodwill of the whole firm', r.goodwill, goodwillHint),
        ...(v.hidden || v.bookGoodwill > 0 ? [money('Hidden goodwill (firm goodwill − goodwill in the books)', r.hiddenGoodwill)] : []),
        money("New partner's share of goodwill", r.share, shareHint),
        ...r.names.map((name, i) => money(`${name}: goodwill credited`, r.credit[i], `sacrifice ${fstr(r.sacrifice[i])} of the goodwill`)),
        ...r.names.map((name, i) => money(`${name}: capital after reserves, revaluation and goodwill`, r.after[i])),
      ];
      if (r.diff) {
        rows.push(money('Capital of the new firm', r.firmCapital, `${inr(v.newCapital)} ÷ ${fstr(r.newShares[n])}`));
        r.diff.forEach((d, i) => {
          const hint = `required capital ${inr(r.required[i])} (${fstr(r.newShares[i])} of the firm)`;
          rows.push(Math.abs(d) < 0.005 ? money(`${r.names[i]}: no cash adjustment`, 0, hint) : money(`${r.names[i]}: cash to ${d > 0 ? 'bring in' : 'withdraw'}`, Math.abs(d), hint));
        });
      }
      return { rows, table: { head: ['Dr / Cr', 'Account', 'Amount (₹)'], rows: r.journal, caption: 'Journal entries' } };
    },
    formula: "New share of an old partner = old share − (new partner's share × his sacrifice part); sacrifice = old share − new share.\nFirm goodwill = premium ÷ new partner's share (or as given). Each old partner is credited goodwill × his sacrifice; book goodwill is written off, and reserves and revaluation are shared, in the old ratio.\nHidden goodwill: firm capital (new partner's capital ÷ his share) − (old capitals after adjustments + new partner's capital).\nAdjustment: firm capital = new partner's capital ÷ his share; required capital = firm capital × new share; cash to bring in or withdraw = required − adjusted capital.",
    note: "Textbook cases only; the partnership deed overrides these rules. A share of goodwill the new partner does not bring in cash is debited to his current account. A premium paid privately between partners is not recorded in the books. Educational estimate, not accounting advice.",
  },
  {
    id: 'partner-retirement-death-settlement', name: 'Retirement or death of a partner', type: 'calc', group: 'Partnership accounts',
    desc: 'Gaining ratio, goodwill adjustment, profit share to date of death, interest on capital and the amount due to a retiring or deceased partner.',
    keywords: ['retirement of a partner', 'death of a partner', 'amount due to retiring partner', 'gaining ratio', 'goodwill on retirement', 'profit till date of death', 'sales basis time basis', 'joint life policy', 'deceased partner account', 'partnership retirement class 12', 'sajhedar ki mrityu'],
    inputs: [
      TA('partners', 'Partners: name, capital, current account, ratio part, drawings (one per line)', 'A, 200000, 20000, 3, 0\nB, 150000, 10000, 2, 0\nC, 100000, 5000, 1, 8000', { maxLength: 1500, rows: 5, help: 'A debit balance in the current account is negative' }),
      T('leaving', 'Partner who retires or dies', 'C', { maxLength: 30, help: 'One of the names above' }),
      S('event', 'Event', [['retirement', 'Retirement'], ['death', 'Death']], 'death'),
      T('gain', 'Ratio of the continuing partners', '', { required: false, maxLength: 60, help: 'One part per continuing partner; blank means their old ratio' }),
      S('gainIs', 'That ratio is', [['gain', 'The ratio in which they gain'], ['new', 'Their new profit-sharing ratio']], 'gain'),
      rs('firmGoodwill', 'Goodwill of the firm', 90000),
      rs('bookGoodwill', 'Goodwill already in the books', 0, { help: 'Written off in the old ratio' }),
      signed('reserves', 'General reserve and accumulated profits', 24000, { help: 'Shared in the old ratio' }),
      signed('revaluation', 'Profit (+) or loss (−) on revaluation', 6000, { help: 'Shared in the old ratio' }),
      { ...S('profitBasis', 'Share of profit up to the date of leaving', [['none', 'Not needed'], ['time', 'Time basis'], ['sales', 'Sales basis']], 'time'), help: 'Usual on death; on retirement only if the deed says so' },
      signed('lastProfit', "Last year's profit (or the average)", 120000),
      N('months', 'Months from the last balance sheet to the date of leaving', 3, { min: 0, max: 12, help: 'For the time basis and the interest on capital' }),
      rs('salesSoFar', 'Sales up to the date of leaving', null, { optional: true, help: 'Sales basis only' }),
      rs('salesLastYear', "Last year's sales", null, { optional: true, help: 'Sales basis only' }),
      N('interestRate', 'Interest on capital', 6, { unit: '% p.a.', min: 0, max: 30, help: 'To the date of leaving; 0 for none' }),
      rs('jlp', 'Joint life policy amount received on death', 0, { help: 'Shared in the old ratio' }),
    ],
    compute(v) {
      const r = settleExit({ ...v, partners: parsePartners(v.partners, ['capital', 'current', 'ratio', 'drawings']) });
      const rows = [
        money(`Amount due to ${r.name}`, r.due, r.due < 0 ? 'negative: the partner owes the firm' : v.event === 'death' ? 'payable to the legal heirs' : 'payable to the retiring partner'),
        text("Leaving partner's share", fstr(r.share)),
        text('New profit-sharing ratio', ratioText(r.newShares), r.restNames.join(' : ')),
        text('Gaining ratio', r.share[0] ? ratioText(r.gains) : 'none', r.restNames.join(' : ')),
        money("Leaving partner's share of goodwill", r.goodwillShare, 'firm goodwill × his share'),
        ...r.restNames.map((name, i) => money(`${name}: bears goodwill`, r.burden[i], `gains ${fstr(r.gains[i])}`)),
      ];
      const lines = r.account.filter(([, amount], k) => k < 2 || amount);
      return { rows, table: { head: ["Leaving partner's account", 'Amount (₹)'], rows: [...lines, [`Amount due to ${r.name}`, r.due]], caption: 'Credits are positive, deductions negative' } };
    },
    formula: "Gaining ratio = new ratio − old ratio; the continuing partners take the leaving partner's share in the ratio given, or in their old ratio.\nLeaving partner's goodwill = firm goodwill × his share, borne by the gaining partners in the gaining ratio. Book goodwill is written off first, and reserves, revaluation and policy money are shared, in the old ratio.\nProfit to date: time basis = last profit × months ÷ 12 × share; sales basis = last profit × (sales to date ÷ last year's sales) × share.\nAmount due = capital + current account + goodwill + reserves + revaluation + profit share + interest on capital + policy share − drawings.",
    note: "Textbook conventions; the partnership deed overrides the interest and profit rules. Interest on drawings, the joint-life-policy account and payment by instalments or through a loan account are not modelled. Educational estimate, not legal or accounting advice.",
  },
  {
    id: 'partnership-dissolution-realisation', name: 'Dissolution of a partnership firm', type: 'calc', group: 'Partnership accounts',
    desc: "Profit or loss on realisation, each partner's share and the final cash settlement when a partnership firm is dissolved.",
    keywords: ['dissolution of partnership firm', 'realisation account', 'profit on realisation', 'loss on realisation', 'partners capital accounts', 'final settlement of partners', 'cash account on dissolution', 'class 12 accountancy dissolution', 'assets taken over by partner', 'sajhedari ka vighatan'],
    inputs: [
      TA('partners', 'Partners: name, capital, current account, loan, ratio part (one per line)', 'A, 110000, 0, 0, 3\nB, 90000, 0, 0, 2', { maxLength: 1500, rows: 4, help: 'A debit balance in the current account is negative' }),
      TA('assets', 'Assets: name, book value, realised value (one per line)', 'Stock, 50000, 42000\nDebtors, 60000, 54000\nFurniture, 40000, 30000\nBuilding, 120000, 150000', { required: false, maxLength: 2000, rows: 6, help: 'Leave out cash and bank. An asset not in the books has book value 0.' }),
      TA('liabilities', 'Liabilities: name, book value, amount paid (one per line)', 'Creditors, 70000, 68000\nBills payable, 20000, 20000', { required: false, maxLength: 2000, rows: 4, help: "Partners' loans go in the partners list, not here" }),
      rs('cash', 'Cash and bank balance', 20000),
      rs('expenses', 'Dissolution expenses', 5000),
      T('expensesBy', 'Expenses paid by', 'firm', { required: false, maxLength: 30, help: 'firm, or the name of the partner who pays them' }),
      TA('takeOver', 'Assets taken over by a partner: asset name, value, partner', '', { required: false, maxLength: 1000, rows: 3, placeholder: 'Stock, 30000, A', help: 'The asset is not sold: its realised value above is ignored' }),
      signed('reserves', 'General reserve and accumulated profits', 0, { help: 'Negative for accumulated losses or fictitious assets; shared in the profit-sharing ratio' }),
    ],
    compute(v) {
      const r = dissolve({
        ...v,
        partners: parsePartners(v.partners, ['capital', 'current', 'loan', 'ratio']),
        assets: parseBook(v.assets, 'asset', 'realised value'),
        liabilities: parseBook(v.liabilities, 'liability', 'amount paid'),
        takeOver: parseTakeOver(v.takeOver),
      });
      const side = r.profit >= 0 ? 'profit' : 'loss';
      const settled = r.settle.reduce((a, p) => a + p.cash, 0);
      const rows = [
        money(`${r.profit >= 0 ? 'Profit' : 'Loss'} on realisation`, Math.abs(r.profit)),
        money('Realisation account: debit side', r.debit),
        money('Realisation account: credit side', r.credit),
        ...r.settle.flatMap((p) => [
          money(`${p.name}: share of ${side}`, Math.abs(p.share)),
          money(`${p.name}: cash ${p.cash >= 0 ? 'paid' : 'to bring in'}`, Math.abs(p.cash), `capital after realisation ${inr(p.capital)}${p.loan ? `, loan ${inr(p.loan)}` : ''}`),
        ]),
        money('Cash available for the partners', r.cashAvailable, 'cash and sale proceeds less liabilities and expenses paid'),
        money('Cash left after settling the partners', r.cashAvailable - settled),
      ];
      const body = r.items.map((x) => [x.by ? `${x.name} (taken over by ${x.by})` : x.name, x.kind, round(x.book, 2), round(x.got, 2), round(x.gain, 2)]);
      return {
        rows,
        table: {
          head: ['Item', 'Kind', 'Book value (₹)', 'Realised or paid (₹)', 'Gain (+) / loss (−) (₹)'],
          rows: [...body, [`Dissolution expenses (paid by ${r.payer})`, 'Expense', '', round(r.expenses, 2), round(-r.expenses, 2)], ['Profit (loss) on realisation', '', '', '', round(r.profit, 2)]],
          caption: 'Realisation account, item by item',
        },
      };
    },
    formula: "Realisation account: debit = book value of assets (cash excluded) + liabilities paid + expenses; credit = book value of liabilities + assets realised + assets taken over by partners. The balance is the profit or loss, shared in the profit-sharing ratio.\nA partner's balance = capital + current account + share of reserves + share of the realisation profit − assets taken over + expenses he paid. His loan is repaid first.\nCash paid to a partner = loan + balance (a negative amount is brought in). Cash + realisations − liabilities and expenses paid = cash paid out, so the cash account ends at zero.",
    note: "Textbook cases only: an insolvent partner (Garner v Murray), sale to a company and dissolution by the court are not modelled. Fictitious assets and reserves go in the reserves box. Educational estimate, not legal or accounting advice.",
  },
  {
    id: 'npo-income-expenditure', name: 'Income and expenditure account', type: 'calc', group: 'Not-for-profit accounts',
    desc: 'Income and expenditure account from receipts and payments with outstanding and prepaid adjustments, surplus or deficit and capital fund.',
    keywords: ['income and expenditure account', 'receipts and payments account', 'not for profit organisation', 'subscription adjustments', 'capital fund', 'entrance fee', 'outstanding and prepaid expenses', 'class 12 accountancy npo', 'club accounts', 'aay vyay khata'],
    inputs: [
      TA('items', 'Receipts and payments: item, kind, amount, opening, closing (one per line)', NPO_DEFAULT, {
        maxLength: 5000, rows: 9,
        help: 'Kind: I income, E expense, S stock consumed (amount = purchases), K capital receipt, P capital payment. Opening and closing are the net amount receivable (income) or payable (expense) at the start and end of the year, with advance or prepaid as a negative; for S they are the stock. A non-cash expense such as depreciation: kind E, its amount, 0, 0.',
      }),
      rs('assets', 'Total assets at the start of the year', 400000, { optional: true, help: 'With the liabilities, gives the opening capital fund' }),
      rs('liabilities', 'Total liabilities at the start of the year', 50000, { optional: true }),
      C('capitalise', 'Add capital receipts (entrance fees, legacies) to the capital fund', true),
    ],
    compute({ items, assets, liabilities, capitalise }) {
      const r = npoAccount({ items: parseItems(items), assets, liabilities, capitalise });
      const rows = [
        money(r.surplus >= 0 ? 'Surplus (income over expenditure)' : 'Deficit (expenditure over income)', Math.abs(r.surplus)),
        money('Total income', r.income),
        money('Total expenditure', r.expenditure),
        ...(r.capitalReceipts ? [money('Capital receipts (not in the account)', r.capitalReceipts, capitalise ? 'added to the capital fund' : 'not added to the capital fund')] : []),
        ...(r.capitalPayments ? [money('Capital payments (not in the account)', r.capitalPayments, 'assets bought')] : []),
        ...(r.openingFund == null ? [] : [
          money('Opening capital fund', r.openingFund, 'assets − liabilities'),
          money('Closing capital fund', r.closingFund, `opening fund ${r.surplus >= 0 ? '+ surplus' : '− deficit'}${capitalise && r.capitalReceipts ? ' + capital receipts' : ''}`),
        ]),
      ];
      const sorted = [...r.rows].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
      const body = sorted.map((x) => [x.name, KINDS[x.kind], round(x.amount, 2), x.account == null ? '—' : round(x.adjustment, 2), x.account == null ? '—' : round(x.account, 2)]);
      return {
        rows,
        table: {
          head: ['Item', 'Kind', 'Receipts and payments (₹)', 'Adjustment (₹)', 'Income and expenditure (₹)'],
          rows: [...body, ['Total income', '', '', '', round(r.income, 2)], ['Total expenditure', '', '', '', round(r.expenditure, 2)], [r.surplus >= 0 ? 'Surplus' : 'Deficit', '', '', '', round(Math.abs(r.surplus), 2)]],
          caption: 'Income and expenditure account, item by item',
        },
      };
    },
    formula: 'Income = received − opening receivable + closing receivable. Expense = paid + closing payable − opening payable (advance or prepaid carried as a negative balance).\nStock consumed = opening stock + purchases − closing stock.\nSurplus = income − expenditure. Closing capital fund = opening capital fund (assets − liabilities) + surplus + capital receipts kept in the fund.',
    note: 'Capital receipts (entrance fees, legacies, life membership fees, special funds) and capital payments (assets bought) are kept out of the income and expenditure account; their finer treatment is not modelled. Educational estimate for textbook problems.',
  },
  {
    id: 'incomplete-records-calculator', name: 'Accounts from incomplete records', type: 'calc', group: 'Financial accounting',
    desc: 'Credit sales, credit purchases and profit by the net worth method from debtors, creditors and capital figures.',
    keywords: ['incomplete records', 'single entry system', 'credit sales calculation', 'credit purchases calculation', 'total debtors account', 'total creditors account', 'net worth method', 'statement of affairs', 'profit from capital comparison', 'class 11 accountancy', 'apurn lekhe'],
    inputs: [
      S('mode', 'Find', [['sales', 'Credit sales (total debtors account)'], ['purchases', 'Credit purchases (total creditors account)'], ['profit', 'Profit by the net worth method']], 'sales'),
      rs('opening', 'Opening debtors or creditors', 40000),
      rs('closing', 'Closing debtors or creditors', 55000),
      rs('cash', 'Cash received from debtors or paid to creditors', 300000),
      rs('discount', 'Discount allowed or received', 4000),
      rs('returns', 'Sales returns or purchase returns', 6000),
      rs('badDebts', 'Bad debts', 3000, { help: 'Debtors account only' }),
      rs('bills', 'Bills receivable received or bills payable accepted', 20000),
      rs('dishonoured', 'Bills or cheques dishonoured', 0, { help: 'Debtors account only' }),
      rs('cashSales', 'Cash sales or cash purchases', null, { optional: true, help: 'Adds the total sales or total purchases' }),
      signed('openCap', 'Opening capital', 250000, { help: 'Net worth method: assets − liabilities at the start' }),
      signed('closeCap', 'Closing capital', 310000, { help: 'Net worth method: assets − liabilities at the end' }),
      rs('drawings', 'Drawings during the year', 60000, { help: 'Net worth method' }),
      rs('introduced', 'Capital introduced during the year', 0, { help: 'Net worth method' }),
    ],
    compute(v) {
      if (v.mode === 'profit') {
        const r = netWorthProfit(v);
        return {
          rows: [money(r.profit >= 0 ? 'Net profit' : 'Net loss', Math.abs(r.profit), 'net worth method'), money(r.change >= 0 ? 'Increase in capital' : 'Decrease in capital', Math.abs(r.change))],
          table: {
            head: ['Statement of capital and profit', 'Amount (₹)'],
            rows: [['Closing capital', v.closeCap], ['Less: opening capital', -v.openCap], ['Increase (decrease) in capital', r.change], ['Add: drawings', v.drawings], ['Less: capital introduced', -v.introduced], ['Net profit (loss)', r.profit]]
              .map(([label, amount]) => [label, round(amount, 2)]),
          },
        };
      }
      const r = controlAccount(v);
      const debtors = v.mode === 'sales';
      return {
        rows: [
          money(r.name, r.balancing, `balancing figure of the total ${debtors ? 'debtors' : 'creditors'} account`),
          ...(v.cashSales == null ? [] : [money(debtors ? 'Total sales (credit and cash)' : 'Total purchases (credit and cash)', r.balancing + v.cashSales)]),
        ],
        table: { head: ['Debit side', 'Amount (₹)', 'Credit side', 'Amount (₹)'], rows: sideBySide(r), caption: `Total ${debtors ? 'debtors' : 'creditors'} account` },
      };
    },
    formula: 'Total debtors account: credit sales = (cash received + discount allowed + returns + bad debts + bills receivable received + closing debtors) − (opening debtors + dishonoured bills).\nTotal creditors account: credit purchases = (cash paid + discount received + returns + bills payable accepted + closing creditors) − opening creditors.\nNet worth method: profit = closing capital − opening capital + drawings − capital introduced.',
    note: 'Textbook cases only: endorsed bills, bad debts recovered, interest on capital and drawings, and adjustments to the closing capital are not modelled. Educational estimate for school and college accounting.',
  },
  {
    id: 'bills-of-exchange-calculator', name: 'Bill of exchange: due date and discount', type: 'calc', group: 'Financial accounting',
    desc: 'Due date with days of grace, discount for the unexpired period, net proceeds and the amount due if the bill is dishonoured.',
    keywords: ['bill of exchange', 'due date of bill', 'days of grace', 'bill discounting', 'discount on bill', 'noting charges', 'dishonour of bill', 'endorsement of bill', 'promissory note due date', 'bill of exchange calculator', 'class 11 accountancy', 'hundi due date'],
    inputs: [
      { id: 'drawDate', label: 'Date of the bill', type: 'date', value: '2025-01-15' },
      I('term', 'Period of the bill', 3, { min: 0, max: 1000 }),
      S('termUnit', 'Period is in', [['months', 'Months'], ['days', 'Days']], 'months'),
      I('grace', 'Days of grace', 3, { unit: 'days', min: 0, max: 10, help: '3 under the Negotiable Instruments Act; 0 for a bill at sight' }),
      N('faceValue', 'Face value of the bill', 50000, { unit: '₹', gt: 0, max: BIG }),
      { id: 'discountDate', label: 'Date the bank discounts the bill', type: 'date', value: '2025-02-05' },
      N('rate', 'Discount rate', 12, { unit: '% p.a.', min: 0, max: 100 }),
      S('basis', 'Discount period', [['days', 'Actual days ÷ 365'], ['months', 'Whole months ÷ 12']], 'days'),
      rs('noting', 'Noting charges', 0),
      C('sunday', 'A due date on Sunday moves to the day before', true, { help: 'Section 25 of the Act; other public holidays are not known to the tool' }),
    ],
    compute(v) {
      const t = billTerms({ ...v, draw: parseDate(v.drawDate, 'Date of the bill'), unit: v.termUnit, discountDate: parseDate(v.discountDate, 'Discount date'), face: v.faceValue });
      return [
        text('Legal due date', longDate(t.legal), t.moved ? `moved back from ${longDate(t.afterGrace)} (section 25)` : `nominal due date + ${v.grace} day${v.grace === 1 ? '' : 's'} of grace`),
        text('Nominal due date', longDate(t.nominal), `date of the bill + ${v.term} ${v.termUnit === 'months' ? 'month' : 'day'}${v.term === 1 ? '' : 's'}`),
        { label: 'Days from the discount date to the due date', value: t.days, fmt: 'int', unit: 'days' },
        ...(v.basis === 'months' ? [{ label: 'Whole months counted', value: t.months, fmt: 'int', unit: 'months', hint: 'complete calendar months only; the extra days are ignored' }] : []),
        money('Discount charged by the bank', t.discount, `${v.rate}% p.a. on ${inr(v.faceValue)}`),
        money('Net proceeds from the bank', t.proceeds, 'face value − discount'),
        money('Amount recoverable if dishonoured', t.recoverable, v.noting ? 'face value + noting charges' : 'face value'),
      ];
    },
    formula: 'Nominal due date = date of the bill + the period (months added by calendar month, clamped to the end of a shorter month; days added directly).\nLegal due date = nominal due date + days of grace, moved to the day before when it falls on a Sunday.\nDiscount = face value × rate × days to run ÷ 365 (or × whole months ÷ 12); net proceeds = face value − discount; recoverable on dishonour = face value + noting charges.',
    note: 'Educational: the days of grace are typed in, public holidays other than Sunday are not known, and the law can change; check the Negotiable Instruments Act and your bank. Renewal and retirement of a bill are not modelled.',
  },
  {
    id: 'final-accounts-from-trial-balance', name: 'Final accounts from a trial balance', type: 'calc', group: 'Financial accounting',
    desc: 'Trading and profit and loss account and balance sheet from a classified trial balance and year-end adjustments.',
    keywords: ['final accounts calculator', 'trading and profit and loss account', 'balance sheet from trial balance', 'final accounts with adjustments', 'trial balance to balance sheet', 'gross profit net profit', 'class 11 accountancy', 'ts grewal', 'financial statements preparation', 'adjustment entries', 'antim khate'],
    inputs: [
      TA('tb', 'Trial balance: account, Dr or Cr, amount, type (one per line)', TB_DEFAULT, {
        maxLength: 8000, rows: 18,
        help: `Types: ${Object.keys(TB_TYPES).join(', ')}. Mark the debtors line "debtors" and any old provision for doubtful debts "provision". Leave the closing stock out; it is entered below.`,
      }),
      rs('closingStock', 'Closing stock', 50000),
      rs('outstanding', 'Outstanding expenses', 5000),
      rs('prepaid', 'Prepaid expenses', 2000),
      rs('accrued', 'Accrued income', 1000),
      rs('advance', 'Income received in advance', 0),
      N('deprPct', 'Depreciation on fixed assets', 10, { unit: '%', min: 0, max: 100 }),
      rs('badDebts', 'Further bad debts', 3000, { help: 'Taken off the debtors before the provision' }),
      N('pddPct', 'Provision for doubtful debts', 5, { unit: '% of debtors', min: 0, max: 100, help: 'On the debtors left after the further bad debts' }),
      N('interestCapPct', 'Interest on capital', 0, { unit: '% p.a.', min: 0, max: 100, help: 'On the capital in the trial balance; 0 for none' }),
    ],
    compute(v) {
      const r = finalAccounts(parseTrialBalance(v.tb), v);
      return {
        rows: [
          money(r.net >= 0 ? 'Net profit' : 'Net loss', Math.abs(r.net)),
          money(r.gross >= 0 ? 'Gross profit' : 'Gross loss', Math.abs(r.gross)),
          money('Net sales', r.netSales),
          money('Cost of goods sold', r.cogs, 'opening stock + net purchases + direct expenses − closing stock'),
          money('Balance sheet total', r.total),
          text('Assets = capital + liabilities', Math.abs(r.difference) < 0.005 ? 'Yes' : `No, the sides differ by ${inr(Math.abs(r.difference))}`),
        ],
        table: { head: ['Statement', 'Particulars', 'Amount (₹)'], rows: r.lines, caption: 'Final accounts in vertical form' },
      };
    },
    formula: 'Net sales = sales − sales returns. Cost of goods sold = opening stock + purchases − purchase returns + direct expenses − closing stock. Gross profit = net sales − cost of goods sold.\nNet profit = gross profit + indirect incomes + accrued income − income received in advance − (indirect expenses + outstanding − prepaid) − depreciation − further bad debts − provision − interest on capital.\nBalance sheet: capital + net profit − drawings + interest on capital, plus liabilities, outstanding expenses and income received in advance = fixed assets less depreciation + debtors less bad debts and provision + other current assets, closing stock, prepaid expenses and accrued income.',
    note: 'Sole-trader format only; partnership appropriation, company formats and manufacturing accounts are not covered. Outstanding and prepaid expenses are treated as indirect expenses. Educational estimate for textbook problems.',
  },
];
