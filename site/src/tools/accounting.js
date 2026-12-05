import { fail, round, sum, mean, parseList } from '../core/kit.js';
import { guarded, parseRows, r2, npv, findRoot } from '../lib/finance-core.js';
import { money, pct, pa, num, int, select, area, M, PC, R, S, inGroup } from '../lib/finance-fields.js';
import {
  parseFrac, parseRatio, shares, ratioText, admission, sacrifices, fval, fstr, fadd, fsub, fmul, fdiv, fsum, frac,
  valueInventory, blackScholes, equivalentUnits,
} from '../lib/accounting-core.js';

// ---------- shared pieces ----------

const BIG = 1e13;
const amt = (id, label, value, o = {}) => num(id, label, value, { unit: '₹', min: -BIG, max: BIG, ...o });
const pos = (id, label, value, o = {}) => num(id, label, value, { gt: 0, max: BIG, ...o });
const text = (id, label, value, o = {}) => ({ id, label, type: 'text', value, maxLength: 200, ...o });
const r4 = (x) => round(x, 4);
const div = (a, b) => (b ? a / b : null);
const cell = (x, dp = 2) => (x == null || !Number.isFinite(x) ? '—' : round(x, dp));
const fav = (v) => (Math.abs(v) < 1e-9 ? '—' : v > 0 ? 'F' : 'A');
const VR = (label, v) => ({ label, value: r2(v), fmt: 'money', hint: v > 1e-9 ? 'Favourable' : v < -1e-9 ? 'Adverse' : 'Nil' });
const list = (s, label, { min = 1, max = 200 } = {}) => {
  const xs = parseList(s, { min, label });
  if (xs.length > max) fail(`${label}: enter at most ${max} numbers`);
  return xs;
};
/** Partner names from "A, B, C" padded to n. */
const names = (s, n) => {
  const xs = String(s ?? '').split(',').map((x) => x.trim().slice(0, 30)).filter(Boolean);
  return Array.from({ length: n }, (_, i) => xs[i] || `Partner ${i + 1}`);
};
const pvaf = (r, n) => (r ? (1 - (1 + r) ** -n) / r : n);

// ---------- Accounting basics ----------

const basics = inGroup('Financial accounting', [
  {
    id: 'accounting-equation', name: 'Accounting equation solver',
    desc: 'Solve Assets = Liabilities + Capital for the missing figure and track the effect of transactions on the equation.',
    keywords: 'accounting equation, assets = liabilities + capital, a = l + c, balance sheet equation, owner\'s equity, effect of transactions, class 11 accountancy, ts grewal, bcom, ca foundation',
    inputs: [select('find', 'Find', [['c', 'Capital'], ['a', 'Assets'], ['l', 'Liabilities']]), amt('a', 'Assets', 500000), amt('l', 'Liabilities', 150000), amt('c', 'Capital', 350000),
      area('tx', 'Transactions (optional): description, change in assets, change in liabilities, change in capital', 'Bought goods on credit, 20000, 20000, 0\nPaid a creditor, -5000, -5000, 0\nWithdrew cash for personal use, -3000, 0, -3000\nSold goods costing 10000 for 14000 cash, 4000, 0, 4000', 'Description, ΔA, ΔL, ΔC')],
    compute({ find, a, l, c, tx }) {
      const A = find === 'a' ? l + c : a;
      const L = find === 'l' ? a - c : l;
      const C = find === 'c' ? a - l : c;
      const lines = tx.trim() ? parseRows(tx, { label: 'Transaction', cols: 3, max: 200 }) : [];
      let [ra, rl, rc] = [A, L, C];
      const rows = [['Opening', '', '', '', r2(ra), r2(rl), r2(rc), 'Yes']];
      let bad = 0;
      for (const { name, nums: [da, dl, dc] } of lines) {
        ra += da; rl += dl; rc += dc;
        const ok = Math.abs(da - dl - dc) < 1e-6;
        if (!ok) bad++;
        rows.push([name, r2(da), r2(dl), r2(dc), r2(ra), r2(rl), r2(rc), ok ? 'Yes' : 'No']);
      }
      const label = { a: 'Assets', l: 'Liabilities', c: 'Capital' }[find];
      return {
        rows: [M(label, { a: A, l: L, c: C }[find]), ...(lines.length ? [M('Closing assets', ra), M('Closing liabilities', rl), M('Closing capital', rc),
          S('All transactions balance', bad ? `No — ${bad} line(s) break A = L + C` : 'Yes')] : [])],
        table: lines.length ? { head: ['Transaction', 'ΔAssets', 'ΔLiabilities', 'ΔCapital', 'Assets', 'Liabilities', 'Capital', 'Balanced'], rows } : undefined,
      };
    },
    formula: 'Assets = Liabilities + Capital. Every transaction keeps both sides equal: ΔA = ΔL + ΔC.',
  },
  {
    id: 'trial-balance-check', name: 'Trial balance checker',
    desc: 'Totals of debit and credit balances, the difference and the suspense account needed to balance a trial balance.',
    keywords: 'trial balance, debit credit totals, suspense account, difference in trial balance, ledger balances, class 11 accountancy, ts grewal, bcom, ca foundation',
    inputs: [area('rows', 'Account, debit balance, credit balance (one per line)', 'Capital, 0, 200000\nCash, 25000, 0\nBank, 60000, 0\nPurchases, 150000, 0\nSales, 0, 210000\nCreditors, 0, 45000\nDebtors, 70000, 0\nRent, 12000, 0\nFurniture, 40000, 0\nWages, 18000, 0', 'Account, Dr, Cr')],
    compute({ rows }) {
      const data = parseRows(rows, { label: 'Account', cols: 2, max: 500 });
      const dr = sum(data.map((x) => x.nums[0]));
      const cr = sum(data.map((x) => x.nums[1]));
      const diff = dr - cr;
      return {
        rows: [S('Trial balance', Math.abs(diff) < 0.005 ? 'Agrees (debits = credits)' : 'Does not agree'), M('Total debits', dr), M('Total credits', cr), M('Difference', Math.abs(diff)),
          ...(Math.abs(diff) >= 0.005 ? [S('Suspense account', `₹${r2(Math.abs(diff))} on the ${diff > 0 ? 'credit' : 'debit'} side`)] : [])],
        table: { head: ['Account', 'Debit (₹)', 'Credit (₹)'], rows: [...data.map(({ name, nums: [d, c] }) => [name, r2(d), r2(c)]), ['Total', r2(dr), r2(cr)]] },
      };
    },
    formula: 'Total debit balances should equal total credit balances. Any difference is temporarily put in a suspense account on the shorter side.',
    note: 'A balanced trial balance can still hide errors of omission, commission, principle and compensating errors.',
  },
  {
    id: 'bank-reconciliation-statement', name: 'Bank reconciliation statement',
    desc: 'Reconcile the bank balance as per cash book with the pass book (or the reverse), including overdrafts, with an add/less statement.',
    keywords: 'bank reconciliation statement, brs, cash book, pass book, bank statement, cheques issued not presented, cheques deposited not cleared, overdraft, class 11 accountancy, ts grewal, bcom, ca foundation',
    inputs: [select('from', 'Start from', [['cb', 'Balance as per cash book'], ['pb', 'Balance as per pass book']]), select('side', 'Balance is', [['fav', 'Favourable (cash book Dr / pass book Cr)'], ['od', 'Overdraft']]),
      money('bal', 'Balance', 50000), money('notPresented', 'Cheques issued but not yet presented', 12000), money('notCleared', 'Cheques deposited but not yet credited', 8000),
      money('charges', 'Bank charges debited by bank only', 500), money('interest', 'Interest credited by bank only', 1200), money('direct', 'Direct deposits / collections by bank', 5000),
      money('payments', 'Direct payments by bank (standing instructions)', 3000), money('dishonour', 'Cheques dishonoured (debited by bank only)', 2000)],
    compute({ from, side, bal, notPresented, notCleared, charges, interest, direct, payments, dishonour }) {
      const sign = from === 'cb' ? 1 : -1;
      const items = [['Cheques issued but not presented', notPresented], ['Interest credited by bank', interest], ['Direct deposits by bank', direct],
        ['Cheques deposited but not credited', -notCleared], ['Bank charges', -charges], ['Direct payments by bank', -payments], ['Cheques dishonoured', -dishonour]]
        .map(([l, v]) => [l, sign * v]).filter(([, v]) => v);
      const start = side === 'od' ? -bal : bal;
      const end = start + sum(items.map(([, v]) => v));
      const target = from === 'cb' ? 'pass book' : 'cash book';
      return {
        rows: [M(`Balance as per ${target}`, Math.abs(end)), S('Nature', end >= 0 ? 'Favourable balance' : 'Overdraft'), M('Total added', sum(items.filter(([, v]) => v > 0).map(([, v]) => v))),
          M('Total deducted', -sum(items.filter(([, v]) => v < 0).map(([, v]) => v)))],
        table: { head: ['Particulars', 'Add (₹)', 'Less (₹)'], rows: [[`Balance as per ${from === 'cb' ? 'cash book' : 'pass book'}${side === 'od' ? ' (overdraft)' : ''}`, side === 'od' ? '' : r2(bal), side === 'od' ? r2(bal) : ''],
          ...items.map(([l, v]) => [l, v > 0 ? r2(v) : '', v < 0 ? r2(-v) : '']), [`Balance as per ${target}${end < 0 ? ' (overdraft)' : ''}`, end >= 0 ? r2(end) : '', end < 0 ? r2(-end) : '']] },
      };
    },
    formula: 'From a favourable cash book balance: + cheques issued not presented + bank credits not in cash book − cheques deposited not credited − bank debits not in cash book = pass book balance.\nStarting from the pass book reverses every sign; an overdraft is treated as a negative balance.',
  },
  {
    id: 'inventory-valuation-fifo-lifo', name: 'Inventory valuation (FIFO, LIFO, weighted average)',
    desc: 'Stores ledger with closing stock and cost of goods issued by FIFO, LIFO or moving weighted average from receipts and issues.',
    keywords: 'inventory valuation, stock valuation, fifo, lifo, weighted average, moving average, stores ledger, closing stock, cost of goods sold, material issue pricing, class 11 accountancy, bcom, ca foundation, ca inter costing',
    inputs: [select('method', 'Method', [['fifo', 'FIFO (first in, first out)'], ['lifo', 'LIFO (last in, first out)'], ['avg', 'Weighted average (moving / perpetual)']]),
      area('rows', 'Lines: "Opening/Purchase, qty, rate" or "Issue, qty"', 'Opening, 100, 20\nPurchase, 200, 22\nIssue, 150\nPurchase, 100, 25\nIssue, 180', 'Purchase, 100, 20')],
    compute({ method, rows }) {
      const data = parseRows(rows, { label: 'Line', cols: 2, minCols: 1, max: 200 });
      const txns = data.map(({ name, nums: [qty, rate] }, k) => {
        const out = /^\s*(iss|sale|sold|out|use|cons)/i.test(name);
        if (!(qty > 0)) fail(`Line ${k + 1}: quantity must be positive`);
        if (!out && !(rate >= 0)) fail(`Line ${k + 1}: receipts need a rate ("${name}, qty, rate"); start issue lines with "Issue"`);
        return { type: out ? 'out' : 'in', qty, rate, label: name };
      });
      const v = valueInventory(txns, method);
      return {
        rows: [M('Closing stock value', v.closingValue), R('Closing stock quantity', r4(v.closingQty)), M('Cost of materials issued (COGS)', v.cogs),
          R('Closing stock rate (average)', v.closingQty ? r4(v.closingValue / v.closingQty) : 0, 'num', '₹/unit')],
        table: { head: ['#', 'Particulars', 'Receipt qty', 'Rate', 'Receipt ₹', 'Issue qty', 'Issue ₹', 'Balance qty', 'Balance ₹'],
          rows: v.rows.map((x) => [x.k, x.label, x.inQty || '', x.inQty ? r4(x.inRate) : '', x.inQty ? r2(x.inAmt) : '', x.outQty || '', x.outQty ? r2(x.outAmt) : '', r4(x.qty), r2(x.value)]) },
      };
    },
    formula: 'FIFO issues the oldest layers first; LIFO the newest; weighted average re-computes the average rate after every receipt.\nCOGS = value of issues; closing stock = value of remaining layers.',
    note: 'LIFO is not permitted under Ind AS 2 / AS 2 but is still taught for cost accounting.',
  },
]);

// ---------- Partnership ----------

const partnership = inGroup('Partnership accounts', [
  {
    id: 'partnership-profit-sharing', name: 'Partnership profit sharing (with guarantee)',
    desc: 'Divide profit or loss among partners in their ratio, including a guaranteed minimum profit to one partner and who bears the deficiency.',
    keywords: 'partnership profit sharing, profit and loss appropriation, guaranteed profit, minimum profit guarantee, deficiency, profit sharing ratio, class 12 accountancy, ts grewal, cbse, bcom, ca foundation',
    inputs: [amt('profit', 'Divisible profit (negative = loss)', 120000), text('ratio', 'Profit sharing ratio', '3:2:1'), text('names', 'Partner names (optional, comma separated)', 'A, B, C'),
      int('g', 'Partner given a guarantee (0 = none)', 3, { min: 0, max: 20 }), money('gmin', 'Guaranteed minimum profit', 25000),
      text('bear', 'Deficiency borne in ratio (blank = other partners in their ratio)', '', { help: 'e.g. 3:2:0 — one part per partner' })],
    compute({ profit, ratio, names: nm, g, gmin, bear }) {
      const sh = shares(parseRatio(ratio, { label: 'Profit sharing ratio' })).map(fval);
      const n = sh.length;
      const who = names(nm, n);
      const base = sh.map((s) => profit * s);
      const final = [...base];
      const borne = Array(n).fill(0);
      let deficiency = 0;
      if (g) {
        if (g > n) fail(`There are only ${n} partners in the ratio`);
        deficiency = Math.max(0, gmin - base[g - 1]);
        if (deficiency) {
          const w = bear.trim() ? parseRatio(bear, { label: 'Deficiency ratio' }).map(fval) : sh.map((s, i) => (i === g - 1 ? 0 : s));
          if (w.length !== n) fail(`Deficiency ratio needs ${n} parts, one for each partner`);
          if (w[g - 1]) fail('The guaranteed partner cannot bear their own deficiency');
          const tw = sum(w);
          if (!(tw > 0)) fail('Someone other than the guaranteed partner must bear the deficiency');
          w.forEach((x, i) => { borne[i] = (-deficiency * x) / tw; });
          borne[g - 1] = deficiency;
          borne.forEach((x, i) => { final[i] += x; });
        }
      }
      return {
        rows: [...final.map((x, i) => M(who[i], x)), M('Deficiency met', deficiency)],
        table: { head: ['Partner', 'Share', 'Profit as per ratio', 'Guarantee adjustment', 'Final share'],
          rows: [...sh.map((s, i) => [who[i], `${round(s * 100, 4)}%`, r2(base[i]), r2(borne[i]), r2(final[i])]), ['Total', '100%', r2(sum(base)), r2(sum(borne)), r2(sum(final))]] },
      };
    },
    formula: 'Share = profit × partner\'s ratio ÷ total ratio. If a guaranteed partner\'s share is below the minimum, the deficiency is charged to the other partners in the agreed ratio (default: their own ratio).',
  },
  {
    id: 'interest-on-capital', name: 'Interest on partners\' capital',
    desc: 'Interest on each partner\'s capital with additions or withdrawals during the year, limited to available profit when it falls short.',
    keywords: 'interest on capital, partners capital, product method, additional capital, withdrawal of capital, profit and loss appropriation, insufficient profit, class 12 accountancy, ts grewal, cbse, bcom',
    inputs: [area('rows', 'Partner, opening capital, addition (− for withdrawal, optional), months remaining after the addition (optional)', 'A, 300000, 50000, 6\nB, 200000\nC, 100000, -20000, 3', 'A, 300000, 50000, 6'),
      pa('rate', 'Rate of interest', 10), int('months', 'Months the opening capital was used', 12, { min: 1, max: 12 }),
      amt('profit', 'Net profit available (optional)', 100000, { optional: true, help: 'If profit is less than total interest, it is divided in the ratio of interest' })],
    compute({ rows, rate, months, profit }) {
      const data = parseRows(rows, { label: 'Partner', cols: 3, minCols: 1, max: 50 });
      const ints = data.map(({ nums: [c, add = 0, m = 0] }, k) => {
        if (m < 0 || m > 12) fail(`Partner ${k + 1}: months must be between 0 and 12`);
        return ((c * months + add * m) * rate) / 1200;
      });
      const total = sum(ints);
      const capped = profit != null && profit < total;
      const allowed = capped ? ints.map((x) => (profit > 0 && total > 0 ? (profit * x) / total : 0)) : ints;
      return {
        rows: [M('Total interest on capital', sum(allowed)), ...(capped ? [S('Note', profit > 0 ? 'Profit is less than interest: profit divided in the ratio of interest' : 'No profit: no interest is allowed')] : [])],
        table: { head: ['Partner', 'Interest due', 'Interest allowed'], rows: data.map(({ name }, i) => [name, r2(ints[i]), r2(allowed[i])]) },
      };
    },
    formula: 'Interest = capital × rate × months/12, plus addition × rate × months remaining/12 (withdrawals reduce it).\nUnder the Partnership Act interest on capital is an appropriation, allowed only out of profits.',
  },
  {
    id: 'interest-on-drawings', name: 'Interest on partners\' drawings',
    desc: 'Interest on drawings by the average period for uniform drawings (monthly, quarterly, half-yearly) or by the product method.',
    keywords: 'interest on drawings, average period, product method, monthly drawings beginning end middle, quarterly drawings, 6.5 months, 5.5 months, 7.5 months, 4.5 months, class 12 accountancy, ts grewal, cbse, bcom',
    inputs: [select('mode', 'Method', [['uniform', 'Equal drawings at regular intervals'], ['product', 'Product method (amount, months remaining)'], ['flat', 'Dates not given (6 months)']]),
      money('amt', 'Amount per drawing (total drawings for "dates not given")', 5000), select('freq', 'Interval', [['12', 'Monthly'], ['4', 'Quarterly'], ['2', 'Half-yearly']]),
      select('when', 'Drawn at the', [['begin', 'Beginning of each period'], ['mid', 'Middle of each period'], ['end', 'End of each period']]),
      int('span', 'Over the last … months of the year', 12, { min: 1, max: 12 }), pa('rate', 'Rate of interest', 6),
      area('rows', 'Product method: amount, months remaining till year end', '10000, 9\n5000, 6\n8000, 2', 'Amount, months')],
    compute({ mode, amt: a, freq, when, span, rate, rows }) {
      if (mode === 'product') {
        const data = parseRows(rows, { label: 'Drawing', cols: 2, named: false, max: 200 });
        const prods = data.map(({ nums: [x, m] }, k) => {
          if (m < 0 || m > 12) fail(`Drawing ${k + 1}: months must be between 0 and 12`);
          return [x, m, x * m];
        });
        const p = sum(prods.map((x) => x[2]));
        return {
          rows: [M('Interest on drawings', (p * rate) / 1200), M('Total drawings', sum(prods.map((x) => x[0]))), M('Sum of products', p)],
          table: { head: ['Amount', 'Months', 'Product'], rows: prods.map((x) => x.map(r2)) },
        };
      }
      if (mode === 'flat') return [M('Interest on drawings', (a * rate * 6) / 1200), R('Average period', 6, 'num', 'months')];
      const step = 12 / +freq;
      const n = span / step;
      if (!Number.isInteger(n)) fail(`${span} months is not a whole number of ${{ 12: 'months', 4: 'quarters', 2: 'half-years' }[freq]}`);
      const first = { begin: span, mid: span - step / 2, end: span - step }[when];
      const last = { begin: step, mid: step / 2, end: 0 }[when];
      const avg = (first + last) / 2;
      const total = a * n;
      return [M('Interest on drawings', (total * rate * avg) / 1200), M('Total drawings', total), R('Number of drawings', n, 'int'), R('Average period', avg, 'num', 'months')];
    },
    formula: 'Interest = total drawings × rate × average period / 12. Average period = (months left after first drawing + months left after last) ÷ 2.\nMonthly: beginning 6.5, middle 6, end 5.5 months; quarterly: beginning 7.5, end 4.5 months.',
  },
  {
    id: 'new-profit-sharing-ratio', name: 'New, sacrificing and gaining ratio',
    desc: 'New profit sharing ratio with sacrificing ratio on admission of a partner, or gaining ratio on retirement or death.',
    keywords: 'new profit sharing ratio, sacrificing ratio, gaining ratio, admission of a partner, retirement of a partner, death of a partner, change in profit sharing ratio, class 12 accountancy, ts grewal, cbse, bcom, ca foundation',
    inputs: [select('event', 'Event', [['admit', 'Admission of a new partner'], ['retire', 'Retirement / death of a partner']]),
      text('old', 'Old profit sharing ratio', '3:2'), text('names', 'Partner names (optional)', 'A, B'),
      text('share', 'Admission: new partner\'s share', '1/5', { help: 'Fraction, decimal or %' }), int('who', 'Retirement: retiring partner number', 1, { min: 1, max: 20 }),
      select('method', 'Share taken / given', [['old', 'In the old ratio'], ['equal', 'Equally'], ['given', 'In a given sacrifice / gain ratio'], ['new', 'New ratio is given']]),
      text('r2', 'Given ratio (for the last two options)', '1:1')],
    compute({ event, old, names: nm, share, who, method, r2: given }) {
      const parts = parseRatio(old, { label: 'Old ratio', min: event === 'retire' ? 2 : 1 });
      const n = parts.length;
      const oldS = shares(parts);
      const label = names(nm, n + (event === 'admit' ? 1 : 0));
      const need = (k) => { const g = parseRatio(given, { label: 'Given ratio' }); if (g.length !== k) fail(`Given ratio needs ${k} parts`); return g; };
      let newS;
      let diff;
      let rowsFor;
      if (event === 'admit') {
        if (method === 'new') {
          newS = shares(need(n + 1));
          diff = sacrifices(oldS, newS.slice(0, n));
        } else {
          const s = parseFrac(share, 'New partner\'s share');
          const w = method === 'old' ? parts : method === 'equal' ? parts.map(() => frac(1)) : need(n);
          ({ newShares: newS, sacrifice: diff } = admission(parts, s, w));
        }
        rowsFor = label.map((p, i) => [p, i < n ? fstr(oldS[i]) : '—', i < n ? fstr(diff[i]) : '—', fstr(newS[i])]);
        return {
          rows: [S('New profit sharing ratio', ratioText(newS)), S('Sacrificing ratio', diff.every((d) => fval(d) >= 0) ? ratioText(diff) : 'Some partners gain — see table'),
            S('New partner\'s share', fstr(newS[n]))],
          table: { head: ['Partner', 'Old share', 'Sacrifice (+) / gain (−)', 'New share'], rows: rowsFor },
        };
      }
      if (who > n) fail(`There are only ${n} partners`);
      const rest = oldS.filter((_, i) => i !== who - 1);
      const out = oldS[who - 1];
      let gains;
      if (method === 'new') {
        newS = shares(need(n - 1));
        gains = newS.map((x, i) => fsub(x, rest[i]));
      } else {
        const w = method === 'old' ? rest : method === 'equal' ? rest.map(() => frac(1)) : need(n - 1);
        const tw = fsum(w);
        gains = w.map((x) => fmul(out, fdiv(x, tw)));
        newS = rest.map((x, i) => fadd(x, gains[i]));
      }
      const restNames = label.filter((_, i) => i !== who - 1);
      return {
        rows: [S('New profit sharing ratio', ratioText(newS)), S('Gaining ratio', gains.every((g) => fval(g) >= 0) ? ratioText(gains) : 'Some partners sacrifice — see table'),
          S('Retiring partner\'s share', fstr(out))],
        table: { head: ['Partner', 'Old share', 'Gain (+) / sacrifice (−)', 'New share'], rows: restNames.map((p, i) => [p, fstr(rest[i]), fstr(gains[i]), fstr(newS[i])]) },
      };
    },
    formula: 'Admission: new share = old share − sacrifice; sacrificing ratio = old ratio − new ratio.\nRetirement: new share = old share + share acquired; gaining ratio = new ratio − old ratio (in the old ratio of the continuing partners unless agreed otherwise).',
  },
  {
    id: 'goodwill-valuation', name: 'Goodwill valuation',
    desc: 'Goodwill by average profit, weighted average, super profit, capitalisation (average and super profit) and annuity methods.',
    keywords: 'goodwill valuation, average profit method, weighted average profit, super profit method, capitalisation method, capitalization of super profit, annuity method, years purchase, normal rate of return, class 12 accountancy, ts grewal, cbse, bcom, ca foundation',
    inputs: [area('profits', 'Past profits, oldest first', '80000, 90000, 110000, 120000', '80000, 90000, …'), select('avg', 'Average', [['simple', 'Simple average'], ['weighted', 'Weighted (1, 2, 3 … recent heavier)']]),
      num('yp', 'Years\' purchase', 3, { gt: 0, max: 100 }), money('cap', 'Capital employed (net assets)', 600000), pa('nrr', 'Normal rate of return', 12, { gt: 0 })],
    compute({ profits, avg, yp, cap, nrr }) {
      const p = list(profits, 'Profits', { max: 50 });
      const w = p.map((_, i) => (avg === 'weighted' ? i + 1 : 1));
      const ap = sum(p.map((x, i) => x * w[i])) / sum(w);
      const normal = (cap * nrr) / 100;
      const sp = ap - normal;
      const methods = [['Average profit × years\' purchase', ap * yp], ['Super profit × years\' purchase', sp * yp], ['Capitalisation of average profit', (ap * 100) / nrr - cap],
        ['Capitalisation of super profit', (sp * 100) / nrr], [`Annuity method (${yp} yrs at ${nrr}%)`, sp * pvaf(nrr / 100, yp)]];
      return {
        rows: [M('Average profit', ap), M('Normal profit', normal), M('Super profit', sp), ...methods.map(([l, v]) => M(`Goodwill — ${l}`, v))],
        table: { head: ['Method', 'Goodwill (₹)'], rows: methods.map(([l, v]) => [l, r2(v)]) },
      };
    },
    formula: 'Average profit method: goodwill = average profit × years\' purchase. Super profit = average profit − capital employed × NRR.\nCapitalisation: average profit × 100/NRR − capital employed; super profit × 100/NRR. Annuity: super profit × PVAF(NRR, years).',
    note: 'A negative goodwill means the firm earns less than the normal return (no goodwill).',
  },
  {
    id: 'revaluation-account', name: 'Revaluation account',
    desc: 'Profit or loss on revaluation of assets and liabilities and each partner\'s share, for admission, retirement or change in ratio.',
    keywords: 'revaluation account, profit and loss adjustment account, revaluation of assets and liabilities, revaluation profit, revaluation loss, admission, retirement, class 12 accountancy, ts grewal, cbse, bcom',
    inputs: [area('rows', 'Item, change (+ gain: asset up / liability down; − loss)', 'Building appreciated, 50000\nStock reduced, -8000\nProvision for doubtful debts, -2000\nCreditors written back, 3000', 'Item, amount'),
      text('ratio', 'Old profit sharing ratio', '3:2'), text('names', 'Partner names (optional)', 'A, B')],
    compute({ rows, ratio, names: nm }) {
      const data = parseRows(rows, { label: 'Item', cols: 1, max: 200 });
      const gain = sum(data.filter((x) => x.nums[0] > 0).map((x) => x.nums[0]));
      const loss = -sum(data.filter((x) => x.nums[0] < 0).map((x) => x.nums[0]));
      const net = gain - loss;
      const sh = shares(parseRatio(ratio, { label: 'Ratio' })).map(fval);
      const who = names(nm, sh.length);
      return {
        rows: [M(net >= 0 ? 'Revaluation profit' : 'Revaluation loss', Math.abs(net)), ...sh.map((s, i) => M(`${who[i]}'s share`, net * s)), M('Total gains (Cr side)', gain), M('Total losses (Dr side)', loss)],
        table: { head: ['Item', 'Dr (loss)', 'Cr (gain)'], rows: [...data.map(({ name, nums: [v] }) => [name, v < 0 ? r2(-v) : '', v > 0 ? r2(v) : '']), ['Totals', r2(loss), r2(gain)]] },
      };
    },
    formula: 'Revaluation profit/loss = increases in assets + decreases in liabilities − decreases in assets − increases in liabilities; shared in the old ratio.',
  },
]);

// ---------- Company accounts & analysis ----------

const company = inGroup('Financial statement analysis', [
  {
    id: 'share-issue-calculator', group: 'Company accounts', name: 'Issue of shares (application to calls)',
    desc: 'Share capital, securities premium and money due at application, allotment and calls, with pro-rata or refunded oversubscription.',
    keywords: 'issue of shares, share application, allotment, first call, final call, securities premium, oversubscription, pro rata allotment, excess application money, class 12 accountancy, company accounts, ts grewal, cbse, bcom, ca foundation',
    inputs: [int('offered', 'Shares offered', 100000, { min: 1, max: 1e10 }), int('applied', 'Shares applied for', 130000, { min: 0, max: 1e10 }),
      pos('face', 'Face value per share', 10, { unit: '₹' }), amt('prem', 'Premium per share (negative = discount)', 2),
      money('app', 'Due on application', 3), money('allot', 'Due on allotment (incl. premium)', 5), money('call1', 'First call', 2), money('call2', 'Final call', 2),
      select('excess', 'Excess applications', [['prorata', 'Pro-rata: adjust excess towards allotment'], ['refund', 'Rejected and refunded']])],
    compute({ offered, applied, face, prem, app, allot, call1, call2, excess }) {
      if (Math.abs(app + allot + call1 + call2 - face - prem) > 1e-6) fail(`Instalments must add up to the issue price ₹${r2(face + prem)} (face value + premium)`);
      if (face + prem <= 0) fail('Issue price must be positive');
      const allotted = Math.min(applied, offered);
      const surplus = Math.max(0, applied - offered) * app;
      const adjust = excess === 'prorata' ? Math.min(surplus, allotted * allot) : 0;
      const stages = [['Application', allotted * app], ['Allotment', allotted * allot], ['First call', allotted * call1], ['Final call', allotted * call2]];
      return {
        rows: [M('Share capital (called and paid)', allotted * face), M(prem >= 0 ? 'Securities premium' : 'Discount on issue', Math.abs(allotted * prem)), M('Application money received', applied * app),
          M('Excess application money refunded', surplus - adjust), M('Excess adjusted towards allotment', adjust), M('Cash due on allotment', allotted * allot - adjust), R('Shares allotted', allotted, 'int')],
        table: { head: ['Stage', 'Per share', 'Amount due', 'Cash received'], rows: stages.map(([l, v], i) => [l, r2([app, allot, call1, call2][i]), r2(v), r2(i === 0 ? applied * app - (surplus - adjust) - adjust : i === 1 ? v - adjust : v)]) },
        note: applied < offered ? 'Undersubscribed: allotment is valid only if the minimum subscription (90% under SEBI rules) is received.' : undefined,
      };
    },
    formula: 'Share capital = shares allotted × face value; securities premium = shares allotted × premium.\nPro-rata: excess application money is used towards allotment dues; any balance is refunded.',
    note: 'Under the Companies Act 2013 shares cannot be issued at a discount except sweat equity shares.',
  },
  {
    id: 'share-forfeiture-reissue', group: 'Company accounts', name: 'Forfeiture and reissue of shares',
    desc: 'Amount forfeited, discount on reissue and the gain transferred to capital reserve when forfeited shares are reissued.',
    keywords: 'forfeiture of shares, reissue of forfeited shares, share forfeiture account, capital reserve, discount on reissue, calls in arrears, class 12 accountancy, company accounts, ts grewal, cbse, bcom, ca foundation',
    inputs: [int('n', 'Shares forfeited', 1000, { min: 1, max: 1e10 }), pos('called', 'Called-up value per share', 10, { unit: '₹' }),
      money('paid', 'Amount paid per share before forfeiture (excl. premium)', 6), int('m', 'Shares reissued', 800, { min: 0, max: 1e10 }),
      money('price', 'Reissue price per share', 8), pos('pu', 'Reissued as paid up per share', 10, { unit: '₹' })],
    compute({ n, called, paid, m, price, pu }) {
      if (paid > called) fail('Amount paid cannot exceed the called-up value');
      if (m > n) fail('Cannot reissue more shares than were forfeited');
      const disc = Math.max(0, pu - price);
      if (disc > paid + 1e-9) fail(`Discount on reissue (₹${r2(disc)}/share) cannot exceed the amount forfeited (₹${r2(paid)}/share)`);
      const forfeited = n * paid;
      return [M('Capital reserve (gain on reissue)', m * (paid - disc)), M('Share forfeiture account (on forfeiture)', forfeited), M('Calls in arrears / unpaid', n * (called - paid)),
        M('Discount on reissue', m * disc), M('Securities premium on reissue', m * Math.max(0, price - pu)), M('Balance left in forfeiture account', (n - m) * paid)];
    },
    formula: 'Forfeited amount = shares × amount paid. On reissue, discount (paid-up − price) is debited to share forfeiture.\nCapital reserve = forfeited amount on reissued shares − discount on reissue.',
  },
  {
    id: 'ratio-analysis', name: 'Ratio analysis (all key ratios)',
    desc: 'Liquidity, solvency, turnover and profitability ratios — current, quick, D/E, interest cover, DSCR, turnover days, ROCE, ROE and more.',
    keywords: 'ratio analysis, accounting ratios, financial ratios, current ratio, quick ratio, liquid ratio, cash ratio, debt equity, proprietary ratio, interest coverage, dscr, inventory turnover, debtors turnover, creditors turnover, working capital turnover, roce, roi, roe, roa, gross profit ratio, net profit ratio, operating ratio, class 12 accountancy, cbse, bcom, ca foundation, ca inter, mba',
    inputs: [money('sales', 'Revenue from operations (net sales)', 2000000), money('cogs', 'Cost of revenue from operations (COGS)', 1200000),
      money('opex', 'Operating expenses (excluding COGS, interest)', 400000), money('other', 'Other (non-operating) income', 20000), money('int', 'Interest (finance cost)', 60000),
      money('tax', 'Tax', 90000), money('dep', 'Depreciation (included in expenses)', 80000), money('principal', 'Principal repaid during the year', 100000),
      money('inv', 'Inventory (average)', 250000), money('rec', 'Trade receivables (average)', 300000), money('cash', 'Cash, bank and marketable securities', 150000),
      money('oca', 'Other current assets (prepaid etc.)', 50000), money('pay', 'Trade payables (average)', 180000), money('ocl', 'Other current liabilities', 120000),
      money('ltd', 'Long-term debt', 500000), money('eq', 'Shareholders\' funds (equity)', 1000000), money('purch', 'Net credit purchases (optional, default = COGS)', 0, { optional: true })],
    compute(v) {
      const ca = v.inv + v.rec + v.cash + v.oca;
      const cl = v.pay + v.ocl;
      const ta = v.eq + v.ltd + cl;
      const ce = v.eq + v.ltd;
      const gp = v.sales - v.cogs;
      const op = gp - v.opex;
      const ebit = op + v.other;
      const pat = ebit - v.int - v.tax;
      const purch = v.purch || v.cogs;
      const t = (x) => div(365, x);
      const r = {
        current: div(ca, cl), quick: div(v.rec + v.cash, cl), cashR: div(v.cash, cl), de: div(v.ltd, v.eq), prop: div(v.eq, ta), dce: div(v.ltd, ce), ic: div(ebit, v.int),
        dscr: div(pat + v.dep + v.int, v.int + v.principal), it: div(v.cogs, v.inv), rt: div(v.sales, v.rec), pt: div(purch, v.pay), wct: div(v.sales, ca - cl), tat: div(v.sales, ta),
      };
      const pc = (x, y) => (y ? (x / y) * 100 : null);
      const dio = t(r.it);
      const dso = t(r.rt);
      const dpo = t(r.pt);
      const ccc = dio != null && dso != null && dpo != null ? dio + dso - dpo : null;
      const lines = [
        ['Liquidity', 'Current ratio', r.current, 'CA ÷ CL'], ['Liquidity', 'Quick (liquid) ratio', r.quick, '(CA − inventory − prepaid) ÷ CL'], ['Liquidity', 'Cash ratio', r.cashR, 'Cash & securities ÷ CL'],
        ['Solvency', 'Debt–equity ratio', r.de, 'Long-term debt ÷ equity'], ['Solvency', 'Debt to capital employed', r.dce, 'LTD ÷ (LTD + equity)'], ['Solvency', 'Proprietary ratio', r.prop, 'Equity ÷ total assets'],
        ['Solvency', 'Total assets to debt', div(ta, v.ltd), 'Total assets ÷ LTD'], ['Solvency', 'Interest coverage (times)', r.ic, 'EBIT ÷ interest'], ['Solvency', 'Debt service coverage (DSCR)', r.dscr, '(PAT + dep + interest) ÷ (interest + principal)'],
        ['Activity', 'Inventory turnover (times)', r.it, 'COGS ÷ average inventory'], ['Activity', 'Inventory days', dio, '365 ÷ inventory turnover'],
        ['Activity', 'Receivables turnover (times)', r.rt, 'Credit sales ÷ average receivables'], ['Activity', 'Collection period (days)', dso, '365 ÷ receivables turnover'],
        ['Activity', 'Payables turnover (times)', r.pt, 'Credit purchases ÷ average payables'], ['Activity', 'Payment period (days)', dpo, '365 ÷ payables turnover'],
        ['Activity', 'Cash conversion cycle (days)', ccc, 'Inventory + collection − payment days'], ['Activity', 'Working capital turnover', r.wct, 'Sales ÷ (CA − CL)'], ['Activity', 'Total asset turnover', r.tat, 'Sales ÷ total assets'],
        ['Profitability', 'Gross profit ratio %', pc(gp, v.sales), 'GP ÷ sales × 100'], ['Profitability', 'Operating ratio %', pc(v.cogs + v.opex, v.sales), '(COGS + operating expenses) ÷ sales × 100'],
        ['Profitability', 'Operating profit ratio %', pc(op, v.sales), 'Operating profit ÷ sales × 100'], ['Profitability', 'Net profit ratio %', pc(pat, v.sales), 'PAT ÷ sales × 100'],
        ['Profitability', 'Return on capital employed (ROCE / ROI) %', pc(ebit, ce), 'EBIT ÷ (equity + LTD) × 100'], ['Profitability', 'Return on equity (ROE) %', pc(pat, v.eq), 'PAT ÷ equity × 100'],
        ['Profitability', 'Return on assets (ROA) %', pc(pat, ta), 'PAT ÷ total assets × 100'],
      ];
      const shown = (label, x) => (x == null ? S(label, 'n/a (division by zero)') : R(label, r4(x)));
      return {
        rows: [shown('Current ratio', r.current), shown('Quick ratio', r.quick), shown('Debt–equity ratio', r.de), shown('Interest coverage', r.ic), shown('ROCE %', pc(ebit, ce)),
          shown('Net profit ratio %', pc(pat, v.sales)), M('Profit after tax', pat), M('EBIT', ebit), M('Total assets (= equity + LTD + CL)', ta)],
        table: { head: ['Type', 'Ratio', 'Value', 'Formula'], rows: lines.map(([g, l, x, f]) => [g, l, cell(x, 2), f]) },
      };
    },
    formula: 'Total assets are taken as equity + long-term debt + current liabilities; capital employed = equity + long-term debt. EBIT = sales − COGS − operating expenses + other income.\nUse average figures for inventory, receivables and payables where available (CBSE / ICAI convention).',
    note: 'All sales and purchases are treated as credit unless you enter credit purchases separately.',
  },
  {
    id: 'common-size-statement', name: 'Common-size statement',
    desc: 'Express every line of an income statement or balance sheet as a percentage of a base (revenue or total).',
    keywords: 'common size statement, common size income statement, common size balance sheet, vertical analysis, percentage of revenue, percentage of total assets, class 12 accountancy, cbse, bcom, mba',
    inputs: [area('rows', 'Item, amount (one per line)', 'Revenue from operations, 1000000\nCost of materials consumed, 550000\nEmployee benefit expenses, 120000\nDepreciation, 40000\nOther expenses, 90000\nProfit before tax, 200000', 'Item, amount'),
      select('base', 'Base (100%)', [['first', 'First line (e.g. revenue)'], ['total', 'Sum of all lines (e.g. total assets)'], ['last', 'Last line (e.g. total)']])],
    compute({ rows, base }) {
      const data = parseRows(rows, { label: 'Item', cols: 1, max: 300 });
      const b = base === 'first' ? data[0].nums[0] : base === 'last' ? data[data.length - 1].nums[0] : sum(data.map((x) => x.nums[0]));
      if (!b) fail('The base amount must not be zero');
      return {
        rows: [M('Base amount (100%)', b), R('Lines', data.length, 'int')],
        table: { head: ['Item', 'Amount (₹)', '% of base'], rows: data.map(({ name, nums: [x] }) => [name, r2(x), round((x / b) * 100, 2)]) },
      };
    },
    formula: 'Common-size % = item ÷ base × 100 (base = revenue from operations for the income statement, total of balance sheet for the balance sheet).',
  },
  {
    id: 'comparative-statement', name: 'Comparative statement',
    desc: 'Absolute and percentage change of every item between two years for a comparative income statement or balance sheet.',
    keywords: 'comparative statement, comparative income statement, comparative balance sheet, horizontal analysis, absolute change, percentage change, year on year, class 12 accountancy, cbse, bcom, mba',
    inputs: [area('rows', 'Item, previous year, current year', 'Revenue from operations, 800000, 1000000\nOther income, 20000, 15000\nExpenses, 600000, 720000\nProfit before tax, 220000, 295000\nTax @ 30%, 66000, 88500', 'Item, year 1, year 2')],
    compute({ rows }) {
      const data = parseRows(rows, { label: 'Item', cols: 2, max: 300 });
      const t1 = sum(data.map((x) => x.nums[0]));
      const t2 = sum(data.map((x) => x.nums[1]));
      return {
        rows: [R('Items compared', data.length, 'int'), S('Largest % increase', (() => {
          const ok = data.filter((x) => x.nums[0]);
          if (!ok.length) return 'n/a';
          const best = ok.reduce((a, x) => ((x.nums[1] - x.nums[0]) / Math.abs(x.nums[0]) > (a.nums[1] - a.nums[0]) / Math.abs(a.nums[0]) ? x : a));
          return `${best.name} (${round(((best.nums[1] - best.nums[0]) / Math.abs(best.nums[0])) * 100, 2)}%)`;
        })())],
        table: { head: ['Item', 'Previous year', 'Current year', 'Absolute change', '% change'],
          rows: [...data.map(({ name, nums: [a, b] }) => [name, r2(a), r2(b), r2(b - a), a ? round(((b - a) / Math.abs(a)) * 100, 2) : '—']), ['Column total', r2(t1), r2(t2), r2(t2 - t1), t1 ? round(((t2 - t1) / Math.abs(t1)) * 100, 2) : '—']] },
      };
    },
    formula: 'Absolute change = current − previous. % change = absolute change ÷ previous × 100.',
  },
  {
    id: 'cash-flow-operating-activities', name: 'Cash flow from operating activities (indirect method)',
    desc: 'Net cash from operating activities by the indirect method (AS 3 / Ind AS 7): profit adjusted for non-cash items and working capital.',
    keywords: 'cash flow statement, cash from operating activities, indirect method, as 3, ind as 7, operating profit before working capital changes, depreciation add back, increase in debtors, decrease in creditors, class 12 accountancy, cbse, bcom, ca foundation, ca inter',
    inputs: [amt('npbt', 'Net profit before tax and extraordinary items', 300000), money('noncash', 'Depreciation, amortisation and write-offs', 60000),
      amt('sale', 'Loss (+) / profit (−) on sale of non-current assets', -10000), money('fin', 'Finance cost (interest paid)', 25000), money('invinc', 'Interest and dividend received (investment income)', 15000),
      area('ca', 'Current assets: item, previous year, current year', 'Trade receivables, 120000, 150000\nInventories, 90000, 80000\nPrepaid expenses, 5000, 7000', 'Item, previous, current'),
      area('cl', 'Current liabilities: item, previous year, current year', 'Trade payables, 70000, 85000\nOutstanding expenses, 10000, 8000', 'Item, previous, current'),
      money('taxpaid', 'Income tax paid (net of refund)', 70000)],
    compute({ npbt, noncash, sale, fin, invinc, ca, cl, taxpaid }) {
      const caR = ca.trim() ? parseRows(ca, { label: 'Current asset', cols: 2, max: 100 }) : [];
      const clR = cl.trim() ? parseRows(cl, { label: 'Current liability', cols: 2, max: 100 }) : [];
      const opbwc = npbt + noncash + sale + fin - invinc;
      const steps = [['Net profit before tax', npbt], ['Add: depreciation / amortisation / write-offs', noncash], ['Add: loss (or less: profit) on sale of assets', sale],
        ['Add: finance cost', fin], ['Less: interest and dividend received', -invinc], ['Operating profit before working capital changes', opbwc]];
      const wc = [...caR.map(({ name, nums: [a, b] }) => [`${b > a ? 'Less: increase' : 'Add: decrease'} in ${name}`, a - b]),
        ...clR.map(({ name, nums: [a, b] }) => [`${b > a ? 'Add: increase' : 'Less: decrease'} in ${name}`, b - a])];
      const gen = opbwc + sum(wc.map(([, x]) => x));
      const cfo = gen - taxpaid;
      return {
        rows: [M('Net cash from operating activities', cfo), M('Operating profit before working capital changes', opbwc), M('Cash generated from operations', gen), M('Net working capital adjustment', gen - opbwc)],
        table: { head: ['Particulars', '₹'], rows: [...steps, ...wc, ['Cash generated from operations', gen], ['Less: income tax paid', -taxpaid], ['Net cash from operating activities', cfo]].map(([l, x]) => [l, r2(x)]) },
      };
    },
    formula: 'CFO = net profit before tax + non-cash and non-operating expenses − non-operating income ± working capital changes − tax paid.\nIncrease in current assets / decrease in current liabilities reduce cash; the reverse adds cash.',
    note: 'Use the figure before tax and extraordinary items; for a financial enterprise interest and dividends are operating items.',
  },
]);

// ---------- Cost accounting ----------

const VAR_HEAD = ['Variance', '₹', 'F / A'];
const varTable = (items) => ({ head: VAR_HEAD, rows: items.map(([l, v]) => [l, r2(Math.abs(v)), fav(v)]) });

const cost = inGroup('Cost accounting', [
  {
    id: 'cost-sheet', name: 'Cost sheet',
    desc: 'Cost sheet with prime cost, works cost, cost of production, cost of goods sold, cost of sales, profit and per-unit figures.',
    keywords: 'cost sheet, statement of cost, prime cost, works cost, factory cost, cost of production, cost of goods sold, cost of sales, total cost, profit on cost, profit on sales, ca foundation, ca inter costing, bcom cost accounting, cma',
    inputs: [money('omat', 'Opening stock of raw materials', 20000), money('purch', 'Purchases of raw materials (incl. carriage inwards)', 180000), money('cmat', 'Closing stock of raw materials', 25000),
      money('wages', 'Direct wages', 90000), money('dexp', 'Direct expenses', 10000), money('foh', 'Factory overheads', 60000), money('owip', 'Opening work-in-progress', 15000),
      money('cwip', 'Closing work-in-progress', 10000), money('scrap', 'Sale of scrap', 2000), money('aoh', 'Office and administration overheads', 30000),
      money('ofg', 'Opening finished goods', 25000), money('cfg', 'Closing finished goods', 35000), money('sdoh', 'Selling and distribution overheads', 22000),
      pos('made', 'Units produced', 10000), pos('sold', 'Units sold', 9500), select('pmode', 'Profit', [['cost', '% on cost of sales'], ['sales', '% on sales'], ['value', 'Sales value given']]),
      amt('pval', 'Profit % or sales value', 20, { unit: '' })],
    compute(v) {
      const mat = v.omat + v.purch - v.cmat;
      const prime = mat + v.wages + v.dexp;
      const works = prime + v.foh + v.owip - v.cwip - v.scrap;
      const cop = works + v.aoh;
      const cogs = cop + v.ofg - v.cfg;
      const cos = cogs + v.sdoh;
      let sales;
      if (v.pmode === 'value') sales = v.pval;
      else if (v.pmode === 'cost') sales = cos * (1 + v.pval / 100);
      else {
        if (v.pval >= 100) fail('Profit on sales must be below 100%');
        sales = cos / (1 - v.pval / 100);
      }
      const profit = sales - cos;
      const stages = [['Direct materials consumed', mat, 'made'], ['Prime cost', prime, 'made'], ['Works / factory cost', works, 'made'], ['Cost of production', cop, 'made'],
        ['Cost of goods sold', cogs, 'sold'], ['Cost of sales (total cost)', cos, 'sold'], ['Profit', profit, 'sold'], ['Sales', sales, 'sold']];
      return {
        rows: [M('Cost of sales', cos), M('Profit', profit), M('Sales', sales), M('Cost of production per unit', cop / v.made), M('Cost of sales per unit', cos / v.sold), M('Selling price per unit', sales / v.sold)],
        table: { head: ['Particulars', 'Total (₹)', 'Per unit (₹)'], rows: stages.map(([l, x, u]) => [l, r2(x), r2(x / v[u])]) },
      };
    },
    formula: 'Materials consumed = opening + purchases − closing. Prime cost = materials + direct wages + direct expenses.\nWorks cost = prime cost + factory OH + opening WIP − closing WIP − scrap. Cost of production = works cost + office & admin OH.\nCOGS = cost of production + opening FG − closing FG. Cost of sales = COGS + selling & distribution OH.',
    note: 'Per-unit figures up to cost of production use units produced; later stages use units sold.',
  },
  {
    id: 'marginal-costing-cvp', group: 'Management accounting', name: 'Marginal costing and CVP analysis',
    desc: 'Contribution, P/V ratio, break-even point, margin of safety, sales for a target profit and angle of incidence.',
    keywords: 'marginal costing, cvp analysis, cost volume profit, contribution, p/v ratio, profit volume ratio, break even point, bep, margin of safety, angle of incidence, target profit, ca foundation, ca inter costing, cma, bcom, mba',
    inputs: [select('mode', 'Data', [['unit', 'Price, variable cost per unit and fixed cost'], ['two', 'Sales and profit of two periods']]),
      pos('price', 'Selling price per unit', 50, { unit: '₹' }), money('vc', 'Variable cost per unit', 30), money('fc', 'Fixed cost', 200000), num('units', 'Actual sales (units)', 15000, { min: 0, max: BIG }),
      money('s1', 'Two periods: sales in period 1', 500000), amt('p1', 'Profit in period 1', 40000), money('s2', 'Two periods: sales in period 2', 600000), amt('p2', 'Profit in period 2', 60000),
      amt('target', 'Target profit', 150000)],
    compute({ mode, price, vc, fc, units, s1, p1, s2, p2, target }) {
      let pv;
      let F;
      let sales;
      const rows = [];
      if (mode === 'unit') {
        if (vc >= price) fail('Selling price must exceed variable cost per unit');
        pv = (price - vc) / price;
        F = fc;
        sales = units * price;
        rows.push(M('Contribution per unit', price - vc), R('Break-even point (units)', r4(F / (price - vc))), R('Units for target profit', r4((F + target) / (price - vc))));
      } else {
        if (s1 === s2) fail('Sales of the two periods must differ');
        pv = (p2 - p1) / (s2 - s1);
        if (!(pv > 0 && pv < 1)) fail('These figures give a P/V ratio outside 0–100%; check them');
        F = s2 * pv - p2;
        sales = s2;
      }
      const bep = F / pv;
      const profit = sales * pv - F;
      const mos = sales - bep;
      return {
        rows: [M('Break-even sales (₹)', bep), PC('P/V ratio', pv * 100), M('Contribution at actual sales', sales * pv), M('Profit at actual sales', profit), M('Margin of safety (₹)', mos),
          PC('Margin of safety %', sales ? (mos / sales) * 100 : 0), M('Sales for target profit (₹)', (F + target) / pv), ...rows, M('Fixed cost', F),
          R('Angle of incidence', round((Math.atan(pv) * 180) / Math.PI, 2), 'num', '°')],
      };
    },
    formula: 'Contribution = sales − variable cost; P/V ratio = contribution ÷ sales (or Δprofit ÷ Δsales).\nBEP (₹) = fixed cost ÷ P/V ratio; BEP (units) = fixed cost ÷ contribution per unit. Margin of safety = actual − BEP sales = profit ÷ P/V ratio.\nSales for target profit = (fixed cost + target) ÷ P/V ratio. Angle of incidence: tan θ = profit ÷ margin of safety = P/V ratio.',
    note: 'The angle of incidence assumes sales and cost are plotted on the same scale.',
  },
  {
    id: 'labour-incentive-plans', name: 'Labour incentive plans (Halsey, Rowan, Taylor, Merrick)',
    desc: 'Worker earnings under time rate, piece rate, Halsey, Rowan, Taylor differential piece rate, Merrick and Gantt plans.',
    keywords: 'halsey premium plan, rowan plan, taylor differential piece rate, merrick multiple piece rate, gantt task bonus, incentive wage plans, time saved bonus, labour cost, ca foundation, ca inter costing, cma, bcom cost accounting',
    inputs: [pos('tt', 'Time taken', 40, { unit: 'hours' }), pos('rate', 'Time rate per hour', 50, { unit: '₹' }), pos('std', 'Standard time per unit', 0.5, { unit: 'hours' }),
      num('units', 'Units produced', 96, { min: 0, max: BIG }), pct('halsey', 'Halsey bonus share of time saved', 50)],
    compute({ tt, rate, std, units, halsey }) {
      const ta = units * std;
      const saved = Math.max(0, ta - tt);
      const eff = (ta / tt) * 100;
      const piece = units * std * rate;
      const time = tt * rate;
      const plans = [
        ['Time rate', time], ['Straight piece rate', piece], [`Halsey (${halsey}% of time saved)`, time + (halsey / 100) * saved * rate],
        ['Rowan', time + (ta ? (saved / ta) * tt * rate : 0)], [`Taylor (${eff < 100 ? '83' : '125'}% of piece rate)`, piece * (eff < 100 ? 0.83 : 1.25)],
        [`Merrick (${eff <= 83 ? 100 : eff <= 100 ? 110 : 120}% of piece rate)`, piece * (eff <= 83 ? 1 : eff <= 100 ? 1.1 : 1.2)], ['Gantt task bonus', eff < 100 ? time : piece * 1.2],
      ];
      return {
        rows: [PC('Efficiency', eff), R('Time allowed', r4(ta), 'num', 'hours'), R('Time saved', r4(saved), 'num', 'hours'), ...plans.map(([l, x]) => M(l, x))],
        table: { head: ['Plan', 'Earnings (₹)', 'Effective rate per hour (₹)'], rows: plans.map(([l, x]) => [l, r2(x), r2(x / tt)]) },
      };
    },
    formula: 'Time allowed = units × standard time; efficiency = time allowed ÷ time taken.\nHalsey = TT × R + 50% × time saved × R. Rowan = TT × R + (time saved ÷ time allowed) × TT × R.\nTaylor: 83% of piece rate below standard, 125% at or above. Merrick: normal piece rate up to 83% efficiency, 110% for 83–100%, 120% above 100%.',
  },
  {
    id: 'machine-hour-rate', name: 'Machine hour rate',
    desc: 'Comprehensive machine hour rate from depreciation, power, repairs and standing charges like rent, insurance and supervision.',
    keywords: 'machine hour rate, mhr, overhead absorption, standing charges, machine expenses, depreciation per hour, power cost, ca foundation, ca inter costing, cma, bcom cost accounting',
    inputs: [money('cost', 'Machine cost (incl. installation)', 500000), money('scrap', 'Scrap value', 20000), pos('life', 'Working life', 40000, { unit: 'hours' }),
      pos('hours', 'Working hours per year', 2000), num('kw', 'Power used per hour', 10, { unit: 'units', min: 0, max: 1e6 }), money('tariff', 'Power rate per unit', 8),
      money('repairs', 'Repairs and maintenance per year', 24000), money('other', 'Other machine expenses per year (oil, stores)', 6000),
      money('rent', 'Rent and rates share per year', 18000), money('ins', 'Insurance per year', 6000), money('sup', 'Supervision and lighting share per year', 30000)],
    compute({ cost: c, scrap, life, hours, kw, tariff, repairs, other, rent, ins, sup }) {
      if (scrap > c) fail('Scrap value cannot exceed machine cost');
      const items = [['Depreciation', (c - scrap) / life, 'Machine expense'], ['Power', kw * tariff, 'Machine expense'], ['Repairs and maintenance', repairs / hours, 'Machine expense'],
        ['Other machine expenses', other / hours, 'Machine expense'], ['Rent and rates', rent / hours, 'Standing charge'], ['Insurance', ins / hours, 'Standing charge'],
        ['Supervision and lighting', sup / hours, 'Standing charge']];
      const mhr = sum(items.map((x) => x[1]));
      const standing = sum(items.filter((x) => x[2] === 'Standing charge').map((x) => x[1]));
      return {
        rows: [R('Machine hour rate', r4(mhr), 'num', '₹/hour'), R('Standing charges per hour', r4(standing), 'num', '₹/hour'), R('Machine expenses per hour', r4(mhr - standing), 'num', '₹/hour'),
          M('Annual cost at normal hours', mhr * hours)],
        table: { head: ['Item', 'Type', '₹ per hour'], rows: items.map(([l, x, t]) => [l, t, r4(x)]) },
      };
    },
    formula: 'Machine hour rate = standing charges per hour (fixed costs ÷ working hours) + machine expenses per hour (depreciation (cost − scrap)/life hours, power, repairs, …).',
  },
  {
    id: 'overhead-absorption-rate', name: 'Overhead absorption rate',
    desc: 'Overhead absorption rate on labour or machine hours, prime cost, wages, materials or units; job overhead and under/over-absorption.',
    keywords: 'overhead absorption rate, oar, predetermined overhead rate, labour hour rate, machine hour, percentage of prime cost, direct wages, under absorption, over absorption, ca foundation, ca inter costing, cma, bcom',
    inputs: [money('oh', 'Budgeted overheads', 600000), select('base', 'Absorption base', [['lh', 'Direct labour hours'], ['mh', 'Machine hours'], ['pc', '% of prime cost'], ['dw', '% of direct wages'], ['dm', '% of direct materials'], ['u', 'Per unit of output']]),
      pos('budget', 'Budgeted base (hours, ₹ or units)', 40000), num('job', 'Job / product base', 120, { min: 0, max: BIG }),
      num('actBase', 'Actual base for the period (optional)', 42000, { min: 0, max: BIG, optional: true }), money('actOh', 'Actual overheads incurred (optional)', 615000, { optional: true })],
    compute({ oh, base, budget, job, actBase, actOh }) {
      const pctBase = ['pc', 'dw', 'dm'].includes(base);
      const rate = oh / budget;
      const rows = [pctBase ? PC('Absorption rate', rate * 100) : R('Absorption rate', r4(rate), 'num', `₹ per ${{ lh: 'labour hour', mh: 'machine hour', u: 'unit' }[base]}`), M('Overhead charged to the job', rate * job)];
      if (actBase != null && actOh != null) {
        const absorbed = rate * actBase;
        const d = absorbed - actOh;
        rows.push(M('Overheads absorbed', absorbed), M(d >= 0 ? 'Over-absorption' : 'Under-absorption', Math.abs(d)));
      }
      return rows;
    },
    formula: 'Absorption rate = budgeted overheads ÷ budgeted base. Overhead charged = rate × base used by the job.\nAbsorbed − actual overheads: positive = over-absorbed, negative = under-absorbed.',
  },
  {
    id: 'material-variances', group: 'Management accounting', name: 'Material cost variances (price, usage, mix, yield)',
    desc: 'Material cost, price, usage, mix and yield (sub-usage) variances for one or more materials with favourable/adverse flags.',
    keywords: 'material cost variance, material price variance, material usage variance, material quantity variance, material mix variance, material yield variance, sub usage variance, standard costing, mcv, mpv, muv, ca inter costing, cma, bcom',
    inputs: [area('rows', 'Material, std qty for actual output, std price, actual qty, actual price', 'A, 800, 10, 900, 9\nB, 400, 20, 350, 22', 'Material, SQ, SP, AQ, AP')],
    compute({ rows }) {
      const data = parseRows(rows, { label: 'Material', cols: 4, max: 50 });
      if (data.some(({ nums }) => nums.some((x) => x < 0))) fail('Quantities and prices must not be negative');
      const tsq = sum(data.map((x) => x.nums[0]));
      const taq = sum(data.map((x) => x.nums[2]));
      if (!(tsq > 0)) fail('Total standard quantity must be positive');
      const per = data.map(({ name, nums: [sq, sp, aq, ap] }) => {
        const rsq = (taq * sq) / tsq;
        return { name, cost: sq * sp - aq * ap, price: aq * (sp - ap), usage: sp * (sq - aq), mix: sp * (rsq - aq), yieldV: sp * (sq - rsq), rsq };
      });
      const T = (k) => sum(per.map((x) => x[k]));
      const tot = [['Material cost variance', T('cost')], ['Material price variance', T('price')], ['Material usage variance', T('usage')], ['  Mix variance', T('mix')], ['  Yield (sub-usage) variance', T('yieldV')]];
      return {
        rows: tot.map(([l, v]) => VR(l.trim(), v)),
        table: { head: ['Material', 'Revised std qty', 'Cost', 'Price', 'Usage', 'Mix', 'Yield'],
          rows: [...per.map((x) => [x.name, r4(x.rsq), ...['cost', 'price', 'usage', 'mix', 'yieldV'].map((k) => `${r2(Math.abs(x[k]))} ${fav(x[k])}`)]),
            ['Total', r4(taq), ...['cost', 'price', 'usage', 'mix', 'yieldV'].map((k) => `${r2(Math.abs(T(k)))} ${fav(T(k))}`)]] },
      };
    },
    formula: 'MCV = SQ·SP − AQ·AP = price + usage. Price = AQ(SP − AP). Usage = SP(SQ − AQ) = mix + yield.\nMix = SP(RSQ − AQ), RSQ = total AQ × standard mix share. Yield = SP(SQ − RSQ). Positive = favourable (F), negative = adverse (A).',
  },
  {
    id: 'labour-variances', group: 'Management accounting', name: 'Labour cost variances (rate, efficiency, idle time)',
    desc: 'Labour cost, rate, efficiency and idle time variances from standard and actual hours and rates.',
    keywords: 'labour cost variance, labour rate variance, labour efficiency variance, idle time variance, labor variance, standard costing, lcv, lrv, lev, ca inter costing, cma, bcom',
    inputs: [pos('sh', 'Standard hours for actual output', 1000), pos('sr', 'Standard rate per hour', 40, { unit: '₹' }), pos('ahp', 'Actual hours paid', 1100),
      num('ahw', 'Actual hours worked', 1050, { min: 0, max: BIG }), pos('ar', 'Actual rate per hour', 42, { unit: '₹' })],
    compute({ sh, sr, ahp, ahw, ar }) {
      if (ahw > ahp) fail('Hours worked cannot exceed hours paid');
      const items = [['Labour cost variance', sh * sr - ahp * ar], ['Labour rate variance', ahp * (sr - ar)], ['Labour efficiency variance', sr * (sh - ahw)], ['Idle time variance', -sr * (ahp - ahw)]];
      return { rows: items.map(([l, v]) => VR(l, v)), table: varTable(items) };
    },
    formula: 'LCV = SH·SR − AH(paid)·AR = rate + efficiency + idle time.\nRate = AH(paid)(SR − AR); efficiency = SR(SH − AH worked); idle time = SR × idle hours (always adverse).',
  },
  {
    id: 'overhead-variances', group: 'Management accounting', name: 'Overhead variances (variable and fixed)',
    desc: 'Variable overhead expenditure and efficiency variances, and fixed overhead expenditure, volume, capacity and efficiency variances.',
    keywords: 'overhead variance, variable overhead expenditure variance, variable overhead efficiency variance, fixed overhead volume variance, fixed overhead expenditure variance, budget variance, capacity variance, standard costing, ca inter costing, cma, bcom',
    inputs: [pos('sh', 'Standard hours for actual output', 9000), num('ah', 'Actual hours worked', 9500, { min: 0, max: BIG }), money('vrate', 'Standard variable overhead rate per hour', 4),
      money('avoh', 'Actual variable overheads', 40000), money('bfoh', 'Budgeted fixed overheads', 100000), pos('bh', 'Budgeted hours', 10000), money('afoh', 'Actual fixed overheads', 104000)],
    compute({ sh, ah, vrate, avoh, bfoh, bh, afoh }) {
      const fr = bfoh / bh;
      const items = [
        ['Variable OH cost variance', sh * vrate - avoh], ['  VOH expenditure variance', ah * vrate - avoh], ['  VOH efficiency variance', vrate * (sh - ah)],
        ['Fixed OH cost variance', sh * fr - afoh], ['  FOH expenditure (budget) variance', bfoh - afoh], ['  FOH volume variance', sh * fr - bfoh],
        ['    FOH efficiency variance', fr * (sh - ah)], ['    FOH capacity variance', fr * (ah - bh)],
      ];
      return { rows: [R('Standard fixed OH rate per hour', r4(fr), 'num', '₹'), ...items.map(([l, v]) => VR(l.trim(), v))], table: varTable(items) };
    },
    formula: 'VOH cost = SH × rate − actual VOH = expenditure (AH × rate − actual) + efficiency (rate × (SH − AH)).\nFOH cost = absorbed (SH × std rate) − actual = expenditure (budgeted − actual) + volume (absorbed − budgeted); volume = efficiency (rate × (SH − AH)) + capacity (rate × (AH − BH)).',
  },
  {
    id: 'process-costing-equivalent-units', name: 'Process costing — equivalent units (FIFO, weighted average)',
    desc: 'Equivalent production for materials and conversion, cost per equivalent unit, and value of completed output and closing WIP.',
    keywords: 'process costing, equivalent units, equivalent production, fifo method, weighted average method, work in progress, degree of completion, conversion cost, statement of evaluation, ca inter costing, cma, bcom cost accounting',
    inputs: [select('method', 'Method', [['fifo', 'FIFO'], ['avg', 'Weighted average']]),
      num('ou', 'Opening WIP units', 1000, { min: 0, max: BIG }), pct('om', 'Opening WIP: material complete', 100), pct('oc', 'Opening WIP: conversion complete', 40),
      num('iu', 'Units introduced', 9000, { min: 0, max: BIG }), num('cu', 'Closing WIP units', 1500, { min: 0, max: BIG }), pct('cm', 'Closing WIP: material complete', 100), pct('cc', 'Closing WIP: conversion complete', 60),
      money('omc', 'Opening WIP material cost', 12000), money('occ', 'Opening WIP conversion cost', 4000), money('mc', 'Material cost this period', 117000), money('cnv', 'Conversion cost this period', 95700)],
    compute({ method, ou, om, oc, iu, cu, cm, cc, omc, occ, mc, cnv }) {
      const run1 = (op, cp, prevCost, cur) => {
        const e = equivalentUnits({ opening: { units: ou, pct: op }, introduced: iu, closing: { units: cu, pct: cp }, method });
        if (!(e.eu > 0)) fail('Equivalent units must be more than zero');
        const rate = (method === 'avg' ? prevCost + cur : cur) / e.eu;
        const closing = ((cu * cp) / 100) * rate;
        const completed = method === 'avg' ? e.completed * rate : prevCost + (e.eu - (cu * cp) / 100) * rate;
        return { ...e, rate, closing, completedValue: completed };
      };
      const m = run1(om, cm, omc, mc);
      const c = run1(oc, cc, occ, cnv);
      const parts = m.parts.map(([l, x], i) => [l, r4(x), r4(c.parts[i][1])]);
      return {
        rows: [M('Value of units completed and transferred', m.completedValue + c.completedValue), M('Value of closing WIP', m.closing + c.closing), R('Units completed', r4(m.completed)),
          R('Cost per equivalent unit — material', r4(m.rate), 'num', '₹'), R('Cost per equivalent unit — conversion', r4(c.rate), 'num', '₹'),
          R('Total cost per equivalent unit', r4(m.rate + c.rate), 'num', '₹')],
        table: { head: ['Equivalent units', 'Material', 'Conversion'], rows: [...parts, ['Total equivalent units', r4(m.eu), r4(c.eu)], ['Cost per EU (₹)', r4(m.rate), r4(c.rate)]] },
      };
    },
    formula: 'Weighted average: EU = units completed + closing WIP × % complete; cost per EU = (opening WIP cost + current cost) ÷ EU.\nFIFO: EU = opening WIP × % still to do + units started and finished + closing WIP × % complete; cost per EU = current cost ÷ EU.',
    note: 'Normal and abnormal process losses are not modelled.',
  },
  {
    id: 'economic-batch-quantity', name: 'Economic batch quantity (EBQ)',
    desc: 'Optimum production run size balancing set-up cost and carrying cost when output is produced and used at the same time.',
    keywords: 'economic batch quantity, ebq, economic production quantity, epq, optimum batch size, set up cost, carrying cost, production run, ca inter costing, cma, mba operations',
    inputs: [pos('d', 'Annual demand (units)', 24000), money('s', 'Set-up cost per batch', 1500, { gt: 0 }), money('c', 'Carrying cost per unit per year', 3, { gt: 0 }),
      num('p', 'Production rate per day', 400, { min: 0, max: BIG, help: '0 = whole batch arrives at once (EOQ)' }), num('u', 'Usage rate per day', 100, { min: 0, max: BIG })],
    compute({ d, s, c, p, u }) {
      if (p && u >= p) fail('Production rate must exceed the usage rate');
      const f = p ? 1 - u / p : 1;
      const q = Math.sqrt((2 * d * s) / (c * f));
      return [R('Economic batch quantity', round(q, 2), 'num', 'units'), R('Batches per year', r4(d / q)), R('Maximum inventory', round(q * f, 2), 'num', 'units'),
        M('Annual set-up cost', (d / q) * s), M('Annual carrying cost', (q * f * c) / 2), M('Total relevant cost', (d / q) * s + (q * f * c) / 2)];
    },
    formula: 'EBQ = √(2DS ÷ (C(1 − d/p))), D = annual demand, S = set-up cost, C = carrying cost per unit per year, d/p = usage ÷ production rate.',
  },
  {
    id: 'inventory-stock-levels', name: 'Inventory stock level set',
    desc: 'Minimum, maximum, average and danger stock levels from usage, lead times and re-order quantity.',
    keywords: 'stock levels, minimum stock level, maximum stock level, danger level, average stock level, inventory control, material control, ca foundation, ca inter costing, cma, bcom',
    inputs: [num('umin', 'Minimum usage per day/week', 50, { min: 0, max: BIG }), num('unor', 'Normal usage per day/week', 100, { min: 0, max: BIG }), num('umax', 'Maximum usage per day/week', 150, { min: 0, max: BIG }),
      num('lmin', 'Minimum lead time (days/weeks)', 4, { min: 0, max: 1e6 }), num('lnor', 'Normal lead time', 6, { min: 0, max: 1e6 }), num('lmax', 'Maximum lead time', 8, { min: 0, max: 1e6 }),
      num('roq', 'Re-order quantity (EOQ)', 1500, { min: 0, max: BIG }), num('lem', 'Emergency lead time', 2, { min: 0, max: 1e6 })],
    compute({ umin, unor, umax, lmin, lnor, lmax, roq, lem }) {
      if (!(umin <= unor && unor <= umax)) fail('Usage must satisfy minimum ≤ normal ≤ maximum');
      if (!(lmin <= lnor && lnor <= lmax)) fail('Lead times must satisfy minimum ≤ normal ≤ maximum');
      const rol = umax * lmax;
      const min = rol - unor * lnor;
      const max = rol + roq - umin * lmin;
      return [R('Minimum stock level', min, 'num', 'units'), R('Maximum stock level', max, 'num', 'units'),
        R('Average stock level ((max + min)/2)', (max + min) / 2, 'num', 'units'), R('Average stock level (min + ½ ROQ)', min + roq / 2, 'num', 'units'),
        R('Danger level', unor * lem, 'num', 'units')];
    },
    formula: 'Minimum = max usage × max lead time − normal usage × normal lead time. Maximum = max usage × max lead time + ROQ − min usage × min lead time.\nAverage stock can be (maximum + minimum)/2 or minimum + ½ ROQ. Danger level = normal usage × emergency lead time. Re-order point is provided by the Business category.',
  },
  {
    id: 'labour-turnover-rate', name: 'Labour turnover rate',
    desc: 'Labour turnover by separation, replacement and flux methods, with the equivalent annual rate for a shorter period.',
    keywords: 'labour turnover, labor turnover rate, separation method, replacement method, flux method, employee attrition, attrition rate, ca foundation, ca inter costing, cma, bcom, hr',
    inputs: [num('open', 'Workers at the start', 380, { min: 0, max: BIG }), num('close', 'Workers at the end', 420, { min: 0, max: BIG }), num('sep', 'Separations (left / discharged)', 30, { min: 0, max: BIG }),
      num('rep', 'Replacements', 25, { min: 0, max: BIG }), num('newj', 'New accessions (additional posts)', 45, { min: 0, max: BIG }), int('days', 'Period length (days)', 365, { min: 1, max: 3660 })],
    compute({ open, close, sep, rep, newj, days }) {
      const avg = (open + close) / 2;
      if (!(avg > 0)) fail('Average number of workers must be more than zero');
      const rates = [['Separation method', sep / avg], ['Replacement method', rep / avg], ['Flux method (separations + replacements)', (sep + rep) / avg],
        ['Flux method (separations + all accessions)', (sep + rep + newj) / avg]];
      return {
        rows: [R('Average workers', avg), ...rates.map(([l, x]) => PC(l, x * 100))],
        table: { head: ['Method', 'Rate for the period %', 'Equivalent annual rate %'], rows: rates.map(([l, x]) => [l, round(x * 100, 2), round((x * 100 * 365) / days, 2)]) },
      };
    },
    formula: 'Separation = separations ÷ average workers. Replacement = replacements ÷ average. Flux = (separations + replacements [+ new accessions]) ÷ average.\nEquivalent annual rate = period rate × 365 ÷ days in period.',
  },
]);

// ---------- Corporate finance & investment ----------

const flows = (id, label, value) => area(id, label, value, '-100000, 30000, 40000, …');

const corp = inGroup('Cost of capital and leverage', [
  {
    id: 'wacc-calculator', name: 'WACC (weighted average cost of capital)',
    desc: 'Weighted average cost of capital from equity, preference and debt values and costs, using the after-tax cost of debt.',
    keywords: 'wacc, weighted average cost of capital, overall cost of capital, after tax cost of debt, capital structure weights, book value weights, market value weights, financial management, ca inter fm, mba finance, bcom',
    inputs: [money('e', 'Equity (incl. reserves) value', 6000000), pa('ke', 'Cost of equity', 14), money('p', 'Preference capital value', 1000000), pa('kp', 'Cost of preference capital', 10),
      money('d', 'Debt value', 3000000), pa('kd', 'Pre-tax cost of debt', 9), pct('t', 'Tax rate', 25)],
    compute({ e, ke, p, kp, d, kd, t }) {
      const tot = e + p + d;
      if (!(tot > 0)) fail('Total capital must be more than zero');
      const kdt = kd * (1 - t / 100);
      const parts = [['Equity', e, ke], ['Preference', p, kp], ['Debt (after tax)', d, kdt]];
      const w = sum(parts.map(([, v, k]) => v * k)) / tot;
      return {
        rows: [PC('WACC', w), PC('After-tax cost of debt', kdt), M('Total capital', tot)],
        table: { head: ['Source', 'Amount (₹)', 'Weight %', 'Cost %', 'Weighted cost %'], rows: parts.map(([l, v, k]) => [l, r2(v), round((v / tot) * 100, 2), round(k, 4), round((v / tot) * k, 4)]) },
      };
    },
    formula: 'WACC = Σ wᵢ kᵢ = (E·Ke + P·Kp + D·Kd(1 − t)) ÷ (E + P + D).',
  },
  {
    id: 'cost-of-equity', name: 'Cost of equity (CAPM and dividend growth)',
    desc: 'Cost of equity by CAPM (risk-free rate, beta, market return) or Gordon\'s dividend growth model with flotation cost.',
    keywords: 'cost of equity, ke, capm, capital asset pricing model, beta, market risk premium, gordon growth model, dividend growth model, dividend capitalisation, flotation cost, retained earnings, ca inter fm, mba finance',
    inputs: [select('method', 'Method', [['capm', 'CAPM'], ['ddm', 'Dividend growth (Gordon)']]), pa('rf', 'Risk-free rate', 7), num('beta', 'Beta', 1.2, { min: -10, max: 10 }),
      pa('rm', 'Expected market return', 13), money('d0', 'Last dividend D₀ per share', 5), pa('g', 'Dividend growth rate', 8, { min: -50 }), pos('p0', 'Current share price', 100, { unit: '₹' }),
      pct('fl', 'Flotation cost (new issue)', 0, { max: 99 })],
    compute({ method, rf, beta, rm, d0, g, p0, fl }) {
      if (method === 'capm') return [PC('Cost of equity', rf + beta * (rm - rf)), PC('Market risk premium', rm - rf), PC('Equity risk premium (β × MRP)', beta * (rm - rf))];
      const d1 = d0 * (1 + g / 100);
      const np = p0 * (1 - fl / 100);
      return [PC('Cost of equity', (d1 / np) * 100 + g), M('Expected dividend D₁', d1), PC('Dividend yield D₁/P', (d1 / np) * 100), M('Net proceeds per share', np)];
    },
    formula: 'CAPM: Ke = Rf + β(Rm − Rf). Gordon: Ke = D₁ ÷ P₀(1 − f) + g, D₁ = D₀(1 + g).',
  },
  {
    id: 'cost-of-debt-preference', name: 'Cost of debt and preference capital',
    desc: 'Cost of irredeemable or redeemable debentures (after tax) and preference shares, by the approximation formula and exact YTM.',
    keywords: 'cost of debt, kd, cost of debentures, redeemable debentures, irredeemable debt, cost of preference capital, kp, yield to maturity, after tax cost of debt, ca inter fm, mba finance, bcom',
    inputs: [select('kind', 'Security', [['debt', 'Debentures / bonds'], ['pref', 'Preference shares']]), select('red', 'Type', [['red', 'Redeemable'], ['irr', 'Irredeemable (perpetual)']]),
      pos('face', 'Face value', 100, { unit: '₹' }), pa('rate', 'Coupon / dividend rate', 10), pos('np', 'Net proceeds per unit (price − flotation)', 95, { unit: '₹' }),
      pos('rv', 'Redemption value', 105, { unit: '₹' }), int('n', 'Years to redemption', 5, { min: 1, max: 100 }), pct('t', 'Tax rate (debt only)', 25)],
    compute({ kind, red, face, rate, np, rv, n, t }) {
      const tax = kind === 'debt' ? t / 100 : 0;
      const i = (face * rate) / 100;
      if (red === 'irr') return [PC(kind === 'debt' ? 'After-tax cost of debt' : 'Cost of preference capital', ((i * (1 - tax)) / np) * 100), M('Annual interest / dividend', i)];
      const approx = ((i * (1 - tax) + (rv - np) / n) / ((rv + np) / 2)) * 100;
      const cf = [-np, ...Array.from({ length: n }, (_, k) => i * (1 - tax) + (k === n - 1 ? rv : 0))];
      const exact = findRoot((x) => npv(x, cf), { guess: approx / 100, lo: -0.99, hi: 10 });
      return [PC(kind === 'debt' ? 'After-tax cost of debt (approximation)' : 'Cost of preference capital (approximation)', approx),
        Number.isFinite(exact) ? PC('Exact (IRR of cash flows)', exact * 100) : S('Exact (IRR of cash flows)', 'not found'), M('Annual interest / dividend', i)];
    },
    formula: 'Irredeemable: K = I(1 − t) ÷ NP. Redeemable (approx.): K = [I(1 − t) + (RV − NP)/n] ÷ [(RV + NP)/2]. Exact: IRR of −NP, I(1 − t) … , I(1 − t) + RV.',
  },
  {
    id: 'dividend-discount-model', group: 'Investment analysis', name: 'Dividend discount model (Gordon, two-stage)',
    desc: 'Intrinsic value of a share from expected dividends by Gordon\'s constant growth model or a two-stage growth model.',
    keywords: 'dividend discount model, ddm, gordon growth model, two stage growth model, intrinsic value of share, share valuation, equity valuation, required return, ca inter fm, cfa, mba finance',
    inputs: [select('model', 'Model', [['gordon', 'Constant growth (Gordon)'], ['two', 'Two-stage growth']]), money('d0', 'Current dividend D₀', 10), pa('ke', 'Required return Ke', 12, { gt: 0 }),
      pa('g2', 'Constant / long-run growth rate g', 6, { min: -50 }), pa('g1', 'Two-stage: high growth rate g₁', 15, { min: -50 }), int('n', 'Two-stage: years of high growth', 5, { min: 1, max: 100 })],
    compute({ model, d0, ke, g1, n, g2 }) {
      const k = ke / 100;
      if (model === 'gordon') {
        if (g2 / 100 >= k) fail('Growth rate must be below the required return');
        const d1 = d0 * (1 + g2 / 100);
        return [M('Intrinsic value P₀', d1 / (k - g2 / 100)), M('Next dividend D₁', d1), PC('Dividend yield at this value', (k - g2 / 100) * 100)];
      }
      if (g2 / 100 >= k) fail('Long-run growth must be below the required return');
      let d = d0;
      let pv = 0;
      const rows = [];
      for (let y = 1; y <= n; y++) {
        d *= 1 + g1 / 100;
        const v = d / (1 + k) ** y;
        pv += v;
        rows.push([y, r2(d), r4(1 / (1 + k) ** y), r2(v)]);
      }
      const tv = (d * (1 + g2 / 100)) / (k - g2 / 100);
      const pvTv = tv / (1 + k) ** n;
      return {
        rows: [M('Intrinsic value P₀', pv + pvTv), M('PV of stage-1 dividends', pv), M(`Terminal value at year ${n}`, tv), M('PV of terminal value', pvTv)],
        table: { head: ['Year', 'Dividend', 'Discount factor', 'Present value'], rows },
      };
    },
    formula: 'Gordon: P₀ = D₁ ÷ (Ke − g). Two-stage: P₀ = Σ D₀(1+g₁)ᵗ/(1+Ke)ᵗ for t = 1…n + [Dₙ(1+g₂)/(Ke − g₂)] ÷ (1+Ke)ⁿ.',
  },
  {
    id: 'operating-financial-leverage', name: 'Operating, financial and combined leverage',
    desc: 'Degree of operating, financial and combined leverage from sales, costs, interest and preference dividend, with EPS.',
    keywords: 'operating leverage, financial leverage, combined leverage, dol, dfl, dcl, degree of leverage, ebit, eps, contribution, business risk, financial risk, ca inter fm, mba finance, bcom',
    inputs: [money('sales', 'Sales', 1000000), money('vc', 'Variable costs', 400000), money('fc', 'Fixed operating costs', 300000), money('int', 'Interest', 100000),
      money('pd', 'Preference dividend', 0), pct('t', 'Tax rate', 25, { max: 99 }), int('shares', 'Equity shares (optional)', 50000, { min: 1, max: 1e12, optional: true }),
      num('chg', '% change in sales to test (optional)', 10, { min: -100, max: 1000, optional: true })],
    compute({ sales, vc, fc, int: i, pd, t, shares: n, chg }) {
      const c = sales - vc;
      const ebit = c - fc;
      const ebt = ebit - i;
      const pbtNeeded = ebt - pd / (1 - t / 100);
      if (!ebit || !pbtNeeded) fail('EBIT and profit after fixed financial charges must not be zero');
      const dol = c / ebit;
      const dfl = ebit / pbtNeeded;
      const eat = ebt * (1 - t / 100) - pd;
      return [R('Degree of operating leverage (DOL)', r4(dol)), R('Degree of financial leverage (DFL)', r4(dfl)), R('Degree of combined leverage (DCL)', r4(dol * dfl)),
        M('Contribution', c), M('EBIT', ebit), M('Earnings for equity shareholders', eat), ...(n ? [M('EPS', eat / n)] : []),
        ...(chg != null ? [PC('% change in EBIT for that sales change', dol * chg), PC('% change in EPS for that sales change', dol * dfl * chg)] : [])];
    },
    formula: 'DOL = contribution ÷ EBIT; DFL = EBIT ÷ [EBT − PD/(1 − t)]; DCL = DOL × DFL = contribution ÷ [EBT − PD/(1 − t)].',
  },
  {
    id: 'eps-ebit-indifference', name: 'EPS–EBIT indifference point',
    desc: 'EBIT at which two financing plans give the same EPS, and EPS under each plan at an expected EBIT.',
    keywords: 'eps ebit analysis, indifference point, financial break even, capital structure, debt vs equity financing, financing plans, ca inter fm, mba finance, bcom',
    inputs: [money('ia', 'Plan A: interest', 0), money('pa', 'Plan A: preference dividend', 0), pos('na', 'Plan A: equity shares', 200000),
      money('ib', 'Plan B: interest', 120000), money('pb', 'Plan B: preference dividend', 0), pos('nb', 'Plan B: equity shares', 100000),
      pct('t', 'Tax rate', 25, { max: 99 }), amt('ebit', 'Expected EBIT (optional)', 400000, { optional: true })],
    compute({ ia, pa: pA, na, ib, pb, nb, t, ebit }) {
      const k = 1 - t / 100;
      const eps = (x, i, p, n) => ((x - i) * k - p) / n;
      const lhs = k * (1 / na - 1 / nb);
      const rhs = (ia * k + pA) / na - (ib * k + pb) / nb;
      const rows = [];
      if (Math.abs(lhs) < 1e-15) rows.push(S('Indifference point', 'None: both plans have the same number of shares'));
      else {
        const x = rhs / lhs;
        rows.push(M('Indifference EBIT', x), M('EPS at indifference point', eps(x, ia, pA, na)));
        // Financial break-even: EBIT that just covers interest and preference dividend.
        rows.push(M('Financial break-even — plan A', ia + pA / k), M('Financial break-even — plan B', ib + pb / k));
      }
      if (ebit != null) {
        const a = eps(ebit, ia, pA, na);
        const b = eps(ebit, ib, pb, nb);
        rows.push(M('EPS at expected EBIT — plan A', a), M('EPS at expected EBIT — plan B', b), S('Better plan at expected EBIT', a === b ? 'Either' : a > b ? 'Plan A' : 'Plan B'));
      }
      return rows;
    },
    formula: '[(X − I₁)(1 − t) − PD₁] ÷ N₁ = [(X − I₂)(1 − t) − PD₂] ÷ N₂; solve for X (EBIT). Above X the plan with more leverage gives higher EPS.',
  },
  {
    id: 'accounting-rate-of-return', group: 'Capital budgeting', name: 'Accounting rate of return (ARR)',
    desc: 'Average rate of return on initial and on average investment from yearly profits after tax and depreciation.',
    keywords: 'accounting rate of return, arr, average rate of return, return on average investment, capital budgeting, investment appraisal, ca inter fm, mba finance, bcom',
    inputs: [money('inv', 'Initial investment', 500000, { gt: 0 }), money('sal', 'Salvage value', 50000), money('wc', 'Working capital (optional)', 0),
      area('profits', 'Yearly profit after tax and depreciation', '60000, 70000, 80000, 90000, 100000', '60000, 70000, …')],
    compute({ inv, sal, wc, profits }) {
      const p = list(profits, 'Profits', { max: 100 });
      const ap = mean(p);
      const avgInv = (inv - sal) / 2 + sal + wc;
      return [PC('ARR on average investment', (ap / avgInv) * 100), PC('ARR on initial investment', (ap / (inv + wc)) * 100), M('Average annual profit', ap), M('Average investment', avgInv)];
    },
    formula: 'ARR = average annual profit after tax ÷ investment × 100. Average investment = ½(initial − salvage) + salvage + working capital.',
  },
  {
    id: 'mirr-calculator', group: 'Capital budgeting', name: 'MIRR (modified internal rate of return)',
    desc: 'Modified IRR of a cash-flow series with separate finance and reinvestment rates, like spreadsheet MIRR().',
    keywords: 'mirr, modified internal rate of return, reinvestment rate, finance rate, capital budgeting, irr problem, ca inter fm, mba finance',
    inputs: [flows('flows', 'Cash flows from year 0', '-120000, 39000, 30000, 21000, 37000, 46000'), pa('fr', 'Finance rate (cost of capital)', 10, { min: -99 }), pa('rr', 'Reinvestment rate', 12, { min: -99 })],
    compute({ flows: f, fr, rr }) {
      const cf = list(f, 'Cash flows', { min: 2 });
      const n = cf.length - 1;
      const fvPos = sum(cf.map((c, t) => (c > 0 ? c * (1 + rr / 100) ** (n - t) : 0)));
      const pvNeg = -sum(cf.map((c, t) => (c < 0 ? c / (1 + fr / 100) ** t : 0)));
      if (!(fvPos > 0) || !(pvNeg > 0)) fail('Cash flows need at least one positive and one negative value');
      return [PC('MIRR', ((fvPos / pvNeg) ** (1 / n) - 1) * 100), M('Terminal value of inflows', fvPos), M('Present value of outflows', pvNeg), R('Periods', n, 'int')];
    },
    formula: 'MIRR = (FV of positive flows at reinvestment rate ÷ PV of negative flows at finance rate)^(1/n) − 1.',
  },
  {
    id: 'equivalent-annual-annuity', group: 'Capital budgeting', name: 'Equivalent annual annuity (EAA)',
    desc: 'NPV and equivalent annual annuity of projects with unequal lives, to choose between mutually exclusive projects.',
    keywords: 'equivalent annual annuity, eaa, equivalent annual benefit, equivalent annual cost, unequal lives, replacement decision, mutually exclusive projects, capital budgeting, ca inter fm, mba finance',
    inputs: [pa('r', 'Discount rate', 10, { gt: 0 }), flows('a', 'Project A cash flows from year 0', '-100000, 60000, 60000'), flows('b', 'Project B cash flows from year 0 (optional)', '-150000, 50000, 50000, 50000, 50000')],
    compute({ r, a, b }) {
      const one = (s, label) => {
        const cf = list(s, label, { min: 2 });
        const n = cf.length - 1;
        const v = npv(r / 100, cf, true);
        return { n, v, eaa: v / pvaf(r / 100, n) };
      };
      const A = one(a, 'Project A');
      const B = b.trim() ? one(b, 'Project B') : null;
      return [M('EAA — project A', A.eaa), M('NPV — project A', A.v), R('Life — project A', A.n, 'int', 'years'),
        ...(B ? [M('EAA — project B', B.eaa), M('NPV — project B', B.v), R('Life — project B', B.n, 'int', 'years'), S('Choose', A.eaa === B.eaa ? 'Either' : A.eaa > B.eaa ? 'Project A (higher EAA)' : 'Project B (higher EAA)')] : [])];
    },
    formula: 'EAA = NPV ÷ PVAF(r, n), PVAF = (1 − (1 + r)⁻ⁿ)/r. Pick the project with the higher EAA (or lower equivalent annual cost).',
  },
  {
    id: 'profitability-index', group: 'Capital budgeting', name: 'Profitability index',
    desc: 'Compare the present value of future inflows with discounted investment outflows at a user-entered cost of capital.',
    keywords: 'profitability index, PI, benefit cost ratio, capital budgeting, investment appraisal, discounted cash flow, ca inter fm, mba finance, bcom',
    inputs: [pa('r', 'Discount rate / cost of capital', 10, { min: 0 }), flows('flows', 'Cash flows from year 0', '-100000, 30000, 40000, 50000')],
    compute({ r, flows: source }) {
      const cf = list(source, 'Cash flows', { min: 2 });
      const rate = r / 100;
      const pvIn = sum(cf.map((x, t) => (x > 0 ? x / (1 + rate) ** t : 0)));
      const pvOut = -sum(cf.map((x, t) => (x < 0 ? x / (1 + rate) ** t : 0)));
      if (!(pvOut > 0)) fail('Cash flows must include at least one investment outflow');
      const index = pvIn / pvOut;
      return [R('Profitability index', r4(index)), M('Present value of inflows', pvIn), M('Present value of outflows', pvOut),
        M('Net present value', pvIn - pvOut), S('Decision at this discount rate', index > 1 ? 'Accept (PI > 1)' : index < 1 ? 'Reject (PI < 1)' : 'Indifferent (PI = 1)')];
    },
    formula: 'PI = present value of positive future cash flows ÷ present value of investment outflows. Accept an independent project when PI > 1; NPV = PV inflows − PV outflows.',
  },
  {
    id: 'discounted-payback-period', group: 'Capital budgeting', name: 'Discounted payback period',
    desc: 'Find the time to recover an investment from cumulative cash flows discounted at a user-entered rate.',
    keywords: 'discounted payback period, discounted payback, DPP, capital budgeting, discounted cash flow, investment appraisal, ca inter fm, mba finance, bcom',
    inputs: [pa('r', 'Discount rate / cost of capital', 10, { min: 0 }), flows('flows', 'Cash flows from year 0', '-100000, 30000, 40000, 50000')],
    compute({ r, flows: source }) {
      const cf = list(source, 'Cash flows', { min: 2 });
      if (!(cf[0] < 0)) fail('The initial cash flow must be an investment outflow');
      const rate = r / 100;
      let cum = cf[0];
      let period = null;
      const rows = [[0, r2(cf[0]), r2(cum)]];
      for (let t = 1; t < cf.length; t++) {
        const discounted = cf[t] / (1 + rate) ** t;
        const prev = cum;
        cum += discounted;
        rows.push([t, r2(discounted), r2(cum)]);
        if (period == null && prev < 0 && cum >= 0 && discounted > 0) period = (t - 1) + (-prev / discounted);
      }
      return {
        rows: [period == null ? S('Discounted payback period', 'Not recovered within the entered cash-flow horizon') : R('Discounted payback period', r4(period), 'num', 'years'),
          M('Net present value at this rate', cum), R('Cash-flow periods', cf.length - 1, 'int')],
        table: { head: ['Year', 'Discounted cash flow', 'Cumulative discounted cash flow'], rows },
      };
    },
    formula: 'Discounted cash flow at year t = CFₜ ÷ (1 + r)ᵗ. Discounted payback is the period when cumulative discounted flows first recover the initial outlay, with linear interpolation within that period.',
  },
  {
    id: 'two-asset-portfolio', group: 'Investment analysis', name: 'Two-asset portfolio return and risk',
    desc: 'Expected return, variance and standard deviation of a two-asset portfolio with correlation, and the minimum-variance mix.',
    keywords: 'portfolio return, portfolio risk, portfolio variance, standard deviation, correlation, covariance, diversification, minimum variance portfolio, markowitz, two asset portfolio, ca final sfm, mba finance, cfa',
    inputs: [pct('wa', 'Weight in asset A', 60), num('ra', 'Expected return A', 12, { unit: '%', min: -100, max: 1000 }), num('rb', 'Expected return B', 8, { unit: '%', min: -100, max: 1000 }),
      num('sa', 'Standard deviation A', 20, { unit: '%', min: 0, max: 1000 }), num('sb', 'Standard deviation B', 10, { unit: '%', min: 0, max: 1000 }), num('rho', 'Correlation ρ', 0.3, { min: -1, max: 1 })],
    compute({ wa, ra, rb, sa, sb, rho }) {
      const stats = (w) => {
        const v = w * w * sa * sa + (1 - w) ** 2 * sb * sb + 2 * w * (1 - w) * rho * sa * sb;
        return { r: w * ra + (1 - w) * rb, v, s: Math.sqrt(Math.max(0, v)) };
      };
      const p = stats(wa / 100);
      const den = sa * sa + sb * sb - 2 * rho * sa * sb;
      const wmin = den > 0 ? Math.min(1, Math.max(0, (sb * sb - rho * sa * sb) / den)) : null;
      return {
        rows: [PC('Portfolio expected return', p.r), PC('Portfolio standard deviation', p.s), R('Portfolio variance (%²)', r4(p.v)), R('Covariance (%²)', r4(rho * sa * sb)),
          ...(wmin != null ? [PC('Minimum-variance weight in A', wmin * 100), PC('Minimum-variance SD', stats(wmin).s)] : [])],
        table: { head: ['Weight A %', 'Weight B %', 'Return %', 'SD %'], rows: Array.from({ length: 11 }, (_, k) => { const s = stats(k / 10); return [k * 10, 100 - k * 10, round(s.r, 4), round(s.s, 4)]; }) },
      };
    },
    formula: 'Rp = wA·RA + wB·RB. σp² = wA²σA² + wB²σB² + 2wAwBρσAσB. Minimum variance wA = (σB² − ρσAσB)/(σA² + σB² − 2ρσAσB).',
  },
  {
    id: 'risk-adjusted-return-ratios', group: 'Investment analysis', name: 'Sharpe, Treynor, Jensen\'s alpha and Sortino',
    desc: 'Risk-adjusted performance of a portfolio or fund: Sharpe ratio, Treynor ratio, Jensen\'s alpha and Sortino ratio.',
    keywords: 'sharpe ratio, treynor ratio, jensen alpha, jensen\'s alpha, sortino ratio, risk adjusted return, portfolio performance evaluation, mutual fund evaluation, ca final sfm, mba finance, cfa',
    inputs: [num('rp', 'Portfolio return', 15, { unit: '%', min: -100, max: 1000 }), num('rf', 'Risk-free rate', 7, { unit: '%', min: -100, max: 1000 }),
      num('sd', 'Portfolio standard deviation', 18, { unit: '%', gt: 0, max: 1000 }), num('beta', 'Portfolio beta', 1.1, { min: -10, max: 10 }),
      num('rm', 'Market return', 12, { unit: '%', min: -100, max: 1000 }), num('dd', 'Downside deviation (optional)', 12, { unit: '%', gt: 0, max: 1000, optional: true })],
    compute({ rp, rf, sd, beta, rm, dd }) {
      const alpha = rp - (rf + beta * (rm - rf));
      return [R('Sharpe ratio', r4((rp - rf) / sd)), beta ? R('Treynor ratio', r4((rp - rf) / beta)) : S('Treynor ratio', 'n/a (beta is zero)'), PC('Jensen\'s alpha', alpha),
        ...(dd != null ? [R('Sortino ratio', r4((rp - rf) / dd))] : []), PC('CAPM required return', rf + beta * (rm - rf))];
    },
    formula: 'Sharpe = (Rp − Rf)/σp. Treynor = (Rp − Rf)/βp. Jensen\'s α = Rp − [Rf + βp(Rm − Rf)]. Sortino = (Rp − Rf)/downside deviation.',
  },
  {
    id: 'beta-from-returns', group: 'Investment analysis', name: 'Beta from return series',
    desc: 'Beta, alpha, correlation and R² of a stock against the market from paired periodic returns, with systematic vs unsystematic risk.',
    keywords: 'beta calculation, stock beta, regression beta, covariance, correlation, characteristic line, systematic risk, unsystematic risk, r squared, capm, ca final sfm, mba finance',
    inputs: [area('stock', 'Stock returns (%)', '5, -2, 8, 3, -4, 6, 2', '5, -2, 8, …'), area('mkt', 'Market returns (%), same periods', '4, -1, 6, 2, -3, 5, 1', '4, -1, 6, …')],
    compute({ stock, mkt }) {
      const y = list(stock, 'Stock returns', { min: 3, max: 1000 });
      const x = list(mkt, 'Market returns', { min: 3, max: 1000 });
      if (x.length !== y.length) fail(`Enter the same number of returns (${y.length} stock vs ${x.length} market)`);
      const n = x.length;
      const mx = mean(x);
      const my = mean(y);
      const cov = sum(x.map((a, i) => (a - mx) * (y[i] - my))) / (n - 1);
      const vx = sum(x.map((a) => (a - mx) ** 2)) / (n - 1);
      const vy = sum(y.map((b) => (b - my) ** 2)) / (n - 1);
      if (!vx) fail('Market returns must vary');
      const beta = cov / vx;
      const corr = vy ? cov / Math.sqrt(vx * vy) : 0;
      return [R('Beta', r4(beta)), PC('Alpha (intercept, per period)', my - beta * mx), R('Correlation', r4(corr)), R('R²', r4(corr * corr)),
        R('Covariance', r4(cov)), R('Total risk (variance of stock)', r4(vy)), R('Systematic risk (β² σm²)', r4(beta * beta * vx)), R('Unsystematic risk', r4(vy - beta * beta * vx))];
    },
    formula: 'β = Cov(Rs, Rm) ÷ Var(Rm); α = mean Rs − β × mean Rm. Total variance = β²σm² (systematic) + residual (unsystematic).',
  },
  {
    id: 'black-scholes-option', group: 'Derivatives', name: 'Black–Scholes option price and Greeks',
    desc: 'European call and put prices with delta, gamma, vega, theta and rho by the Black–Scholes–Merton model.',
    keywords: 'black scholes, black-scholes-merton, option pricing, option premium, call price, put price, greeks, delta, gamma, vega, theta, rho, implied volatility, nifty options, derivatives, ca final sfm, mba finance, frm, cfa',
    inputs: [pos('s', 'Spot price S', 100, { unit: '₹' }), pos('k', 'Strike price K', 100, { unit: '₹' }), pos('days', 'Time to expiry', 365, { unit: 'days', max: 36500 }),
      num('r', 'Risk-free rate (continuous)', 5, { unit: '% p.a.', min: -20, max: 100 }), num('vol', 'Volatility σ', 20, { unit: '% p.a.', gt: 0, max: 1000 }),
      num('q', 'Dividend yield (continuous)', 0, { unit: '% p.a.', min: 0, max: 100 })],
    compute({ s, k, days, r, vol, q }) {
      const b = blackScholes({ S: s, K: k, T: days / 365, r: r / 100, sigma: vol / 100, q: q / 100 });
      return {
        rows: [M('Call price', b.call), M('Put price', b.put), R('d₁', r4(b.d1)), R('d₂', r4(b.d2)), R('Call delta', r4(b.delta.call)), R('Put delta', r4(b.delta.put))],
        table: { head: ['Greek', 'Call', 'Put'], rows: [['Delta', r4(b.delta.call), r4(b.delta.put)], ['Gamma', round(b.gamma, 6), round(b.gamma, 6)],
          ['Vega (per 1% vol)', r4(b.vega / 100), r4(b.vega / 100)], ['Theta (per day)', r4(b.theta.call / 365), r4(b.theta.put / 365)], ['Rho (per 1% rate)', r4(b.rho.call / 100), r4(b.rho.put / 100)]] },
      };
    },
    formula: 'd₁ = [ln(S/K) + (r − q + σ²/2)T] ÷ σ√T, d₂ = d₁ − σ√T.\nCall = S e^(−qT) N(d₁) − K e^(−rT) N(d₂); Put = K e^(−rT) N(−d₂) − S e^(−qT) N(−d₁).',
    note: 'European options, constant volatility and rates; time is days ÷ 365.',
  },
  {
    id: 'put-call-parity', group: 'Derivatives', name: 'Put–call parity',
    desc: 'Find a missing call, put or spot price from put–call parity, or check four quoted prices for an arbitrage opportunity.',
    keywords: 'put call parity, synthetic call, synthetic put, option arbitrage, conversion, reversal, european options, derivatives, ca final sfm, mba finance, frm',
    inputs: [select('find', 'Find', [['check', 'Check for arbitrage'], ['call', 'Call price'], ['put', 'Put price'], ['spot', 'Spot price']]),
      money('c', 'Call price', 10.45), money('p', 'Put price', 5.57), pos('s', 'Spot price', 100, { unit: '₹' }), pos('k', 'Strike price', 100, { unit: '₹' }),
      num('r', 'Risk-free rate (continuous)', 5, { unit: '% p.a.', min: -20, max: 100 }), pos('days', 'Days to expiry', 365, { max: 36500 })],
    compute({ find, c, p, s, k, r, days }) {
      const pvk = k * Math.exp((-r / 100) * days / 365);
      if (find === 'call') return [M('Call price', p + s - pvk), M('PV of strike', pvk)];
      if (find === 'put') return [M('Put price', c + pvk - s), M('PV of strike', pvk)];
      if (find === 'spot') return [M('Spot price', c + pvk - p), M('PV of strike', pvk)];
      const gap = c + pvk - (p + s);
      const ok = Math.abs(gap) < 0.005;
      return [S('Parity', ok ? 'Holds (no arbitrage)' : gap > 0 ? 'Call side overpriced: sell call, buy put, buy stock, borrow PV(K)' : 'Put side overpriced: buy call, sell put, short stock, lend PV(K)'),
        M('Mispricing per share', Math.abs(gap)), M('C + PV(K)', c + pvk), M('P + S', p + s)];
    },
    formula: 'C + K·e^(−rT) = P + S for European options on a non-dividend stock.',
  },
  {
    id: 'futures-fair-price', group: 'Derivatives', name: 'Futures fair price (cost of carry)',
    desc: 'Theoretical futures or forward price from spot, interest, dividends or carry costs, with basis and an arbitrage check.',
    keywords: 'futures fair value, futures pricing, cost of carry, forward price, basis, cash and carry arbitrage, reverse cash and carry, index futures, nifty futures, stock futures, commodity futures, derivatives, ca final sfm, mba finance',
    inputs: [pos('s', 'Spot price', 2000, { unit: '₹' }), pa('r', 'Interest rate', 7, { min: -20 }), pos('days', 'Days to expiry', 30, { max: 36500 }),
      num('y', 'Dividend yield (−) or storage cost (+) per year', 0, { unit: '%', min: -100, max: 100 }), money('div', 'Dividend expected before expiry (present value)', 0),
      select('comp', 'Compounding', [['simple', 'Simple (NSE style)'], ['cont', 'Continuous'], ['annual', 'Annual']]), money('quote', 'Quoted futures price (optional)', 2015, { optional: true })],
    compute({ s, r, days, y, div: d, comp, quote }) {
      const T = days / 365;
      const base = s - d;
      if (!(base > 0)) fail('Dividends cannot exceed the spot price');
      const g = (r + y) / 100;
      const f = comp === 'cont' ? base * Math.exp(g * T) : comp === 'annual' ? base * (1 + g) ** T : base * (1 + g * T);
      const rows = [M('Fair futures price', f), M('Basis (spot − futures)', s - f), M('Cost of carry', f - s)];
      if (quote != null) {
        const gap = quote - f;
        rows.push(S('Arbitrage', Math.abs(gap) < 0.005 ? 'None (fairly priced)' : gap > 0 ? 'Futures rich: cash-and-carry (buy spot, sell futures)' : 'Futures cheap: reverse cash-and-carry (sell spot, buy futures)'),
          M('Mispricing per unit', Math.abs(gap)));
      }
      return rows;
    },
    formula: 'F = (S − PV of dividends) × (1 + (r + c − y)·t) for simple interest; × e^((r + c − y)t) continuous; × (1 + r + c − y)^t annual.',
  },
  {
    id: 'bond-duration-convexity', group: 'Investment analysis', name: 'Bond duration and convexity',
    desc: 'Macaulay and modified duration, convexity and the estimated price change of a coupon bond for a change in yield.',
    keywords: 'bond duration, macaulay duration, modified duration, convexity, interest rate risk, bond price sensitivity, pvbp, dv01, yield change, fixed income, ca final sfm, mba finance, cfa, frm',
    inputs: [pos('face', 'Face value', 1000, { unit: '₹' }), pa('c', 'Coupon rate', 8), pa('y', 'Yield to maturity', 9, { gt: 0 }), int('n', 'Years to maturity', 5, { min: 1, max: 100 }),
      select('m', 'Coupons per year', [['1', 'Annual'], ['2', 'Semi-annual'], ['4', 'Quarterly']]), num('dy', 'Yield change to test', 100, { unit: 'bp', min: -5000, max: 5000 })],
    compute({ face, c, y, n, m: ms, dy }) {
      const m = +ms;
      const N = n * m;
      const price = (yy) => {
        const j = yy / m;
        let p = 0;
        for (let t = 1; t <= N; t++) p += ((face * c) / 100 / m + (t === N ? face : 0)) / (1 + j) ** t;
        return p;
      };
      const j = y / 100 / m;
      let p = 0;
      let wt = 0;
      let cv = 0;
      for (let t = 1; t <= N; t++) {
        const pv = ((face * c) / 100 / m + (t === N ? face : 0)) / (1 + j) ** t;
        p += pv;
        wt += t * pv;
        cv += t * (t + 1) * pv;
      }
      const mac = wt / p / m;
      const mod = mac / (1 + j);
      const conv = cv / (p * (1 + j) ** 2 * m * m);
      const d = dy / 10000;
      if (!(y / 100 + d > -m)) fail('Yield change is too large');
      const actual = price(y / 100 + d);
      return [R('Macaulay duration', r4(mac), 'num', 'years'), R('Modified duration', r4(mod)), R('Convexity', r4(conv)), M('Bond price', p),
        PC('Price change — duration only', -mod * d * 100), PC('Price change — duration + convexity', (-mod * d + 0.5 * conv * d * d) * 100),
        PC('Actual price change', (actual / p - 1) * 100), M('PVBP / DV01 (per 1 bp)', (mod * p) / 10000)];
    },
    formula: 'Macaulay D = Σ t·PV(CFₜ) ÷ price (in years). Modified D = Macaulay ÷ (1 + y/m). Convexity = Σ t(t+1)PV(CFₜ) ÷ [P(1 + y/m)² m²].\nΔP/P ≈ −D_mod·Δy + ½·Convexity·Δy².',
  },
  {
    id: 'interest-rate-parity', group: 'Derivatives', name: 'Interest rate parity (forward exchange rate)',
    desc: 'Forward exchange rate and forward premium or discount from spot and the two interest rates, with a covered arbitrage check.',
    keywords: 'interest rate parity, covered interest parity, irp, forward rate, forward premium, forward discount, covered interest arbitrage, exchange rate, usd inr forward, forex, ca final sfm, mba international finance',
    inputs: [pos('spot', 'Spot rate (home currency per foreign unit)', 84), pa('rh', 'Home interest rate', 7, { min: -20 }), pa('rf', 'Foreign interest rate', 5, { min: -20 }),
      pos('days', 'Period', 90, { unit: 'days', max: 36500 }), num('quote', 'Quoted forward rate (optional)', 84.5, { gt: 0, max: BIG, optional: true })],
    compute({ spot, rh, rf, days, quote }) {
      const t = days / 365;
      const den = 1 + (rf / 100) * t;
      if (!(den > 0) || !(1 + (rh / 100) * t > 0)) fail('Rates are too negative for this period');
      const fwd = (spot * (1 + (rh / 100) * t)) / den;
      const prem = ((fwd - spot) / spot) * (365 / days) * 100;
      const rows = [R('Forward rate', r4(fwd)), PC(prem >= 0 ? 'Forward premium on foreign currency (annualised)' : 'Forward discount on foreign currency (annualised)', Math.abs(prem)),
        R('Swap points (forward − spot)', r4(fwd - spot))];
      if (quote != null) {
        const gap = quote - fwd;
        rows.push(S('Covered arbitrage', Math.abs(gap) < 1e-4 * spot ? 'None (parity holds)' : gap > 0 ? 'Borrow home currency, buy foreign spot, invest abroad, sell forward' : 'Borrow foreign currency, sell spot, invest at home, buy forward'),
          R('Gain per foreign unit at maturity', r4(Math.abs(gap) * den)));
      }
      return rows;
    },
    formula: 'F = S × (1 + r_home·t) ÷ (1 + r_foreign·t) (money-market simple interest, t = days/365). Premium p.a. = (F − S)/S × 365/days.',
  },
  {
    id: 'implied-forward-rate', group: 'Derivatives', name: 'Implied forward interest rate',
    desc: 'Forward interest rate between two future dates implied by two spot (zero-coupon) rates.',
    keywords: 'forward rate, implied forward rate, term structure, spot rate, yield curve, expectations theory, forward rate agreement, fra, fixed income, ca final sfm, mba finance, cfa',
    inputs: [pa('r1', 'Spot rate for the shorter term', 6, { min: -50 }), num('t1', 'Shorter term', 1, { unit: 'years', min: 0, max: 100 }),
      pa('r2', 'Spot rate for the longer term', 7, { min: -50 }), pos('t2', 'Longer term', 2, { unit: 'years', max: 100 })],
    compute({ r1, t1, r2, t2 }) {
      if (t2 <= t1) fail('The longer term must be longer than the shorter term');
      const f = ((1 + r2 / 100) ** t2 / (1 + r1 / 100) ** t1) ** (1 / (t2 - t1)) - 1;
      return [PC(`Forward rate from year ${t1} to ${t2} (annual)`, f * 100), PC('Approximation', (r2 * t2 - r1 * t1) / (t2 - t1))];
    },
    formula: '(1 + r₂)^t₂ = (1 + r₁)^t₁ × (1 + f)^(t₂ − t₁) ⇒ f = [(1 + r₂)^t₂ / (1 + r₁)^t₁]^(1/(t₂ − t₁)) − 1 (annual compounding).',
  },
]);

export default guarded([...basics, ...partnership, ...company, ...cost, ...corp]);
