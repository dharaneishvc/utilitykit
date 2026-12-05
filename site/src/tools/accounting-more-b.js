// Accounting, second batch: trade credit, working capital estimate, project risk, sales variances, overhead reapportionment.

import { fail, round, sum } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, I, TA, T, S } from '../lib/inputs.js';
import { tradeCredit, borrowToDiscount, workingCapital } from '../lib/accounting-more-b-credit.js';
import { MAX_YEARS, parseScenarios, parseCeFactors, riskAnalysis } from '../lib/accounting-more-b-risk.js';
import { VARIANCES, parseProducts, salesVariances } from '../lib/accounting-more-b-variance.js';
import { MAX_ROUNDS, METHODS, parseDepartments, parseShares, closingOrder, reapportion } from '../lib/accounting-more-b-overhead.js';

const BIG = 1e13;
const inr = (x) => `₹${fmt(round(x, 2))}`;
const withHint = (r, hint) => (hint ? { ...r, hint } : r);
const M = (label, value, hint) => withHint({ label, value: round(value, 2), fmt: 'money' }, hint);
const PC = (label, value, hint) => withHint({ label, value: round(value, 2), fmt: 'pct' }, hint);
const rupees = (id, label, value, o = {}) => N(id, label, value, { unit: '₹', min: 0, max: BIG, ...o });
const percent = (id, label, value, o = {}) => N(id, label, value, { unit: '%', min: 0, max: 100, ...o });
const days = (id, label, value, o = {}) => I(id, label, value, { unit: 'days', min: 0, max: 3650, ...o });
const yearInput = () => S('year', 'Days in a year', [['365', '365 days'], ['360', '360 days (banker’s year)']]);

// ---------- Working capital ----------

function tradeCreditOutput({ disc, discDays, netDays, invoice, bankRate, payDays, year: yearText }) {
  if (netDays <= discDays) fail('Credit period must be longer than the discount period (in 2/10 net 30 they are 10 and 30 days)');
  if (payDays != null && payDays <= discDays) fail('Payment day must be later than the discount period, because you only pay late if you skip the discount');
  const year = Number(yearText);
  const due = tradeCredit({ disc, discDays, payDay: netDays, year });
  const stretched = payDays != null && payDays !== netDays;
  const actual = stretched ? tradeCredit({ disc, discDays, payDay: payDays, year }) : due;
  const payDay = stretched ? payDays : netDays;
  const loan = invoice != null && borrowToDiscount({ invoice, disc, span: actual.span, year, bankRate: bankRate ?? 0 });
  const rows = [
    PC('Annual cost of skipping the discount (nominal)', due.nominal, `${fmt(round(due.period, 2))}% for ${due.span} extra days of credit, scaled to ${year} days`),
    PC('Effective annual cost (compounded)', due.effective, `(1 + ${fmt(round(due.period, 2))}%) raised to the power ${year} ÷ ${due.span}, minus 1`),
  ];
  if (bankRate != null) {
    const gap = actual.nominal - bankRate;
    rows.push({
      label: 'Decision',
      value: Math.abs(gap) < 1e-9 ? 'Indifferent: borrowing costs as much as the discount is worth' : gap > 0 ? 'Take the discount, borrowing the money if you need to' : `Skip the discount and pay on day ${payDay}`,
      hint: `Skipping costs ${fmt(round(actual.nominal, 2))}% a year (paying on day ${payDay}) against ${fmt(bankRate)}% a year to borrow`,
    });
    if (loan) {
      rows.push(
        M('Saving from borrowing to take the discount', loan.saving, loan.saving < 0 ? 'Negative: the interest is more than the discount saves' : 'Discount less the interest on the loan'),
        M(`Interest on borrowing ${inr(loan.paid)} for ${actual.span} days`, loan.interest),
      );
    }
  }
  if (loan) {
    rows.push(
      M('Discount amount', loan.discount, `${fmt(disc)}% of ${inr(invoice)}`),
      M(`Payment by day ${discDays} (with the discount)`, loan.paid),
      M(`Payment on day ${netDays} (no discount)`, invoice),
    );
  }
  rows.push(PC('Cost of the extra credit (not annualised)', due.period, `${fmt(disc)} ÷ ${fmt(round(100 - disc, 6))}: the discount lost per rupee you pay`));
  if (stretched) {
    rows.push(
      PC(`Nominal annual cost if you pay on day ${payDays}`, actual.nominal, `${actual.span} days of credit instead of ${due.span}`),
      PC(`Effective annual cost if you pay on day ${payDays}`, actual.effective),
    );
  }
  return rows;
}

function workingCapitalOutput(v) {
  const w = workingCapital({ ...v, cash: v.cashBal, onSales: v.debtorBasis === 'sales', year: Number(v.year) });
  const margin = v.safety > 0 && w.nwc > 0;
  const line = (a) => [a.name, a.basis, a.base == null ? '—' : round(a.base, 2), a.days == null ? '—' : a.days, round(a.amount, 2)];
  const total = (name, amount) => [name, '', '—', '—', round(amount, 2)];
  return {
    rows: [
      M(margin ? `Working capital required (with ${fmt(v.safety)}% safety margin)` : 'Working capital required', w.required, margin ? `Net working capital of ${inr(w.nwc)} plus the safety margin` : w.nwc > 0 ? 'Equal to the net working capital' : 'Net working capital is zero or negative, so no margin is added'),
      M('Net working capital', w.nwc, 'Current assets − current liabilities'),
      M('Current assets', w.totalAssets),
      M('Current liabilities', w.totalLiabilities),
      PC('Working capital as % of annual sales', w.pctOfSales, `Annual sales ${inr(w.sales)}`),
      { label: 'Net operating cycle', value: w.netCycle, fmt: 'int', unit: 'days', hint: 'Raw material + work in progress + finished goods + debtors − creditors days' },
      { label: 'Gross operating cycle', value: w.grossCycle, fmt: 'int', unit: 'days', hint: 'The same before deducting the credit taken from suppliers' },
    ],
    table: {
      caption: 'Working capital by component',
      head: ['Item', 'Basis', 'Annual amount', 'Days', 'Amount'],
      rows: [
        ...w.assets.map(line), total('Current assets', w.totalAssets),
        ...w.liabilities.map(line), total('Current liabilities', w.totalLiabilities),
        total('Net working capital', w.nwc),
        margin && total('Working capital required', w.required),
      ].filter(Boolean),
    },
  };
}

// ---------- Capital budgeting ----------

const signed = (x) => `${x < 0 ? '−' : '+'}${fmt(Math.abs(x))}%`;

function riskOutput({ invest, rate, scenarios, rf, ce, radr, sens }) {
  const list = parseScenarios(scenarios);
  const r = riskAnalysis({ invest, rate, scenarios: list, rf, alpha: parseCeFactors(ce, list[0].flows.length), radr, step: sens });
  const last = r.grid.length - 1;
  return {
    rows: [
      M('Expected NPV', r.mean, `Probability-weighted NPV of the scenarios at ${fmt(rate)}%`),
      M('Standard deviation of NPV', r.sd, 'Spread of the scenario NPVs around the expected NPV'),
      r.cv == null
        ? { label: 'Coefficient of variation', value: 'Not meaningful: the expected NPV is not positive' }
        : { label: 'Coefficient of variation', value: round(r.cv, 4), hint: 'Standard deviation ÷ expected NPV: risk per rupee of expected NPV' },
      PC('Probability of NPV below zero (scenarios)', r.pLoss, 'Total probability of the scenarios whose NPV is negative'),
      PC('Probability of NPV below zero (normal approximation)', r.pLossNormal, 'Assumes the NPV is normally distributed with this mean and standard deviation'),
      ...list.map((s, i) => M(`NPV: ${s.name} (probability ${fmt(round(s.p * 100, 2))}%)`, r.npvs[i])),
      { label: 'Expected cash flow by year', value: r.expected.map((x, t) => `Year ${t + 1}: ${fmt(round(x, 2))}`).join(' · ') },
      M(`NPV by certainty equivalents (risk-free rate ${fmt(rf)}%)`, r.ce, ce.trim() ? 'Each expected cash flow × its CE factor, discounted at the risk-free rate' : 'No CE factors entered, so every factor is 1: this is the NPV at the risk-free rate'),
      M(`NPV at the risk-adjusted rate (${fmt(radr)}%)`, r.adjusted, 'Expected cash flows discounted at the risk-adjusted rate'),
      r.cashBreakEven != null && PC('Change in cash flows that makes NPV zero', r.cashBreakEven, r.cashBreakEven <= 0 ? 'Cash flows can fall by this much before the expected NPV reaches zero' : 'Cash flows must rise by this much for the expected NPV to reach zero'),
      PC('Change in investment that makes NPV zero', r.investBreakEven, r.investBreakEven >= 0 ? 'The investment can rise by this much before the expected NPV reaches zero' : 'The investment must fall by this much for the expected NPV to reach zero'),
    ],
    table: {
      caption: 'NPV of the expected cash flows when one variable changes and the others stay at the base case',
      head: ['Variable', ...r.grid.map((g) => (g.change === 0 ? 'Base' : signed(g.change)))],
      rows: [
        ['Cash flows (every year)', ...r.grid.map((g) => round(g.cash, 2))],
        [`Discount rate (${fmt(round(r.grid[0].rateAt, 2))}% to ${fmt(round(r.grid[last].rateAt, 2))}%)`, ...r.grid.map((g) => round(g.rate, 2))],
        ['Investment', ...r.grid.map((g) => round(g.invest, 2))],
      ],
    },
  };
}

// ---------- Cost accounting ----------

const verdict = (v) => {
  const x = round(v, 2);
  return x === 0 ? 'Nil' : x > 0 ? 'Favourable' : 'Adverse';
};
const VR = (label, v) => ({ label, value: round(v, 2), fmt: 'money', hint: verdict(v) });
const flagged = (v) => {
  const x = round(v, 2);
  return x === 0 ? '0.00' : `${fmt(Math.abs(x), 'money')} ${x > 0 ? 'F' : 'A'}`;
};

function salesVarianceOutput({ rows }) {
  const v = salesVariances(parseProducts(rows));
  const line = (name, basis, t) => [name, basis, ...VARIANCES.map((k) => flagged(t[k]))];
  return {
    rows: [
      ...VARIANCES.map((k) => VR(`Sales ${k} variance`, v.turnover[k])),
      ...VARIANCES.map((k) => VR(`Sales margin ${k} variance`, v.margin[k])),
      { label: 'Revised budget quantity', value: v.rows.map((r) => `${r.name} ${fmt(round(r.rbq, 2))}`).join(' · '), hint: 'Total actual quantity shared in the budgeted mix' },
    ],
    table: {
      caption: 'Variances by product (F favourable, A adverse)',
      head: ['Product', 'Basis', 'Value', 'Price', 'Volume', 'Mix', 'Quantity'],
      rows: [
        ...v.rows.flatMap((r) => [line(r.name, 'Turnover', r.turnover), line(r.name, 'Margin', r.margin)]),
        line('Total', 'Turnover', v.turnover),
        line('Total', 'Margin', v.margin),
      ],
    },
  };
}

function overheadOutput({ depts: deptText, shares, method, order }) {
  const depts = parseDepartments(deptText);
  const share = parseShares(shares, depts);
  const sequence = closingOrder(depts, order);
  const results = reapportion(method === 'all' ? METHODS.map(([id]) => id) : [method], depts, share, sequence);
  const ok = results.filter((r) => !r.error);
  if (!ok.length) fail(results.map((r) => (results.length > 1 ? `${r.label} method: ${r.error}` : r.error)).join('. '));
  const best = ok[ok.length - 1];
  const others = ok.slice(0, -1);
  const production = depts.flatMap((d, i) => (d.service ? [] : [i]));
  const primaryTotal = sum(depts.map((d) => d.primary));
  const pick = (id) => ok.find((r) => r.id === id);
  const rows = production.map((k) => M(
    `${depts[k].name}: final overhead (${best.label.toLowerCase()})`,
    best.totals[k],
    others.length ? others.map((r) => `${r.label} ${inr(r.totals[k])}`).join(' · ') : `Primary ${inr(depts[k].primary)} + ${inr(best.totals[k] - depts[k].primary)} from the service departments`,
  ));
  rows.push(M('Total of the production departments', sum(production.map((k) => best.totals[k])), `Equals the primary overhead of all departments, ${inr(primaryTotal)}`));
  const rep = pick('repeated');
  if (rep) {
    rows.push({
      label: 'Rounds of repeated distribution',
      value: rep.rounds,
      fmt: 'int',
      hint: `${rep.capped ? `Stopped at the ${MAX_ROUNDS}-round limit` : 'Until every service balance was under ₹1'}; the last ${inr(rep.leftover)} was spread directly to the production departments`,
    });
  }
  for (const s of pick('simultaneous')?.serviceCosts ?? []) {
    rows.push(M(`${s.name}: total service cost (simultaneous equations)`, s.total, 'Its primary overhead plus its share of the other service departments’ totals'));
  }
  const notes = results.filter((r) => r.error).map((r) => `${r.label} method not possible: ${r.error}.`);
  if (pick('step')) notes.push(`The step method closed the service departments in this order: ${sequence.map((i) => depts[i].name).join(', ')}.`);
  return {
    rows,
    table: {
      caption: 'Overhead of each department after reapportionment',
      head: ['Department', 'Type', 'Primary overhead', ...results.map((r) => r.label)],
      rows: [
        ...depts.map((d, i) => [d.name, d.service ? 'Service' : 'Production', round(d.primary, 2), ...results.map((r) => (r.error ? '—' : round(r.totals[i], 2)))]),
        ['Total', '', round(primaryTotal, 2), ...results.map((r) => (r.error ? '—' : round(sum(r.totals), 2)))],
      ],
    },
    note: notes.join(' '),
  };
}

const DEFAULT_SCENARIOS = `Pessimistic, 25, 200000, 200000, 200000, 200000, 200000
Base case, 50, 300000, 300000, 300000, 300000, 300000
Optimistic, 25, 400000, 400000, 400000, 400000, 400000`;
const DEFAULT_CE = '1, 0.95\n2, 0.90\n3, 0.85\n4, 0.80\n5, 0.75';
const DEFAULT_PRODUCTS = 'X, 1000, 50, 30, 1100, 48\nY, 500, 80, 50, 450, 82';
const DEFAULT_DEPARTMENTS = 'Machining, P, 120000\nAssembly, P, 90000\nMaintenance, S, 40000\nStores, S, 30000';
const DEFAULT_SHARES = 'Maintenance, 50, 30, 0, 20\nStores, 40, 40, 20, 0';

export default [
  {
    id: 'trade-credit-cost', name: 'Cost of trade credit and cash discount', type: 'calc', group: 'Working capital',
    desc: 'Annualised cost of skipping a cash discount such as 2/10 net 30, its effective rate and whether to borrow to take it.',
    keywords: ['cost of trade credit', 'cash discount 2/10 net 30', 'credit terms calculator', 'early payment discount', 'annualised cost of discount', 'supplier credit cost', 'trade credit financing', 'working capital management', 'ca inter fm', 'mba finance', 'trade credit cost formula', 'discount terms 2/10 n/30'],
    inputs: [
      N('disc', 'Cash discount', 2, { unit: '%', min: 0, lt: 100, help: 'The 2 in 2/10 net 30' }),
      I('discDays', 'Discount period', 10, { unit: 'days', min: 0, max: 3650, help: 'The 10 in 2/10 net 30: pay within this many days to get the discount' }),
      I('netDays', 'Credit period', 30, { unit: 'days', min: 1, max: 3650, help: 'The 30 in 2/10 net 30: the day the full invoice is due' }),
      rupees('invoice', 'Invoice amount (optional)', 100000, { optional: true, gt: 0, help: 'Blank shows the rates only' }),
      N('bankRate', 'Bank interest rate (optional)', 12, { unit: '% p.a.', optional: true, min: 0, max: 100, help: 'Your cost of short-term borrowing, to decide whether to borrow and take the discount' }),
      I('payDays', 'Payment day if you skip the discount (optional)', null, { unit: 'days', optional: true, min: 1, max: 3650, help: 'Blank means the due date. A later day shows the cost of stretching payment.' }),
      yearInput(),
    ],
    compute: tradeCreditOutput,
    formula: 'Cost of the extra credit = d ÷ (1 − d), the discount lost per rupee paid (2% gives 2 ÷ 98).\nNominal annual cost = d ÷ (1 − d) × days in year ÷ (payment day − discount days).\nEffective annual cost = (1 + d ÷ (1 − d))^(days in year ÷ (payment day − discount days)) − 1.\nBorrowing to take the discount saves discount − invoice × (1 − d) × bank rate × (payment day − discount days) ÷ days in year; it pays when the nominal cost is above the bank rate.',
    note: 'Assumes the discount is lost completely once the discount period ends and ignores late-payment charges and goodwill. Educational estimate, not financial advice.',
  },
  {
    id: 'working-capital-estimation', name: 'Working capital requirement estimate', type: 'calc', group: 'Working capital',
    desc: 'Working capital needed from annual output, cost per unit, holding periods and credit terms, with a safety margin.',
    keywords: ['working capital estimation', 'working capital requirement calculator', 'operating cycle method', 'projected working capital', 'ca inter fm', 'current assets and liabilities estimate', 'wip days debtors days creditors days', 'working capital cycle', 'kaaryasheel poonji', 'mba finance', 'working capital requirment', 'bank loan working capital estimate'],
    inputs: [
      N('units', 'Annual output and sales', 100000, { unit: 'units', gt: 0, max: 1e12 }),
      rupees('price', 'Selling price per unit', 100, { gt: 0 }),
      rupees('rm', 'Raw material per unit', 40),
      rupees('labour', 'Labour per unit', 20),
      rupees('overhead', 'Cash overheads per unit', 15, { help: 'Leave out depreciation: it is not a cash cost' }),
      days('rmDays', 'Raw material held in stock', 30),
      days('wipDays', 'Work in progress period', 15),
      percent('wipMat', 'Material completion in work in progress', 100),
      percent('wipConv', 'Labour and overhead completion in work in progress', 50),
      days('fgDays', 'Finished goods held in stock', 20),
      days('debtorDays', 'Credit allowed to customers', 45),
      S('debtorBasis', 'Debtors are valued at', [['cost', 'Cost of sales'], ['sales', 'Selling price']]),
      days('creditorDays', 'Credit taken from suppliers', 30),
      days('wageLag', 'Wages remain unpaid for', 15),
      days('ohLag', 'Overheads remain unpaid for', 30),
      rupees('cashBal', 'Cash balance to keep', 50000),
      yearInput(),
      N('safety', 'Safety margin on working capital', 10, { unit: '%', min: 0, max: 1000 }),
    ],
    compute: workingCapitalOutput,
    formula: 'Each item = annual amount × days ÷ days in year.\nRaw material stock on material cost; work in progress on material × completion + (labour + overhead) × completion; finished goods on cost of production; debtors on cost of sales or on sales; creditors on material purchases; outstanding wages and overheads on their annual cost.\nNet working capital = current assets (with cash) − current liabilities. Required = net working capital × (1 + safety margin).\nNet operating cycle = raw material + work in progress + finished goods + debtors days − creditors days.',
    note: 'An estimate from assumed holding periods and steady output (purchases equal consumption, no change in stock). Lenders apply their own norms. Educational, not financial advice.',
  },
  {
    id: 'capital-budgeting-risk-analysis', name: 'Capital budgeting under risk', type: 'calc', group: 'Capital budgeting',
    desc: 'Expected NPV, standard deviation and CV from scenarios, plus certainty-equivalent, risk-adjusted-rate and sensitivity analysis.',
    keywords: ['risk analysis in capital budgeting', 'expected npv', 'standard deviation of npv', 'coefficient of variation project', 'certainty equivalent method', 'risk adjusted discount rate', 'scenario analysis', 'sensitivity analysis npv', 'ca inter fm', 'mba finance', 'probability weighted npv', 'project risk analisys'],
    inputs: [
      rupees('invest', 'Initial investment', 1000000, { gt: 0 }),
      N('rate', 'Discount rate (cost of capital)', 10, { unit: '%', min: 0, max: 100 }),
      TA('scenarios', 'Scenarios: name, probability %, cash flow of year 1, year 2, …', DEFAULT_SCENARIOS, { rows: 4, maxLength: 4000, help: `2 to 6 lines, up to ${MAX_YEARS} years, the same number of years on every line. The probabilities must add to 100. Write amounts without commas (300000 or 3L).` }),
      N('rf', 'Risk-free rate', 6, { unit: '%', min: 0, max: 100, help: 'For the certainty-equivalent method' }),
      TA('ce', 'Certainty-equivalent factors (optional): year, factor', DEFAULT_CE, { required: false, rows: 5, maxLength: 1000, help: 'A factor from 0 to 1 for a year; a year left out counts as 1' }),
      N('radr', 'Risk-adjusted discount rate', 14, { unit: '%', min: 0, max: 100, help: 'Cost of capital plus a premium for the risk of the project' }),
      N('sens', 'Sensitivity step', 10, { unit: '%', gt: 0, max: 50, help: 'Each variable is changed by −2, −1, +1 and +2 steps of this size, relative to its base value' }),
    ],
    compute: riskOutput,
    formula: 'NPV of a scenario = −I + Σ CFₜ ÷ (1 + k)ᵗ. Expected NPV = Σ p × NPV; σ = √(Σ p × (NPV − expected)²); CV = σ ÷ expected NPV.\nProbability of a loss: the total probability of the scenarios with NPV < 0, and Φ(−expected ÷ σ) for a normal distribution.\nCertainty equivalent: NPV = −I + Σ αₜ × E(CFₜ) ÷ (1 + rf)ᵗ. Risk-adjusted rate: NPV = −I + Σ E(CFₜ) ÷ (1 + kᵣ)ᵗ.\nSensitivity: the NPV of the expected cash flows with one variable changed and the others held at the base case.',
    note: 'Probabilities and cash flows are your own estimates, and each scenario is treated as a whole path (the cash flows of different years move together). Educational, not investment advice.',
  },
  {
    id: 'sales-variances', name: 'Sales variances (price, volume, mix, quantity)', type: 'calc', group: 'Cost accounting',
    desc: 'Sales value, price, volume, mix and quantity variances, with matching margin variances, for one or more products.',
    keywords: ['sales variances', 'sales price variance', 'sales volume variance', 'sales mix variance', 'sales quantity variance', 'sales margin variance', 'standard costing variances', 'variance analysis', 'ca inter costing', 'cma', 'sales varience', 'revised budgeted quantity'],
    inputs: [
      TA('rows', 'Products: name, budgeted quantity, budgeted price, standard cost per unit, actual quantity, actual price', DEFAULT_PRODUCTS, { rows: 5, maxLength: 4000, help: '1 to 10 lines. Write amounts without commas.' }),
    ],
    compute: salesVarianceOutput,
    formula: 'Value = AQ·AP − BQ·BP. Price = (AP − BP)·AQ. Volume = (AQ − BQ)·BP.\nRevised budget quantity RBQ = total AQ × BQ ÷ total BQ. Mix = (AQ − RBQ)·BP. Quantity = (RBQ − BQ)·BP, so mix + quantity = volume.\nMargin variances use the budgeted margin per unit (BP − standard cost) instead of BP in volume, mix and quantity; the price variance is the same. Value = price + volume.',
    note: 'Positive is favourable (F), negative adverse (A). Actual cost is taken to equal the standard cost, so the margin price variance equals the sales price variance.',
  },
  {
    id: 'overhead-reapportionment', name: 'Service department overhead reapportionment', type: 'calc', group: 'Cost accounting',
    desc: 'Reapportion service department overheads to production departments by direct, step, repeated or simultaneous equation methods.',
    keywords: ['overhead reapportionment', 'service department cost allocation', 'repeated distribution method', 'reciprocal service method', 'step down method', 'simultaneous equation method', 'secondary distribution of overheads', 'primary and secondary distribution', 'cost accounting', 'ca inter costing', 'overhead reaportionment', 'direct vs step vs reciprocal method'],
    inputs: [
      TA('depts', 'Departments: name, P (production) or S (service), primary overhead', DEFAULT_DEPARTMENTS, { rows: 6, maxLength: 3000, help: '3 to 10 lines. Write amounts without commas.' }),
      TA('shares', 'Service department shares: name, then % to each department in the list above', DEFAULT_SHARES, { rows: 4, maxLength: 3000, help: 'One line per service department, with a percentage for every department in the list above, in the same order (0 for itself). Each line adds to 100.' }),
      S('method', 'Method', [['all', 'Compare all four methods'], ['direct', 'Direct'], ['step', 'Step (sequential)'], ['repeated', 'Repeated distribution'], ['simultaneous', 'Simultaneous equations']]),
      T('order', 'Order to close the service departments (step method)', '', { required: false, maxLength: 500, placeholder: 'Maintenance, Stores', help: 'Names separated by commas. Blank means the order of the list; any left out follow in list order.' }),
    ],
    compute: overheadOutput,
    formula: 'Direct: each service cost goes to the production departments only, in their shares renormalised to 100.\nStep: close the service departments in order, each spreading over the departments not yet closed (renormalised).\nRepeated: hand every service balance on by its shares, round after round, until each is under ₹1, then spread the rest directly.\nSimultaneous: Sᵢ = primaryᵢ + Σⱼ pⱼᵢ·Sⱼ for the service departments (pⱼᵢ is the share of j going to i), solved exactly; a production department k then gets primaryₖ + Σⱼ pⱼₖ·Sⱼ.',
    note: 'Each method keeps the total equal to the primary overhead. The step result depends on the closing order; the simultaneous method is exact when departments serve each other.',
  },
];
