import { fail, round, sum, parseList, parseDate } from '../core/kit.js';
import {
  pmt, fv, pv, nper, rate, emi, npv, irr, xirr, effRate, findRoot, amortize, groupRows, depreciation,
  parseRows, parseDatedFlows, guarded, r2,
} from '../lib/finance-core.js';
import { money, pct, pa, num, int, years, months, select, area, check, M, PC, R, S, inGroup, ym } from '../lib/finance-fields.js';

// ---------- shared pieces ----------

const tenure = (v = 20, unit = 'y') => [
  int('t', 'Tenure', v, { min: 1, max: 600 }),
  select('tu', 'Tenure in', [['y', 'Years'], ['m', 'Months']], unit),
];
function toMonths({ t, tu }) {
  const n = tu === 'm' ? t : t * 12;
  if (n > 600) fail('Tenure can be at most 50 years (600 months)');
  return n;
}
const VIEW = select('view', 'Schedule', [['yearly', 'Yearly'], ['monthly', 'Monthly']]);
const FREQ = [['1', 'Yearly'], ['2', 'Half-yearly'], ['4', 'Quarterly'], ['12', 'Monthly']];
const TIMING = select('when', 'Payments at', [['0', 'End of each period'], ['1', 'Start of each period']]);
const loanAmount = (v = 2500000) => money('p', 'Loan amount', v, { gt: 0 });
const loanRate = (v = 8.5) => pa('r', 'Interest rate', v);

function loanTable(rows, view = 'yearly') {
  const list = view === 'monthly' ? rows.map((r) => ({ ...r, period: r.m })) : groupRows(rows);
  const pre = rows.some((r) => r.prepay > 0);
  return {
    head: [view === 'monthly' ? 'Month' : 'Year', 'EMI paid', 'Interest', 'Principal', ...(pre ? ['Prepayment'] : []), 'Balance'],
    rows: list.map((g) => [g.period, r2(g.payment), r2(g.interest), r2(g.principal), ...(pre ? [r2(g.prepay)] : []), r2(g.balance)]),
  };
}
const totalInterest = (rows) => sum(rows.map((r) => r.interest));

/** Month-by-month growth; step(m, bal) → { bal, add }. Returns yearly table rows. */
function grow(n, step, start = 0) {
  let bal = start;
  let inv = start;
  const rows = [];
  for (let m = 1; m <= n; m++) {
    const s = step(m, bal);
    bal = s.bal;
    inv += s.add;
    if (m % 12 === 0 || m === n) rows.push([Math.ceil(m / 12), r2(inv), r2(bal - inv), r2(bal)]);
  }
  return { bal, inv, table: { head: ['Year', 'Invested', 'Gains', 'Value'], rows } };
}
const maturity = ({ bal, inv, table }, label = 'Maturity value') => ({
  rows: [M(label, bal), M('Total invested', inv), M('Estimated returns', bal - inv), PC('Wealth gain', inv ? ((bal - inv) / inv) * 100 : 0)],
  table,
});

// ---------- Loans ----------

const loans = inGroup('Loans and debt', [
  {
    id: 'emi-calculator', name: 'EMI calculator',
    desc: 'Monthly EMI, total interest, total payment and a yearly or monthly amortization schedule for a home, car, personal or education loan.',
    keywords: 'emi, loan, home loan, car loan, personal loan, instalment, installment, kisht, equated monthly instalment, housing loan, lakh, crore, Amortization schedule, loan amortization schedule, amortization, amortisation, repayment schedule, loan table, outstanding balance, principal interest breakup, emi schedule',
    inputs: [loanAmount(), loanRate(), ...tenure(), VIEW],
    compute(v) {
      const n = toMonths(v);
      const e = emi(v.p, v.r / 1200, n);
      const total = e * n;
      return {
        rows: [M('Monthly EMI', e), M('Total interest', total - v.p), M('Total payment', total),
          PC('Interest share of total payment', ((total - v.p) / total) * 100), R('Number of EMIs', n, 'int')],
        table: loanTable(amortize(v.p, v.r, n), v.view),
      };
    },
    formula: 'EMI = P·i·(1+i)ⁿ / ((1+i)ⁿ − 1)\ni = annual rate / 12 / 100, n = months. At 0% EMI = P / n.',
  },
  
  {
    id: 'loan-prepayment-calculator', name: 'Loan prepayment calculator',
    desc: 'See interest saved by a lump-sum part-payment and extra monthly payments, reducing tenure or EMI.',
    keywords: 'prepayment, part payment, foreclosure, extra emi, reduce tenure, reduce emi, home loan prepayment, interest saved',
    inputs: [loanAmount(), loanRate(), ...tenure(),
      money('lump', 'Lump-sum prepayment', 300000),
      int('at', 'Prepay in month', 24, { min: 1, max: 600 }),
      money('extra', 'Extra every month', 0),
      select('mode', 'After prepaying', [['tenure', 'Keep EMI, reduce tenure'], ['emi', 'Keep tenure, reduce EMI']]),
      VIEW],
    compute(v) {
      const n = toMonths(v);
      if (v.at > n) fail('Prepayment month must be within the loan tenure');
      const base = amortize(v.p, v.r, n);
      const rows = amortize(v.p, v.r, n, { extra: v.extra, lumps: { [v.at]: v.lump }, reduce: v.mode });
      const before = totalInterest(base);
      const after = totalInterest(rows);
      const nextEmi = (rows[v.at] || rows.at(-1)).payment;
      return {
        rows: [M('Interest saved', before - after), R('New tenure', rows.length, 'int', 'months'), S('Tenure reduced by', ym(n - rows.length)),
          M('EMI before', base[0].payment), M('EMI after prepayment', nextEmi), M('Interest without prepayment', before), M('Interest with prepayment', after)],
        table: loanTable(rows, v.view),
      };
    },
    formula: 'The prepayment reduces principal right after that month\'s EMI. "Reduce EMI" recalculates EMI over the remaining original tenure.',
    note: 'Assumes no prepayment charges and an unchanged interest rate.',
  },
  {
    id: 'loan-solver', name: 'Loan solver (EMI, tenure, amount or rate)',
    desc: 'Solve for any one of EMI, tenure, loan amount or interest rate when the other three are known.',
    keywords: 'loan eligibility, how much loan, tenure calculator, emi to loan amount, interest rate from emi, nper, rate, pv, affordability',
    inputs: [
      select('solve', 'Solve for', [['emi', 'EMI'], ['n', 'Tenure'], ['p', 'Loan amount'], ['r', 'Interest rate']]),
      money('p', 'Loan amount', 2500000, { gt: 0, help: 'Ignored when solving for it' }),
      pa('r', 'Interest rate', 8.5, { help: 'Ignored when solving for it' }),
      int('n', 'Tenure', 240, { unit: 'months', min: 1, max: 600, help: 'Ignored when solving for it' }),
      money('e', 'Monthly EMI', 25000, { gt: 0, help: 'Ignored when solving for it' }),
    ],
    compute({ solve, p, r, n, e }) {
      const i = r / 1200;
      if (solve === 'emi') e = emi(p, i, n);
      if (solve === 'p') p = pv(i, n, -e);
      if (solve === 'n') {
        if (e <= p * i) fail(`EMI must be more than the first month's interest (₹${round(p * i, 2)})`);
        n = nper(i, -e, p);
        if (n > 1200) fail('Tenure would exceed 100 years; increase the EMI');
      }
      if (solve === 'r') {
        if (e * n < p) fail('Total of all EMIs is less than the loan amount, so no positive rate fits');
        r = rate(n, -e, p) * 1200;
        if (!Number.isFinite(r)) fail('No interest rate matches these values');
      }
      const out = { emi: M('Monthly EMI', e), p: M('Loan amount', p), r: R('Interest rate', round(r, 4), 'num', '% p.a.'), n: R('Tenure', round(n, 2), 'num', 'months') };
      const first = out[solve];
      return [first, ...Object.values(out).filter((x) => x !== first), S('Tenure (years and months)', ym(n)), M('Total interest', e * n - p)];
    },
    formula: 'Uses the EMI equation P = EMI·(1 − (1+i)⁻ⁿ)/i, solved directly for EMI, P and n, and numerically (Newton + bisection) for the rate.',
  },
  {
    id: 'loan-comparison', name: 'Loan comparison',
    desc: 'Compare two loan offers by EMI, total interest, fees and effective rate to find the cheaper one.',
    keywords: 'compare loans, loan offers, bank comparison, processing fee, effective rate, apr, cheaper loan, balance transfer',
    inputs: [loanAmount(),
      pa('ra', 'Loan A rate', 8.5), int('na', 'Loan A tenure', 240, { unit: 'months', min: 1, max: 600 }), money('fa', 'Loan A fees', 10000),
      pa('rb', 'Loan B rate', 8.75), int('nb', 'Loan B tenure', 240, { unit: 'months', min: 1, max: 600 }), money('fb', 'Loan B fees', 0)],
    compute({ p, ra, na, fa, rb, nb, fb }) {
      if (fa >= p || fb >= p) fail('Fees must be less than the loan amount');
      const calc = (r, n, f) => {
        const e = emi(p, r / 1200, n);
        return { e, int: e * n - p, cost: e * n - p + f, apr: rate(n, -e, p - f) * 1200 };
      };
      const a = calc(ra, na, fa);
      const b = calc(rb, nb, fb);
      const best = a.cost === b.cost ? 'Both cost the same' : a.cost < b.cost ? 'Loan A' : 'Loan B';
      return {
        rows: [S('Cheaper overall', best), M('Saving with the cheaper loan', Math.abs(a.cost - b.cost)), M('Loan A EMI', a.e), M('Loan B EMI', b.e)],
        table: { head: ['', 'Loan A', 'Loan B'], rows: [
          ['EMI', r2(a.e), r2(b.e)], ['Total interest', r2(a.int), r2(b.int)], ['Fees', fa, fb],
          ['Interest + fees', r2(a.cost), r2(b.cost)], ['Effective rate incl. fees (% p.a.)', round(a.apr, 3), round(b.apr, 3)]] },
      };
    },
    formula: 'Total cost = EMI × n − P + fees. Effective rate solves (P − fees) = EMI·(1 − (1+i)⁻ⁿ)/i.',
    note: 'Ignores the time value of money between loans with different tenures.',
  },
  {
    id: 'flat-reducing-rate-converter', name: 'Flat vs reducing interest rate',
    desc: 'Convert a flat interest rate to the equivalent reducing-balance rate (and back) for a given tenure.',
    keywords: 'flat rate, reducing balance, diminishing rate, effective interest, vehicle loan flat rate, add-on rate, consumer durable loan',
    inputs: [select('mode', 'Convert', [['flat', 'Flat → reducing'], ['reducing', 'Reducing → flat']]),
      pa('r', 'Interest rate', 10), int('n', 'Tenure', 36, { unit: 'months', min: 1, max: 600 }), loanAmount(500000)],
    compute({ mode, r, n, p }) {
      let e;
      let flat;
      let reducing;
      if (mode === 'flat') {
        flat = r;
        e = (p * (1 + (r / 100) * (n / 12))) / n;
        reducing = rate(n, -e, p) * 1200;
      } else {
        reducing = r;
        e = emi(p, r / 1200, n);
        flat = ((e * n - p) / p / (n / 12)) * 100;
      }
      return [PC(mode === 'flat' ? 'Equivalent reducing rate' : 'Equivalent flat rate', mode === 'flat' ? reducing : flat),
        M('Monthly EMI', e), M('Total interest', e * n - p), PC('Flat rate', flat), PC('Reducing rate', reducing)];
    },
    formula: 'Flat: EMI = P·(1 + r·years)/n. The reducing rate is the rate whose standard EMI equals that EMI (solved numerically).',
  },
  {
    id: 'balloon-payment-calculator', name: 'Balloon payment loan',
    desc: 'EMI for a loan with a lump-sum balloon payment at the end, compared with a fully amortising loan.',
    keywords: 'balloon payment, residual value, guaranteed future value, car finance balloon, bullet payment, lump sum at end',
    inputs: [loanAmount(1000000), loanRate(9), int('n', 'Tenure', 60, { unit: 'months', min: 1, max: 600 }), pct('b', 'Balloon (% of loan)', 30, { lt: 100 })],
    compute({ p, r, n, b }) {
      const i = r / 1200;
      const B = (p * b) / 100;
      const e = -pmt(i, n, p, -B);
      const full = emi(p, i, n);
      return [M('Monthly EMI', e), M('Balloon payment at end', B), M('Total interest', e * n + B - p),
        M('EMI without balloon', full), M('Lower EMI by', full - e), M('Extra interest due to balloon', e * n + B - full * n)];
    },
    formula: 'EMI = (P − B·(1+i)⁻ⁿ)·i / (1 − (1+i)⁻ⁿ), where B is the balloon due with the last EMI.',
  },
  {
    id: 'interest-only-loan-calculator', name: 'Interest-only loan',
    desc: 'Payments during an interest-only period, the EMI afterwards and total extra interest paid.',
    keywords: 'interest only, moratorium, pre-emi, construction loan, education loan moratorium, holiday period',
    inputs: [loanAmount(), loanRate(), int('io', 'Interest-only period', 24, { unit: 'months', min: 0, max: 599 }), int('n', 'Total tenure', 240, { unit: 'months', min: 1, max: 600 })],
    compute({ p, r, io, n }) {
      if (io >= n) fail('Interest-only period must be shorter than the total tenure');
      const i = r / 1200;
      const e = emi(p, i, n - io);
      const ti = p * i * io + e * (n - io) - p;
      const regular = emi(p, i, n) * n - p;
      return [M('Interest-only payment', p * i), M('EMI after interest-only period', e), M('Total interest', ti),
        M('Interest on a regular loan', regular), M('Extra interest paid', ti - regular)];
    },
    formula: 'During the interest-only months you pay P·i. Then EMI = P·i·(1+i)ᵐ/((1+i)ᵐ − 1) over the remaining m months.',
  },
  {
    id: 'daily-interest-calculator', name: 'Daily interest calculator',
    desc: 'Simple interest accrued between two dates on a loan or deposit using an actual/365 or actual/360 day count.',
    keywords: 'daily interest, per day interest, interest between dates, accrued interest, day count, rojana byaj, 365, 360',
    inputs: [money('p', 'Principal', 500000, { gt: 0 }), pa('r', 'Interest rate', 10),
      { id: 'from', label: 'From date', type: 'date', value: '2026-01-01' }, { id: 'to', label: 'To date', type: 'date', value: '2026-04-15' },
      select('basis', 'Day count', [['365', 'Actual/365'], ['360', 'Actual/360']])],
    compute({ p, r, from, to, basis }) {
      const days = (parseDate(to, 'To date') - parseDate(from, 'From date')) / 864e5;
      if (days <= 0) fail('To date must be after the from date');
      const perDay = (p * r) / 100 / +basis;
      return [M('Interest', perDay * days), R('Days', days, 'int'), M('Interest per day', perDay), M('Principal + interest', p + perDay * days)];
    },
    formula: 'Interest = P × r × days / basis (365 or 360).',
  },
  {
    id: 'overdraft-interest-calculator', name: 'Overdraft interest',
    desc: 'Interest on an overdraft or cash-credit account from the overdrawn balance and number of days at each balance.',
    keywords: 'overdraft, od, cash credit, cc account, od interest, daily balance, overdraft against fd',
    inputs: [pa('r', 'Interest rate', 11), area('lines', 'Days, overdrawn balance (one period per line)', '10, 50000\n15, 120000\n5, 80000', 'days, balance'),
      select('basis', 'Day count', [['365', 'Actual/365'], ['360', 'Actual/360']])],
    compute({ r, lines, basis }) {
      const rows = parseRows(lines, { label: 'Line', cols: 2, named: false, max: 1000 });
      const table = rows.map(({ nums: [d, b] }, k) => {
        if (d < 0 || b < 0) fail(`Line ${k + 1}: days and balance must be zero or more`);
        return [k + 1, d, b, r2((b * r * d) / 100 / +basis)];
      });
      const days = sum(table.map((x) => x[1]));
      const interest = sum(table.map((x) => x[3]));
      return {
        rows: [M('Total interest', interest), R('Total days', days, 'int'), M('Average overdrawn balance', days ? sum(table.map((x) => x[1] * x[2])) / days : 0)],
        table: { head: ['Period', 'Days', 'Balance', 'Interest'], rows: table },
      };
    },
    formula: 'Interest = Σ balance × r × days / basis, i.e. interest on the daily overdrawn balance.',
  },
  {
    id: 'credit-card-payoff-calculator', name: 'Credit card payoff',
    desc: 'How long a credit card balance takes to clear at a fixed payment, or the payment needed to clear it by a target.',
    keywords: 'credit card, card debt, payoff, revolving credit, minimum due, apr, card interest, debt free',
    inputs: [money('bal', 'Card balance', 100000, { gt: 0 }), pa('apr', 'Interest rate (APR)', 42),
      select('mode', 'I know', [['pay', 'My monthly payment'], ['months', 'My target months']]),
      money('pay', 'Monthly payment', 8000, { gt: 0 }), months('n', 'Target months', 12), VIEW],
    compute({ bal, apr, mode, pay, n, view }) {
      const i = apr / 1200;
      if (mode === 'months') pay = emi(bal, i, n);
      else if (pay <= bal * i) fail(`Payment must exceed the monthly interest (₹${round(bal * i, 2)}), or the balance never falls`);
      const rows = amortize(bal, apr, 600, { emi: pay, maxMonths: 600 });
      const ti = totalInterest(rows);
      return {
        rows: [mode === 'months' ? M('Monthly payment needed', pay) : R('Months to pay off', rows.length, 'int'),
          S('Time to be debt-free', ym(rows.length)), M('Total interest', ti), M('Total paid', bal + ti)],
        table: loanTable(rows, view),
      };
    },
    formula: 'Each month the balance grows by APR/12 and the payment is subtracted. Assumes no new purchases or fees.',
  },
  {
    id: 'debt-snowball-avalanche', name: 'Debt snowball / avalanche planner',
    desc: 'Plan paying off several debts using the snowball (smallest balance first) or avalanche (highest rate first) method.',
    keywords: 'debt snowball, debt avalanche, multiple loans, pay off debt, debt free plan, credit cards, consolidation',
    inputs: [area('debts', 'Debts: name, balance, rate %, minimum payment', 'Credit card, 80000, 40, 4000\nPersonal loan, 300000, 14, 9000\nTwo-wheeler loan, 60000, 11, 3000', 'name, balance, rate %, min payment'),
      money('extra', 'Extra paid every month', 5000), select('method', 'Method', [['avalanche', 'Avalanche (highest rate first)'], ['snowball', 'Snowball (smallest balance first)']])],
    compute({ debts, extra, method }) {
      const list = parseRows(debts, { label: 'Debt', cols: 3, max: 50 }).map(({ name, nums: [balance, rt, min] }, k) => {
        if (balance < 0 || rt < 0 || rt > 100 || min < 0) fail(`Debt ${k + 1}: balance and payment must be ≥ 0 and rate between 0 and 100`);
        return { name, balance, rt, min };
      });
      if (!list.some((d) => d.balance > 0)) fail('Enter at least one debt with a balance');
      const run = (how) => {
        const ds = list.map((d) => ({ ...d, bal: d.balance, interest: 0, month: d.balance > 0 ? 0 : '—' }));
        const order = [...ds].sort(how === 'snowball' ? (a, b) => a.balance - b.balance : (a, b) => b.rt - a.rt);
        const budget = sum(ds.map((d) => d.min)) + extra;
        let m = 0;
        while (ds.some((d) => d.bal > 1e-6)) {
          if (++m > 600) fail('Debts are not cleared within 50 years; increase the payments');
          let left = budget;
          for (const d of ds) if (d.bal > 1e-6) { const it = (d.bal * d.rt) / 1200; d.bal += it; d.interest += it; }
          for (const d of ds) if (d.bal > 1e-6) { const p = Math.min(d.min, d.bal, left); d.bal -= p; left -= p; }
          for (const d of order) if (d.bal > 1e-6 && left > 0) { const p = Math.min(d.bal, left); d.bal -= p; left -= p; }
          for (const d of ds) if (d.bal <= 1e-6 && d.month === 0) { d.bal = 0; d.month = m; }
        }
        return { m, interest: sum(ds.map((d) => d.interest)), order };
      };
      const a = run(method);
      const b = run(method === 'snowball' ? 'avalanche' : 'snowball');
      return {
        rows: [S('Debt-free in', ym(a.m)), M('Total interest', a.interest), M('Monthly budget', sum(list.map((d) => d.min)) + extra),
          M(`Interest with ${method === 'snowball' ? 'avalanche' : 'snowball'} instead`, b.interest), R(`Months with ${method === 'snowball' ? 'avalanche' : 'snowball'}`, b.m, 'int')],
        table: { head: ['Order', 'Debt', 'Balance', 'Rate %', 'Paid off in month', 'Interest paid'],
          rows: a.order.map((d, k) => [k + 1, d.name, d.balance, d.rt, d.month, r2(d.interest)]) },
      };
    },
    formula: 'Every month all minimums are paid; the extra amount plus minimums freed from cleared debts go to the target debt.',
    note: 'Avalanche minimises interest; snowball gives quicker early wins.',
  },
  {
    id: 'debt-to-income-ratio', name: 'Debt-to-income ratio',
    desc: 'Front-end (housing) and back-end (all debts) debt-to-income ratios that lenders use to judge affordability.',
    keywords: 'dti, debt to income, foir, fixed obligation to income ratio, loan eligibility, affordability, emi to income',
    inputs: [money('house', 'Monthly housing payment (rent/home EMI)', 25000), money('other', 'Other monthly debt payments', 15000), money('inc', 'Gross monthly income', 120000, { gt: 0 })],
    compute({ house, other, inc }) {
      return [PC('Back-end DTI (all debts)', ((house + other) / inc) * 100), PC('Front-end DTI (housing only)', (house / inc) * 100),
        M('Total monthly debt payments', house + other), M('Income left after debts', inc - house - other)];
    },
    formula: 'DTI = monthly debt payments / gross monthly income × 100.',
    note: 'Lenders\' limits vary (a common rule of thumb is 28% front-end, 36–50% back-end / FOIR).',
  },
]);

// ---------- Savings and investments ----------

/** Goal planner: inflate today's cost, subtract grown savings, find the monthly SIP (start of month). */
const goalTool = ({ id, name, desc, keywords, cost, yrs, infl, costLabel = 'Cost of the goal today' }) => ({
  id, name, group: 'Mutual funds and SIP', desc, keywords,
  inputs: [money('c', costLabel, cost, { gt: 0 }), years('y', 'Years to goal', yrs), pa('f', 'Expected inflation', infl, { max: 50 }),
    pa('r', 'Expected return', 12), money('s', 'Savings already set aside', 0)],
  compute({ c, y, f, r, s }) {
    const future = c * (1 + f / 100) ** y;
    const grown = s * (1 + r / 100) ** y;
    const gap = Math.max(0, future - grown);
    const n = y * 12;
    const sip = gap ? pmt(r / 1200, n, 0, -gap, 1) : 0;
    return [M('Monthly SIP needed', sip), M('Future cost of the goal', future), M('Existing savings will grow to', grown),
      M('Or invest once today', gap / (1 + r / 100) ** y), M('Total invested through SIP', sip * n)];
  },
  formula: 'Future cost = cost × (1 + inflation)ʸ. SIP solves FV = SIP·((1+i)ⁿ − 1)/i·(1+i), i = return/12, after subtracting what existing savings grow to.',
  note: 'Assumes constant inflation and returns; SIP paid at the start of each month.',
});

const savings = inGroup('Mutual funds and SIP', [
  {
    id: 'sip-calculator', name: 'SIP calculator',
    desc: 'Maturity value of a monthly SIP (systematic investment plan) in mutual funds at an expected annual return.',
    keywords: 'sip, systematic investment plan, mutual fund, monthly investment, sip return, wealth, lakh, crore',
    inputs: [money('a', 'Monthly investment', 10000, { gt: 0 }), pa('r', 'Expected return', 12), years('y', 'Period', 10)],
    compute({ a, r, y }) {
      const i = r / 1200;
      return maturity(grow(y * 12, (m, bal) => ({ add: a, bal: (bal + a) * (1 + i) })));
    },
    formula: 'FV = P·((1+i)ⁿ − 1)/i·(1+i), i = annual return/12, n = months (investment at the start of each month).',
    note: 'Returns are not guaranteed; actual mutual fund returns vary.',
  },
  {
    id: 'step-up-sip-calculator', name: 'Step-up SIP calculator',
    desc: 'SIP maturity when the monthly investment increases by a fixed percentage every year (top-up SIP).',
    keywords: 'step up sip, top up sip, increasing sip, annual increase, sip booster, mutual fund',
    inputs: [money('a', 'Starting monthly investment', 10000, { gt: 0 }), pct('s', 'Annual step-up', 10), pa('r', 'Expected return', 12), years('y', 'Period', 15)],
    compute({ a, s, r, y }) {
      const i = r / 1200;
      const res = grow(y * 12, (m, bal) => {
        const amt = a * (1 + s / 100) ** Math.floor((m - 1) / 12);
        return { add: amt, bal: (bal + amt) * (1 + i) };
      });
      const out = maturity(res);
      out.rows.push(M('Monthly investment in final year', a * (1 + s / 100) ** (y - 1)));
      return out;
    },
    formula: 'Monthly amount in year k = P·(1 + step-up)ᵏ⁻¹; each instalment compounds monthly until maturity.',
  },
  
  {
    id: 'swp-calculator', name: 'SWP calculator',
    desc: 'Systematic withdrawal plan: balance left after regular monthly withdrawals from an invested corpus.',
    keywords: 'swp, systematic withdrawal plan, monthly income, pension from mutual fund, withdrawal, retirement income',
    inputs: [money('c', 'Investment (corpus)', 1000000, { gt: 0 }), money('w', 'Monthly withdrawal', 8000, { gt: 0 }), pct('g', 'Yearly increase in withdrawal', 0),
      pa('r', 'Expected return', 8), years('y', 'Period', 10)],
    compute({ c, w, g, r, y }) {
      const i = r / 1200;
      let bal = c;
      let out = 0;
      let gain = 0;
      let ranOut = 0;
      const rows = [];
      let yr = { w: 0, g: 0 };
      for (let m = 1; m <= y * 12; m++) {
        const it = bal * i;
        bal += it;
        gain += it;
        const take = Math.min(bal, w * (1 + g / 100) ** Math.floor((m - 1) / 12));
        bal -= take;
        out += take;
        yr.w += take;
        yr.g += it;
        if (!ranOut && bal <= 1e-9 && take > 0) ranOut = m;
        if (m % 12 === 0) { rows.push([m / 12, r2(yr.w), r2(yr.g), r2(bal)]); yr = { w: 0, g: 0 }; }
      }
      return {
        rows: [M('Final balance', bal), M('Total withdrawn', out), M('Total returns earned', gain), S('Corpus lasts', ranOut ? ym(ranOut) : 'Beyond the period')],
        table: { head: ['Year', 'Withdrawn', 'Returns', 'Balance'], rows },
      };
    },
    formula: 'Each month the balance earns r/12, then the withdrawal is taken out.',
  },
  {
    id: 'stp-calculator', name: 'STP calculator',
    desc: 'Systematic transfer plan: move a fixed amount every month from a debt/liquid fund to an equity fund.',
    keywords: 'stp, systematic transfer plan, liquid fund to equity, debt to equity transfer, mutual fund switch',
    inputs: [money('c', 'Amount in source fund', 600000, { gt: 0 }), money('t', 'Monthly transfer', 50000, { gt: 0 }), months('n', 'Transfer period', 12),
      pa('rs', 'Source fund return', 7), pa('rt', 'Target fund return', 12)],
    compute({ c, t, n, rs, rt }) {
      let src = c;
      let tgt = 0;
      let moved = 0;
      const rows = [];
      for (let m = 1; m <= n; m++) {
        src *= 1 + rs / 1200;
        tgt *= 1 + rt / 1200;
        const x = Math.min(t, src);
        src -= x;
        tgt += x;
        moved += x;
        if (m % 12 === 0 || m === n || n <= 24) rows.push([m, r2(x), r2(src), r2(tgt)]);
      }
      return {
        rows: [M('Total value at end', src + tgt), M('Target fund value', tgt), M('Left in source fund', src), M('Total transferred', moved), M('Gain', src + tgt - c)],
        table: { head: ['Month', 'Transferred', 'Source balance', 'Target value'], rows },
      };
    },
    formula: 'Each month both funds grow at their own rate/12, then the transfer moves from source to target.',
  },
  goalTool({ id: 'goal-sip-calculator', name: 'Goal-based SIP', desc: 'Monthly SIP needed to reach a future goal, adjusting today\'s cost for inflation.',
    keywords: 'goal sip, target sip, goal planning, how much sip, required sip, financial goal, house down payment, car, Child education goal, education goal calculator, education planning, child education, college fund, higher studies, school fees, engineering, mbbs, study abroad, Wedding goal, wedding goal calculator, wedding planning, marriage expenses, shaadi, vivah, wedding fund, daughter marriage', cost: 2000000, yrs: 10, infl: 6 }),
  {
    id: 'recurring-deposit-calculator', group: 'Savings and deposits', name: 'Recurring deposit (RD) calculator',
    desc: 'Maturity amount of a bank or post office recurring deposit with monthly instalments.',
    keywords: 'rd, recurring deposit, monthly deposit, post office rd, bank rd, maturity, avarti jama',
    inputs: [money('a', 'Monthly deposit', 5000, { gt: 0 }), pa('r', 'Interest rate', 7), months('n', 'Tenure', 60),
      select('k', 'Compounding', FREQ, '4')],
    compute({ a, r, n, k }) {
      const f = (1 + r / 100 / +k) ** (+k / 12);
      return maturity(grow(n, (m, bal) => ({ add: a, bal: (bal + a) * f })));
    },
    formula: 'Maturity = Σ R·(1 + r/k)^(k·t), t = years each instalment stays invested (quarterly compounding is common in India).',
    note: 'Banks may round interest per quarter, so results can differ by a few rupees.',
  },
  {
    id: 'fixed-deposit-calculator', group: 'Savings and deposits', name: 'Fixed deposit (FD) calculator',
    desc: 'FD maturity value (cumulative) or periodic interest payout for any rate, tenure and compounding.',
    keywords: 'fd, fixed deposit, term deposit, cumulative fd, interest payout, monthly income fd, bank fd, sawadhi jama, tax saver fd, nsc, national savings certificate, kvp, kisan vikas patra, scss, senior citizen savings scheme, post office time deposit, post office monthly income scheme',
    inputs: [money('p', 'Deposit amount', 100000, { gt: 0 }), pa('r', 'Interest rate', 7), months('n', 'Tenure', 60),
      select('k', 'Compounding', FREQ, '4'), select('kind', 'Interest', [['cum', 'Cumulative (paid at maturity)'], ['pay', 'Payout']]),
      select('pf', 'Payout frequency', FREQ, '4')],
    compute({ p, r, n, k, kind, pf }) {
      const t = n / 12;
      if (kind === 'pay') {
        const count = Math.floor((n * +pf) / 12);
        if (count < 1) fail('Tenure is shorter than one payout period');
        const each = (p * r) / 100 / +pf;
        return [M('Interest per payout', each), R('Number of payouts', count, 'int'), M('Total interest', each * count), M('Principal returned at maturity', p)];
      }
      const val = (yrs) => p * (1 + r / 100 / +k) ** (+k * yrs);
      const rows = [];
      for (let y = 1; y < t + 1; y++) rows.push([round(Math.min(y, t), 2), r2(val(Math.min(y, t)) - p), r2(val(Math.min(y, t)))]);
      return {
        rows: [M('Maturity value', val(t)), M('Interest earned', val(t) - p), PC('Effective annual yield', effRate(r / 100, +k) * 100)],
        table: { head: ['Year', 'Interest so far', 'Value'], rows },
      };
    },
    formula: 'Cumulative: A = P(1 + r/k)^(k·t). Payout: interest per payout = P·r / payouts per year.',
    note: 'Banks may pay a slightly discounted rate on monthly payouts and simple interest on very short tenures.',
  },
  {
    id: 'long-term-savings-ppf', group: 'Savings and deposits', name: 'PPF-style long-term savings',
    desc: 'Growth of yearly deposits into a long-term savings account with annual compounding, like PPF.',
    keywords: 'ppf, public provident fund, long term savings, yearly deposit, sukanya, ssy, sukanya samriddhi, sukanya samriddhi yojana, girl child savings, epf, tax free savings, annual compounding',
    inputs: [money('a', 'Yearly deposit', 150000, { gt: 0 }), pa('r', 'Interest rate', 7), years('y', 'Years', 15)],
    compute({ a, r, y }) {
      let bal = 0;
      const rows = [];
      for (let k = 1; k <= y; k++) {
        const it = (bal + a) * (r / 100);
        bal += a + it;
        rows.push([k, a, r2(it), r2(bal)]);
      }
      return { rows: [M('Maturity value', bal), M('Total deposited', a * y), M('Total interest', bal - a * y)],
        table: { head: ['Year', 'Deposit', 'Interest', 'Balance'], rows } };
    },
    formula: 'Deposit at the start of each year; interest = (balance + deposit) × rate, credited yearly.',
    note: 'Enter the current notified rate yourself. Real schemes compute interest on the lowest monthly balance and may have deposit limits.',
  },
  {
    id: 'pension-annuity-calculator', group: 'Financial planning', name: 'Annuity accumulation and pension',
    desc: 'Build a retirement corpus with monthly contributions, then estimate the pension from the share used to buy an annuity.',
    keywords: 'annuity, pension, nps, national pension system, retirement corpus, annuity rate, monthly pension, accumulation',
    inputs: [money('a', 'Monthly contribution', 10000, { gt: 0 }), years('y', 'Years to retirement', 25), pa('r', 'Expected return', 10),
      pct('share', 'Share of corpus used for annuity', 40), pa('ar', 'Annuity rate', 6)],
    compute({ a, y, r, share, ar }) {
      const corpus = -fv(r / 1200, y * 12, a, 0, 1);
      const ann = (corpus * share) / 100;
      return [M('Monthly pension', (ann * ar) / 1200), M('Corpus at retirement', corpus), M('Used to buy annuity', ann),
        M('Lump sum available', corpus - ann), M('Total contributed', a * y * 12)];
    },
    formula: 'Corpus = SIP future value; pension = annuity amount × annuity rate / 12.',
  },
  {
    id: 'bond-price-calculator', group: 'Stock and bond valuation', name: 'Bond price calculator',
    desc: 'Price of a coupon bond from its yield to maturity, with current yield and Macaulay/modified duration.',
    keywords: 'bond price, coupon, ytm, present value, duration, modified duration, debenture, ncd, g-sec, gilt',
    inputs: [money('face', 'Face value', 1000, { gt: 0 }), pa('c', 'Coupon rate', 7), pa('ytm', 'Yield to maturity', 7.5),
      num('yrs', 'Years to maturity', 10, { gt: 0, max: 50 }), select('k', 'Coupon frequency', FREQ, '2')],
    compute({ face, c, ytm, yrs, k }) {
      const b = bond(face, c, yrs, +k);
      const y = ytm / 100 / +k;
      let price = 0;
      let dur = 0;
      const rows = b.flows.map((cf, t) => {
        const d = cf / (1 + y) ** (t + 1);
        price += d;
        dur += (t + 1) * d;
        return [t + 1, r2(cf), r2(d)];
      });
      const mac = dur / price / +k;
      return {
        rows: [M('Bond price', price), S('Trades at', price > face + 1e-9 ? 'Premium' : price < face - 1e-9 ? 'Discount' : 'Par'),
          PC('Current yield', ((b.coupon * +k) / price) * 100), R('Macaulay duration', round(mac, 4), 'num', 'years'), R('Modified duration', round(mac / (1 + y), 4), 'num', 'years')],
        table: { head: ['Period', 'Cash flow', 'Present value'], rows },
      };
    },
    formula: 'Price = Σ C/(1+y)ᵗ + F/(1+y)ⁿ, with C = F·coupon/k and y = YTM/k for k coupons a year.',
    note: 'Price on a coupon date (no accrued interest).',
  },
  {
    id: 'bond-yield-calculator', group: 'Stock and bond valuation', name: 'Bond yield and YTM calculator',
    desc: 'Yield to maturity, current yield and approximate YTM of a bond from its market price.',
    keywords: 'ytm, yield to maturity, bond yield, current yield, coupon yield, debenture yield, g-sec yield',
    inputs: [money('price', 'Market price', 980, { gt: 0 }), money('face', 'Face value', 1000, { gt: 0 }), pa('c', 'Coupon rate', 7),
      num('yrs', 'Years to maturity', 5, { gt: 0, max: 50 }), select('k', 'Coupon frequency', FREQ, '2')],
    compute({ price, face, c, yrs, k }) {
      const b = bond(face, c, yrs, +k);
      const y = findRoot((x) => b.flows.reduce((s, cf, t) => s + cf / (1 + x) ** (t + 1), 0) - price, { guess: c / 100 / +k || 0.01, lo: -0.99, hi: 10 });
      if (!Number.isFinite(y)) fail('No yield matches this price');
      const annual = b.coupon * +k;
      return [PC('Yield to maturity (annual)', y * +k * 100), PC('Effective annual yield', ((1 + y) ** +k - 1) * 100), PC('Current yield', (annual / price) * 100),
        PC('Approximate YTM', ((annual + (face - price) / yrs) / ((face + price) / 2)) * 100)];
    },
    formula: 'YTM solves price = Σ C/(1+y)ᵗ + F/(1+y)ⁿ (numerically); annual YTM = y × k. Approx YTM = (C + (F − P)/n)/((F + P)/2).',
  },
  {
    id: 'dividend-yield-calculator', group: 'Stock and bond valuation', name: 'Dividend yield',
    desc: 'Dividend yield of a stock from its annual dividend per share and share price, with payout ratio.',
    keywords: 'dividend yield, dividend, share, stock, payout ratio, income stock, labhansh',
    inputs: [money('d', 'Annual dividend per share', 25), money('p', 'Share price', 1500, { gt: 0 }), money('eps', 'Earnings per share (optional)', null, { optional: true, gt: 0 }),
      int('qty', 'Shares held', 100, { min: 0, max: 1e9 })],
    compute({ d, p, eps, qty }) {
      return [PC('Dividend yield', (d / p) * 100), M('Yearly dividend income', d * qty), eps ? PC('Payout ratio', (d / eps) * 100) : null];
    },
    formula: 'Dividend yield = annual dividend per share / price × 100. Payout ratio = dividend / EPS.',
  },
  {
    id: 'stock-average-price', group: 'Trading and technical analysis', name: 'Stock average price calculator',
    desc: 'Average buy price after buying a share in several lots (averaging down or up), with unrealised profit.',
    keywords: 'average price, stock average, averaging down, share average, cost basis, demat, buy average',
    inputs: [area('lots', 'Lots: quantity, price (one per line)', '100, 250\n50, 220\n75, 205', 'quantity, price'), money('cur', 'Current price (optional)', null, { optional: true })],
    compute({ lots, cur }) {
      let q = 0;
      let cost = 0;
      const rows = parseRows(lots, { label: 'Lot', cols: 2, named: false }).map(({ nums: [n, p] }, k) => {
        if (n <= 0 || p < 0) fail(`Lot ${k + 1}: quantity must be positive and price zero or more`);
        q += n;
        cost += n * p;
        return [k + 1, n, p, r2(cost / q)];
      });
      const avg = cost / q;
      return {
        rows: [M('Average price', avg), R('Total quantity', q), M('Total invested', cost),
          cur != null ? M('Unrealised profit/loss', (cur - avg) * q) : null, cur != null ? PC('Return', ((cur - avg) / avg) * 100 || 0) : null],
        table: { head: ['Lot', 'Quantity', 'Price', 'Average after lot'], rows },
      };
    },
    formula: 'Average = Σ(quantity × price) / Σ quantity.',
  },
  {
    id: 'stock-profit-loss-calculator', group: 'Trading and technical analysis', name: 'Stock profit and loss',
    desc: 'Net profit or loss on a share trade after percentage charges on both buy and sell sides, with break-even price.',
    keywords: 'stock profit, share profit loss, trading profit, brokerage, charges, break even price, intraday, delivery, p&l',
    inputs: [money('buy', 'Buy price', 500, { gt: 0 }), money('sell', 'Sell price', 560), int('q', 'Quantity', 100, { min: 1, max: 1e9 }),
      pct('cb', 'Charges on buy (brokerage + taxes)', 0.1, { max: 10 }), pct('cs', 'Charges on sell', 0.1, { max: 10 })],
    compute({ buy, sell, q, cb, cs }) {
      const cost = buy * q * (1 + cb / 100);
      const proceeds = sell * q * (1 - cs / 100);
      return [M('Net profit/loss', proceeds - cost), PC('Net return', ((proceeds - cost) / cost) * 100), M('Gross profit/loss', (sell - buy) * q),
        M('Total charges', cost - buy * q + sell * q - proceeds), M('Break-even sell price', (buy * (1 + cb / 100)) / (1 - cs / 100))];
    },
    formula: 'Net = sell·q·(1 − sell charges) − buy·q·(1 + buy charges).',
    note: 'Enter your broker\'s charges and taxes as percentages; fixed per-order fees are not included.',
  },
]);

/** Coupon per period and cash flows for a bond with yrs years to maturity, k coupons a year. */
function bond(face, c, yrs, k) {
  const n = Math.round(yrs * k);
  if (n < 1) fail('Maturity must be at least one coupon period');
  const coupon = (face * c) / 100 / k;
  return { coupon, flows: Array.from({ length: n }, (_, t) => coupon + (t === n - 1 ? face : 0)) };
}

// ---------- Trading math ----------

const PIVOTS = {
  classic: (H, L, C) => {
    const P = (H + L + C) / 3;
    return { P, R1: 2 * P - L, S1: 2 * P - H, R2: P + (H - L), S2: P - (H - L), R3: H + 2 * (P - L), S3: L - 2 * (H - P) };
  },
  fibonacci: (H, L, C) => {
    const P = (H + L + C) / 3;
    const d = H - L;
    return { P, R1: P + 0.382 * d, S1: P - 0.382 * d, R2: P + 0.618 * d, S2: P - 0.618 * d, R3: P + d, S3: P - d };
  },
  camarilla: (H, L, C) => {
    const d = (H - L) * 1.1;
    return { P: (H + L + C) / 3, R1: C + d / 12, S1: C - d / 12, R2: C + d / 6, S2: C - d / 6, R3: C + d / 4, S3: C - d / 4, R4: C + d / 2, S4: C - d / 2 };
  },
  woodie: (H, L, C) => {
    const P = (H + L + 2 * C) / 4;
    return { P, R1: 2 * P - L, S1: 2 * P - H, R2: P + (H - L), S2: P - (H - L), R3: H + 2 * (P - L), S3: L - 2 * (H - P) };
  },
};
const FIB_RETRACE = [0, 23.6, 38.2, 50, 61.8, 78.6, 100];
const FIB_EXTEND = [127.2, 161.8, 261.8];
const price = (id, label, value) => money(id, label, value, { gt: 0 });

const trading = inGroup('Trading and technical analysis', [
  {
    id: 'position-size-calculator', name: 'Position size calculator',
    desc: 'How many shares or units to buy so that hitting your stop-loss loses only a set percentage of capital.',
    keywords: 'position size, position sizing, risk per trade, stop loss, quantity, lot size, risk management, trading',
    inputs: [money('cap', 'Trading capital', 500000, { gt: 0 }), pct('risk', 'Risk per trade', 1, { gt: 0 }), price('entry', 'Entry price', 1000), price('stop', 'Stop-loss price', 970)],
    compute({ cap, risk, entry, stop }) {
      const per = Math.abs(entry - stop);
      if (!per) fail('Stop-loss must differ from the entry price');
      const amt = (cap * risk) / 100;
      const q = Math.floor(amt / per);
      return [R('Position size', q, 'int', 'units'), M('Amount at risk', amt), M('Risk per unit', per), M('Position value', q * entry),
        PC('Share of capital', ((q * entry) / cap) * 100)];
    },
    formula: 'Quantity = (capital × risk %) / |entry − stop|, rounded down.',
  },
  {
    id: 'risk-reward-ratio', name: 'Risk-reward ratio',
    desc: 'Risk-to-reward ratio of a long or short trade from entry, stop-loss and target, with the break-even win rate.',
    keywords: 'risk reward, r multiple, rr ratio, reward to risk, trade setup, stop loss, target, win rate',
    inputs: [price('entry', 'Entry price', 1000), price('stop', 'Stop-loss price', 970), price('target', 'Target price', 1090), int('q', 'Quantity', 50, { min: 1, max: 1e9 })],
    compute({ entry, stop, target, q }) {
      const long = target > entry;
      if (target === entry) fail('Target must differ from the entry price');
      if (long ? stop >= entry : stop <= entry) fail(long ? 'For a long trade the stop-loss must be below the entry' : 'For a short trade the stop-loss must be above the entry');
      const risk = Math.abs(entry - stop);
      const reward = Math.abs(target - entry);
      return [S('Risk : reward', `1 : ${round(reward / risk, 2)}`), R('Reward / risk', round(reward / risk, 4)), S('Direction', long ? 'Long' : 'Short'),
        M('Potential loss', risk * q), M('Potential profit', reward * q), PC('Break-even win rate', (risk / (risk + reward)) * 100)];
    },
    formula: 'Ratio = |target − entry| / |entry − stop|. Break-even win rate = 1 / (1 + ratio).',
  },
  {
    id: 'pivot-points-calculator', name: 'Pivot points',
    desc: 'Classic, Fibonacci, Camarilla or Woodie pivot point support and resistance levels from high, low and close.',
    keywords: 'pivot point, support, resistance, camarilla, woodie, fibonacci pivot, intraday levels, floor pivots',
    inputs: [price('h', 'High', 22450), price('l', 'Low', 22180), price('c', 'Close', 22390),
      select('method', 'Method', [['classic', 'Classic (floor)'], ['fibonacci', 'Fibonacci'], ['camarilla', 'Camarilla'], ['woodie', 'Woodie']])],
    compute({ h, l, c, method }) {
      if (h < l) fail('High must be at least the low');
      if (c > h || c < l) fail('Close must be between the low and the high');
      const lv = PIVOTS[method](h, l, c);
      const order = ['R4', 'R3', 'R2', 'R1', 'P', 'S1', 'S2', 'S3', 'S4'].filter((k) => k in lv);
      return {
        rows: [R('Pivot (P)', round(lv.P, 2)), R('R1', round(lv.R1, 2)), R('S1', round(lv.S1, 2))],
        table: { head: ['Level', 'Price'], rows: order.map((k) => [k === 'P' ? 'Pivot' : k, round(lv[k], 2)]) },
      };
    },
    formula: 'Classic: P = (H+L+C)/3, R1 = 2P − L, S1 = 2P − H, R2 = P + (H−L), S2 = P − (H−L).\nCamarilla: C ± (H−L)·1.1/12, /6, /4, /2. Woodie: P = (H+L+2C)/4.',
  },
  {
    id: 'fibonacci-retracement-calculator', name: 'Fibonacci retracement',
    desc: 'Fibonacci retracement (23.6%–78.6%) and extension levels between a swing high and swing low.',
    keywords: 'fibonacci, fib levels, retracement, extension, 61.8, golden ratio, swing high, swing low, technical analysis',
    inputs: [price('h', 'Swing high', 2500), price('l', 'Swing low', 2000), select('trend', 'Trend', [['up', 'Uptrend (low → high)'], ['down', 'Downtrend (high → low)']])],
    compute({ h, l, trend }) {
      if (h <= l) fail('Swing high must be above the swing low');
      const d = h - l;
      const up = trend === 'up';
      const rows = [
        ...FIB_RETRACE.map((p) => [`${p}% retracement`, round(up ? h - (d * p) / 100 : l + (d * p) / 100, 2)]),
        ...FIB_EXTEND.map((p) => [`${p}% extension`, round(up ? l + (d * p) / 100 : h - (d * p) / 100, 2)]),
      ];
      return { rows: [R('61.8% retracement', rows[4][1]), R('50% retracement', rows[3][1]), R('38.2% retracement', rows[2][1])], table: { head: ['Level', 'Price'], rows } };
    },
    formula: 'Uptrend retracement = high − (high − low) × ratio; extension = low + (high − low) × ratio. Mirrored for downtrends.',
  },
  {
    id: 'options-payoff-calculator', name: 'Option payoff calculator',
    desc: 'Profit or loss at expiry for a long or short call or put option, with break-even and a payoff table.',
    keywords: 'options, option payoff, call, put, strike, premium, break even, expiry, f&o, nifty options, derivatives',
    inputs: [select('type', 'Option', [['call', 'Call (CE)'], ['put', 'Put (PE)']]), select('side', 'Position', [['long', 'Buy (long)'], ['short', 'Sell (short)']]),
      price('k', 'Strike price', 22000), money('prem', 'Premium', 150), int('q', 'Quantity (lot size × lots)', 75, { min: 1, max: 1e7 }), price('s', 'Price at expiry', 22300)],
    compute({ type, side, k, prem, q, s }) {
      const sign = side === 'long' ? 1 : -1;
      const pl = (x) => sign * ((type === 'call' ? Math.max(x - k, 0) : Math.max(k - x, 0)) - prem) * q;
      const be = type === 'call' ? k + prem : k - prem;
      const cap = type === 'call' ? 'Unlimited' : (k - prem) * q;
      const [maxP, maxL] = side === 'long' ? [cap, prem * q] : [prem * q, cap];
      const spots = Array.from({ length: 11 }, (_, j) => round(k * (0.9 + j * 0.02), 2));
      return {
        rows: [M('Profit/loss at expiry', pl(s)), M('Break-even price', be),
          typeof maxP === 'number' ? M('Maximum profit', maxP) : S('Maximum profit', maxP), typeof maxL === 'number' ? M('Maximum loss', maxL) : S('Maximum loss', maxL)],
        table: { head: ['Price at expiry', 'Profit/loss'], rows: spots.map((x) => [x, r2(pl(x))]) },
      };
    },
    formula: 'Call value = max(S − K, 0); put value = max(K − S, 0). Long P/L = (value − premium) × qty; short is the opposite.',
    note: 'Payoff at expiry only; ignores brokerage and taxes.',
  },
  {
    id: 'pe-ratio-calculator', group: 'Stock and bond valuation', name: 'P/E ratio',
    desc: 'Price-to-earnings ratio, earnings yield and PEG ratio of a stock from its price and EPS.',
    keywords: 'pe ratio, p/e, price earnings, valuation, earnings yield, peg ratio, multiple, stock valuation',
    inputs: [price('p', 'Share price', 1500), money('eps', 'Earnings per share (EPS)', 60, { min: -1e13 }), pct('g', 'EPS growth (optional, for PEG)', null, { optional: true, gt: 0, max: 1000 })],
    compute({ p, eps, g }) {
      if (!eps) fail('EPS must not be zero');
      const pe = p / eps;
      return [R('P/E ratio', round(pe, 2)), PC('Earnings yield', (eps / p) * 100), g ? R('PEG ratio', round(pe / g, 2)) : null,
        eps < 0 ? S('Note', 'Negative earnings: P/E is not meaningful') : null];
    },
    formula: 'P/E = price / EPS. Earnings yield = EPS / price. PEG = P/E / growth %.',
  },
  {
    id: 'eps-calculator', group: 'Stock and bond valuation', name: 'EPS calculator',
    desc: 'Earnings per share from net profit, preferred dividends and weighted average shares outstanding.',
    keywords: 'eps, earnings per share, net income per share, basic eps, profit per share, company earnings',
    inputs: [money('ni', 'Net profit', 50000000, { min: -1e13 }), money('pd', 'Preferred dividends', 0), num('sh', 'Weighted average shares', 1000000, { gt: 0, max: 1e13 }),
      money('p', 'Share price (optional)', null, { optional: true, gt: 0 })],
    compute({ ni, pd, sh, p }) {
      const eps = (ni - pd) / sh;
      return [M('EPS', eps), p && eps ? R('P/E ratio', round(p / eps, 2)) : null];
    },
    formula: 'EPS = (net profit − preferred dividends) / weighted average shares.',
  },
]);

// ---------- Returns and time value ----------

const COMP = [...FREQ, ['365', 'Daily'], ['inf', 'Continuous']];
const growthFactor = (r, k, t) => (k === 'inf' ? Math.exp(r * t) : (1 + r / +k) ** (+k * t));
const pvFvInputs = (first) => [first, pa('r', 'Interest / return rate', 8), num('y', 'Years', 10, { gt: 0, max: 100 }),
  money('pay', 'Regular payment (optional)', 0), select('k', 'Payments & compounding per year', FREQ, '12'), TIMING];
const flowsInput = (v) => area('flows', 'Cash flows (one per period, first = today; use − for outflows)', v, '-100000, 30000, 40000, 50000');

const returns = inGroup('Time value of money', [
  {
    id: 'simple-interest-calculator', name: 'Simple interest',
    desc: 'Simple interest and total amount for a principal, rate and time in years, months or days.',
    keywords: 'simple interest, si, prt/100, sadharan byaj, byaj, interest, principal rate time',
    inputs: [money('p', 'Principal', 100000, { gt: 0 }), pa('r', 'Interest rate', 8), num('t', 'Time', 3, { gt: 0, max: 36500 }),
      select('u', 'Time in', [['y', 'Years'], ['m', 'Months'], ['d', 'Days']])],
    compute({ p, r, t, u }) {
      const yrs = u === 'y' ? t : u === 'm' ? t / 12 : t / 365;
      if (yrs > 100) fail('Time can be at most 100 years');
      const si = (p * r * yrs) / 100;
      return [M('Simple interest', si), M('Total amount', p + si), M('Interest per year', (p * r) / 100)];
    },
    formula: 'SI = P × R × T / 100 (T in years; days use 365).',
  },
  {
    id: 'compound-interest-calculator', name: 'Compound interest',
    desc: 'Compound interest with yearly, half-yearly, quarterly, monthly, daily or continuous compounding.',
    keywords: 'compound interest, ci, chakravridhi byaj, compounding, interest on interest, effective rate, quarterly, Lumpsum investment calculator, lumpsum calculator, lumpsum, lump sum, one time investment, mutual fund, fd, future value, ekmusht',
    inputs: [money('p', 'Principal', 100000, { gt: 0 }), pa('r', 'Interest rate', 8), num('y', 'Years', 10, { gt: 0, max: 100 }), select('k', 'Compounding', COMP, '4')],
    compute({ p, r, y, k }) {
      const f = (t) => p * growthFactor(r / 100, k, t);
      const rows = [];
      for (let t = 1; t < y + 1; t++) rows.push([round(Math.min(t, y), 2), r2(f(Math.min(t, y)) - p), r2(f(Math.min(t, y)))]);
      return {
        rows: [M('Maturity amount', f(y)), M('Compound interest', f(y) - p), PC('Effective annual rate', effRate(r / 100, k === 'inf' ? Infinity : +k) * 100)],
        table: { head: ['Year', 'Interest so far', 'Amount'], rows },
      };
    },
    formula: 'A = P(1 + r/k)^(k·t); continuous A = P·e^(r·t). CI = A − P.',
  },
  {
    id: 'continuous-compounding-calculator', name: 'Continuous compounding',
    desc: 'Future value with continuous compounding (A = Pe^rt) and the equivalent effective annual rate.',
    keywords: 'continuous compounding, pert, e, exponential growth, force of interest, effective rate',
    inputs: [money('p', 'Principal', 100000, { gt: 0 }), pa('r', 'Interest rate', 8), num('y', 'Years', 10, { gt: 0, max: 100 })],
    compute({ p, r, y }) {
      const a = p * Math.exp((r / 100) * y);
      return [M('Future value', a), M('Interest', a - p), PC('Effective annual rate', Math.expm1(r / 100) * 100), M('With yearly compounding instead', p * (1 + r / 100) ** y)];
    },
    formula: 'A = P·e^(r·t). Effective annual rate = e^r − 1.',
  },
  {
    id: 'cagr-calculator', group: 'Investment returns', name: 'CAGR calculator',
    desc: 'Annualise investment growth from an ending value or total return over years, months or days.',
    keywords: 'cagr, compound annual growth rate, annual growth, investment growth, returns, sales growth, Absolute return, absolute return calculator, point to point, simple return, total return, gain percent, investment return, Annualised return, annualized return calculator, annualized return, per annum return, holding period return, convert return, yearly return',
    inputs: [money('a', 'Starting value', 100000, { gt: 0 }),
      select('inputMode', 'Enter ending performance as', [['values', 'Ending value'], ['return', 'Total return (%)']]),
      money('b', 'Ending value', 250000, { help: 'Used when entering an ending value' }),
      num('tr', 'Total return', 150, { unit: '%', min: -100, max: 1e6, help: 'Used when entering total return (%)' }),
      num('y', 'Holding period', 5, { gt: 0, max: 73000 }),
      select('period', 'Period measured in', [['years', 'Years'], ['months', 'Months'], ['days', 'Days']])],
    compute({ a, b, tr, y, inputMode, period }) {
      const years = period === 'months' ? y / 12 : period === 'days' ? y / 365 : y;
      const multiple = inputMode === 'return' ? 1 + tr / 100 : b / a;
      if (multiple <= 0) fail('Ending value or total return must imply a positive ending value');
      const totalReturn = inputMode === 'return' ? tr : (multiple - 1) * 100;
      return [PC('CAGR', (multiple ** (1 / years) - 1) * 100), PC('Total return', totalReturn), R('Growth multiple', round(multiple, 4), 'num', '×')];
    },
    formula: 'CAGR = (ending value / starting value)^(1 / years) − 1. Enter either an ending value or total return %; months are divided by 12 and days by 365.',
  },
  {
    id: 'xirr-calculator', group: 'Investment returns', name: 'XIRR calculator',
    desc: 'Annualised return (XIRR) for irregular dated cash flows such as SIPs, redemptions and lump sums.',
    keywords: 'xirr, irregular cash flows, mutual fund return, sip return, annualised return, money weighted return',
    inputs: [area('flows', 'Date, amount (one per line; investments negative)', '2024-01-01, -10000\n2024-04-01, -10000\n2024-07-01, -10000\n2025-01-01, 33500', 'YYYY-MM-DD, amount')],
    compute({ flows }) {
      const list = parseDatedFlows(flows);
      const r = xirr(list);
      const out = -sum(list.filter((f) => f.amt < 0).map((f) => f.amt));
      const back = sum(list.filter((f) => f.amt > 0).map((f) => f.amt));
      return [PC('XIRR', r * 100), M('Total invested', out), M('Total received', back), M('Net gain', back - out), PC('Absolute return', ((back - out) / out) * 100)];
    },
    formula: 'Solves Σ amount / (1 + XIRR)^(days from first date / 365) = 0 (Newton with bisection fallback), like spreadsheet XIRR.',
  },
  {
    id: 'irr-calculator', group: 'Investment returns', name: 'IRR calculator',
    desc: 'Internal rate of return for evenly spaced cash flows, with the annualised rate for monthly or quarterly periods.',
    keywords: 'irr, internal rate of return, project return, capital budgeting, cash flow, discount rate, investment appraisal',
    inputs: [flowsInput('-500000, 120000, 150000, 180000, 200000, 100000'), select('per', 'Period length', [['1', 'Year'], ['4', 'Quarter'], ['12', 'Month']])],
    compute({ flows, per }) {
      const cf = parseList(flows, { min: 2, label: 'Cash flows' });
      const r = irr(cf);
      return [PC('IRR per period', r * 100), PC('Annualised IRR', ((1 + r) ** +per - 1) * 100), M('Net cash flow (undiscounted)', sum(cf))];
    },
    formula: 'IRR is the rate r where Σ CFₜ / (1 + r)ᵗ = 0. Solved numerically.',
    note: 'Cash flows that change sign more than once can have several IRRs; the one nearest 10% is shown.',
  },
  {
    id: 'npv-calculator', group: 'Investment returns', name: 'NPV calculator',
    desc: 'Net present value of a series of cash flows at a discount rate, with profitability index.',
    keywords: 'npv, net present value, discounted cash flow, capital budgeting, hurdle rate, wacc, profitability index',
    inputs: [pa('r', 'Discount rate per period', 10, { unit: '%' }), flowsInput('-500000, 120000, 150000, 180000, 200000, 100000'),
      check('t0', 'First cash flow is today (time 0)', true)],
    compute({ r, flows, t0 }) {
      const cf = parseList(flows, { min: 1, label: 'Cash flows' });
      const s = t0 ? 0 : 1;
      const table = cf.map((c, k) => [k + s, c, r2(c / (1 + r / 100) ** (k + s))]);
      const value = npv(r / 100, cf, t0);
      const pvIn = sum(table.filter((x) => x[2] > 0).map((x) => x[2]));
      const pvOut = -sum(table.filter((x) => x[2] < 0).map((x) => x[2]));
      return {
        rows: [M('NPV', value), M('PV of inflows', pvIn), M('PV of outflows', pvOut), pvOut ? R('Profitability index', round(pvIn / pvOut, 4)) : null,
          S('Decision', value > 0 ? 'Accept (NPV > 0)' : value < 0 ? 'Reject (NPV < 0)' : 'Indifferent')],
        table: { head: ['Period', 'Cash flow', 'Present value'], rows: table },
      };
    },
    formula: 'NPV = Σ CFₜ / (1 + r)ᵗ. Untick "time 0" to match spreadsheet NPV(), which discounts the first value by one period.',
  },
  
  
  {
    id: 'rule-of-72-calculator', name: 'Rule of 72',
    desc: 'Years for money to double at a given rate (or the rate needed to double in given years), with exact comparison.',
    keywords: 'rule of 72, doubling time, rule of 70, rule of 69, rule of 114, money double, paisa double, Rule of 70 doubling time, economic growth, population growth, compound growth, class 12 economics, ncert, bcom, mba',
    inputs: [select('mode', 'I know', [['rate', 'Interest rate → years'], ['years', 'Years → interest rate']]),
      num('x', 'Rate (% p.a.) or years', 8, { gt: 0, max: 1000 })],
    compute({ mode, x }) {
      if (mode === 'rate') {
        return [R('Years to double (rule of 72)', round(72 / x, 2), 'num', 'years'), R('Years to double (rule of 70)', round(70 / x, 2), 'num', 'years'),
          R('Exact years to double', round(Math.log(2) / Math.log1p(x / 100), 2), 'num', 'years'),
          R('Years to triple (rule of 114)', round(114 / x, 2), 'num', 'years'), R('Years to double (rule of 69.3)', round(69.3 / x, 2), 'num', 'years')];
      }
      return [PC('Rate needed (rule of 72)', 72 / x), PC('Rate needed (rule of 70)', 70 / x),
        PC('Rate needed (rule of 69.3)', 69.3 / x), PC('Exact rate needed', (2 ** (1 / x) - 1) * 100)];
    },
    formula: 'Years ≈ 72 / rate %. Exact: ln 2 / ln(1 + r).',
  },
  {
    id: 'future-value-calculator', name: 'Future value',
    desc: 'Future value of a present amount plus optional regular payments, like spreadsheet FV.',
    keywords: 'future value, fv, time value of money, compound growth, savings growth, tvm',
    inputs: pvFvInputs(money('pv', 'Present value', 100000)),
    compute({ pv: p, r, y, pay, k, when }) {
      const n = Math.round(y * +k);
      if (n < 1 || n > 1200) fail('Number of periods must be between 1 and 1200');
      const v = fv(r / 100 / +k, n, -pay, -p, +when);
      return [M('Future value', v), M('Total put in', p + pay * n), M('Growth', v - p - pay * n), R('Periods', n, 'int')];
    },
    formula: 'FV = PV(1+i)ⁿ + PMT·((1+i)ⁿ − 1)/i·(1 + i·type), i = rate / periods per year.',
  },
  {
    id: 'present-value-calculator', name: 'Present value',
    desc: 'Today\'s value of a future amount and optional regular payments at a discount rate, like spreadsheet PV.',
    keywords: 'present value, pv, discounting, time value of money, discount rate, tvm, worth today',
    inputs: pvFvInputs(money('fv', 'Future value', 1000000)),
    compute({ fv: f, r, y, pay, k, when }) {
      const n = Math.round(y * +k);
      if (n < 1 || n > 1200) fail('Number of periods must be between 1 and 1200');
      const v = -pv(r / 100 / +k, n, pay, f, +when);
      return [M('Present value', v), M('Discount', f + pay * n - v), R('Periods', n, 'int')];
    },
    formula: 'PV = FV/(1+i)ⁿ + PMT·(1 − (1+i)⁻ⁿ)/i·(1 + i·type).',
  },
  {
    id: 'annuity-pv-fv-calculator', name: 'Annuity present and future value',
    desc: 'Present value and future value of a stream of equal payments (ordinary annuity or annuity due).',
    keywords: 'annuity, annuity due, ordinary annuity, pv of annuity, fv of annuity, equal payments, pension value',
    inputs: [money('pay', 'Payment per period', 10000, { gt: 0 }), pa('r', 'Rate', 8), num('y', 'Years', 10, { gt: 0, max: 100 }), select('k', 'Payments per year', FREQ, '12'), TIMING],
    compute({ pay, r, y, k, when }) {
      const n = Math.round(y * +k);
      if (n < 1 || n > 1200) fail('Number of payments must be between 1 and 1200');
      const i = r / 100 / +k;
      return [M('Present value', -pv(i, n, pay, 0, +when)), M('Future value', -fv(i, n, pay, 0, +when)), M('Total of payments', pay * n), R('Payments', n, 'int')];
    },
    formula: 'PV = PMT·(1 − (1+i)⁻ⁿ)/i, FV = PMT·((1+i)ⁿ − 1)/i; multiply by (1+i) for an annuity due.',
  },
  {
    id: 'perpetuity-calculator', name: 'Perpetuity value',
    desc: 'Present value of a payment that continues forever, optionally growing at a constant rate (Gordon growth).',
    keywords: 'perpetuity, growing perpetuity, gordon growth, endowment, consol, dividend discount model, terminal value',
    inputs: [money('c', 'Payment next period', 100000, { gt: 0 }), pa('r', 'Discount rate', 8, { gt: 0 }), num('g', 'Growth rate', 0, { unit: '% p.a.', min: -100, max: 100 }),
      check('now', 'First payment is today (perpetuity due)')],
    compute({ c, r, g, now }) {
      if (r <= g) fail('Discount rate must be greater than the growth rate');
      const v = c / ((r - g) / 100);
      return [M('Present value', now ? v + c : v), R('Value multiple of payment', round((now ? v + c : v) / c, 4), 'num', '×')];
    },
    formula: 'PV = C / (r − g). A perpetuity due adds one payment today.',
  },
  
  {
    id: 'purchasing-power-calculator', name: 'Purchasing power and inflation',
    desc: 'What today\'s money will cost in future and what a future amount is worth today, at a given inflation rate.',
    keywords: 'inflation, purchasing power, value of money, future cost, mehngai, price rise, rupee value',
    inputs: [money('a', 'Amount', 100000, { gt: 0 }), pa('i', 'Inflation', 6), years('y', 'Years', 10)],
    compute({ a, i, y }) {
      const f = (1 + i / 100) ** y;
      return {
        rows: [M('Cost of the same things after the period', a * f), M('Future amount\'s value in today\'s money', a / f), PC('Purchasing power lost', (1 - 1 / f) * 100)],
        table: { head: ['Year', 'Future cost', 'Today\'s value of the amount'], rows: Array.from({ length: y }, (_, k) => [k + 1, r2(a * (1 + i / 100) ** (k + 1)), r2(a / (1 + i / 100) ** (k + 1))]) },
      };
    },
    formula: 'Future cost = A(1 + inflation)ʸ; present value of a future amount = A / (1 + inflation)ʸ.',
  },
]);

// ---------- Planning ----------

const planning = inGroup('Financial planning', [
  {
    id: 'retirement-corpus-calculator', name: 'Retirement corpus calculator',
    desc: 'Corpus needed at retirement to cover inflation-adjusted expenses, and the monthly SIP to build it.',
    keywords: 'retirement, retirement planning, corpus, pension, old age, superannuation, retire early, nivrutti',
    inputs: [int('age', 'Current age', 30, { min: 0, max: 100 }), int('ret', 'Retirement age', 60, { min: 1, max: 100 }), int('life', 'Life expectancy', 85, { min: 1, max: 120 }),
      money('exp', 'Monthly expenses today', 50000, { gt: 0 }), pa('inf', 'Inflation', 6, { max: 50 }), pa('pre', 'Return before retirement', 11), pa('post', 'Return after retirement', 7),
      money('have', 'Current retirement savings', 500000)],
    compute({ age, ret, life, exp, inf, pre, post, have }) {
      if (ret <= age) fail('Retirement age must be more than the current age');
      if (life <= ret) fail('Life expectancy must be more than the retirement age');
      const y = ret - age;
      const n = life - ret;
      const yearly = 12 * exp * (1 + inf / 100) ** y;
      const g = (1 + post / 100) / (1 + inf / 100) - 1;
      const corpus = Math.abs(g) < 1e-12 ? yearly * n : (yearly * (1 - (1 + g) ** -n) * (1 + g)) / g;
      const grown = have * (1 + pre / 100) ** y;
      const gap = Math.max(0, corpus - grown);
      const sip = gap ? pmt(pre / 1200, y * 12, 0, -gap, 1) : 0;
      return [M('Corpus needed at retirement', corpus), M('Monthly SIP needed', sip), M('Monthly expenses at retirement', yearly / 12),
        M('Current savings will grow to', grown), M('Shortfall to build', gap)];
    },
    formula: 'Corpus = PV (annuity due) of yearly expenses growing with inflation, discounted at the post-retirement return over the retirement years.',
    note: 'Ignores taxes and one-off expenses; review your assumptions periodically.',
  },
  {
    id: 'fire-number-calculator', name: 'FIRE number calculator',
    desc: 'Financial independence target from annual expenses and a safe withdrawal rate, plus years to reach it.',
    keywords: 'fire, financial independence retire early, fire number, 4% rule, safe withdrawal rate, lean fire, fat fire',
    inputs: [money('exp', 'Annual expenses', 600000, { gt: 0 }), pct('swr', 'Safe withdrawal rate', 4, { gt: 0, max: 20 }), money('have', 'Current investments', 1000000),
      money('save', 'Annual savings', 400000), num('r', 'Real (after-inflation) return', 6, { unit: '% p.a.', min: -50, max: 100 })],
    compute({ exp, swr, have, save, r }) {
      const target = exp / (swr / 100);
      let bal = have;
      let y = 0;
      while (bal < target && y < 100) { bal = bal * (1 + r / 100) + save; y++; }
      return [M('FIRE number', target), S('Years to FIRE', bal >= target ? `${y} year${y === 1 ? '' : 's'}` : 'More than 100 years'),
        R('Expenses multiple', round(100 / swr, 2), 'num', '× annual expenses'), PC('Progress so far', Math.min(100, (have / target) * 100))];
    },
    formula: 'FIRE number = annual expenses / withdrawal rate. Years: balance grows by the real return and annual savings each year.',
  },
  {
    id: 'emergency-fund-calculator', name: 'Emergency fund calculator',
    desc: 'Emergency fund target from essential monthly expenses and EMIs, and how long it takes to build.',
    keywords: 'emergency fund, rainy day fund, contingency fund, safety net, job loss, 6 months expenses',
    inputs: [money('exp', 'Essential monthly expenses', 40000), money('emi', 'Monthly EMIs and insurance', 15000), int('mo', 'Months of cover', 6, { min: 1, max: 36 }),
      money('have', 'Already saved', 50000), money('save', 'Can save per month', 10000)],
    compute({ exp, emi: e, mo, have, save }) {
      const target = (exp + e) * mo;
      const gap = Math.max(0, target - have);
      return [M('Emergency fund target', target), M('Still needed', gap),
        S('Time to build', !gap ? 'Already funded' : save > 0 ? ym(gap / save) : 'Not reachable without monthly savings')];
    },
    formula: 'Target = (essential expenses + EMIs) × months of cover.',
  },
  {
    id: 'net-worth-calculator', name: 'Net worth calculator',
    desc: 'Total assets minus total liabilities, with a breakdown of what you own and owe.',
    keywords: 'net worth, assets, liabilities, wealth, balance sheet, personal finance, sampatti',
    inputs: [area('assets', 'Assets: name, value', 'Bank savings, 300000\nMutual funds, 800000\nEPF/PPF, 600000\nHome, 6000000\nGold, 400000', 'name, value'),
      area('debts', 'Liabilities: name, amount owed', 'Home loan, 3500000\nCar loan, 300000', 'name, amount')],
    compute({ assets, debts }) {
      const a = parseRows(assets, { label: 'Asset', min: 0 });
      const d = parseRows(debts, { label: 'Liability', min: 0 });
      if (!a.length && !d.length) fail('Enter at least one asset or liability');
      const ta = sum(a.map((x) => x.nums[0]));
      const td = sum(d.map((x) => x.nums[0]));
      return {
        rows: [M('Net worth', ta - td), M('Total assets', ta), M('Total liabilities', td), ta ? PC('Debt-to-asset ratio', (td / ta) * 100) : null],
        table: { head: ['Item', 'Type', 'Amount'], rows: [...a.map((x) => [x.name, 'Asset', x.nums[0]]), ...d.map((x) => [x.name, 'Liability', x.nums[0]])] },
      };
    },
    formula: 'Net worth = Σ assets − Σ liabilities.',
  },
  {
    id: 'savings-goal-calculator', name: 'Savings goal calculator',
    desc: 'Monthly saving needed to reach a target amount by a deadline, counting interest and what you have already saved.',
    keywords: 'savings goal, save for, monthly saving, target amount, how much to save, bachat, goal',
    inputs: [money('goal', 'Target amount', 500000, { gt: 0 }), months('n', 'Months to goal', 36), money('have', 'Already saved', 50000), pa('r', 'Interest rate', 6)],
    compute({ goal, n, have, r }) {
      const i = r / 1200;
      const grown = have * (1 + i) ** n;
      const need = grown >= goal ? 0 : -pmt(i, n, -have, goal);
      const final = Math.max(goal, grown);
      return [M('Save every month', need), M('Total you will deposit', need * n), M('Interest earned', final - have - need * n), M('Savings already will grow to', grown)];
    },
    formula: 'Monthly saving solves FV = have·(1+i)ⁿ + PMT·((1+i)ⁿ − 1)/i (deposits at month end).',
  },
  {
    id: 'budget-50-30-20', name: '50/30/20 budget',
    desc: 'Split take-home income into needs (50%), wants (30%) and savings (20%) using the 50/30/20 rule.',
    keywords: '50 30 20, budget rule, monthly budget, needs wants savings, salary split, kharcha',
    inputs: [money('inc', 'Monthly take-home income', 80000, { gt: 0 })],
    compute({ inc }) {
      const parts = [['Needs (rent, groceries, EMIs, bills)', 50], ['Wants (dining, shopping, travel)', 30], ['Savings and investments', 20]];
      return {
        rows: parts.map(([l, p]) => M(l, (inc * p) / 100, `${p}%`)),
        table: { head: ['Bucket', 'Share %', 'Monthly', 'Yearly'], rows: parts.map(([l, p]) => [l, p, r2((inc * p) / 100), r2((inc * p * 12) / 100)]) },
      };
    },
    formula: 'Needs = 50%, wants = 30%, savings = 20% of take-home income.',
  },
  {
    id: 'custom-budget-planner', name: 'Custom budget planner',
    desc: 'Allocate income across your own categories by percentage or amount and see what is left over.',
    keywords: 'budget planner, custom budget, expense planner, monthly budget, envelope budget, zero based budget',
    inputs: [money('inc', 'Monthly income', 80000, { gt: 0 }), select('mode', 'Enter categories as', [['pct', 'Percent of income'], ['amt', 'Amounts']]),
      area('cats', 'Category, value (one per line)', 'Rent, 30\nGroceries, 12\nTransport, 8\nUtilities, 5\nInvestments, 25\nFun, 10', 'category, value')],
    compute({ inc, mode, cats }) {
      const list = parseRows(cats, { label: 'Category', max: 100 }).map(({ name, nums: [v] }, k) => {
        if (v < 0) fail(`Category ${k + 1}: value must be zero or more`);
        const amt = mode === 'pct' ? (inc * v) / 100 : v;
        return [name, r2(amt), round((amt / inc) * 100, 2)];
      });
      const used = sum(list.map((x) => x[1]));
      return {
        rows: [M(inc - used >= 0 ? 'Left unallocated' : 'Over budget by', Math.abs(inc - used)), M('Total allocated', used), PC('Share allocated', (used / inc) * 100)],
        table: { head: ['Category', 'Amount', '% of income'], rows: list },
      };
    },
    formula: 'Amount = income × % (or the amount entered); left over = income − Σ amounts.',
  },
  {
    id: 'cost-of-habit-calculator', name: 'Cost of a habit',
    desc: 'What a daily or weekly habit costs over years, and what that money could grow to if invested instead.',
    keywords: 'cost of habit, latte factor, smoking cost, coffee cost, opportunity cost, daily spending, chai, cigarette',
    inputs: [money('c', 'Cost each time', 150, { gt: 0 }), num('w', 'Times per week', 5, { gt: 0, max: 1000 }), years('y', 'Years', 10), pa('r', 'Return if invested', 10)],
    compute({ c, w, y, r }) {
      const monthly = (c * w * 52) / 12;
      return [M('Total spent', monthly * 12 * y), M('If invested instead, it could grow to', -fv(r / 1200, y * 12, monthly, 0, 1)), M('Cost per year', monthly * 12), M('Cost per month', monthly)];
    },
    formula: 'Yearly cost = cost × times per week × 52. Invested value = monthly cost as a SIP at the given return.',
  },
  {
    id: 'time-to-goal-calculator', name: 'Time to reach a goal',
    desc: 'How many months it takes to reach a savings target with regular contributions and interest.',
    keywords: 'time to goal, how long to save, months to target, nper, savings timeline, kitne saal',
    inputs: [money('goal', 'Target amount', 1000000, { gt: 0 }), money('have', 'Already saved', 100000), money('add', 'Monthly contribution', 15000), pa('r', 'Annual return', 8)],
    compute({ goal, have, add, r }) {
      if (have >= goal) return [S('Time to goal', 'Already reached'), M('Surplus', have - goal)];
      const i = r / 1200;
      const n = nper(i, -add, -have, goal, 1);
      if (!(n > 0) || n > 1200) fail('The goal is not reached within 100 years; increase the contribution');
      const m = Math.ceil(n - 1e-9);
      return [S('Time to goal', ym(m)), R('Months', m, 'int'), M('Total contributed', have + add * m), M('Growth from returns', Math.max(0, goal - have - add * m))];
    },
    formula: 'Solves have·(1+i)ⁿ + PMT·((1+i)ⁿ − 1)/i·(1+i) = goal for n (spreadsheet NPER).',
  },
  
]);

// ---------- Business finance ----------

const depTool = (id, name, method, desc, keywords, extra, formula) => ({
  id, name, group: 'Depreciation', desc, keywords,
  inputs: [money('cost', 'Asset cost', 1000000, { gt: 0 }), money('salvage', 'Salvage (residual) value', 100000), int('life', method === 'wdv' ? 'Years to show' : 'Useful life', 10, { unit: 'years', min: 1, max: 50 }), ...extra],
  compute(v) {
    const s = depreciation(method, v);
    return {
      rows: [M('First-year depreciation', s[0].dep), M('Total depreciation', s.at(-1).accum), M('Book value at end', s.at(-1).book)],
      table: { head: ['Year', 'Depreciation', 'Accumulated', 'Book value'], rows: s.map((x) => [x.year, r2(x.dep), r2(x.accum), r2(x.book)]) },
    };
  },
  formula,
});

const bizFinance = inGroup('Profit, margins and break-even', [
  {
    id: 'profit-margin-calculator', name: 'Margin calculator',
    desc: 'Profit, gross margin and markup from cost and selling price, or the price or cost for a target margin.',
    keywords: 'margin, profit margin, gross margin, selling price, cost price, munafa, profit percent, pricing',
    inputs: [select('mode', 'I know', [['cp', 'Cost and price'], ['cm', 'Cost and margin → price'], ['pm', 'Price and margin → cost']]),
      money('cost', 'Cost', 700), money('price', 'Selling price', 1000), pct('m', 'Margin', 30, { lt: 100 })],
    compute({ mode, cost, price: p, m }) {
      if (mode === 'cm') p = cost / (1 - m / 100);
      if (mode === 'pm') cost = p * (1 - m / 100);
      if (!p) fail('Selling price must be more than zero');
      return [PC('Margin', ((p - cost) / p) * 100), M('Profit', p - cost), M('Selling price', p), M('Cost', cost), cost ? PC('Markup', ((p - cost) / cost) * 100) : null];
    },
    formula: 'Margin = (price − cost) / price. Price for a margin = cost / (1 − margin).',
  },
  {
    id: 'markup-calculator', name: 'Markup calculator',
    desc: 'Selling price and profit from cost and a markup percentage, with the resulting margin.',
    keywords: 'markup, mark up, selling price, cost plus pricing, retail price, wholesale, profit on cost',
    inputs: [money('cost', 'Cost', 700, { gt: 0 }), pct('mu', 'Markup', 40, { max: 10000 })],
    compute({ cost, mu }) {
      const p = cost * (1 + mu / 100);
      return [M('Selling price', p), M('Profit', p - cost), PC('Margin', ((p - cost) / p) * 100)];
    },
    formula: 'Price = cost × (1 + markup). Margin = markup / (1 + markup).',
  },
  {
    id: 'margin-markup-converter', name: 'Margin ↔ markup converter',
    desc: 'Convert a gross margin percentage to the equivalent markup on cost, or markup to margin.',
    keywords: 'margin to markup, markup to margin, convert margin, pricing conversion, retail math',
    inputs: [select('mode', 'Convert', [['m2u', 'Margin → markup'], ['u2m', 'Markup → margin']]), pct('x', 'Percentage', 25, { max: 10000 })],
    compute({ mode, x }) {
      if (mode === 'm2u') {
        if (x >= 100) fail('Margin must be below 100%');
        return [PC('Markup', (x / (100 - x)) * 100)];
      }
      return [PC('Margin', (x / (100 + x)) * 100)];
    },
    formula: 'Markup = margin / (1 − margin); margin = markup / (1 + markup).',
  },
  {
    id: 'break-even-calculator', name: 'Break-even point',
    desc: 'Units and revenue needed to cover fixed costs, from price and variable cost per unit, plus units for a target profit.',
    keywords: 'break even, breakeven point, bep, contribution margin, fixed cost, variable cost, cost volume profit, cvp',
    inputs: [money('fixed', 'Fixed costs', 500000), money('p', 'Price per unit', 1200, { gt: 0 }), money('vc', 'Variable cost per unit', 700), money('target', 'Target profit', 0)],
    compute({ fixed, p, vc, target }) {
      const cm = p - vc;
      if (cm <= 0) fail('Price must be more than the variable cost per unit');
      const units = fixed / cm;
      return [R('Break-even units', Math.ceil(units - 1e-9), 'int'), M('Break-even revenue', units * p), M('Contribution margin per unit', cm),
        PC('Contribution margin ratio', (cm / p) * 100), target ? R('Units for target profit', Math.ceil((fixed + target) / cm - 1e-9), 'int') : null];
    },
    formula: 'Break-even units = fixed costs / (price − variable cost). Revenue = units × price.',
  },
  {
    id: 'roi-calculator', group: 'Investment returns', name: 'ROI calculator',
    desc: 'Return on investment from amount invested and amount returned, with annualised ROI when the period is known.',
    keywords: 'roi, return on investment, investment return, profit percent, payback, annualized roi',
    inputs: [money('cost', 'Amount invested', 200000, { gt: 0 }), money('gain', 'Amount returned', 260000), num('y', 'Period (optional)', 2, { unit: 'years', gt: 0, max: 100, optional: true })],
    compute({ cost, gain, y }) {
      return [PC('ROI', ((gain - cost) / cost) * 100), M('Net profit', gain - cost), y ? PC('Annualised ROI', ((gain / cost) ** (1 / y) - 1) * 100) : null];
    },
    formula: 'ROI = (returned − invested) / invested. Annualised = (returned / invested)^(1/years) − 1.',
  },
  {
    id: 'roas-calculator', name: 'ROAS calculator',
    desc: 'Return on ad spend, break-even ROAS from your margin and profit after advertising costs.',
    keywords: 'roas, return on ad spend, advertising, facebook ads, google ads, ad revenue, marketing roi, acos',
    inputs: [money('spend', 'Ad spend', 50000, { gt: 0 }), money('rev', 'Revenue from ads', 200000), pct('m', 'Gross margin', 40, { gt: 0 })],
    compute({ spend, rev, m }) {
      return [R('ROAS', round(rev / spend, 2), 'num', '×'), PC('ROAS %', (rev / spend) * 100), R('Break-even ROAS', round(100 / m, 2), 'num', '×'),
        M('Profit after ad spend', (rev * m) / 100 - spend), rev ? PC('ACoS (ad cost of sales)', (spend / rev) * 100) : null];
    },
    formula: 'ROAS = revenue / ad spend. Break-even ROAS = 1 / gross margin.',
  },
  {
    id: 'payback-period-calculator', group: 'Investment returns', name: 'Payback period',
    desc: 'Simple and discounted payback period of an investment from its yearly cash inflows.',
    keywords: 'payback period, discounted payback, break even time, capital budgeting, recovery period, investment appraisal',
    inputs: [money('inv', 'Initial investment', 1000000, { gt: 0 }), area('flows', 'Yearly cash inflows (comma or line separated)', '250000, 300000, 350000, 400000, 300000', '250000, 300000, …'),
      pa('r', 'Discount rate', 10)],
    compute({ inv, flows, r }) {
      const cf = parseList(flows, { label: 'Cash inflows' });
      if (cf.length > 200) fail('Enter at most 200 years of cash flows');
      const find = (disc) => {
        let cum = -inv;
        for (let k = 0; k < cf.length; k++) {
          const c = cf[k] / (disc ? (1 + r / 100) ** (k + 1) : 1);
          if (cum + c >= 0 && c > 0) return k + -cum / c;
          cum += c;
        }
        return null;
      };
      const show = (label, x) => (x == null ? S(label, 'Not recovered within these cash flows') : R(label, round(x, 2), 'num', 'years'));
      let cum = -inv;
      let dcum = -inv;
      const rows = cf.map((c, k) => { cum += c; dcum += c / (1 + r / 100) ** (k + 1); return [k + 1, c, r2(cum), r2(dcum)]; });
      return {
        rows: [show('Payback period', find(false)), show('Discounted payback period', find(true))],
        table: { head: ['Year', 'Cash flow', 'Cumulative', 'Discounted cumulative'], rows },
      };
    },
    formula: 'Payback = years before recovery + unrecovered amount / next year\'s cash flow. Discounted version uses CF/(1+r)ᵗ.',
  },
  depTool('straight-line-depreciation', 'Straight-line depreciation', 'sl', 'Equal yearly depreciation of an asset from cost, salvage value and useful life, with schedule.',
    'straight line depreciation, slm, depreciation schedule, book value, fixed asset, accounting', [], 'Depreciation = (cost − salvage) / useful life.'),
  depTool('wdv-depreciation', 'WDV depreciation', 'wdv', 'Written-down value (declining balance) depreciation at a fixed rate on the opening book value each year.',
    'wdv, written down value, reducing balance, declining balance, income tax depreciation, block of assets', [pct('rate', 'Depreciation rate', 15, { gt: 0 })],
    'Depreciation = opening book value × rate (never below salvage).'),
  depTool('double-declining-depreciation', 'Double-declining balance depreciation', 'ddb', 'Accelerated (double-declining or any factor) balance depreciation with optional switch to straight-line.',
    'double declining balance, ddb, accelerated depreciation, declining balance, 200%, vdb', [num('factor', 'Factor', 2, { gt: 0, max: 10 }), check('toSL', 'Switch to straight-line when higher', true)],
    'Depreciation = book value × factor / life (spreadsheet DDB), capped so book value never falls below salvage.'),
  depTool('sum-of-years-digits-depreciation', 'Sum-of-years\' digits depreciation', 'syd', 'Accelerated depreciation using the sum-of-years\'-digits method, with yearly schedule.',
    'syd, sum of years digits, accelerated depreciation, depreciation schedule', [], 'Depreciation in year k = (cost − salvage) × (life − k + 1) / (life·(life+1)/2).'),
  {
    id: 'dcf-valuation-calculator', group: 'Stock and bond valuation', name: 'Discounted cash flow (DCF) valuation',
    desc: 'Enterprise and equity value from projected free cash flows, discount rate (WACC) and terminal growth.',
    keywords: 'dcf, discounted cash flow, valuation, intrinsic value, wacc, terminal value, free cash flow, fcf, fair value',
    inputs: [money('fcf', 'Current free cash flow (yearly)', 10000000, { min: -1e13 }), num('g', 'Growth during forecast', 12, { unit: '% p.a.', min: -50, max: 100 }),
      years('n', 'Forecast years', 5, { max: 30 }), pa('r', 'Discount rate (WACC)', 11, { gt: 0 }), num('tg', 'Terminal growth', 4, { unit: '% p.a.', min: -10, max: 20 }),
      money('debt', 'Net debt (debt − cash)', 0, { min: -1e13 }), num('sh', 'Shares outstanding', 1000000, { gt: 0, max: 1e13 })],
    compute({ fcf, g, n, r, tg, debt, sh }) {
      if (r <= tg) fail('Discount rate must be greater than the terminal growth rate');
      let pvSum = 0;
      let cf = fcf;
      const rows = [];
      for (let k = 1; k <= n; k++) {
        cf *= 1 + g / 100;
        const d = cf / (1 + r / 100) ** k;
        pvSum += d;
        rows.push([k, r2(cf), round(1 / (1 + r / 100) ** k, 4), r2(d)]);
      }
      const tv = (cf * (1 + tg / 100)) / ((r - tg) / 100);
      const pvTv = tv / (1 + r / 100) ** n;
      const ev = pvSum + pvTv;
      return {
        rows: [M('Value per share', (ev - debt) / sh), M('Enterprise value', ev), M('Equity value', ev - debt), M('PV of forecast cash flows', pvSum),
          M('PV of terminal value', pvTv), PC('Terminal value share of EV', ev ? (pvTv / ev) * 100 : 0)],
        table: { head: ['Year', 'Free cash flow', 'Discount factor', 'Present value'], rows },
      };
    },
    formula: 'EV = Σ FCFₜ/(1+r)ᵗ + TV/(1+r)ⁿ, TV = FCFₙ(1+g)/(r − g) (Gordon growth). Equity = EV − net debt.',
    note: 'A valuation is only as good as its assumptions.',
  },
  {
    id: 'working-capital-calculator', group: 'Liquidity and solvency', name: 'Working capital',
    desc: 'Net working capital and working capital ratio from current assets and current liabilities.',
    keywords: 'working capital, net working capital, nwc, current assets, current liabilities, liquidity, kaaryasheel poonji',
    inputs: [money('ca', 'Current assets', 2500000), money('cl', 'Current liabilities', 1500000, { gt: 0 }), money('rev', 'Annual revenue (optional)', null, { optional: true, gt: 0 })],
    compute({ ca, cl, rev }) {
      return [M('Working capital', ca - cl), R('Working capital ratio', round(ca / cl, 2)), rev && ca !== cl ? R('Working capital turnover', round(rev / (ca - cl), 2), 'num', '×') : null];
    },
    formula: 'Working capital = current assets − current liabilities. Ratio = CA / CL.',
  },
  {
    id: 'current-quick-ratio', group: 'Liquidity and solvency', name: 'Current and quick ratio',
    desc: 'Current ratio, quick (acid-test) ratio and cash ratio from balance-sheet items.',
    keywords: 'current ratio, quick ratio, acid test, cash ratio, liquidity ratio, balance sheet, solvency',
    inputs: [money('cash', 'Cash and equivalents', 400000), money('sec', 'Marketable securities', 200000), money('rec', 'Receivables', 600000),
      money('inv', 'Inventory', 800000), money('other', 'Prepaid and other current assets', 100000), money('cl', 'Current liabilities', 1200000, { gt: 0 })],
    compute({ cash, sec, rec, inv, other, cl }) {
      const ca = cash + sec + rec + inv + other;
      return [R('Current ratio', round(ca / cl, 2)), R('Quick ratio', round((cash + sec + rec) / cl, 2)), R('Cash ratio', round((cash + sec) / cl, 2)), M('Total current assets', ca)];
    },
    formula: 'Current = CA / CL. Quick = (cash + securities + receivables) / CL. Cash = (cash + securities) / CL.',
  },
  {
    id: 'debt-equity-ratio', group: 'Liquidity and solvency', name: 'Debt-to-equity ratio',
    desc: 'Debt-to-equity, debt ratio and equity multiplier from total debt and shareholders\' equity.',
    keywords: 'debt equity ratio, d/e, leverage, gearing, capital structure, solvency, debt ratio',
    inputs: [money('debt', 'Total debt', 3000000), money('eq', 'Shareholders\' equity', 5000000, { gt: 0 })],
    compute({ debt, eq }) {
      return [R('Debt-to-equity', round(debt / eq, 3)), PC('Debt ratio (debt / capital)', (debt / (debt + eq)) * 100), R('Equity multiplier (capital / equity)', round((debt + eq) / eq, 3))];
    },
    formula: 'D/E = total debt / equity. Debt ratio = debt / (debt + equity).',
  },
  {
    id: 'gross-net-profit-calculator', name: 'Gross and net profit',
    desc: 'Gross profit, operating profit and net profit with margins from revenue, costs, interest and a tax rate.',
    keywords: 'gross profit, net profit, profit and loss, p&l, income statement, pat, pbt, margin, sakal labh, shuddh labh',
    inputs: [money('rev', 'Revenue', 10000000, { gt: 0 }), money('cogs', 'Cost of goods sold', 6000000), money('opex', 'Operating expenses', 2000000),
      money('other', 'Other income', 100000), money('int', 'Interest expense', 200000), pct('tax', 'Tax rate', 25)],
    compute({ rev, cogs, opex, other, int: i, tax }) {
      const gp = rev - cogs;
      const op = gp - opex;
      const pbt = op + other - i;
      const t = Math.max(0, pbt) * (tax / 100);
      const np = pbt - t;
      return {
        rows: [M('Net profit', np), PC('Net margin', (np / rev) * 100), M('Gross profit', gp), PC('Gross margin', (gp / rev) * 100), M('Operating profit', op), PC('Operating margin', (op / rev) * 100)],
        table: { head: ['Line', 'Amount'], rows: [['Revenue', rev], ['− COGS', cogs], ['Gross profit', r2(gp)], ['− Operating expenses', opex], ['Operating profit (EBIT)', r2(op)],
          ['+ Other income', other], ['− Interest', i], ['Profit before tax', r2(pbt)], ['− Tax', r2(t)], ['Net profit', r2(np)]] },
      };
    },
    formula: 'Gross = revenue − COGS; operating = gross − opex; PBT = operating + other income − interest; net = PBT − tax.',
  },
  {
    id: 'ebitda-calculator', name: 'EBITDA calculator',
    desc: 'EBITDA and EBIT from net profit by adding back interest, taxes, depreciation and amortisation.',
    keywords: 'ebitda, ebit, operating profit, earnings before interest tax depreciation amortization, ebitda margin, pbdit',
    inputs: [money('ni', 'Net profit', 1500000, { min: -1e13 }), money('int', 'Interest', 300000), money('tax', 'Taxes', 500000), money('dep', 'Depreciation', 400000),
      money('am', 'Amortisation', 100000), money('rev', 'Revenue (optional)', 12000000, { optional: true, gt: 0 })],
    compute({ ni, int: i, tax, dep, am, rev }) {
      const ebit = ni + i + tax;
      const e = ebit + dep + am;
      return [M('EBITDA', e), M('EBIT', ebit), rev ? PC('EBITDA margin', (e / rev) * 100) : null, rev ? PC('EBIT margin', (ebit / rev) * 100) : null];
    },
    formula: 'EBITDA = net profit + interest + taxes + depreciation + amortisation.',
  },
  {
    id: 'operating-margin-calculator', name: 'Operating margin',
    desc: 'Operating income and operating profit margin from revenue, cost of goods sold and operating expenses.',
    keywords: 'operating margin, operating profit, ebit margin, operating income, opm, profitability',
    inputs: [money('rev', 'Revenue', 10000000, { gt: 0 }), money('cogs', 'Cost of goods sold', 6000000), money('opex', 'Operating expenses', 2000000)],
    compute({ rev, cogs, opex }) {
      const op = rev - cogs - opex;
      return [PC('Operating margin', (op / rev) * 100), M('Operating income', op), PC('Operating expense ratio', ((cogs + opex) / rev) * 100)];
    },
    formula: 'Operating margin = (revenue − COGS − operating expenses) / revenue.',
  },
]);

// ---------- Pay ----------

const PERIODS = [['hour', 'Hourly'], ['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly']];

const pay = inGroup('Salary and pay', [
  {
    id: 'salary-converter', name: 'Salary converter (hourly ↔ annual)',
    desc: 'Convert pay between hourly, daily, weekly, monthly and annual amounts for your working hours.',
    keywords: 'salary converter, hourly to annual, annual to monthly, ctc to monthly, per hour, per day, wage, lpa, tankhwah',
    inputs: [money('a', 'Pay amount', 1200000, { gt: 0 }), select('per', 'Per', PERIODS, 'year'), num('h', 'Hours per day', 8, { gt: 0, max: 24 }),
      num('d', 'Days per week', 5, { gt: 0, max: 7 }), num('w', 'Paid weeks per year', 52, { gt: 0, max: 52 })],
    compute({ a, per, h, d, w }) {
      const perYear = { hour: h * d * w, day: d * w, week: w, month: 12, year: 1 };
      const annual = a * perYear[per];
      return {
        rows: PERIODS.filter(([k]) => k !== per).map(([k, l]) => M(l, annual / perYear[k])),
        table: { head: ['Period', 'Pay'], rows: PERIODS.map(([k, l]) => [l, r2(annual / perYear[k])]) },
      };
    },
    formula: 'Annual = hourly × hours/day × days/week × weeks/year; monthly = annual / 12.',
  },
  {
    id: 'salary-hike-calculator', name: 'Salary hike calculator',
    desc: 'Percentage hike between old and new salary, or the new salary after a given hike percentage.',
    keywords: 'salary hike, increment, appraisal, raise, pay rise, percentage increase, ctc hike, vetan vriddhi',
    inputs: [select('mode', 'I know', [['new', 'Old and new salary'], ['pct', 'Old salary and hike %']]), money('old', 'Current salary', 800000, { gt: 0 }),
      money('nw', 'New salary', 920000), num('h', 'Hike', 15, { unit: '%', min: -100, max: 10000 })],
    compute({ mode, old, nw, h }) {
      if (mode === 'pct') nw = old * (1 + h / 100);
      return [PC('Hike', ((nw - old) / old) * 100), M('New salary', nw), M('Increase', nw - old), M('Increase per month (if annual)', (nw - old) / 12)];
    },
    formula: 'Hike % = (new − old) / old × 100.',
  },
  {
    id: 'overtime-pay-calculator', name: 'Overtime pay',
    desc: 'Overtime earnings from an hourly rate or monthly salary, overtime hours and the overtime multiplier.',
    keywords: 'overtime, ot pay, extra hours, double time, time and a half, overtime wages, factories act',
    inputs: [select('basis', 'Pay basis', [['hour', 'Hourly rate'], ['month', 'Monthly salary']], 'month'), money('rate', 'Hourly rate or monthly salary', 30000, { gt: 0 }),
      num('hrs', 'Normal hours per month', 208, { gt: 0, max: 744, help: 'Used for monthly salary, e.g. 26 days × 8 h' }), num('ot', 'Overtime hours', 20, { min: 0, max: 744 }),
      num('mult', 'Overtime multiplier', 2, { gt: 0, max: 10, help: 'e.g. 1.5 or 2 × the ordinary rate' })],
    compute({ basis, rate: r, hrs, ot, mult }) {
      const hourly = basis === 'hour' ? r : r / hrs;
      const regular = basis === 'hour' ? r * hrs : r;
      return [M('Overtime pay', hourly * mult * ot), M('Overtime hourly rate', hourly * mult), M('Ordinary hourly rate', hourly), M('Total for the month', regular + hourly * mult * ot)];
    },
    formula: 'Overtime pay = ordinary hourly rate × multiplier × overtime hours.',
    note: 'Check your contract or local labour law for the applicable multiplier and wage components.',
  },
  {
    id: 'commission-calculator', name: 'Sales commission',
    desc: 'Commission earned on sales above an optional threshold, plus base pay and effective rate.',
    keywords: 'commission, sales commission, incentive, brokerage commission, agent commission, dalali, target bonus',
    inputs: [money('sales', 'Sales amount', 500000), pct('r', 'Commission rate', 5), money('th', 'Commission starts above', 0), money('base', 'Base pay', 25000)],
    compute({ sales, r, th, base }) {
      const c = (Math.max(0, sales - th) * r) / 100;
      return [M('Commission', c), M('Total earnings', base + c), sales ? PC('Effective commission rate', (c / sales) * 100) : null];
    },
    formula: 'Commission = max(0, sales − threshold) × rate.',
  },
  {
    id: 'freelance-hourly-rate', name: 'Freelance hourly rate',
    desc: 'Hourly and day rate a freelancer should charge to hit a target income after expenses, taxes and non-billable time.',
    keywords: 'freelance rate, hourly rate, consultant rate, day rate, contractor, pricing, gig work, billing rate',
    inputs: [money('inc', 'Desired yearly take-home', 1500000, { gt: 0 }), money('exp', 'Yearly business expenses', 150000), pct('tax', 'Tax rate', 20, { lt: 100 }),
      num('hpw', 'Billable hours per week', 25, { gt: 0, max: 168 }), num('wks', 'Working weeks per year', 46, { gt: 0, max: 52 }), pct('margin', 'Profit buffer', 10, { max: 1000 })],
    compute({ inc, exp, tax, hpw, wks, margin }) {
      const revenue = (inc / (1 - tax / 100) + exp) * (1 + margin / 100);
      const hourly = revenue / (hpw * wks);
      return [M('Hourly rate', hourly), M('Day rate (billable hours/5)', (hourly * hpw) / 5), M('Yearly revenue needed', revenue), R('Billable hours per year', hpw * wks)];
    },
    formula: 'Revenue = (take-home / (1 − tax) + expenses) × (1 + buffer). Hourly = revenue / billable hours per year.',
  },
  {
    id: 'pro-rata-salary-calculator', name: 'Pro-rata salary',
    desc: 'Salary for a partial month or period, e.g. joining mid-month, leaving, or loss of pay days.',
    keywords: 'pro rata salary, prorated salary, partial month, joining month salary, lop, loss of pay, per day salary',
    inputs: [money('sal', 'Monthly salary', 60000, { gt: 0 }), num('worked', 'Days paid / worked', 18, { min: 0, max: 366 }), int('total', 'Days in the period', 31, { min: 1, max: 366, help: 'Calendar days, 30, or working days, as per your policy' })],
    compute({ sal, worked, total }) {
      if (worked > total) fail('Days worked cannot exceed the days in the period');
      return [M('Pro-rata salary', (sal * worked) / total), M('Per-day salary', sal / total), M('Deduction', sal - (sal * worked) / total)];
    },
    formula: 'Pro-rata = monthly salary × days paid / days in period.',
  },
  {
    id: 'notice-period-pay-calculator', name: 'Notice period pay / buyout',
    desc: 'Amount payable (or recoverable) for the unserved part of a notice period from salary and days served.',
    keywords: 'notice period, notice pay, notice buyout, shortfall, resignation, relieving, recovery, serving notice',
    inputs: [money('sal', 'Monthly salary (as per policy: basic or gross)', 80000, { gt: 0 }), int('req', 'Notice period', 90, { unit: 'days', min: 1, max: 365 }),
      int('served', 'Days served', 30, { unit: 'days', min: 0, max: 365 }), int('basis', 'Days per month for daily rate', 30, { min: 1, max: 31 })],
    compute({ sal, req, served, basis }) {
      if (served > req) fail('Days served cannot exceed the notice period');
      const daily = sal / basis;
      return [M('Notice buyout amount', daily * (req - served)), R('Unserved days', req - served, 'int'), M('Daily rate', daily)];
    },
    formula: 'Buyout = (monthly salary / days per month) × unserved notice days.',
    note: 'Your employment contract decides which salary components and day basis apply.',
  },
]);

// ---------- Shopping ----------

const shopping = inGroup('Shopping and discounts', [
  {
    id: 'discount-calculator', name: 'Discount calculator',
    desc: 'Final price after a single discount or several stacked discounts (e.g. 20% + 10%), with effective discount.',
    keywords: 'discount, percent off, stacked discount, double discount, sale, offer, chhoot, chut, flat off, extra off',
    inputs: [money('p', 'Original price', 2999, { gt: 0 }), { ...area('d', 'Discounts in % (one or more)', '20, 10', '20, 10'), maxLength: 2000 }],
    compute({ p, d }) {
      const ds = parseList(d, { label: 'Discounts' });
      if (ds.length > 20) fail('Enter at most 20 discounts');
      let price = p;
      const rows = ds.map((x, k) => {
        if (x < 0 || x > 100) fail(`Discount ${k + 1} must be between 0 and 100%`);
        const off = (price * x) / 100;
        price -= off;
        return [k + 1, x, r2(off), r2(price)];
      });
      return { rows: [M('Final price', price), M('You save', p - price), PC('Effective discount', ((p - price) / p) * 100)],
        table: { head: ['Step', 'Discount %', 'Saved', 'Price after'], rows } };
    },
    formula: 'Each discount applies to the already-discounted price: final = P × Π(1 − dᵢ).',
  },
  {
    id: 'sale-price-calculator', name: 'Sale price with tax',
    desc: 'Price to pay after a discount, with sales tax or GST added on the discounted price.',
    keywords: 'sale price, price after discount, discount plus tax, checkout price, final price, offer price',
    inputs: [money('p', 'List price', 5000, { gt: 0 }), pct('d', 'Discount', 25), pct('t', 'Tax added', 0, { max: 1000 })],
    compute({ p, d, t }) {
      const after = p * (1 - d / 100);
      return [M('Price to pay', after * (1 + t / 100)), M('Discounted price (before tax)', after), M('Tax', (after * t) / 100), M('You save', p - after)];
    },
    formula: 'Sale price = P × (1 − discount); price to pay = sale price × (1 + tax).',
  },
  {
    id: 'original-price-calculator', name: 'Original price from discount',
    desc: 'Work back to the original price from the sale price and the discount percentage.',
    keywords: 'original price, price before discount, mrp from discount, reverse discount, list price',
    inputs: [money('s', 'Sale price', 1799, { gt: 0 }), pct('d', 'Discount', 40, { lt: 100 })],
    compute({ s, d }) {
      const o = s / (1 - d / 100);
      return [M('Original price', o), M('Amount saved', o - s)];
    },
    formula: 'Original = sale price / (1 − discount).',
  },
  {
    id: 'tip-calculator', name: 'Tip calculator',
    desc: 'Tip amount, total bill and share per person, with optional rounding up.',
    keywords: 'tip, gratuity, service charge, restaurant bill, per person, bakshish, split tip, Bill and tip splitter, bill tip splitter, bill splitter, tip splitter, split the bill, dinner split, tip per person',
    inputs: [money('bill', 'Bill amount', 2400, { gt: 0 }), pct('t', 'Tip', 10, { max: 100 }), int('n', 'People', 4, { min: 1, max: 1000 }), check('up', 'Round each share up to a whole number')],
    compute({ bill, t, n, up }) {
      const tip = (bill * t) / 100;
      const each = up ? Math.ceil((bill + tip) / n - 1e-9) : (bill + tip) / n;
      return [M('Each person pays', each), M('Tip', tip), M('Total with tip', bill + tip), up ? M('Extra from rounding', each * n - bill - tip) : null];
    },
    formula: 'Tip = bill × tip %; per person = (bill + tip) / people.',
  },
  {
    id: 'bill-split-calculator', name: 'Bill splitter',
    desc: 'Split a bill fairly: each person pays for their own items plus an equal share of shared items, tax and tip.',
    keywords: 'bill split, split bill, splitwise, share expenses, group dinner, uneven split, hisab',
    inputs: [area('items', 'Person, amount of own items', 'Asha, 620\nRavi, 450\nMeena, 780', 'name, amount'), money('shared', 'Shared items (split equally)', 600),
      pct('tax', 'Tax', 5, { max: 100 }), pct('tip', 'Tip / service charge', 10, { max: 100 })],
    compute({ items, shared, tax, tip }) {
      const ppl = parseRows(items, { label: 'Person', max: 200 });
      if (ppl.some((p) => p.nums[0] < 0)) fail('Amounts must be zero or more');
      const f = 1 + (tax + tip) / 100;
      const rows = ppl.map((p) => [p.name, p.nums[0], r2(shared / ppl.length), r2((p.nums[0] + shared / ppl.length) * f)]);
      const total = (sum(ppl.map((p) => p.nums[0])) + shared) * f;
      return { rows: [M('Grand total', total), M('Tax', ((total / f) * tax) / 100), M('Tip', ((total / f) * tip) / 100), M('Average per person', total / ppl.length)],
        table: { head: ['Person', 'Own items', 'Shared part', 'Pays'], rows } };
    },
    formula: 'Pays = (own items + shared / people) × (1 + tax + tip). Tax and tip are on the pre-tax subtotal.',
  },
  {
    id: 'unit-price-comparison', name: 'Unit price comparison',
    desc: 'Compare pack sizes by price per unit to find the best value (e.g. 500 g vs 1 kg vs 5 kg).',
    keywords: 'unit price, best value, price per unit, compare pack size, bulk buy, grocery comparison, sasta',
    inputs: [area('items', 'Item, price, quantity (same unit for all)', '500 g pack, 120, 500\n1 kg pack, 220, 1000\n5 kg bag, 1050, 5000', 'name, price, quantity')],
    compute({ items }) {
      const list = parseRows(items, { label: 'Item', cols: 2, max: 100 }).map(({ name, nums: [p, q] }, k) => {
        if (p < 0 || q <= 0) fail(`Item ${k + 1}: price must be ≥ 0 and quantity > 0`);
        return { name, p, q, u: p / q };
      }).sort((a, b) => a.u - b.u);
      const best = list[0];
      const worst = list.at(-1);
      return {
        rows: [S('Best value', best.name), R('Best price per unit', round(best.u, 6)), worst.u ? PC('Saving vs costliest per unit', ((worst.u - best.u) / worst.u) * 100) : null],
        table: { head: ['Item', 'Price', 'Quantity', 'Price per unit', 'Per 100 units'], rows: list.map((x) => [x.name, x.p, x.q, round(x.u, 6), r2(x.u * 100)]) },
      };
    },
    formula: 'Unit price = price / quantity. Lower is better value.',
  },
  {
    id: 'cost-per-use-calculator', name: 'Cost per use',
    desc: 'True cost per use of something you buy, after resale value and upkeep, from how often you use it.',
    keywords: 'cost per use, cost per wear, value for money, worth it, appliance cost, gadget cost, cpw',
    inputs: [money('p', 'Purchase price', 25000, { gt: 0 }), num('w', 'Uses per week', 5, { gt: 0, max: 1000 }), num('y', 'Years of use', 3, { gt: 0, max: 50 }),
      money('resale', 'Resale value at end', 5000), money('upkeep', 'Upkeep per year', 1000)],
    compute({ p, w, y, resale, upkeep }) {
      const total = p - resale + upkeep * y;
      const uses = w * 52 * y;
      return [M('Cost per use', total / uses), M('Total cost of ownership', total), R('Total uses', round(uses), 'int'), M('Cost per month', total / (y * 12))];
    },
    formula: 'Cost per use = (price − resale + upkeep × years) / (uses per week × 52 × years).',
  },
  {
    id: 'price-per-kg-calculator', name: 'Price per kg / litre',
    desc: 'Price per kilogram, litre, 100 g or piece from the pack price and quantity in g, kg, lb, oz, ml, L or pieces.',
    keywords: 'price per kg, price per litre, rate per kg, per 100g, per gram, kilo rate, bhav, per piece',
    inputs: [money('p', 'Pack price', 85, { gt: 0 }), num('q', 'Quantity', 400, { gt: 0, max: 1e9 }),
      select('u', 'Unit', [['g', 'grams'], ['kg', 'kilograms'], ['lb', 'pounds'], ['oz', 'ounces'], ['ml', 'millilitres'], ['l', 'litres'], ['pc', 'pieces']])],
    compute({ p, q, u }) {
      if (u === 'pc') return [M('Price per piece', p / q), M('Price per dozen', (p / q) * 12)];
      // Exact definitions: 1 lb = 0.45359237 kg, 1 oz = 0.028349523125 kg.
      const base = { g: 0.001, kg: 1, lb: 0.45359237, oz: 0.028349523125, ml: 0.001, l: 1 }[u] * q;
      const [big, small] = u === 'ml' || u === 'l' ? ['litre', '100 ml'] : ['kg', '100 g'];
      return [M(`Price per ${big}`, p / base), M(`Price per ${small}`, p / base / 10)];
    },
    formula: 'Price per kg = price / quantity in kg (1 lb = 0.45359237 kg).',
  },
  {
    id: 'cashback-calculator', name: 'Cashback calculator',
    desc: 'Cashback earned with a percentage offer, maximum cap and minimum spend, and the effective price.',
    keywords: 'cashback, cash back, card offer, upi cashback, wallet offer, max cashback, effective discount, bank offer',
    inputs: [money('p', 'Purchase amount', 12000, { gt: 0 }), pct('c', 'Cashback', 10), money('cap', 'Maximum cashback (0 = no cap)', 1000), money('min', 'Minimum purchase for offer', 0)],
    compute({ p, c, cap, min }) {
      const raw = p >= min ? (p * c) / 100 : 0;
      const cb = cap ? Math.min(raw, cap) : raw;
      return [M('Cashback', cb), M('Effective price', p - cb), PC('Effective discount', (cb / p) * 100),
        S('Offer status', p < min ? 'Below minimum purchase' : cap && raw > cap ? 'Capped at maximum' : 'Full cashback'), cap && c ? M('Spend to max out cashback', Math.max(min, (cap * 100) / c)) : null];
    },
    formula: 'Cashback = min(purchase × rate, cap) when purchase ≥ minimum.',
  },
]);

// ---------- Tax math ----------

const tax = inGroup('Tax computation', [
  {
    id: 'gst-calculator', name: 'GST calculator',
    desc: 'Add GST to a price or remove GST from an inclusive price, with an intra-state CGST/SGST or inter-state IGST split.',
    keywords: 'gst, goods and services tax, gst inclusive, gst exclusive, add gst, remove gst, reverse gst, 18%, 5%, 12%, 28%, CGST / SGST / IGST split, gst split calculator, cgst, sgst, igst, utgst, gst split, intra state, inter state, place of supply, gst invoice',
    inputs: [money('a', 'Amount', 10000, { gt: 0 }), pct('r', 'GST rate', 18), select('mode', 'Amount is', [['ex', 'Before GST (add GST)'], ['in', 'Including GST (remove GST)']]),
      select('supply', 'Supply type', [['intra', 'Intra-state (CGST + SGST)'], ['inter', 'Inter-state (IGST)']])],
    compute({ a, r, mode, supply }) {
      const base = mode === 'ex' ? a : a / (1 + r / 100);
      const g = (base * r) / 100;
      return [M(mode === 'ex' ? 'Price including GST' : 'Price before GST', mode === 'ex' ? base + g : base), M('GST amount', g),
        ...(supply === 'inter' ? [M('IGST', g)] : [M('CGST (half)', g / 2), M('SGST/UTGST (half)', g / 2)]), M('Total', base + g)];
    },
    formula: 'Add: GST = amount × rate. Remove: base = amount / (1 + rate), GST = amount − base. Intra-state GST is split equally into CGST and SGST/UTGST; inter-state GST is IGST.',
  },
  
  {
    id: 'vat-calculator', name: 'VAT / sales tax calculator',
    desc: 'Add VAT or sales tax to a net price, or extract it from a gross price, at any rate.',
    keywords: 'vat, value added tax, sales tax, add vat, remove vat, net to gross, gross to net, tax rate',
    inputs: [money('a', 'Amount', 100, { gt: 0 }), pct('r', 'Tax rate', 20, { max: 1000 }), select('mode', 'Amount is', [['net', 'Net (add tax)'], ['gross', 'Gross (extract tax)']])],
    compute({ a, r, mode }) {
      const net = mode === 'net' ? a : a / (1 + r / 100);
      return [M(mode === 'net' ? 'Gross price' : 'Net price', mode === 'net' ? net * (1 + r / 100) : net), M('Tax amount', (net * r) / 100)];
    },
    formula: 'Gross = net × (1 + rate); net = gross / (1 + rate).',
  },
  {
    id: 'reverse-tax-calculator', name: 'Reverse tax calculator',
    desc: 'Pre-tax amount and each tax component from a tax-inclusive total with one or more taxes (e.g. tax + cess).',
    keywords: 'reverse tax, back calculate tax, tax inclusive, pre tax price, cess, multiple taxes, reverse calculation',
    inputs: [money('total', 'Total paid (tax inclusive)', 11800, { gt: 0 }), { ...area('rates', 'Tax rates in % (one or more)', '18', '18, 1'), maxLength: 2000 },
      select('how', 'Taxes apply', [['base', 'Each on the base amount'], ['stack', 'Each on the previous total (compounded)']])],
    compute({ total, rates, how }) {
      const rs = parseList(rates, { label: 'Tax rates' });
      if (rs.length > 10 || rs.some((x) => x < 0 || x > 1000)) fail('Enter up to 10 rates between 0 and 1000%');
      const factor = how === 'base' ? 1 + sum(rs) / 100 : rs.reduce((f, x) => f * (1 + x / 100), 1);
      const base = total / factor;
      let run = base;
      const parts = rs.map((x, k) => {
        const t = ((how === 'base' ? base : run) * x) / 100;
        run += t;
        return [`Tax ${k + 1}`, x, r2(t)];
      });
      return { rows: [M('Amount before tax', base), M('Total tax', total - base), PC('Effective tax on base', (factor - 1) * 100)], table: { head: ['Tax', 'Rate %', 'Amount'], rows: parts } };
    },
    formula: 'Base = total / (1 + Σ rates), or total / Π(1 + rate) when taxes compound.',
  },
  {
    id: 'percentage-deduction-calculator', name: 'Percentage deduction (TDS-style)',
    desc: 'Net amount after a percentage deduction such as TDS or a fee, or the gross needed to receive a net amount.',
    keywords: 'tds, deduction, withholding tax, net amount, gross up, fee deduction, commission deduction, kaat',
    inputs: [money('a', 'Amount', 100000, { gt: 0 }), pct('r', 'Deduction rate', 10, { lt: 100 }), select('mode', 'Amount is', [['gross', 'Gross (find net)'], ['net', 'Net wanted (find gross)']])],
    compute({ a, r, mode }) {
      const gross = mode === 'gross' ? a : a / (1 - r / 100);
      const d = (gross * r) / 100;
      return [M(mode === 'gross' ? 'Net amount' : 'Gross amount needed', mode === 'gross' ? gross - d : gross), M('Deduction', d), M('Gross', gross), M('Net', gross - d)];
    },
    formula: 'Net = gross × (1 − rate); gross = net / (1 − rate).',
  },
]);

export default guarded([...loans, ...savings, ...trading, ...returns, ...planning, ...bizFinance, ...pay, ...shopping, ...tax]);
